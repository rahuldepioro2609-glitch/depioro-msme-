import dns from "node:dns/promises";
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
import {
  buildAgencyCommandDashboard,
  formatAgencyCommandCsv,
  normalizeAgencyDashboardWindow,
  type AgencyDashboardWindow,
  type AgencyWorkspaceMetricInput,
} from "../lib/agencyCommandDashboard.js";
import {
  AGENCY_WHITE_LABEL_RULE_TYPE,
  WHITE_LABEL_PDF_STYLES,
  WHITE_LABEL_SURFACE_THEMES,
  buildWhiteLabelCssTokens,
  evaluateWhiteLabelReadiness,
  formatWhiteLabelAuditCsv,
  normalizeWhiteLabelConfig,
  renderWhiteLabelEmailPreviewHtml,
  renderWhiteLabelPdfHtml,
  type WhiteLabelBrandingConfig,
} from "../lib/agencyWhiteLabel.js";
import {
  AGENCY_CUSTOM_DOMAIN_RULE_TYPE,
  DEFAULT_CNAME_TARGET,
  SSL_MODES,
  buildRequiredDnsRecords,
  evaluateDnsVerificationResult,
  formatCustomDomainAuditCsv,
  generateDomainVerificationToken,
  normalizeCustomDomainState,
  normalizeHostname,
  type AgencyCustomDomainState,
} from "../lib/agencyCustomDomain.js";
import {
  AGENCY_CLIENT_PORTAL_RULE_TYPE,
  buildClientPortalSummary,
  formatClientPortalAuditCsv,
  generatePortalAccessToken,
  normalizeClientPortalStore,
  type ClientPortalLink,
  type ClientPortalStore,
} from "../lib/agencyClientPortal.js";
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

async function loadAgencyCommandDashboard(
  userId: string,
  activeBiz: { id: string; name: string; email?: string | null; phone?: string | null },
  windowDays: AgencyDashboardWindow,
) {
  const [state, accessibleBusinesses] = await Promise.all([
    loadAgencyState(activeBiz.id, {
      businessName: activeBiz.name,
      email: activeBiz.email,
      phone: activeBiz.phone,
    }),
    loadAccessibleWorkspacesForUser(userId),
  ]);

  const snapshot = buildAgencyPortfolioSnapshot({
    state,
    accessibleBusinesses,
    activeBusinessId: activeBiz.id,
  });

  const ids = snapshot.clients.map((c) => c.businessId);
  const since = new Date(Date.now() - windowDays * 86400_000);

  const [
    invoiceSums,
    orderAggs,
    openLeadCounts,
    wonLeadCounts,
    reviewAggs,
    unrepliedReviewCounts,
    activeWorkflowCounts,
    messageCounts,
  ] = ids.length
    ? await Promise.all([
        prisma.invoice.groupBy({
          by: ["businessId"],
          where: { businessId: { in: ids }, status: "PAID", date: { gte: since } },
          _sum: { total: true },
        }),
        prisma.order.groupBy({
          by: ["businessId"],
          where: { businessId: { in: ids }, status: { not: "CANCELLED" }, createdAt: { gte: since } },
          _sum: { total: true },
          _count: { _all: true },
        }),
        prisma.crmLead.groupBy({
          by: ["businessId"],
          where: { businessId: { in: ids }, status: "OPEN" },
          _count: { _all: true },
        }),
        prisma.crmLead.groupBy({
          by: ["businessId"],
          where: { businessId: { in: ids }, status: "WON", updatedAt: { gte: since } },
          _count: { _all: true },
        }),
        prisma.googleReview.groupBy({
          by: ["businessId"],
          where: { businessId: { in: ids } },
          _avg: { rating: true },
          _count: { _all: true },
        }),
        prisma.googleReview.groupBy({
          by: ["businessId"],
          where: { businessId: { in: ids }, replyStatus: { not: "REPLIED" } },
          _count: { _all: true },
        }),
        prisma.marketingWorkflow.groupBy({
          by: ["businessId"],
          where: { businessId: { in: ids }, status: "ACTIVE" },
          _count: { _all: true },
        }),
        prisma.messageLog.groupBy({
          by: ["businessId"],
          where: { businessId: { in: ids }, createdAt: { gte: since } },
          _count: { _all: true },
        }),
      ])
    : [[], [], [], [], [], [], [], []];

  const invoiceRevMap = new Map(invoiceSums.map((r) => [r.businessId, r._sum.total ?? 0]));
  const orderRevMap = new Map(orderAggs.map((r) => [r.businessId, { rev: r._sum.total ?? 0, count: r._count._all }]));
  const openLeadMap = new Map(openLeadCounts.map((r) => [r.businessId, r._count._all]));
  const wonLeadMap = new Map(wonLeadCounts.map((r) => [r.businessId, r._count._all]));
  const reviewMap = new Map(
    reviewAggs.map((r) => [r.businessId, { avg: r._avg.rating ?? null, count: r._count._all }]),
  );
  const unrepliedMap = new Map(unrepliedReviewCounts.map((r) => [r.businessId, r._count._all]));
  const workflowMap = new Map(activeWorkflowCounts.map((r) => [r.businessId, r._count._all]));
  const msgMap = new Map(messageCounts.map((r) => [r.businessId, r._count._all]));

  const workspaces: AgencyWorkspaceMetricInput[] = snapshot.clients.map((c) => {
    const ord = orderRevMap.get(c.businessId);
    const rev = reviewMap.get(c.businessId);
    return {
      businessId: c.businessId,
      name: c.name,
      city: c.city,
      clientCode: c.binding.clientCode,
      groupName: c.binding.groupName,
      tier: c.binding.tier,
      status: c.binding.status,
      planCode: c.planCode,
      aiCredits: c.aiCredits,
      gbpConnected: c.gbpConnected,
      monthlyRetainerPaise: c.binding.monthlyRetainerPaise,
      accountManagerName: c.binding.accountManagerName,
      isActiveWorkspace: c.isActiveWorkspace,
      revenuePaise: (invoiceRevMap.get(c.businessId) ?? 0) + (ord?.rev ?? 0),
      ordersCount: ord?.count ?? 0,
      openLeadsCount: openLeadMap.get(c.businessId) ?? 0,
      wonLeadsCount: wonLeadMap.get(c.businessId) ?? 0,
      unrepliedReviewsCount: unrepliedMap.get(c.businessId) ?? 0,
      avgRating: rev?.avg ?? null,
      reviewsCount: rev?.count ?? 0,
      activeWorkflowsCount: workflowMap.get(c.businessId) ?? 0,
      messagesSentCount: msgMap.get(c.businessId) ?? 0,
    };
  });

  return buildAgencyCommandDashboard({
    agencyName: state.profile.agencyName,
    mode: state.profile.mode,
    windowDays,
    workspaces,
  });
}

agencyRouter.get("/command-dashboard", async (req, res) => {
  const b = biz(req);
  const windowDays = normalizeAgencyDashboardWindow(req.query.days);
  const dashboard = await loadAgencyCommandDashboard(req.userId!, b, windowDays);
  res.json({ ok: true, dashboard });
});

agencyRouter.get("/command-dashboard/export", async (req, res) => {
  const b = biz(req);
  const windowDays = normalizeAgencyDashboardWindow(req.query.days);
  const dashboard = await loadAgencyCommandDashboard(req.userId!, b, windowDays);
  const csv = formatAgencyCommandCsv(dashboard.clients);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="depioro-agency-command-${windowDays}d.csv"`);
  res.send(csv);
});

async function loadWhiteLabelConfig(
  businessId: string,
  fallback: { agencyName: string; email?: string | null },
): Promise<WhiteLabelBrandingConfig> {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: AGENCY_WHITE_LABEL_RULE_TYPE } },
  });
  return normalizeWhiteLabelConfig(rule?.config, fallback);
}

function formatInrPaise(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;
}

agencyRouter.get("/white-label", async (req, res) => {
  const b = biz(req);
  const state = await loadAgencyState(b.id, { businessName: b.name, email: b.email, phone: b.phone });
  const config = await loadWhiteLabelConfig(b.id, {
    agencyName: state.profile.agencyName,
    email: state.profile.supportEmail || b.email,
  });
  const readiness = evaluateWhiteLabelReadiness(config);
  const cssTokens = buildWhiteLabelCssTokens(config);
  res.json({ ok: true, config, readiness, cssTokens });
});

agencyRouter.put("/white-label", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      enabled: z.boolean().optional(),
      brandName: z.string().trim().min(2).max(100).optional(),
      tagline: z.string().trim().max(160).optional(),
      logoUrl: z.string().trim().max(250_000).optional(),
      faviconUrl: z.string().trim().max(250_000).optional(),
      primaryColor: z.string().trim().max(16).optional(),
      secondaryColor: z.string().trim().max(16).optional(),
      accentColor: z.string().trim().max(16).optional(),
      surfaceTheme: z.enum(WHITE_LABEL_SURFACE_THEMES).optional(),
      hideDepioroBranding: z.boolean().optional(),
      emailSenderName: z.string().trim().max(80).optional(),
      emailSenderAddress: z.string().trim().max(120).optional(),
      emailReplyTo: z.string().trim().max(120).optional(),
      emailFooterText: z.string().trim().max(240).optional(),
      supportUrl: z.string().trim().max(300).optional(),
      pdfHeaderStyle: z.enum(WHITE_LABEL_PDF_STYLES).optional(),
      pdfFooterNote: z.string().trim().max(240).optional(),
    })
    .parse(req.body ?? {});

  const state = await loadAgencyState(b.id, { businessName: b.name, email: b.email, phone: b.phone });
  const fallback = { agencyName: state.profile.agencyName, email: state.profile.supportEmail || b.email };
  const prev = await loadWhiteLabelConfig(b.id, fallback);
  const next = normalizeWhiteLabelConfig({ ...prev, ...body, updatedAt: new Date().toISOString() }, fallback);

  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId: b.id, type: AGENCY_WHITE_LABEL_RULE_TYPE } },
    update: { enabled: next.enabled, config: next as unknown as Prisma.InputJsonValue, lastRunAt: new Date() },
    create: {
      businessId: b.id,
      type: AGENCY_WHITE_LABEL_RULE_TYPE,
      enabled: next.enabled,
      config: next as unknown as Prisma.InputJsonValue,
      lastRunAt: new Date(),
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "AGENCY_WHITE_LABEL_UPDATED",
      targetType: "Business",
      targetId: b.id,
      meta: {
        brandName: next.brandName,
        primaryColor: next.primaryColor,
        hideDepioroBranding: next.hideDepioroBranding,
        pdfHeaderStyle: next.pdfHeaderStyle,
      } as unknown as Prisma.InputJsonValue,
    },
  });

  const readiness = evaluateWhiteLabelReadiness(next);
  const cssTokens = buildWhiteLabelCssTokens(next);
  res.json({ ok: true, config: next, readiness, cssTokens });
});

agencyRouter.get("/white-label/preview-pdf", async (req, res) => {
  const b = biz(req);
  const [state, dashboard] = await Promise.all([
    loadAgencyState(b.id, { businessName: b.name, email: b.email, phone: b.phone }),
    loadAgencyCommandDashboard(req.userId!, b, 30),
  ]);
  const config = await loadWhiteLabelConfig(b.id, {
    agencyName: state.profile.agencyName,
    email: state.profile.supportEmail || b.email,
  });
  const html = renderWhiteLabelPdfHtml(config, {
    clientName: b.name,
    city: b.city || "India",
    periodLabel: "Last 30 Days",
    avgHealthScore: dashboard.kpis.avgHealthScore,
    totalClients: dashboard.kpis.totalClients,
    revenueFormatted: formatInrPaise(dashboard.kpis.totalRevenuePaise),
    retainerFormatted: `${formatInrPaise(dashboard.kpis.totalRetainerPaise)}/mo`,
    rows: dashboard.clients.slice(0, 12).map((c) => ({
      name: c.name,
      group: c.groupName,
      healthScore: c.healthScore,
      revenueFormatted: formatInrPaise(c.revenuePaise),
      rating: c.avgRating !== null ? `${c.avgRating.toFixed(1)}★` : "—",
    })),
  });
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src https: http: data:;");
  res.send(html);
});

agencyRouter.get("/white-label/preview-email", async (req, res) => {
  const b = biz(req);
  const [state, dashboard] = await Promise.all([
    loadAgencyState(b.id, { businessName: b.name, email: b.email, phone: b.phone }),
    loadAgencyCommandDashboard(req.userId!, b, 30),
  ]);
  const config = await loadWhiteLabelConfig(b.id, {
    agencyName: state.profile.agencyName,
    email: state.profile.supportEmail || b.email,
  });
  const preview = renderWhiteLabelEmailPreviewHtml(config, {
    clientName: b.name,
    monthLabel: new Date().toLocaleString("en-IN", { month: "long", year: "numeric" }),
    healthScore: dashboard.kpis.avgHealthScore,
    revenueFormatted: formatInrPaise(dashboard.kpis.totalRevenuePaise),
    openLeads: dashboard.kpis.totalOpenLeads,
  });
  res.json({ ok: true, ...preview });
});

agencyRouter.get("/white-label/export", async (req, res) => {
  const b = biz(req);
  const state = await loadAgencyState(b.id, { businessName: b.name, email: b.email, phone: b.phone });
  const config = await loadWhiteLabelConfig(b.id, {
    agencyName: state.profile.agencyName,
    email: state.profile.supportEmail || b.email,
  });
  const readiness = evaluateWhiteLabelReadiness(config);
  const csv = formatWhiteLabelAuditCsv(config, readiness);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-agency-white-label.csv"');
  res.send(csv);
});

async function loadCustomDomainState(businessId: string): Promise<AgencyCustomDomainState> {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: AGENCY_CUSTOM_DOMAIN_RULE_TYPE } },
  });
  return normalizeCustomDomainState(rule?.config, DEFAULT_CNAME_TARGET);
}

async function saveCustomDomainState(businessId: string, state: AgencyCustomDomainState) {
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId, type: AGENCY_CUSTOM_DOMAIN_RULE_TYPE } },
    update: { enabled: state.enabled, config: state as unknown as Prisma.InputJsonValue, lastRunAt: new Date() },
    create: {
      businessId,
      type: AGENCY_CUSTOM_DOMAIN_RULE_TYPE,
      enabled: state.enabled,
      config: state as unknown as Prisma.InputJsonValue,
      lastRunAt: new Date(),
    },
  });
}

agencyRouter.get("/domain", async (req, res) => {
  const b = biz(req);
  const state = await loadCustomDomainState(b.id);
  res.json({ ok: true, state, cnameTarget: DEFAULT_CNAME_TARGET });
});

agencyRouter.put("/domain", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      primaryDomain: z.string().trim().min(3).max(253),
      sslMode: z.enum(SSL_MODES).default("MANAGED_LETS_ENCRYPT"),
      forceHttps: z.boolean().default(true),
      hstsEnabled: z.boolean().default(false),
    })
    .parse(req.body ?? {});

  const check = normalizeHostname(body.primaryDomain);
  if (!check.valid) {
    throw new HttpError(400, check.reason || "Invalid custom domain hostname.");
  }

  const prev = await loadCustomDomainState(b.id);
  const sameHost = prev.primaryDomain === check.hostname;
  const token = generateDomainVerificationToken(b.id, check.hostname);
  const nowIso = new Date().toISOString();
  const nextStatus: AgencyCustomDomainState["status"] =
    sameHost && prev.status === "ACTIVE" ? "ACTIVE" : "PENDING_DNS";
  const next: AgencyCustomDomainState = {
    ...prev,
    enabled: true,
    primaryDomain: check.hostname,
    status: nextStatus,
    sslMode: body.sslMode,
    sslStatus: sameHost && prev.sslStatus === "ACTIVE" ? "ACTIVE" : "NOT_ISSUED",
    forceHttps: body.forceHttps,
    hstsEnabled: body.hstsEnabled,
    verificationToken: token,
    cnameTarget: DEFAULT_CNAME_TARGET,
    dnsRecords: buildRequiredDnsRecords(check.hostname, token, DEFAULT_CNAME_TARGET),
    lastError: null,
    history: [
      {
        id: `dom_evt_${Date.now()}`,
        timestamp: nowIso,
        action: sameHost ? "DOMAIN_POLICY_UPDATED" : "DOMAIN_CONFIGURED",
        status: nextStatus,
        detail: `Configured ${check.hostname} (${body.sslMode}, HTTPS=${body.forceHttps ? "ON" : "OFF"})`,
      },
      ...prev.history,
    ].slice(0, 30),
    updatedAt: nowIso,
  };

  await saveCustomDomainState(b.id, next);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "AGENCY_DOMAIN_CONFIGURED",
      targetType: "Business",
      targetId: b.id,
      meta: { primaryDomain: next.primaryDomain, sslMode: next.sslMode, status: next.status } as Prisma.InputJsonValue,
    },
  });

  res.json({ ok: true, state: next, cnameTarget: DEFAULT_CNAME_TARGET });
});

agencyRouter.post("/domain/verify", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const b = biz(req);
  const body = z.object({ simulateVerified: z.boolean().default(false) }).parse(req.body ?? {});
  const prev = await loadCustomDomainState(b.id);
  if (!prev.primaryDomain || !prev.verificationToken) {
    throw new HttpError(400, "Configure a custom agency hostname before verifying DNS.");
  }

  let cnameTargets: string[] = [];
  let txtRecords: string[] = [];

  if (body.simulateVerified && process.env.NODE_ENV !== "production") {
    cnameTargets = [prev.cnameTarget];
    txtRecords = [prev.verificationToken];
  } else {
    const [cnames, txts] = await Promise.all([
      dns.resolveCname(prev.primaryDomain).catch(() => [] as string[]),
      dns.resolveTxt(`_depioro-verify.${prev.primaryDomain}`).catch(() => [] as string[][]),
    ]);
    cnameTargets = cnames;
    txtRecords = txts.map((parts) => parts.join(""));
  }

  const verification = evaluateDnsVerificationResult({
    cnameTargets,
    txtRecords,
    expectedCname: prev.cnameTarget,
    expectedToken: prev.verificationToken,
  });

  const now = new Date();
  const nowIso = now.toISOString();
  const expiresIso = new Date(now.getTime() + 90 * 86400_000).toISOString();

  const next: AgencyCustomDomainState = {
    ...prev,
    status: verification.nextStatus,
    sslStatus: verification.nextSslStatus,
    sslIssuedAt: verification.verified ? nowIso : prev.sslIssuedAt,
    sslExpiresAt: verification.verified ? expiresIso : prev.sslExpiresAt,
    lastCheckedAt: nowIso,
    lastError: verification.verified ? null : verification.summary,
    history: [
      {
        id: `dom_evt_${Date.now()}`,
        timestamp: nowIso,
        action: verification.verified ? "DOMAIN_SSL_ACTIVE" : "DNS_CHECK_PENDING",
        status: verification.nextStatus,
        detail: verification.summary,
      },
      ...prev.history,
    ].slice(0, 30),
    updatedAt: nowIso,
  };

  await saveCustomDomainState(b.id, next);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: verification.verified ? "AGENCY_DOMAIN_VERIFIED" : "AGENCY_DOMAIN_CHECKED",
      targetType: "Business",
      targetId: b.id,
      meta: { primaryDomain: next.primaryDomain, verified: verification.verified, status: next.status } as Prisma.InputJsonValue,
    },
  });

  res.json({ ok: true, state: next, verification, cnameTarget: DEFAULT_CNAME_TARGET });
});

agencyRouter.delete("/domain", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const b = biz(req);
  const prev = await loadCustomDomainState(b.id);
  const nowIso = new Date().toISOString();
  const next = normalizeCustomDomainState(
    {
      enabled: false,
      primaryDomain: "",
      status: "UNCONFIGURED",
      sslStatus: "NOT_ISSUED",
      history: [
        {
          id: `dom_evt_${Date.now()}`,
          timestamp: nowIso,
          action: "DOMAIN_REMOVED",
          status: "UNCONFIGURED",
          detail: `Removed custom domain ${prev.primaryDomain || "(none)"}`,
        },
        ...prev.history,
      ].slice(0, 30),
      updatedAt: nowIso,
    },
    DEFAULT_CNAME_TARGET,
  );

  await saveCustomDomainState(b.id, next);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "AGENCY_DOMAIN_REMOVED",
      targetType: "Business",
      targetId: b.id,
      meta: { removedDomain: prev.primaryDomain } as Prisma.InputJsonValue,
    },
  });

  res.json({ ok: true, state: next, cnameTarget: DEFAULT_CNAME_TARGET });
});

agencyRouter.get("/domain/export", async (req, res) => {
  const b = biz(req);
  const state = await loadCustomDomainState(b.id);
  const csv = formatCustomDomainAuditCsv(state);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-agency-domain-audit.csv"');
  res.send(csv);
});

async function loadClientPortalStore(businessId: string): Promise<ClientPortalStore> {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: AGENCY_CLIENT_PORTAL_RULE_TYPE } },
  });
  return normalizeClientPortalStore(rule?.config);
}

async function saveClientPortalStore(businessId: string, store: ClientPortalStore) {
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId, type: AGENCY_CLIENT_PORTAL_RULE_TYPE } },
    update: { enabled: store.enabled, config: store as unknown as Prisma.InputJsonValue, lastRunAt: new Date() },
    create: {
      businessId,
      type: AGENCY_CLIENT_PORTAL_RULE_TYPE,
      enabled: store.enabled,
      config: store as unknown as Prisma.InputJsonValue,
      lastRunAt: new Date(),
    },
  });
}

function sanitizePortalStoreForResponse(store: ClientPortalStore) {
  return {
    ...store,
    links: store.links.map(({ tokenHash: _hidden, ...rest }) => rest),
  };
}

agencyRouter.get("/client-portal", async (req, res) => {
  const b = biz(req);
  const [store, accessible] = await Promise.all([
    loadClientPortalStore(b.id),
    loadAccessibleWorkspacesForUser(req.userId!),
  ]);
  const summary = buildClientPortalSummary(store);
  res.json({
    ok: true,
    store: sanitizePortalStoreForResponse(store),
    summary,
    clients: accessible.map((w) => ({ businessId: w.id, name: w.name, storeSlug: w.storeSlug })),
  });
});

agencyRouter.post("/client-portal/links", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      businessId: z.string().min(4),
      label: z.string().trim().min(2).max(80).default("Client Stakeholder Portal"),
      expiresInDays: z.number().int().min(1).max(365).default(30),
      allowApprovals: z.boolean().default(true),
      allowReports: z.boolean().default(true),
      allowReviews: z.boolean().default(true),
    })
    .parse(req.body ?? {});

  const [store, accessible] = await Promise.all([
    loadClientPortalStore(b.id),
    loadAccessibleWorkspacesForUser(req.userId!),
  ]);

  const target = accessible.find((w) => w.id === body.businessId);
  if (!target) {
    throw new HttpError(403, "Target client workspace is not accessible by your account.");
  }

  const { rawToken, tokenHash, tokenPrefix } = generatePortalAccessToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + body.expiresInDays * 86400_000).toISOString();
  const newLink: ClientPortalLink = {
    id: `prt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    businessId: target.id,
    businessName: target.name,
    slug: target.storeSlug,
    label: body.label,
    tokenHash,
    tokenPrefix,
    enabled: true,
    allowApprovals: body.allowApprovals,
    allowReports: body.allowReports,
    allowReviews: body.allowReviews,
    expiresAt,
    createdAt: now.toISOString(),
    lastAccessedAt: null,
  };

  const next: ClientPortalStore = {
    ...store,
    links: [newLink, ...store.links].slice(0, 50),
    updatedAt: now.toISOString(),
  };

  await saveClientPortalStore(b.id, next);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "AGENCY_PORTAL_LINK_CREATED",
      targetType: "Business",
      targetId: target.id,
      meta: { linkId: newLink.id, label: newLink.label, expiresAt } as Prisma.InputJsonValue,
    },
  });

  const { tokenHash: _h, ...safeLink } = newLink;
  res.status(201).json({
    ok: true,
    link: safeLink,
    accessToken: rawToken,
    portalPath: `/portal/${target.storeSlug}?token=${rawToken}`,
    store: sanitizePortalStoreForResponse(next),
    summary: buildClientPortalSummary(next),
  });
});

agencyRouter.patch("/client-portal/links/:linkId", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const b = biz(req);
  const linkId = String(req.params.linkId ?? "");
  const body = z
    .object({
      enabled: z.boolean().optional(),
      allowApprovals: z.boolean().optional(),
      allowReports: z.boolean().optional(),
      allowReviews: z.boolean().optional(),
    })
    .parse(req.body ?? {});

  const store = await loadClientPortalStore(b.id);
  const exists = store.links.some((l) => l.id === linkId);
  if (!exists) throw new HttpError(404, "Client portal link not found.");

  const next: ClientPortalStore = {
    ...store,
    links: store.links.map((l) => (l.id === linkId ? { ...l, ...body } : l)),
    updatedAt: new Date().toISOString(),
  };
  await saveClientPortalStore(b.id, next);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "AGENCY_PORTAL_LINK_UPDATED",
      targetType: "Business",
      targetId: b.id,
      meta: { linkId, ...body } as Prisma.InputJsonValue,
    },
  });

  res.json({
    ok: true,
    store: sanitizePortalStoreForResponse(next),
    summary: buildClientPortalSummary(next),
  });
});

agencyRouter.delete("/client-portal/links/:linkId", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const b = biz(req);
  const linkId = String(req.params.linkId ?? "");
  const store = await loadClientPortalStore(b.id);
  const next: ClientPortalStore = {
    ...store,
    links: store.links.filter((l) => l.id !== linkId),
    updatedAt: new Date().toISOString(),
  };
  await saveClientPortalStore(b.id, next);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "AGENCY_PORTAL_LINK_REVOKED",
      targetType: "Business",
      targetId: b.id,
      meta: { linkId } as Prisma.InputJsonValue,
    },
  });
  res.json({
    ok: true,
    store: sanitizePortalStoreForResponse(next),
    summary: buildClientPortalSummary(next),
  });
});

agencyRouter.get("/client-portal/export", async (req, res) => {
  const b = biz(req);
  const store = await loadClientPortalStore(b.id);
  const csv = formatClientPortalAuditCsv(store);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-client-portal-audit.csv"');
  res.send(csv);
});
