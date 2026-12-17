import crypto from "node:crypto";
import { prisma } from "../db.js";
import {
  DEFAULT_CRM_PIPELINE_NAME,
  DEFAULT_CRM_STAGES,
  STARTER_CRM_TAGS,
  computeInitialLeadScore,
  normalizeCrmTags,
  resolveLeadStatusFromStage,
} from "../lib/crmFoundation.js";
import {
  CRM_CAPTURE_RULE_TYPE,
  type CrmLeadCaptureConfig,
  type RawCapturedLeadInput,
  getDefaultCaptureConfig,
  normalizeCaptureConfig,
  normalizeCapturedLeadPayload,
} from "../lib/crmLeadCapture.js";

export async function ensureDefaultCrmSetup(businessId: string) {
  let pipeline = await prisma.crmPipeline.findFirst({
    where: { businessId, isDefault: true },
    include: { stages: { orderBy: { position: "asc" } } },
  });

  if (!pipeline) {
    pipeline = await prisma.crmPipeline.upsert({
      where: { businessId_name: { businessId, name: DEFAULT_CRM_PIPELINE_NAME } },
      create: {
        businessId,
        name: DEFAULT_CRM_PIPELINE_NAME,
        isDefault: true,
        stages: {
          create: DEFAULT_CRM_STAGES.map((s) => ({
            businessId,
            name: s.name,
            slug: s.slug,
            position: s.position,
            color: s.color,
            winProbability: s.winProbability,
            isWon: s.isWon,
            isLost: s.isLost,
          })),
        },
      },
      update: { isDefault: true },
      include: { stages: { orderBy: { position: "asc" } } },
    });
  }

  if (pipeline.stages.length === 0) {
    await prisma.crmPipelineStage.createMany({
      data: DEFAULT_CRM_STAGES.map((s) => ({
        pipelineId: pipeline!.id,
        businessId,
        name: s.name,
        slug: s.slug,
        position: s.position,
        color: s.color,
        winProbability: s.winProbability,
        isWon: s.isWon,
        isLost: s.isLost,
      })),
      skipDuplicates: true,
    });
    pipeline = await prisma.crmPipeline.findUniqueOrThrow({
      where: { id: pipeline.id },
      include: { stages: { orderBy: { position: "asc" } } },
    });
  }

  const existingTagCount = await prisma.crmTag.count({ where: { businessId } });
  if (existingTagCount === 0) {
    await prisma.crmTag.createMany({
      data: STARTER_CRM_TAGS.map((t) => ({
        businessId,
        name: t.name,
        color: t.color,
        description: t.description,
      })),
      skipDuplicates: true,
    });
  }

  return pipeline;
}

export async function getOrCreateCaptureConfig(businessId: string): Promise<CrmLeadCaptureConfig> {
  const existing = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: CRM_CAPTURE_RULE_TYPE } },
    select: { enabled: true, config: true },
  });

  if (existing) {
    return normalizeCaptureConfig({
      ...(existing.config as Record<string, unknown> | null),
      enabled: existing.enabled,
    });
  }

  const fresh = getDefaultCaptureConfig();
  await prisma.automationRule.create({
    data: {
      businessId,
      type: CRM_CAPTURE_RULE_TYPE,
      enabled: fresh.enabled,
      config: fresh as unknown as object,
    },
  });
  return fresh;
}

export async function captureLeadIntoCrm(
  businessId: string,
  input: RawCapturedLeadInput,
  opts?: { actorId?: string | null; ip?: string | null; bypassDisabled?: boolean },
) {
  const cfg = await getOrCreateCaptureConfig(businessId);
  if (!opts?.bypassDisabled && (!cfg.enabled || !cfg.channels[input.channel].enabled)) {
    return { captured: false as const, reason: "CHANNEL_DISABLED" as const };
  }

  const normalized = normalizeCapturedLeadPayload(input, cfg);
  const pipeline = await ensureDefaultCrmSetup(businessId);
  const targetStage =
    pipeline.stages.find((s) => s.slug === cfg.defaultStageSlug) ?? pipeline.stages[0];

  // Check if an open lead already exists for this phone or email when dedupe is enabled
  const existingOpen = cfg.dedupeOpenLeads
    ? await prisma.crmLead.findFirst({
        where: {
          businessId,
          status: "OPEN",
          OR: [
            ...(normalized.phone ? [{ phone: normalized.phone }] : []),
            ...(normalized.email ? [{ email: normalized.email }] : []),
          ],
        },
        include: {
          stage: true,
          customer: { select: { id: true, name: true, phone: true, balance: true } },
          _count: { select: { activities: true } },
        },
      })
    : null;

  if (existingOpen) {
    const mergedTags = normalizeCrmTags([...existingOpen.tags, ...normalized.tags]);
    const nextScore = Math.min(100, existingOpen.score + 5);

    const updated = await prisma.$transaction(async (tx) => {
      const l = await tx.crmLead.update({
        where: { id: existingOpen.id },
        data: {
          tags: mergedTags,
          score: nextScore,
          lastContactedAt: new Date(),
          ...(normalized.estimatedValuePaise > existingOpen.estimatedValuePaise
            ? { estimatedValuePaise: normalized.estimatedValuePaise }
            : {}),
        },
        include: {
          stage: true,
          customer: { select: { id: true, name: true, phone: true, balance: true } },
          _count: { select: { activities: true } },
        },
      });
      await tx.crmLeadActivity.create({
        data: {
          businessId,
          leadId: existingOpen.id,
          actorId: opts?.actorId ?? null,
          type: normalized.channel === "WHATSAPP" ? "WHATSAPP" : "SYSTEM",
          title: normalized.activityTitle,
          body: normalized.activityBody,
          meta: { channel: normalized.channel, deduplicated: true },
        },
      });
      return l;
    });

    return { captured: true as const, deduplicated: true, lead: updated };
  }

  // Match or optionally create Customer record
  let customer = normalized.phone
    ? await prisma.customer.findFirst({ where: { businessId, phone: normalized.phone } })
    : null;

  if (!customer && cfg.autoCreateCustomer && (normalized.phone || normalized.email)) {
    customer = await prisma.customer.create({
      data: {
        businessId,
        name: normalized.name,
        phone: normalized.phone,
        tags: normalized.tags,
        notes: normalized.notes,
        publicId: crypto.randomBytes(6).toString("hex"),
      },
    });
  }

  const scored = computeInitialLeadScore({
    phone: normalized.phone,
    email: normalized.email,
    company: normalized.company,
    estimatedValuePaise: normalized.estimatedValuePaise,
    source: normalized.source,
    tags: normalized.tags,
    notes: normalized.notes,
  });

  const status = resolveLeadStatusFromStage(targetStage);
  const now = new Date();

  const lead = await prisma.$transaction(async (tx) => {
    const created = await tx.crmLead.create({
      data: {
        businessId,
        pipelineId: pipeline.id,
        stageId: targetStage.id,
        customerId: customer?.id ?? null,
        name: normalized.name,
        phone: normalized.phone,
        email: normalized.email,
        company: normalized.company,
        source: normalized.source,
        status,
        temperature: scored.temperature,
        estimatedValuePaise: normalized.estimatedValuePaise,
        score: scored.score,
        tags: normalized.tags,
        notes: normalized.notes,
        lastContactedAt: now,
        wonAt: status === "WON" ? now : null,
        lostAt: status === "LOST" ? now : null,
      },
      include: {
        stage: true,
        customer: { select: { id: true, name: true, phone: true, balance: true } },
        _count: { select: { activities: true } },
      },
    });

    await tx.crmLeadActivity.create({
      data: {
        businessId,
        leadId: created.id,
        actorId: opts?.actorId ?? null,
        type: normalized.channel === "WHATSAPP" ? "WHATSAPP" : "SYSTEM",
        title: normalized.activityTitle,
        body: normalized.activityBody,
        meta: { channel: normalized.channel, score: scored.score },
      },
    });

    return created;
  });

  if (cfg.notifyOwner) {
    prisma.notification
      .create({
        data: {
          businessId,
          type: "INFO",
          title: `New ${normalized.channel.replace(/_/g, " ")} lead: ${lead.name}`,
          body: `${lead.phone ?? lead.email ?? ""} · Score ${lead.score}/100`,
          link: "/khata?tab=crm",
        },
      })
      .catch(() => {});
  }

  await prisma.auditLog
    .create({
      data: {
        actorId: opts?.actorId ?? null,
        businessId,
        action: "CRM_LEAD_CAPTURED",
        targetType: "CrmLead",
        targetId: lead.id,
        meta: { channel: normalized.channel, source: lead.source, name: lead.name },
        ip: opts?.ip ?? null,
      },
    })
    .catch(() => {});

  return { captured: true as const, deduplicated: false, lead };
}
