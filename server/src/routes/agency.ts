import type { Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import {
  AGENCY_ACCOUNT_RULE_TYPE,
  AGENCY_MODES,
  CLIENT_ACCOUNT_STATUSES,
  CLIENT_ACCOUNT_TIERS,
  buildAgencyPortfolioSnapshot,
  evaluateClientEnrollmentGuard,
  formatAgencyClientsCsv,
  generateClientCode,
  normalizeAgencyState,
  type AccessibleWorkspaceInput,
  type AgencyClientBinding,
  type AgencyState,
} from "../lib/agencyArchitecture.js";
import { biz } from "../lib/auth.js";
import { HttpError } from "../lib/http.js";
import { slugify } from "../lib/ids.js";
import { requireWorkspacePermission } from "../lib/rbac.js";

export const agencyRouter = Router();

async function loadAgencyState(businessId: string, fallback: { businessName: string; email?: string | null; phone?: string | null }): Promise<AgencyState> {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: AGENCY_ACCOUNT_RULE_TYPE } },
  });
  return normalizeAgencyState(rule?.config, fallback);
}

async function saveAgencyState(businessId: string, state: AgencyState) {
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId, type: AGENCY_ACCOUNT_RULE_TYPE } },
    update: { enabled: state.enabled, config: state as unknown as Prisma.InputJsonValue, lastRunAt: new Date() },
    create: {
      businessId,
      type: AGENCY_ACCOUNT_RULE_TYPE,
      enabled: state.enabled,
      config: state as unknown as Prisma.InputJsonValue,
      lastRunAt: new Date(),
    },
  });
}

async function loadAccessibleWorkspacesForUser(userId: string): Promise<AccessibleWorkspaceInput[]> {
  const [owned, memberships] = await Promise.all([
    prisma.business.findMany({
      where: { ownerId: userId, archivedAt: null },
      include: { subscription: { include: { plan: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.workspaceMember.findMany({
      where: { userId, business: { archivedAt: null } },
      include: {
        business: {
          include: { subscription: { include: { plan: true } } },
        },
      },
      orderBy: { joinedAt: "asc" },
    }),
  ]);

  const map = new Map<string, AccessibleWorkspaceInput>();
  for (const b of owned) {
    map.set(b.id, {
      id: b.id,
      name: b.name,
      category: b.category,
      city: b.city,
      phone: b.phone,
      storeSlug: b.storeSlug,
      branchCode: b.branchCode,
      branchLabel: b.branchLabel,
      aiCredits: b.aiCredits,
      gbpConnected: Boolean(b.gbpLocation && b.gbpRefreshToken),
      planCode: b.subscription?.plan?.code ?? "FREE",
      role: "OWNER",
      isOwner: true,
      createdAt: b.createdAt,
    });
  }
  for (const m of memberships) {
    if (map.has(m.businessId)) continue;
    const b = m.business;
    map.set(b.id, {
      id: b.id,
      name: b.name,
      category: b.category,
      city: b.city,
      phone: b.phone,
      storeSlug: b.storeSlug,
      branchCode: b.branchCode,
      branchLabel: b.branchLabel,
      aiCredits: b.aiCredits,
      gbpConnected: Boolean(b.gbpLocation && b.gbpRefreshToken),
      planCode: b.subscription?.plan?.code ?? "FREE",
      role: m.role,
      isOwner: b.ownerId === userId,
      createdAt: b.createdAt,
    });
  }
  return Array.from(map.values());
}

agencyRouter.get("/overview", async (req, res) => {
  const b = biz(req);
  const [state, accessibleBusinesses] = await Promise.all([
    loadAgencyState(b.id, { businessName: b.name, email: b.email, phone: b.phone }),
    loadAccessibleWorkspacesForUser(req.userId!),
  ]);
  const snapshot = buildAgencyPortfolioSnapshot({
    state,
    accessibleBusinesses,
    activeBusinessId: b.id,
  });
  res.json({ ok: true, state, snapshot });
});

agencyRouter.put("/profile", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      enabled: z.boolean().optional(),
      agencyName: z.string().trim().min(2).max(120).optional(),
      mode: z.enum(AGENCY_MODES).optional(),
      tagline: z.string().trim().max(160).optional(),
      supportEmail: z.string().trim().max(120).optional(),
      supportPhone: z.string().trim().max(32).optional(),
      maxClients: z.number().int().min(1).max(500).optional(),
      autoEnrollOwnedBusinesses: z.boolean().optional(),
      groups: z.array(z.string().trim().min(1).max(48)).min(1).max(20).optional(),
    })
    .parse(req.body ?? {});

  const prev = await loadAgencyState(b.id, { businessName: b.name, email: b.email, phone: b.phone });
  const nowIso = new Date().toISOString();
  const next: AgencyState = normalizeAgencyState(
    {
      ...prev,
      enabled: body.enabled ?? prev.enabled,
      groups: body.groups ?? prev.groups,
      profile: {
        ...prev.profile,
        ...(body.agencyName !== undefined ? { agencyName: body.agencyName } : {}),
        ...(body.mode !== undefined ? { mode: body.mode } : {}),
        ...(body.tagline !== undefined ? { tagline: body.tagline } : {}),
        ...(body.supportEmail !== undefined ? { supportEmail: body.supportEmail } : {}),
        ...(body.supportPhone !== undefined ? { supportPhone: body.supportPhone } : {}),
        ...(body.maxClients !== undefined ? { maxClients: body.maxClients } : {}),
        ...(body.autoEnrollOwnedBusinesses !== undefined
          ? { autoEnrollOwnedBusinesses: body.autoEnrollOwnedBusinesses }
          : {}),
        updatedAt: nowIso,
      },
      events: [
        {
          id: `ag_evt_${Date.now()}`,
          timestamp: nowIso,
          action: "AGENCY_PROFILE_UPDATED",
          detail: `Updated agency profile (${body.agencyName ?? prev.profile.agencyName}, mode=${body.mode ?? prev.profile.mode})`,
          businessId: b.id,
        },
        ...prev.events,
      ].slice(0, 50),
    },
    { businessName: b.name, email: b.email, phone: b.phone },
  );

  await saveAgencyState(b.id, next);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "AGENCY_PROFILE_UPDATED",
      targetType: "Business",
      targetId: b.id,
      meta: next.profile as unknown as Prisma.InputJsonValue,
    },
  });

  const accessibleBusinesses = await loadAccessibleWorkspacesForUser(req.userId!);
  const snapshot = buildAgencyPortfolioSnapshot({ state: next, accessibleBusinesses, activeBusinessId: b.id });
  res.json({ ok: true, state: next, snapshot });
});

agencyRouter.post("/clients", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      businessId: z.string().min(4),
      groupName: z.string().trim().min(1).max(48).optional(),
      tier: z.enum(CLIENT_ACCOUNT_TIERS).default("STANDARD"),
      status: z.enum(CLIENT_ACCOUNT_STATUSES).default("ACTIVE"),
      monthlyRetainerPaise: z.number().int().min(0).max(100_000_000).default(0),
      accountManagerName: z.string().trim().max(80).default(""),
      notes: z.string().trim().max(240).default(""),
    })
    .parse(req.body ?? {});

  const [prev, accessibleBusinesses] = await Promise.all([
    loadAgencyState(b.id, { businessName: b.name, email: b.email, phone: b.phone }),
    loadAccessibleWorkspacesForUser(req.userId!),
  ]);

  const accessibleIds = new Set(accessibleBusinesses.map((w) => w.id));
  const guard = evaluateClientEnrollmentGuard({
    state: prev,
    businessId: body.businessId,
    accessibleBusinessIds: accessibleIds,
  });
  if (!guard.allowed) {
    throw new HttpError(guard.code === "TENANT_FORBIDDEN" ? 403 : 400, guard.reason);
  }

  const targetBiz = accessibleBusinesses.find((w) => w.id === body.businessId)!;
  const nowIso = new Date().toISOString();
  const existing = prev.bindings.find((x) => x.businessId === body.businessId);
  const binding: AgencyClientBinding = {
    businessId: body.businessId,
    clientCode: existing?.clientCode ?? generateClientCode(targetBiz.name, targetBiz.id, prev.profile.mode),
    groupName: body.groupName ?? existing?.groupName ?? prev.groups[0] ?? "Headquarters",
    tier: body.tier,
    status: body.status,
    monthlyRetainerPaise: body.monthlyRetainerPaise,
    accountManagerName: body.accountManagerName,
    notes: body.notes,
    enrolledAt: existing?.enrolledAt ?? nowIso,
  };

  const nextGroups = Array.from(new Set([...prev.groups, binding.groupName])).slice(0, 20);
  const nextBindings = [...prev.bindings.filter((x) => x.businessId !== body.businessId), binding];
  const next: AgencyState = {
    ...prev,
    groups: nextGroups,
    bindings: nextBindings,
    events: [
      {
        id: `ag_evt_${Date.now()}`,
        timestamp: nowIso,
        action: existing ? "AGENCY_CLIENT_UPDATED" : "AGENCY_CLIENT_ENROLLED",
        detail: `${targetBiz.name} (${binding.clientCode}) · ${binding.groupName} · ${binding.status}`,
        businessId: targetBiz.id,
      },
      ...prev.events,
    ].slice(0, 50),
  };

  await saveAgencyState(b.id, next);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: existing ? "AGENCY_CLIENT_UPDATED" : "AGENCY_CLIENT_ENROLLED",
      targetType: "Business",
      targetId: targetBiz.id,
      meta: binding as unknown as Prisma.InputJsonValue,
    },
  });

  const snapshot = buildAgencyPortfolioSnapshot({ state: next, accessibleBusinesses, activeBusinessId: b.id });
  res.status(existing ? 200 : 201).json({ ok: true, binding, state: next, snapshot });
});

agencyRouter.delete("/clients/:businessId", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const b = biz(req);
  const targetId = String(req.params.businessId ?? "");
  const [prev, accessibleBusinesses] = await Promise.all([
    loadAgencyState(b.id, { businessName: b.name, email: b.email, phone: b.phone }),
    loadAccessibleWorkspacesForUser(req.userId!),
  ]);

  const nextBindings = prev.bindings.filter((x) => x.businessId !== targetId);
  const nowIso = new Date().toISOString();
  const next: AgencyState = {
    ...prev,
    bindings: nextBindings,
    events: [
      {
        id: `ag_evt_${Date.now()}`,
        timestamp: nowIso,
        action: "AGENCY_CLIENT_REMOVED",
        detail: `Removed client binding for workspace ${targetId}`,
        businessId: targetId,
      },
      ...prev.events,
    ].slice(0, 50),
  };

  await saveAgencyState(b.id, next);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "AGENCY_CLIENT_REMOVED",
      targetType: "Business",
      targetId,
    },
  });

  const snapshot = buildAgencyPortfolioSnapshot({ state: next, accessibleBusinesses, activeBusinessId: b.id });
  res.json({ ok: true, state: next, snapshot });
});

agencyRouter.post("/clients/create-workspace", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      name: z.string().trim().min(2).max(120),
      category: z.string().trim().max(80).optional(),
      city: z.string().trim().max(80).optional(),
      phone: z.string().trim().min(7).max(20),
      branchLabel: z.string().trim().max(60).optional(),
      groupName: z.string().trim().min(1).max(48).optional(),
      tier: z.enum(CLIENT_ACCOUNT_TIERS).default("STANDARD"),
      monthlyRetainerPaise: z.number().int().min(0).max(100_000_000).default(0),
      accountManagerName: z.string().trim().max(80).default(""),
    })
    .parse(req.body ?? {});

  const prev = await loadAgencyState(b.id, { businessName: b.name, email: b.email, phone: b.phone });
  if (prev.bindings.length >= prev.profile.maxClients) {
    throw new HttpError(400, `Agency client limit (${prev.profile.maxClients}) reached.`);
  }

  const baseSlug = slugify(body.name) || "client";
  const uniqueSlug = `${baseSlug}-${Date.now().toString(36).slice(-5)}`;
  const freePlan = await prisma.plan.findUnique({ where: { code: "FREE" } });
  const now = new Date();
  const nextMonth = new Date(now.getTime() + 30 * 86400_000);

  const created = await prisma.$transaction(async (tx) => {
    const newBiz = await tx.business.create({
      data: {
        ownerId: req.userId!,
        name: body.name,
        category: body.category ?? null,
        city: body.city ?? null,
        phone: body.phone,
        storeSlug: uniqueSlug,
        branchLabel: body.branchLabel ?? body.groupName ?? null,
        branchCode: generateClientCode(body.name, uniqueSlug, prev.profile.mode),
        aiCredits: freePlan?.monthlyCredits ?? 50,
      },
    });
    await tx.workspaceMember.create({
      data: {
        businessId: newBiz.id,
        userId: req.userId!,
        role: "OWNER",
      },
    });
    if (freePlan) {
      await tx.subscription.create({
        data: {
          businessId: newBiz.id,
          planId: freePlan.id,
          billingCycle: "MONTHLY",
          status: "ACTIVE",
          currentPeriodStart: now,
          currentPeriodEnd: nextMonth,
        },
      });
    }
    return newBiz;
  });

  const binding: AgencyClientBinding = {
    businessId: created.id,
    clientCode: created.branchCode ?? generateClientCode(created.name, created.id, prev.profile.mode),
    groupName: body.groupName ?? prev.groups[0] ?? "Headquarters",
    tier: body.tier,
    status: "ONBOARDING",
    monthlyRetainerPaise: body.monthlyRetainerPaise,
    accountManagerName: body.accountManagerName,
    notes: "",
    enrolledAt: now.toISOString(),
  };

  const next: AgencyState = {
    ...prev,
    groups: Array.from(new Set([...prev.groups, binding.groupName])).slice(0, 20),
    bindings: [...prev.bindings, binding],
    events: [
      {
        id: `ag_evt_${Date.now()}`,
        timestamp: now.toISOString(),
        action: "AGENCY_CLIENT_WORKSPACE_CREATED",
        detail: `Provisioned workspace "${created.name}" (${binding.clientCode})`,
        businessId: created.id,
      },
      ...prev.events,
    ].slice(0, 50),
  };

  await saveAgencyState(b.id, next);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "AGENCY_CLIENT_WORKSPACE_CREATED",
      targetType: "Business",
      targetId: created.id,
      meta: { name: created.name, clientCode: binding.clientCode, groupName: binding.groupName } as Prisma.InputJsonValue,
    },
  });

  const accessibleBusinesses = await loadAccessibleWorkspacesForUser(req.userId!);
  const snapshot = buildAgencyPortfolioSnapshot({ state: next, accessibleBusinesses, activeBusinessId: b.id });
  res.status(201).json({ ok: true, workspace: created, binding, state: next, snapshot });
});

agencyRouter.get("/clients/export", async (req, res) => {
  const b = biz(req);
  const [state, accessibleBusinesses] = await Promise.all([
    loadAgencyState(b.id, { businessName: b.name, email: b.email, phone: b.phone }),
    loadAccessibleWorkspacesForUser(req.userId!),
  ]);
  const snapshot = buildAgencyPortfolioSnapshot({ state, accessibleBusinesses, activeBusinessId: b.id });
  const csv = formatAgencyClientsCsv(snapshot.clients);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-agency-clients.csv"');
  res.send(csv);
});
