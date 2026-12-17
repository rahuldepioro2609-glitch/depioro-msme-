import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { biz } from "../lib/auth.js";
import { buildContact360Profile, formatContact360TimelineCsv } from "../lib/contact360.js";
import {
  CRM_ACTIVITY_TYPES,
  CRM_LEAD_SOURCES,
  CRM_LEAD_STATUSES,
  CRM_LEAD_TEMPERATURES,
  computeInitialLeadScore,
  formatCrmLeadsCsv,
  normalizeCrmPhone,
  normalizeCrmTags,
  resolveLeadStatusFromStage,
  slugifyStageName,
  summarizeCrmPipeline,
} from "../lib/crmFoundation.js";
import {
  CRM_CAPTURE_CHANNELS,
  CRM_CAPTURE_RULE_TYPE,
  buildCaptureEmbedSnippets,
  formatCaptureAnalyticsCsv,
  generateCaptureWebhookSecret,
  normalizeCaptureConfig,
  summarizeCaptureMetrics,
} from "../lib/crmLeadCapture.js";
import {
  CRM_NBA_LANGUAGES,
  CRM_SCORING_RULE_TYPE,
  evaluateLeadScoreAndNba,
  formatLeadScoringCsv,
  getDefaultScoringConfig,
  normalizeScoringConfig,
  summarizeLeadScoringPortfolio,
} from "../lib/crmLeadScoring.js";
import {
  BUILT_IN_SEGMENTS,
  CRM_SEGMENTS_RULE_TYPE,
  evaluateSegment,
  evaluateSegmentMatch,
  formatSegmentMembersCsv,
  normalizeCustomSegments,
  unifyAudienceContacts,
  type CrmSmartSegment,
  type SegmentRuleConditions,
} from "../lib/crmSegmentation.js";
import {
  CRM_LEAD_SORT_OPTIONS,
  buildKanbanBoard,
  buildStageReorderPlan,
  filterAndSortLeads,
  validateBulkStageMove,
} from "../lib/crmPipelineBoard.js";
import { HttpError, notFound, param } from "../lib/http.js";
import { requireWorkspacePermission } from "../lib/rbac.js";
import {
  captureLeadIntoCrm,
  ensureDefaultCrmSetup,
  getOrCreateCaptureConfig,
} from "../services/crmCapture.js";

export const crmRouter = Router();

const createLeadSchema = z.object({
  name: z.string().trim().min(1).max(100),
  phone: z.string().trim().max(30).optional().nullable(),
  email: z.string().trim().email().max(120).optional().nullable().or(z.literal("")),
  company: z.string().trim().max(100).optional().nullable(),
  source: z.enum(CRM_LEAD_SOURCES).default("MANUAL"),
  temperature: z.enum(CRM_LEAD_TEMPERATURES).optional(),
  stageId: z.string().trim().optional(),
  estimatedValuePaise: z.number().int().min(0).max(1_000_000_000).default(0),
  tags: z.array(z.string()).max(15).optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
  nextFollowUpAt: z.string().datetime().optional().nullable(),
  customerId: z.string().trim().optional().nullable(),
});

const updateLeadSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  phone: z.string().trim().max(30).optional().nullable(),
  email: z.string().trim().email().max(120).optional().nullable().or(z.literal("")),
  company: z.string().trim().max(100).optional().nullable(),
  source: z.enum(CRM_LEAD_SOURCES).optional(),
  temperature: z.enum(CRM_LEAD_TEMPERATURES).optional(),
  stageId: z.string().trim().optional(),
  estimatedValuePaise: z.number().int().min(0).max(1_000_000_000).optional(),
  score: z.number().int().min(0).max(100).optional(),
  tags: z.array(z.string()).max(15).optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
  nextFollowUpAt: z.string().datetime().optional().nullable(),
  lostReason: z.string().trim().max(300).optional().nullable(),
});

// GET /api/crm/bootstrap — full CRM foundation snapshot (pipeline, stages, tags, leads, KPI summary)
crmRouter.get("/bootstrap", async (req, res) => {
  const b = biz(req);
  const pipeline = await ensureDefaultCrmSetup(b.id);
  const [pipelines, tags, leads] = await Promise.all([
    prisma.crmPipeline.findMany({
      where: { businessId: b.id },
      include: { stages: { orderBy: { position: "asc" } } },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    }),
    prisma.crmTag.findMany({ where: { businessId: b.id }, orderBy: { name: "asc" } }),
    prisma.crmLead.findMany({
      where: { businessId: b.id, pipelineId: pipeline.id },
      include: {
        stage: true,
        customer: { select: { id: true, name: true, phone: true, balance: true } },
        _count: { select: { activities: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: 300,
    }),
  ]);

  const summary = summarizeCrmPipeline(pipeline.stages, leads);
  res.json({
    activePipeline: pipeline,
    pipelines,
    tags,
    leads,
    summary,
    sources: CRM_LEAD_SOURCES,
    temperatures: CRM_LEAD_TEMPERATURES,
    activityTypes: CRM_ACTIVITY_TYPES,
  });
});

// GET /api/crm/leads — filtered lead list
crmRouter.get("/leads", async (req, res) => {
  const b = biz(req);
  const { q, stageId, status, temperature, source, tag } = z
    .object({
      q: z.string().optional(),
      stageId: z.string().optional(),
      status: z.enum(CRM_LEAD_STATUSES).optional(),
      temperature: z.enum(CRM_LEAD_TEMPERATURES).optional(),
      source: z.enum(CRM_LEAD_SOURCES).optional(),
      tag: z.string().optional(),
    })
    .parse(req.query);

  const leads = await prisma.crmLead.findMany({
    where: {
      businessId: b.id,
      ...(stageId ? { stageId } : {}),
      ...(status ? { status } : {}),
      ...(temperature ? { temperature } : {}),
      ...(source ? { source } : {}),
      ...(tag ? { tags: { has: tag.trim().toLowerCase() } } : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { phone: { contains: q } },
              { email: { contains: q, mode: "insensitive" } },
              { company: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    include: {
      stage: true,
      customer: { select: { id: true, name: true, phone: true, balance: true } },
      _count: { select: { activities: true } },
    },
    orderBy: { updatedAt: "desc" },
    take: 300,
  });

  res.json({ leads });
});

// GET /api/crm/leads/export — OWASP formula-safe CSV export
crmRouter.get("/leads/export", async (req, res) => {
  const b = biz(req);
  const leads = await prisma.crmLead.findMany({
    where: { businessId: b.id },
    include: { stage: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 1000,
  });

  const csv = formatCrmLeadsCsv(
    leads.map((l) => ({
      name: l.name,
      phone: l.phone,
      email: l.email,
      company: l.company,
      stageName: l.stage.name,
      status: l.status,
      temperature: l.temperature,
      score: l.score,
      estimatedValuePaise: l.estimatedValuePaise,
      source: l.source,
      tags: l.tags,
      createdAt: l.createdAt,
    })),
  );

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "CRM_LEADS_EXPORTED",
      targetType: "CrmLead",
      meta: { count: leads.length },
      ip: req.ip,
    },
  });

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-crm-leads.csv"');
  res.send(csv);
});

// POST /api/crm/leads — create a new lead with auto-scoring, customer match, activity log & audit trail
crmRouter.post("/leads", requireWorkspacePermission("workspace.operations.write"), async (req, res) => {
  const b = biz(req);
  const data = createLeadSchema.parse(req.body);
  const pipeline = await ensureDefaultCrmSetup(b.id);

  const stage = data.stageId
    ? pipeline.stages.find((s) => s.id === data.stageId)
    : pipeline.stages[0];
  if (!stage) throw new HttpError(400, "Invalid pipeline stage for this workspace");

  const phone = normalizeCrmPhone(data.phone);
  if (data.phone && data.phone.trim() && !phone) {
    throw new HttpError(400, "Enter a valid 10-digit Indian mobile number or E.164 phone");
  }

  const email = data.email && data.email.trim() ? data.email.trim().toLowerCase() : null;
  const tags = normalizeCrmTags(data.tags);
  const scored = computeInitialLeadScore({
    phone,
    email,
    company: data.company,
    estimatedValuePaise: data.estimatedValuePaise,
    source: data.source,
    tags,
    notes: data.notes,
  });

  let linkedCustomerId: string | null = null;
  if (data.customerId) {
    const cust = await prisma.customer.findFirst({ where: { id: data.customerId, businessId: b.id } });
    if (!cust) throw new HttpError(400, "Linked customer not found in this workspace");
    linkedCustomerId = cust.id;
  } else if (phone) {
    const matched = await prisma.customer.findFirst({ where: { businessId: b.id, phone } });
    if (matched) linkedCustomerId = matched.id;
  }

  const status = resolveLeadStatusFromStage(stage);
  const now = new Date();

  const lead = await prisma.$transaction(async (tx) => {
    const created = await tx.crmLead.create({
      data: {
        businessId: b.id,
        pipelineId: pipeline.id,
        stageId: stage.id,
        customerId: linkedCustomerId,
        name: data.name,
        phone,
        email,
        company: data.company?.trim() || null,
        source: data.source,
        status,
        temperature: data.temperature ?? scored.temperature,
        estimatedValuePaise: data.estimatedValuePaise,
        score: scored.score,
        tags,
        notes: data.notes?.trim() || null,
        nextFollowUpAt: data.nextFollowUpAt ? new Date(data.nextFollowUpAt) : null,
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
        businessId: b.id,
        leadId: created.id,
        actorId: req.userId,
        type: "SYSTEM",
        title: `Lead created in "${stage.name}"`,
        body: `Source: ${data.source} · Score ${scored.score}/100`,
      },
    });

    return created;
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "CRM_LEAD_CREATED",
      targetType: "CrmLead",
      targetId: lead.id,
      meta: { name: lead.name, source: lead.source, stage: stage.name, valuePaise: lead.estimatedValuePaise },
      ip: req.ip,
    },
  });

  res.status(201).json({ lead });
});

// GET /api/crm/leads/:id — full lead detail + activity timeline
crmRouter.get("/leads/:id", async (req, res) => {
  const b = biz(req);
  const id = param(req, "id");
  const lead = await prisma.crmLead.findFirst({
    where: { id, businessId: b.id },
    include: {
      stage: true,
      pipeline: { include: { stages: { orderBy: { position: "asc" } } } },
      customer: { select: { id: true, name: true, phone: true, balance: true } },
      activities: { orderBy: { createdAt: "desc" }, take: 50 },
    },
  });
  if (!lead) throw notFound("Lead");
  res.json({ lead });
});

// PATCH /api/crm/leads/:id — update lead or move pipeline stage
crmRouter.patch("/leads/:id", requireWorkspacePermission("workspace.operations.write"), async (req, res) => {
  const b = biz(req);
  const id = param(req, "id");
  const existing = await prisma.crmLead.findFirst({
    where: { id, businessId: b.id },
    include: { stage: true },
  });
  if (!existing) throw notFound("Lead");

  const data = updateLeadSchema.parse(req.body);
  let nextStage = existing.stage;
  if (data.stageId && data.stageId !== existing.stageId) {
    const target = await prisma.crmPipelineStage.findFirst({
      where: { id: data.stageId, businessId: b.id, pipelineId: existing.pipelineId },
    });
    if (!target) throw new HttpError(400, "Target stage not found in this pipeline");
    nextStage = target;
  }

  const phone = data.phone !== undefined ? normalizeCrmPhone(data.phone) : existing.phone;
  if (data.phone && data.phone.trim() && !phone) {
    throw new HttpError(400, "Enter a valid 10-digit Indian mobile number or E.164 phone");
  }
  const email =
    data.email !== undefined
      ? data.email && data.email.trim()
        ? data.email.trim().toLowerCase()
        : null
      : existing.email;

  const status = resolveLeadStatusFromStage(nextStage);
  const now = new Date();
  const stageChanged = nextStage.id !== existing.stageId;

  const lead = await prisma.$transaction(async (tx) => {
    const updated = await tx.crmLead.update({
      where: { id: existing.id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.phone !== undefined ? { phone } : {}),
        ...(data.email !== undefined ? { email } : {}),
        ...(data.company !== undefined ? { company: data.company?.trim() || null } : {}),
        ...(data.source !== undefined ? { source: data.source } : {}),
        ...(data.temperature !== undefined ? { temperature: data.temperature } : {}),
        ...(data.estimatedValuePaise !== undefined ? { estimatedValuePaise: data.estimatedValuePaise } : {}),
        ...(data.score !== undefined ? { score: data.score } : {}),
        ...(data.tags !== undefined ? { tags: normalizeCrmTags(data.tags) } : {}),
        ...(data.notes !== undefined ? { notes: data.notes?.trim() || null } : {}),
        ...(data.nextFollowUpAt !== undefined
          ? { nextFollowUpAt: data.nextFollowUpAt ? new Date(data.nextFollowUpAt) : null }
          : {}),
        ...(data.lostReason !== undefined ? { lostReason: data.lostReason?.trim() || null } : {}),
        stageId: nextStage.id,
        status,
        wonAt: status === "WON" ? existing.wonAt ?? now : null,
        lostAt: status === "LOST" ? existing.lostAt ?? now : null,
      },
      include: {
        stage: true,
        customer: { select: { id: true, name: true, phone: true, balance: true } },
        _count: { select: { activities: true } },
      },
    });

    if (stageChanged) {
      await tx.crmLeadActivity.create({
        data: {
          businessId: b.id,
          leadId: existing.id,
          actorId: req.userId,
          type: "STAGE_CHANGE",
          title: `Moved from "${existing.stage.name}" to "${nextStage.name}"`,
          body: data.lostReason ? `Reason: ${data.lostReason}` : null,
          meta: { fromStageId: existing.stageId, toStageId: nextStage.id, status },
        },
      });
    }

    return updated;
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: stageChanged ? "CRM_LEAD_STAGE_CHANGED" : "CRM_LEAD_UPDATED",
      targetType: "CrmLead",
      targetId: lead.id,
      meta: { stage: nextStage.name, status },
      ip: req.ip,
    },
  });

  res.json({ lead });
});

// DELETE /api/crm/leads/:id
crmRouter.delete("/leads/:id", requireWorkspacePermission("workspace.operations.write"), async (req, res) => {
  const b = biz(req);
  const id = param(req, "id");
  const existing = await prisma.crmLead.findFirst({ where: { id, businessId: b.id } });
  if (!existing) throw notFound("Lead");

  await prisma.crmLead.delete({ where: { id: existing.id } });
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "CRM_LEAD_DELETED",
      targetType: "CrmLead",
      targetId: id,
      meta: { name: existing.name },
      ip: req.ip,
    },
  });

  res.json({ ok: true });
});

// POST /api/crm/leads/:id/activities — log a note, call, WhatsApp touchpoint, email, or task
crmRouter.post(
  "/leads/:id/activities",
  requireWorkspacePermission("workspace.operations.write"),
  async (req, res) => {
    const b = biz(req);
    const id = param(req, "id");
    const lead = await prisma.crmLead.findFirst({ where: { id, businessId: b.id } });
    if (!lead) throw notFound("Lead");

    const data = z
      .object({
        type: z.enum(["NOTE", "CALL", "WHATSAPP", "EMAIL", "TASK"]).default("NOTE"),
        title: z.string().trim().min(1).max(160),
        body: z.string().trim().max(1500).optional().nullable(),
      })
      .parse(req.body);

    const activity = await prisma.$transaction(async (tx) => {
      const created = await tx.crmLeadActivity.create({
        data: {
          businessId: b.id,
          leadId: lead.id,
          actorId: req.userId,
          type: data.type,
          title: data.title,
          body: data.body?.trim() || null,
        },
      });
      if (data.type === "CALL" || data.type === "WHATSAPP" || data.type === "EMAIL") {
        await tx.crmLead.update({
          where: { id: lead.id },
          data: { lastContactedAt: new Date() },
        });
      }
      return created;
    });

    res.status(201).json({ activity });
  },
);

// POST /api/crm/pipelines/:pipelineId/stages — add a custom stage to a pipeline
crmRouter.post(
  "/pipelines/:pipelineId/stages",
  requireWorkspacePermission("workspace.operations.write"),
  async (req, res) => {
    const b = biz(req);
    const pipelineId = param(req, "pipelineId");
    const pipeline = await prisma.crmPipeline.findFirst({
      where: { id: pipelineId, businessId: b.id },
      include: { stages: { orderBy: { position: "asc" } } },
    });
    if (!pipeline) throw notFound("Pipeline");

    const data = z
      .object({
        name: z.string().trim().min(1).max(50),
        color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default("#6366F1"),
        winProbability: z.number().int().min(0).max(100).default(50),
      })
      .parse(req.body);

    const slug = slugifyStageName(data.name);
    if (pipeline.stages.some((s) => s.slug === slug)) {
      throw new HttpError(409, `A stage named "${data.name}" already exists`);
    }

    const maxPos = pipeline.stages.reduce((m, s) => Math.max(m, s.position), 0);
    const stage = await prisma.crmPipelineStage.create({
      data: {
        pipelineId: pipeline.id,
        businessId: b.id,
        name: data.name,
        slug,
        position: maxPos + 1,
        color: data.color,
        winProbability: data.winProbability,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "CRM_STAGE_CREATED",
        targetType: "CrmPipelineStage",
        targetId: stage.id,
        meta: { name: stage.name, pipelineId },
        ip: req.ip,
      },
    });

    res.status(201).json({ stage });
});

// GET /api/crm/board — Visual Kanban Deal Pipeline & List View snapshot with filtering & sorting
crmRouter.get("/board", async (req, res) => {
  const b = biz(req);
  const query = z
    .object({
      pipelineId: z.string().optional(),
      q: z.string().optional(),
      stageId: z.string().optional(),
      status: z.enum(CRM_LEAD_STATUSES).optional(),
      temperature: z.enum(CRM_LEAD_TEMPERATURES).optional(),
      source: z.enum(CRM_LEAD_SOURCES).optional(),
      tag: z.string().optional(),
      sortBy: z.enum(CRM_LEAD_SORT_OPTIONS).default("UPDATED_DESC"),
    })
    .parse(req.query);

  const defaultPipeline = await ensureDefaultCrmSetup(b.id);
  const pipeline = query.pipelineId
    ? await prisma.crmPipeline.findFirst({
        where: { id: query.pipelineId, businessId: b.id },
        include: { stages: { orderBy: { position: "asc" } } },
      })
    : defaultPipeline;

  if (!pipeline) throw notFound("Pipeline");

  const rawLeads = await prisma.crmLead.findMany({
    where: { businessId: b.id, pipelineId: pipeline.id },
    include: {
      stage: true,
      customer: { select: { id: true, name: true, phone: true, balance: true } },
      _count: { select: { activities: true } },
    },
    orderBy: { updatedAt: "desc" },
    take: 500,
  });

  const filteredLeads = filterAndSortLeads(rawLeads, {
    q: query.q,
    stageId: query.stageId,
    status: query.status,
    temperature: query.temperature,
    source: query.source,
    tag: query.tag,
    sortBy: query.sortBy,
  });

  const columns = buildKanbanBoard(pipeline.stages, filteredLeads);
  const summary = summarizeCrmPipeline(pipeline.stages, filteredLeads);

  res.json({
    pipeline,
    columns,
    leads: filteredLeads,
    summary,
    sortOptions: CRM_LEAD_SORT_OPTIONS,
  });
});

// POST /api/crm/leads/bulk-move — atomically move up to 50 leads to a target stage
crmRouter.post(
  "/leads/bulk-move",
  requireWorkspacePermission("workspace.operations.write"),
  async (req, res) => {
    const b = biz(req);
    const data = z
      .object({
        leadIds: z.array(z.string().trim().min(1)).min(1).max(50),
        stageId: z.string().trim().min(1),
        lostReason: z.string().trim().max(300).optional().nullable(),
      })
      .parse(req.body);

    const targetStage = await prisma.crmPipelineStage.findFirst({
      where: { id: data.stageId, businessId: b.id },
    });
    if (!targetStage) throw new HttpError(400, "Target stage not found in this workspace");

    const existingLeads = await prisma.crmLead.findMany({
      where: { id: { in: data.leadIds }, businessId: b.id },
      include: { stage: { select: { name: true } } },
    });

    let plan;
    try {
      plan = validateBulkStageMove(
        data.leadIds,
        targetStage,
        existingLeads.map((l) => ({ id: l.id, stageId: l.stageId, pipelineId: l.pipelineId })),
        targetStage.pipelineId,
      );
    } catch (err) {
      throw new HttpError(400, err instanceof Error ? err.message : "Invalid bulk move request");
    }

    const now = new Date();
    const existingById = new Map(existingLeads.map((l) => [l.id, l]));

    if (plan.changedLeadIds.length > 0) {
      await prisma.$transaction(async (tx) => {
        await tx.crmLead.updateMany({
          where: { id: { in: plan.changedLeadIds }, businessId: b.id },
          data: {
            stageId: targetStage.id,
            status: plan.targetStatus,
            ...(plan.targetStatus === "WON" ? { wonAt: now, lostAt: null } : {}),
            ...(plan.targetStatus === "LOST"
              ? { lostAt: now, wonAt: null, ...(data.lostReason ? { lostReason: data.lostReason } : {}) }
              : {}),
            ...(plan.targetStatus === "OPEN" ? { wonAt: null, lostAt: null } : {}),
          },
        });

        await tx.crmLeadActivity.createMany({
          data: plan.changedLeadIds.map((leadId) => {
            const prev = existingById.get(leadId);
            return {
              businessId: b.id,
              leadId,
              actorId: req.userId,
              type: "STAGE_CHANGE",
              title: `Bulk moved from "${prev?.stage.name ?? "Previous"}" to "${targetStage.name}"`,
              body: data.lostReason ? `Reason: ${data.lostReason}` : null,
              meta: { toStageId: targetStage.id, status: plan.targetStatus, bulk: true },
            };
          }),
        });
      });

      await prisma.auditLog.create({
        data: {
          actorId: req.userId,
          businessId: b.id,
          action: "CRM_LEADS_BULK_MOVED",
          targetType: "CrmLead",
          meta: {
            count: plan.changedLeadIds.length,
            stageId: targetStage.id,
            stageName: targetStage.name,
            status: plan.targetStatus,
          },
          ip: req.ip,
        },
      });
    }

    res.json({
      movedCount: plan.changedLeadIds.length,
      skippedCount: plan.skippedAlreadyInTarget,
      targetStageId: targetStage.id,
      targetStatus: plan.targetStatus,
    });
  },
);

// PUT /api/crm/pipelines/:pipelineId/stages/reorder — reorder pipeline columns atomically
crmRouter.put(
  "/pipelines/:pipelineId/stages/reorder",
  requireWorkspacePermission("workspace.operations.write"),
  async (req, res) => {
    const b = biz(req);
    const pipelineId = param(req, "pipelineId");
    const pipeline = await prisma.crmPipeline.findFirst({
      where: { id: pipelineId, businessId: b.id },
      include: { stages: { orderBy: { position: "asc" } } },
    });
    if (!pipeline) throw notFound("Pipeline");

    const data = z.object({ orderedStageIds: z.array(z.string().trim().min(1)).min(1) }).parse(req.body);

    let plan;
    try {
      plan = buildStageReorderPlan(pipeline.stages, data.orderedStageIds);
    } catch (err) {
      throw new HttpError(400, err instanceof Error ? err.message : "Invalid stage order");
    }

    await prisma.$transaction(
      plan.map((item) =>
        prisma.crmPipelineStage.update({
          where: { id: item.id },
          data: { position: item.position },
        }),
      ),
    );

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "CRM_STAGES_REORDERED",
        targetType: "CrmPipeline",
        targetId: pipeline.id,
        meta: { orderedStageIds: data.orderedStageIds },
        ip: req.ip,
      },
    });

    const stages = await prisma.crmPipelineStage.findMany({
      where: { pipelineId: pipeline.id, businessId: b.id },
      orderBy: { position: "asc" },
    });
    res.json({ stages });
  },
);

// PATCH /api/crm/pipelines/:pipelineId/stages/:stageId — update stage name, color, or winProbability
crmRouter.patch(
  "/pipelines/:pipelineId/stages/:stageId",
  requireWorkspacePermission("workspace.operations.write"),
  async (req, res) => {
    const b = biz(req);
    const pipelineId = param(req, "pipelineId");
    const stageId = param(req, "stageId");
    const existing = await prisma.crmPipelineStage.findFirst({
      where: { id: stageId, pipelineId, businessId: b.id },
    });
    if (!existing) throw notFound("Pipeline Stage");

    const data = z
      .object({
        name: z.string().trim().min(1).max(50).optional(),
        color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
        winProbability: z.number().int().min(0).max(100).optional(),
      })
      .parse(req.body);

    const stage = await prisma.crmPipelineStage.update({
      where: { id: existing.id },
      data: {
        ...(data.name !== undefined ? { name: data.name, slug: slugifyStageName(data.name) } : {}),
        ...(data.color !== undefined ? { color: data.color } : {}),
        ...(data.winProbability !== undefined ? { winProbability: data.winProbability } : {}),
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "CRM_STAGE_UPDATED",
        targetType: "CrmPipelineStage",
        targetId: stage.id,
        meta: { name: stage.name, winProbability: stage.winProbability },
        ip: req.ip,
      },
    });

    res.json({ stage });
  },
);

// GET /api/crm/tags & POST /api/crm/tags & DELETE /api/crm/tags/:tagId
crmRouter.get("/tags", async (req, res) => {
  const b = biz(req);
  await ensureDefaultCrmSetup(b.id);
  const tags = await prisma.crmTag.findMany({ where: { businessId: b.id }, orderBy: { name: "asc" } });
  res.json({ tags });
});

crmRouter.post("/tags", requireWorkspacePermission("workspace.operations.write"), async (req, res) => {
  const b = biz(req);
  const data = z
    .object({
      name: z.string().trim().min(1).max(32),
      color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default("#7657F6"),
      description: z.string().trim().max(120).optional().nullable(),
    })
    .parse(req.body);

  const normalized = normalizeCrmTags([data.name])[0];
  if (!normalized) throw new HttpError(400, "Invalid tag name");

  const tag = await prisma.crmTag.upsert({
    where: { businessId_name: { businessId: b.id, name: normalized } },
    create: {
      businessId: b.id,
      name: normalized,
      color: data.color,
      description: data.description?.trim() || null,
    },
    update: {
      color: data.color,
      description: data.description?.trim() || null,
    },
  });

  res.status(201).json({ tag });
});

crmRouter.delete("/tags/:tagId", requireWorkspacePermission("workspace.operations.write"), async (req, res) => {
  const b = biz(req);
  const tagId = param(req, "tagId");
  const existing = await prisma.crmTag.findFirst({ where: { id: tagId, businessId: b.id } });
  if (!existing) throw notFound("CRM Tag");
  await prisma.crmTag.delete({ where: { id: existing.id } });
  res.json({ ok: true });
});

async function loadContact360Data(businessId: string, id: string) {
  let customer = await prisma.customer.findFirst({ where: { id, businessId } });
  let seedLead = !customer ? await prisma.crmLead.findFirst({ where: { id, businessId } }) : null;
  if (!customer && !seedLead) return null;

  if (!customer && seedLead?.customerId) {
    customer = await prisma.customer.findFirst({ where: { id: seedLead.customerId, businessId } });
  }
  const phone = customer?.phone ?? seedLead?.phone ?? null;
  if (!customer && phone) {
    customer = await prisma.customer.findFirst({ where: { businessId, phone } });
  }

  const leads = await prisma.crmLead.findMany({
    where: {
      businessId,
      OR: [
        ...(customer ? [{ customerId: customer.id }] : []),
        ...(phone ? [{ phone }] : []),
        ...(seedLead ? [{ id: seedLead.id }] : []),
      ],
    },
    include: { stage: true },
    orderBy: { updatedAt: "desc" },
    take: 50,
  });

  const leadIds = leads.map((l) => l.id);

  const [invoices, orders, ledgerEntries, messages, leadActivities] = await Promise.all([
    customer || phone
      ? prisma.invoice.findMany({
          where: {
            businessId,
            OR: [
              ...(customer ? [{ customerId: customer.id }] : []),
              ...(phone ? [{ customerPhone: phone }] : []),
            ],
          },
          orderBy: { date: "desc" },
          take: 50,
        })
      : Promise.resolve([]),
    phone
      ? prisma.order.findMany({
          where: { businessId, customerPhone: phone },
          orderBy: { createdAt: "desc" },
          take: 50,
        })
      : Promise.resolve([]),
    customer
      ? prisma.ledgerEntry.findMany({
          where: { businessId, customerId: customer.id },
          orderBy: { date: "desc" },
          take: 50,
        })
      : Promise.resolve([]),
    customer || phone
      ? prisma.messageLog.findMany({
          where: {
            businessId,
            OR: [
              ...(customer ? [{ customerId: customer.id }] : []),
              ...(phone ? [{ to: phone }] : []),
            ],
          },
          orderBy: { createdAt: "desc" },
          take: 50,
        })
      : Promise.resolve([]),
    leadIds.length > 0
      ? prisma.crmLeadActivity.findMany({
          where: { businessId, leadId: { in: leadIds } },
          orderBy: { createdAt: "desc" },
          take: 80,
        })
      : Promise.resolve([]),
  ]);

  const profile = buildContact360Profile({
    customer: customer
      ? {
          id: customer.id,
          name: customer.name,
          phone: customer.phone,
          address: customer.address,
          gstin: customer.gstin,
          balance: customer.balance,
          tags: customer.tags,
          createdAt: customer.createdAt,
        }
      : null,
    leads: leads.map((l) => ({
      id: l.id,
      name: l.name,
      phone: l.phone,
      email: l.email,
      company: l.company,
      source: l.source,
      status: l.status,
      temperature: l.temperature,
      estimatedValuePaise: l.estimatedValuePaise,
      score: l.score,
      tags: l.tags,
      stageName: l.stage.name,
      stageColor: l.stage.color,
      createdAt: l.createdAt,
      updatedAt: l.updatedAt,
    })),
    invoices: invoices.map((i) => ({
      id: i.id,
      number: i.number,
      total: i.total,
      paidAmount: i.paidAmount,
      status: i.status,
      date: i.date,
    })),
    orders: orders.map((o) => ({
      id: o.id,
      orderNumber: `#${o.number}`,
      total: o.total,
      status: o.status,
      createdAt: o.createdAt,
    })),
    ledgerEntries: ledgerEntries.map((e) => ({
      id: e.id,
      type: e.type,
      amount: e.amount,
      note: e.note,
      date: e.date,
    })),
    messages: messages.map((m) => ({
      id: m.id,
      channel: m.channel,
      kind: m.kind,
      body: m.body,
      status: m.status,
      createdAt: m.createdAt,
    })),
    leadActivities: leadActivities.map((a) => ({
      id: a.id,
      leadId: a.leadId,
      type: a.type,
      title: a.title,
      body: a.body,
      createdAt: a.createdAt,
    })),
  });

  return { profile, customer, leads, invoices, orders, ledgerEntries, messages };
}

// GET /api/crm/contacts/:id/360 — Unified Contact 360 Profile (accepts Customer ID or Lead ID)
crmRouter.get("/contacts/:id/360", async (req, res) => {
  const b = biz(req);
  const id = param(req, "id");
  const result = await loadContact360Data(b.id, id);
  if (!result) throw notFound("Contact");
  res.json(result);
});

// GET /api/crm/contacts/:id/360/export — OWASP formula-safe CSV of Contact 360 timeline
crmRouter.get("/contacts/:id/360/export", async (req, res) => {
  const b = biz(req);
  const id = param(req, "id");
  const result = await loadContact360Data(b.id, id);
  if (!result) throw notFound("Contact");

  const csv = formatContact360TimelineCsv(result.profile.displayName, result.profile.timeline);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "CRM_CONTACT360_EXPORTED",
      targetType: "Contact360",
      targetId: id,
      meta: { displayName: result.profile.displayName, events: result.profile.timeline.length },
      ip: req.ip,
    },
  });

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-contact-360-timeline.csv"');
  res.send(csv);
});

// POST /api/crm/leads/:id/link-customer — Link or create a Customer master record from a CRM Lead
crmRouter.post(
  "/leads/:id/link-customer",
  requireWorkspacePermission("workspace.operations.write"),
  async (req, res) => {
    const b = biz(req);
    const id = param(req, "id");
    const lead = await prisma.crmLead.findFirst({ where: { id, businessId: b.id } });
    if (!lead) throw notFound("Lead");

    let customer = lead.customerId
      ? await prisma.customer.findFirst({ where: { id: lead.customerId, businessId: b.id } })
      : null;

    if (!customer && lead.phone) {
      customer = await prisma.customer.findFirst({ where: { businessId: b.id, phone: lead.phone } });
    }

    let createdNew = false;
    if (!customer) {
      customer = await prisma.customer.create({
        data: {
          businessId: b.id,
          name: lead.name,
          phone: lead.phone,
          tags: lead.tags,
          notes: lead.notes,
          publicId: crypto.randomBytes(6).toString("hex"),
        },
      });
      createdNew = true;
    }

    const updatedLead = await prisma.$transaction(async (tx) => {
      const l = await tx.crmLead.update({
        where: { id: lead.id },
        data: { customerId: customer!.id },
        include: {
          stage: true,
          customer: { select: { id: true, name: true, phone: true, balance: true } },
          _count: { select: { activities: true } },
        },
      });
      await tx.crmLeadActivity.create({
        data: {
          businessId: b.id,
          leadId: lead.id,
          actorId: req.userId,
          type: "SYSTEM",
          title: createdNew ? `Created & linked Customer "${customer!.name}"` : `Linked to Customer "${customer!.name}"`,
        },
      });
      return l;
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "CRM_LEAD_LINKED_CUSTOMER",
        targetType: "CrmLead",
        targetId: lead.id,
        meta: { customerId: customer.id, createdNew },
        ip: req.ip,
      },
    });

    res.json({ customer, lead: updatedLead, createdNew });
  },
);

// ---------------------------------------------------------------- Phase 104: Multi-Channel Lead Capture

// GET /api/crm/capture — Lead capture config, embed snippets & per-channel performance metrics
crmRouter.get("/capture", async (req, res) => {
  const b = biz(req);
  const [captureConfig, pipeline, leads] = await Promise.all([
    getOrCreateCaptureConfig(b.id),
    ensureDefaultCrmSetup(b.id),
    prisma.crmLead.findMany({
      where: { businessId: b.id },
      select: {
        id: true,
        name: true,
        phone: true,
        source: true,
        status: true,
        estimatedValuePaise: true,
        tags: true,
        createdAt: true,
        stage: { select: { name: true, color: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 500,
    }),
  ]);

  const summary = summarizeCaptureMetrics(leads, captureConfig);
  const apiBaseUrl = `${req.protocol}://${req.get("host")}`;
  const snippets = buildCaptureEmbedSnippets({
    storeSlug: b.storeSlug,
    businessName: b.name,
    apiBaseUrl,
    webUrl: config.webUrl,
    webhookSecret: captureConfig.webhookSecret,
  });

  res.json({
    config: captureConfig,
    stages: pipeline.stages,
    summary,
    snippets,
    recentCaptured: leads.slice(0, 12),
  });
});

// PUT /api/crm/capture/config — Update channel toggles, automation rules & optional secret rotation
crmRouter.put(
  "/capture/config",
  requireWorkspacePermission("workspace.operations.write"),
  async (req, res) => {
    const b = biz(req);
    const current = await getOrCreateCaptureConfig(b.id);
    const data = z
      .object({
        enabled: z.boolean().optional(),
        autoCreateCustomer: z.boolean().optional(),
        notifyOwner: z.boolean().optional(),
        dedupeOpenLeads: z.boolean().optional(),
        defaultStageSlug: z.string().trim().min(1).max(60).optional(),
        rotateSecret: z.boolean().optional(),
        channels: z
          .record(
            z.enum(CRM_CAPTURE_CHANNELS),
            z.object({
              enabled: z.boolean(),
              defaultTags: z.array(z.string()).max(10).optional(),
            }),
          )
          .optional(),
      })
      .parse(req.body ?? {});

    const nextConfig = normalizeCaptureConfig({
      ...current,
      ...(data.enabled !== undefined ? { enabled: data.enabled } : {}),
      ...(data.autoCreateCustomer !== undefined ? { autoCreateCustomer: data.autoCreateCustomer } : {}),
      ...(data.notifyOwner !== undefined ? { notifyOwner: data.notifyOwner } : {}),
      ...(data.dedupeOpenLeads !== undefined ? { dedupeOpenLeads: data.dedupeOpenLeads } : {}),
      ...(data.defaultStageSlug !== undefined ? { defaultStageSlug: data.defaultStageSlug } : {}),
      webhookSecret: data.rotateSecret ? generateCaptureWebhookSecret() : current.webhookSecret,
      channels: data.channels
        ? {
            ...current.channels,
            ...Object.fromEntries(
              Object.entries(data.channels).map(([k, v]) => [
                k,
                {
                  enabled: v.enabled,
                  defaultTags: v.defaultTags
                    ? normalizeCrmTags(v.defaultTags)
                    : current.channels[k as keyof typeof current.channels].defaultTags,
                },
              ]),
            ),
          }
        : current.channels,
    });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: CRM_CAPTURE_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: CRM_CAPTURE_RULE_TYPE,
        enabled: nextConfig.enabled,
        config: nextConfig as unknown as object,
      },
      update: {
        enabled: nextConfig.enabled,
        config: nextConfig as unknown as object,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "CRM_CAPTURE_CONFIG_UPDATED",
        targetType: "AutomationRule",
        meta: { enabled: nextConfig.enabled, rotatedSecret: Boolean(data.rotateSecret) },
        ip: req.ip,
      },
    });

    res.json({ config: nextConfig });
  },
);

// POST /api/crm/capture/test — Simulate or manually ingest a multi-channel lead into CRM
crmRouter.post(
  "/capture/test",
  requireWorkspacePermission("workspace.operations.write"),
  async (req, res) => {
    const b = biz(req);
    const data = z
      .object({
        channel: z.enum(CRM_CAPTURE_CHANNELS),
        name: z.string().trim().min(1).max(100),
        phone: z.string().trim().max(30).optional().nullable(),
        email: z.string().trim().email().max(120).optional().nullable().or(z.literal("")),
        company: z.string().trim().max(100).optional().nullable(),
        productInterest: z.string().trim().max(160).optional().nullable(),
        notes: z.string().trim().max(500).optional().nullable(),
        estimatedValuePaise: z.number().int().min(0).max(1_000_000_000).optional(),
        utmCampaign: z.string().trim().max(60).optional().nullable(),
      })
      .parse(req.body ?? {});

    try {
      const result = await captureLeadIntoCrm(b.id, data, {
        actorId: req.userId,
        ip: req.ip,
        bypassDisabled: true,
      });
      res.status(201).json(result);
    } catch (err) {
      throw new HttpError(400, err instanceof Error ? err.message : "Invalid lead payload");
    }
  },
);

// GET /api/crm/capture/export — OWASP formula-safe CSV of multi-channel capture metrics
crmRouter.get("/capture/export", async (req, res) => {
  const b = biz(req);
  const [captureConfig, leads] = await Promise.all([
    getOrCreateCaptureConfig(b.id),
    prisma.crmLead.findMany({
      where: { businessId: b.id },
      select: { id: true, source: true, status: true, estimatedValuePaise: true, tags: true, createdAt: true },
      take: 500,
    }),
  ]);
  const summary = summarizeCaptureMetrics(leads, captureConfig);
  const csv = formatCaptureAnalyticsCsv(summary);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-crm-capture-channels.csv"');
  res.send(csv);
});

// ---------------------------------------------------------------- Phase 105: AI Lead Scoring & Next-Best-Action

async function getOrCreateScoringConfig(businessId: string) {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: CRM_SCORING_RULE_TYPE } },
  });
  if (rule) {
    return normalizeScoringConfig({ ...(rule.config as object), enabled: rule.enabled });
  }
  return getDefaultScoringConfig();
}

async function evaluateWorkspaceLeads(businessId: string, businessName: string) {
  const [scoringConfig, leads] = await Promise.all([
    getOrCreateScoringConfig(businessId),
    prisma.crmLead.findMany({
      where: { businessId },
      include: {
        stage: { select: { name: true, winProbability: true } },
        customer: { select: { id: true, balance: true } },
        _count: { select: { activities: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: 300,
    }),
  ]);

  const priorityRank: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
  const evaluated = leads
    .map((l) =>
      evaluateLeadScoreAndNba(
        {
          id: l.id,
          name: l.name,
          phone: l.phone,
          email: l.email,
          company: l.company,
          source: l.source,
          status: l.status,
          estimatedValuePaise: l.estimatedValuePaise,
          score: l.score,
          temperature: l.temperature,
          tags: l.tags,
          notes: l.notes,
          stageName: l.stage.name,
          winProbability: l.stage.winProbability,
          customerId: l.customerId,
          customerBalancePaise: l.customer?.balance ?? 0,
          activityCount: l._count.activities,
          nextFollowUpAt: l.nextFollowUpAt,
          lastContactedAt: l.lastContactedAt,
          createdAt: l.createdAt,
          updatedAt: l.updatedAt,
        },
        scoringConfig,
        businessName,
      ),
    )
    .sort((a, b) => {
      const pd = (priorityRank[a.nextBestAction.priority] ?? 9) - (priorityRank[b.nextBestAction.priority] ?? 9);
      if (pd !== 0) return pd;
      return b.score - a.score;
    });

  return { scoringConfig, evaluated, summary: summarizeLeadScoringPortfolio(evaluated) };
}

// GET /api/crm/scoring — AI Lead Scoring & prioritized Next-Best-Action queue
crmRouter.get("/scoring", async (req, res) => {
  const b = biz(req);
  const { scoringConfig, evaluated, summary } = await evaluateWorkspaceLeads(b.id, b.name);
  res.json({
    config: scoringConfig,
    summary,
    leads: evaluated,
  });
});

// PUT /api/crm/scoring/config — Update scoring thresholds, weights & script language
crmRouter.put(
  "/scoring/config",
  requireWorkspacePermission("workspace.operations.write"),
  async (req, res) => {
    const b = biz(req);
    const current = await getOrCreateScoringConfig(b.id);
    const body = z
      .object({
        enabled: z.boolean().optional(),
        hotThreshold: z.number().int().min(45).max(95).optional(),
        warmThreshold: z.number().int().min(15).max(75).optional(),
        highValuePaise: z.number().int().min(100_000).max(100_000_000).optional(),
        staleDaysThreshold: z.number().int().min(1).max(30).optional(),
        defaultLanguage: z.enum(CRM_NBA_LANGUAGES).optional(),
        weights: z
          .object({
            profile: z.number().int().min(5).max(40).optional(),
            dealValue: z.number().int().min(5).max(45).optional(),
            sourceIntent: z.number().int().min(5).max(35).optional(),
            engagement: z.number().int().min(5).max(40).optional(),
            recency: z.number().int().min(5).max(35).optional(),
            customerHistory: z.number().int().min(0).max(30).optional(),
          })
          .optional(),
      })
      .parse(req.body ?? {});

    const nextConfig = normalizeScoringConfig({
      ...current,
      ...body,
      weights: { ...current.weights, ...(body.weights ?? {}) },
    });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: CRM_SCORING_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: CRM_SCORING_RULE_TYPE,
        enabled: nextConfig.enabled,
        config: nextConfig as unknown as object,
      },
      update: {
        enabled: nextConfig.enabled,
        config: nextConfig as unknown as object,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "CRM_SCORING_CONFIG_UPDATED",
        targetType: "AutomationRule",
        meta: {
          hotThreshold: nextConfig.hotThreshold,
          warmThreshold: nextConfig.warmThreshold,
          defaultLanguage: nextConfig.defaultLanguage,
        },
        ip: req.ip,
      },
    });

    res.json({ config: nextConfig });
  },
);

// POST /api/crm/scoring/rescore — Persist updated AI scores & temperatures onto open CRM leads
crmRouter.post(
  "/scoring/rescore",
  requireWorkspacePermission("workspace.operations.write"),
  async (req, res) => {
    const b = biz(req);
    const { evaluated } = await evaluateWorkspaceLeads(b.id, b.name);
    const toUpdate = evaluated.filter(
      (e) => e.status === "OPEN" && (e.scoreDelta !== 0 || e.previousTemperature !== e.temperature),
    );

    if (toUpdate.length > 0) {
      await prisma.$transaction(
        toUpdate.map((e) =>
          prisma.crmLead.update({
            where: { id: e.leadId },
            data: { score: e.score, temperature: e.temperature },
          }),
        ),
      );
    }

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "CRM_LEADS_RESCORED",
        targetType: "CrmLead",
        meta: { updatedCount: toUpdate.length, evaluatedCount: evaluated.length },
        ip: req.ip,
      },
    });

    res.json({ updatedCount: toUpdate.length, totalEvaluated: evaluated.length });
  },
);

// GET /api/crm/scoring/export — OWASP formula-safe CSV of AI scores & Next-Best-Actions
crmRouter.get("/scoring/export", async (req, res) => {
  const b = biz(req);
  const { evaluated } = await evaluateWorkspaceLeads(b.id, b.name);
  const csv = formatLeadScoringCsv(evaluated);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-crm-ai-lead-scoring.csv"');
  res.send(csv);
});

// ---------------------------------------------------------------- Phase 106: Smart Audience Segmentation

async function loadWorkspaceSegmentsAndContacts(businessId: string) {
  const [rule, leads, customers] = await Promise.all([
    prisma.automationRule.findUnique({
      where: { businessId_type: { businessId, type: CRM_SEGMENTS_RULE_TYPE } },
    }),
    prisma.crmLead.findMany({
      where: { businessId },
      select: {
        id: true,
        customerId: true,
        name: true,
        phone: true,
        email: true,
        company: true,
        source: true,
        status: true,
        temperature: true,
        score: true,
        estimatedValuePaise: true,
        tags: true,
        lastContactedAt: true,
        updatedAt: true,
      },
      take: 1000,
    }),
    prisma.customer.findMany({
      where: { businessId },
      select: { id: true, name: true, phone: true, balance: true, tags: true, updatedAt: true },
      take: 1000,
    }),
  ]);

  const customSegments = normalizeCustomSegments(rule?.config);
  const allSegments = [...BUILT_IN_SEGMENTS, ...customSegments];
  const contacts = unifyAudienceContacts(leads, customers);
  return { customSegments, allSegments, contacts };
}

const segmentConditionsSchema = z.object({
  recordTypes: z.array(z.enum(["LEAD", "CUSTOMER"])).optional(),
  temperatures: z.array(z.enum(["HOT", "WARM", "COLD"])).optional(),
  sources: z.array(z.string()).optional(),
  statuses: z.array(z.enum(["OPEN", "WON", "LOST"])).optional(),
  tags: z.array(z.string()).optional(),
  minValuePaise: z.number().int().min(0).optional().nullable(),
  maxValuePaise: z.number().int().min(0).optional().nullable(),
  minScore: z.number().int().min(0).max(100).optional().nullable(),
  hasPhone: z.boolean().optional().nullable(),
  hasEmail: z.boolean().optional().nullable(),
  hasDueBalance: z.boolean().optional().nullable(),
  inactiveDaysMin: z.number().int().min(1).max(365).optional().nullable(),
});

// GET /api/crm/segments — List built-in & custom smart segments with live evaluated counts
crmRouter.get("/segments", async (req, res) => {
  const b = biz(req);
  const { allSegments, contacts } = await loadWorkspaceSegmentsAndContacts(b.id);
  const segments = allSegments.map((seg) => evaluateSegment(seg, contacts));
  res.json({
    totalUniqueContacts: contacts.length,
    segments,
  });
});

// POST /api/crm/segments — Create a custom smart audience segment
crmRouter.post("/segments", requireWorkspacePermission("workspace.operations.write"), async (req, res) => {
  const b = biz(req);
  const data = z
    .object({
      name: z.string().trim().min(1).max(60),
      description: z.string().trim().max(180).default(""),
      color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default("#7657F6"),
      matchMode: z.enum(["ALL", "ANY"]).default("ALL"),
      conditions: segmentConditionsSchema,
    })
    .parse(req.body ?? {});

  const { customSegments, contacts } = await loadWorkspaceSegmentsAndContacts(b.id);
  if (customSegments.length >= 25) {
    throw new HttpError(400, "Maximum 25 custom segments allowed per workspace");
  }

  const created: CrmSmartSegment = {
    id: `seg_${crypto.randomBytes(6).toString("hex")}`,
    name: data.name,
    description: data.description,
    color: data.color,
    matchMode: data.matchMode,
    conditions: data.conditions as SegmentRuleConditions,
    isBuiltIn: false,
    createdAt: new Date().toISOString(),
  };

  const nextCustom = [...customSegments, created];
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId: b.id, type: CRM_SEGMENTS_RULE_TYPE } },
    create: {
      businessId: b.id,
      type: CRM_SEGMENTS_RULE_TYPE,
      enabled: true,
      config: { customSegments: nextCustom } as unknown as object,
    },
    update: {
      enabled: true,
      config: { customSegments: nextCustom } as unknown as object,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "CRM_SEGMENT_CREATED",
      targetType: "AutomationRule",
      targetId: created.id,
      meta: { name: created.name, matchMode: created.matchMode },
      ip: req.ip,
    },
  });

  res.status(201).json({ segment: evaluateSegment(created, contacts) });
});

// DELETE /api/crm/segments/:segmentId — Delete a custom smart segment
crmRouter.delete("/segments/:segmentId", requireWorkspacePermission("workspace.operations.write"), async (req, res) => {
  const b = biz(req);
  const segmentId = param(req, "segmentId");
  const { customSegments } = await loadWorkspaceSegmentsAndContacts(b.id);
  const target = customSegments.find((s) => s.id === segmentId);
  if (!target) throw notFound("Custom segment");

  const nextCustom = customSegments.filter((s) => s.id !== segmentId);
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId: b.id, type: CRM_SEGMENTS_RULE_TYPE } },
    create: {
      businessId: b.id,
      type: CRM_SEGMENTS_RULE_TYPE,
      enabled: true,
      config: { customSegments: nextCustom } as unknown as object,
    },
    update: {
      config: { customSegments: nextCustom } as unknown as object,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "CRM_SEGMENT_DELETED",
      targetType: "AutomationRule",
      targetId: segmentId,
      meta: { name: target.name },
      ip: req.ip,
    },
  });

  res.json({ ok: true });
});

// GET /api/crm/segments/:segmentId/export — OWASP formula-safe CSV of matching audience contacts
crmRouter.get("/segments/:segmentId/export", async (req, res) => {
  const b = biz(req);
  const segmentId = param(req, "segmentId");
  const { allSegments, contacts } = await loadWorkspaceSegmentsAndContacts(b.id);
  const segment = allSegments.find((s) => s.id === segmentId);
  if (!segment) throw notFound("Segment");

  const members = contacts.filter((ct) => evaluateSegmentMatch(ct, segment.matchMode, segment.conditions));
  const csv = formatSegmentMembersCsv(segment.name, members);

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-crm-segment.csv"');
  res.send(csv);
});
