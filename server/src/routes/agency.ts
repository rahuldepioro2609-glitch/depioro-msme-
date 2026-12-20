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
import {
  AGENCY_BULK_ACTIONS_RULE_TYPE,
  BULK_ACTION_CATALOG,
  BULK_ACTION_TYPES,
  buildBulkActionPreview,
  buildBulkActionSummary,
  buildStandardBusinessHoursJson,
  formatBulkActionsAuditCsv,
  interpolateLocationTemplate,
  normalizeBulkActionStore,
  validateBulkActionRequest,
  type BulkActionLocationResult,
  type BulkActionPayload,
  type BulkActionRunRecord,
  type BulkActionStore,
  type BulkActionType,
  type BulkLocationTarget,
} from "../lib/agencyBulkActions.js";
import {
  AGENCY_CREDIT_SEATS_RULE_TYPE,
  CREDIT_TRANSFER_MAX,
  CREDIT_TRANSFER_MIN,
  DEFAULT_SEAT_PRICING,
  SEAT_TIERS,
  calculateSeatBillingSummary,
  formatCreditSeatsAuditCsv,
  normalizeAgencyCreditSeatsState,
  validateCreditTransfer,
  type AgencyCreditSeatsState,
  type AgencyCreditTransferRecord,
  type CreditSeatWorkspaceInput,
  type SeatTier,
} from "../lib/agencyCreditSeats.js";
import {
  AGENCY_PROSPECT_AUDITS_RULE_TYPE,
  PROSPECT_AUDIT_STATUSES,
  buildProspectAuditSummary,
  evaluateProspectAudit,
  formatProspectAuditsCsv,
  generateProspectAuditToken,
  normalizeProspectAuditStore,
  renderProspectAuditPdfHtml,
  type ProspectAuditInput,
  type ProspectAuditRecord,
  type ProspectAuditStore,
} from "../lib/agencyProspectAudit.js";
import {
  AGENCY_TEAM_WORKLOAD_RULE_TYPE,
  CLIENT_PRIORITIES,
  TEAM_SPECIALTIES,
  computeMemberWorkloads,
  formatTeamWorkloadCsv,
  normalizeTeamWorkloadState,
  suggestClientRebalances,
  validateClientAssignment,
  type AgencyTeamWorkloadState,
  type ClientAssignment,
  type ClientPriority,
  type TeamClientInput,
  type TeamMemberInput,
  type TeamSpecialty,
} from "../lib/agencyTeamWorkload.js";
import {
  formatAgencyPostureCsv,
  getAgencyPosture,
  runAgencyIsolationQaSuite,
} from "../lib/agencyPosture.js";
import { biz } from "../lib/auth.js";
import { HttpError } from "../lib/http.js";
import { slugify } from "../lib/ids.js";
import { requireWorkspacePermission } from "../lib/rbac.js";
import { captureLeadIntoCrm } from "../services/crmCapture.js";
import { adjustCreditsInTx } from "../services/credits.js";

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

const bulkActionRequestSchema = z.object({
  actionType: z.enum(BULK_ACTION_TYPES),
  businessIds: z.array(z.string().min(4)).min(1).max(60),
  payload: z
    .object({
      title: z.string().trim().max(140).optional(),
      body: z.string().trim().max(2200).optional(),
      ctaType: z.string().trim().max(32).optional(),
      offerCoupon: z.string().trim().max(48).optional(),
      scheduledAt: z.string().trim().max(64).optional(),
      channels: z.array(z.enum(["FACEBOOK", "INSTAGRAM"])).max(2).optional(),
      hoursNote: z.string().trim().max(160).optional(),
      openTime: z.string().trim().max(8).optional(),
      closeTime: z.string().trim().max(8).optional(),
      closedDays: z.array(z.string().trim().max(12)).max(7).optional(),
      autoReplyEnabled: z.boolean().optional(),
      minAutoReplyStars: z.number().int().min(3).max(5).optional(),
    })
    .default({}),
});

async function loadBulkActionStore(businessId: string): Promise<BulkActionStore> {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: AGENCY_BULK_ACTIONS_RULE_TYPE } },
  });
  return normalizeBulkActionStore(rule?.config);
}

async function saveBulkActionStore(businessId: string, store: BulkActionStore) {
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId, type: AGENCY_BULK_ACTIONS_RULE_TYPE } },
    update: { enabled: true, config: store as unknown as Prisma.InputJsonValue, lastRunAt: new Date() },
    create: {
      businessId,
      type: AGENCY_BULK_ACTIONS_RULE_TYPE,
      enabled: true,
      config: store as unknown as Prisma.InputJsonValue,
      lastRunAt: new Date(),
    },
  });
}

async function loadBulkLocationTargets(
  userId: string,
  activeBiz: { id: string; name: string; email?: string | null; phone?: string | null },
): Promise<BulkLocationTarget[]> {
  const [state, accessible] = await Promise.all([
    loadAgencyState(activeBiz.id, {
      businessName: activeBiz.name,
      email: activeBiz.email,
      phone: activeBiz.phone,
    }),
    loadAccessibleWorkspacesForUser(userId),
  ]);
  const groupByBiz = new Map(state.bindings.map((b) => [b.businessId, b.groupName]));
  return accessible.map((w) => ({
    businessId: w.id,
    name: w.name,
    city: w.city,
    branchLabel: w.branchLabel,
    phone: w.phone,
    groupName: groupByBiz.get(w.id) ?? state.groups[0] ?? "Headquarters",
    gbpConnected: w.gbpConnected,
  }));
}

agencyRouter.get("/bulk-actions", async (req, res) => {
  const b = biz(req);
  const [store, locations] = await Promise.all([
    loadBulkActionStore(b.id),
    loadBulkLocationTargets(req.userId!, b),
  ]);
  const summary = buildBulkActionSummary(store);
  res.json({
    ok: true,
    catalog: BULK_ACTION_CATALOG,
    locations,
    store,
    summary,
  });
});

agencyRouter.post("/bulk-actions/preview", async (req, res) => {
  const b = biz(req);
  const body = bulkActionRequestSchema.parse(req.body ?? {});
  const locations = await loadBulkLocationTargets(req.userId!, b);
  const accessibleSet = new Set(locations.map((l) => l.businessId));
  const validation = validateBulkActionRequest(
    { actionType: body.actionType, businessIds: body.businessIds, payload: body.payload as BulkActionPayload },
    accessibleSet,
  );
  if (validation.unauthorizedIds.length > 0) {
    throw new HttpError(403, validation.errors[0] || "One or more target workspaces are inaccessible.");
  }
  if (!validation.valid) {
    throw new HttpError(400, validation.errors[0] || "Invalid bulk action request.");
  }

  const locMap = new Map(locations.map((l) => [l.businessId, l]));
  const selectedTargets = validation.authorizedIds
    .map((id) => locMap.get(id))
    .filter((x): x is BulkLocationTarget => Boolean(x));

  const preview = buildBulkActionPreview(
    { actionType: body.actionType, businessIds: validation.authorizedIds, payload: body.payload as BulkActionPayload },
    selectedTargets,
  );
  res.json({ ok: true, preview, authorizedCount: selectedTargets.length });
});

agencyRouter.post("/bulk-actions/execute", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const b = biz(req);
  const body = bulkActionRequestSchema.parse(req.body ?? {});
  const [locations, prevStore, actor] = await Promise.all([
    loadBulkLocationTargets(req.userId!, b),
    loadBulkActionStore(b.id),
    prisma.user.findUnique({ where: { id: req.userId! }, select: { name: true, email: true } }),
  ]);

  const accessibleSet = new Set(locations.map((l) => l.businessId));
  const validation = validateBulkActionRequest(
    { actionType: body.actionType, businessIds: body.businessIds, payload: body.payload as BulkActionPayload },
    accessibleSet,
  );
  if (validation.unauthorizedIds.length > 0) {
    throw new HttpError(403, validation.errors[0] || "One or more target workspaces are inaccessible.");
  }
  if (!validation.valid) {
    throw new HttpError(400, validation.errors[0] || "Invalid bulk action request.");
  }

  const locMap = new Map(locations.map((l) => [l.businessId, l]));
  const selectedTargets = validation.authorizedIds
    .map((id) => locMap.get(id))
    .filter((x): x is BulkLocationTarget => Boolean(x));

  const p = body.payload as BulkActionPayload;
  const scheduledAt = p.scheduledAt && !Number.isNaN(Date.parse(p.scheduledAt))
    ? new Date(p.scheduledAt)
    : new Date(Date.now() + 3_600_000);

  const results: BulkActionLocationResult[] = [];
  let succeeded = 0;
  let failed = 0;
  let skipped = 0;

  for (const loc of selectedTargets) {
    try {
      if (body.actionType === "GBP_POST_BROADCAST") {
        const renderedTitle = interpolateLocationTemplate(p.title || "Special Update at {{businessName}}", loc).slice(0, 100);
        const renderedBody = interpolateLocationTemplate(p.body || "", loc).slice(0, 1400);
        const post = await prisma.googlePost.create({
          data: {
            businessId: loc.businessId,
            summary: renderedBody,
            topicType: p.offerCoupon ? "OFFER" : "STANDARD",
            ctaType: p.ctaType || "CALL",
            offerTitle: p.offerCoupon ? renderedTitle : null,
            couponCode: p.offerCoupon || null,
            source: "MANUAL",
            status: "SCHEDULED",
            scheduledAt,
          },
        });
        succeeded += 1;
        results.push({
          businessId: loc.businessId,
          businessName: loc.name,
          status: "SUCCESS",
          detail: `Scheduled GBP post (${post.id.slice(0, 8)})`,
        });
      } else if (body.actionType === "SOCIAL_POST_BROADCAST") {
        const renderedTitle = interpolateLocationTemplate(p.title || "{{businessName}} Update", loc).slice(0, 120);
        const renderedBody = interpolateLocationTemplate(p.body || "", loc).slice(0, 2000);
        const post = await prisma.socialPost.create({
          data: {
            businessId: loc.businessId,
            kind: "OFFER",
            language: "hinglish",
            caption: renderedBody,
            headline: renderedTitle,
            subtext: loc.city ? `${loc.name} · ${loc.city}` : loc.name,
            channels: p.channels?.length ? p.channels : ["FACEBOOK", "INSTAGRAM"],
            status: p.scheduledAt ? "SCHEDULED" : "DRAFT",
            scheduledAt: p.scheduledAt ? scheduledAt : null,
            aiGenerated: false,
            source: "MANUAL",
          },
        });
        succeeded += 1;
        results.push({
          businessId: loc.businessId,
          businessName: loc.name,
          status: "SUCCESS",
          detail: `Queued social post (${post.id.slice(0, 8)})`,
        });
      } else if (body.actionType === "HOURS_SYNC") {
        const hoursJson = buildStandardBusinessHoursJson({
          openTime: p.openTime || "09:30",
          closeTime: p.closeTime || "20:30",
          closedDays: p.closedDays ?? [],
        });
        await prisma.business.update({
          where: { id: loc.businessId },
          data: { businessHours: hoursJson as unknown as Prisma.InputJsonValue },
        });
        succeeded += 1;
        results.push({
          businessId: loc.businessId,
          businessName: loc.name,
          status: "SUCCESS",
          detail: `Synced hours (${p.openTime || "09:30"}–${p.closeTime || "20:30"})`,
        });
      } else if (body.actionType === "REVIEW_AUTO_REPLY_SYNC") {
        const enabled = p.autoReplyEnabled !== false;
        const minStars = Math.max(3, Math.min(5, Number(p.minAutoReplyStars ?? 4)));
        const existingRule = await prisma.automationRule.findUnique({
          where: { businessId_type: { businessId: loc.businessId, type: "REVIEW_AUTOMATION_POLICY" } },
        });
        const prevCfg =
          existingRule?.config && typeof existingRule.config === "object"
            ? (existingRule.config as Record<string, unknown>)
            : {};
        await prisma.automationRule.upsert({
          where: { businessId_type: { businessId: loc.businessId, type: "REVIEW_AUTOMATION_POLICY" } },
          update: {
            enabled,
            config: { ...prevCfg, autoReplyEnabled: enabled, minAutoReplyStars: minStars } as Prisma.InputJsonValue,
            lastRunAt: new Date(),
          },
          create: {
            businessId: loc.businessId,
            type: "REVIEW_AUTOMATION_POLICY",
            enabled,
            config: { autoReplyEnabled: enabled, minAutoReplyStars: minStars } as Prisma.InputJsonValue,
            lastRunAt: new Date(),
          },
        });
        succeeded += 1;
        results.push({
          businessId: loc.businessId,
          businessName: loc.name,
          status: "SUCCESS",
          detail: `Review auto-reply ${enabled ? "ENABLED" : "PAUSED"} (${minStars}★+)`,
        });
      } else {
        const renderedNote = interpolateLocationTemplate(p.body || "", loc).slice(0, 280);
        await prisma.business.update({
          where: { id: loc.businessId },
          data: { storeDeliveryNote: renderedNote },
        });
        succeeded += 1;
        results.push({
          businessId: loc.businessId,
          businessName: loc.name,
          status: "SUCCESS",
          detail: "Updated storefront banner/delivery note",
        });
      }
    } catch (err) {
      failed += 1;
      results.push({
        businessId: loc.businessId,
        businessName: loc.name,
        status: "FAILED",
        detail: err instanceof Error ? err.message.slice(0, 160) : "Unexpected database error",
      });
    }
  }

  const nowIso = new Date().toISOString();
  const run: BulkActionRunRecord = {
    id: `blk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: nowIso,
    actionType: body.actionType as BulkActionType,
    actorName: actor?.name || actor?.email || "Agency Admin",
    totalTargets: selectedTargets.length,
    succeeded,
    failed,
    skipped,
    summary: `${body.actionType.replace(/_/g, " ")}: ${succeeded}/${selectedTargets.length} locations updated${failed > 0 ? `, ${failed} failed` : ""}`,
    results,
  };

  const nextStore: BulkActionStore = {
    runs: [run, ...prevStore.runs].slice(0, 50),
    updatedAt: nowIso,
  };

  await saveBulkActionStore(b.id, nextStore);

  await prisma.notification.create({
    data: {
      businessId: b.id,
      title: `Bulk action completed (${succeeded}/${selectedTargets.length})`,
      body: run.summary,
      type: failed > 0 ? "WARNING" : "INFO",
      link: "/agency",
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "AGENCY_BULK_ACTION_EXECUTED",
      targetType: "Business",
      targetId: b.id,
      meta: {
        runId: run.id,
        actionType: run.actionType,
        totalTargets: run.totalTargets,
        succeeded: run.succeeded,
        failed: run.failed,
      } as Prisma.InputJsonValue,
    },
  });

  res.status(201).json({
    ok: true,
    run,
    store: nextStore,
    summary: buildBulkActionSummary(nextStore),
  });
});

agencyRouter.get("/bulk-actions/export", async (req, res) => {
  const b = biz(req);
  const store = await loadBulkActionStore(b.id);
  const csv = formatBulkActionsAuditCsv(store);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-agency-bulk-actions.csv"');
  res.send(csv);
});

// ── Phase 147: Agency Sub-Account Credit Allocation & Seat Billing ──────────

async function loadCreditSeatsState(businessId: string): Promise<AgencyCreditSeatsState> {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: AGENCY_CREDIT_SEATS_RULE_TYPE } },
  });
  return normalizeAgencyCreditSeatsState(rule?.config);
}

async function saveCreditSeatsState(businessId: string, state: AgencyCreditSeatsState) {
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId, type: AGENCY_CREDIT_SEATS_RULE_TYPE } },
    update: { enabled: true, config: state as unknown as Prisma.InputJsonValue, lastRunAt: new Date() },
    create: {
      businessId,
      type: AGENCY_CREDIT_SEATS_RULE_TYPE,
      enabled: true,
      config: state as unknown as Prisma.InputJsonValue,
      lastRunAt: new Date(),
    },
  });
}

async function buildCreditSeatsPayload(
  userId: string,
  activeBiz: { id: string; name: string; email?: string | null; phone?: string | null },
  overrideState?: AgencyCreditSeatsState,
) {
  const [agencyState, accessible, creditState] = await Promise.all([
    loadAgencyState(activeBiz.id, {
      businessName: activeBiz.name,
      email: activeBiz.email,
      phone: activeBiz.phone,
    }),
    loadAccessibleWorkspacesForUser(userId),
    overrideState ? Promise.resolve(overrideState) : loadCreditSeatsState(activeBiz.id),
  ]);

  const groupByBiz = new Map(agencyState.bindings.map((x) => [x.businessId, x.groupName]));
  const workspaces: CreditSeatWorkspaceInput[] = accessible.map((w) => ({
    businessId: w.id,
    name: w.name,
    city: w.city,
    groupName: groupByBiz.get(w.id) ?? agencyState.groups[0] ?? "Headquarters",
    planCode: w.planCode,
    aiCredits: w.aiCredits,
    isMasterWorkspace: w.id === activeBiz.id,
  }));

  const summary = calculateSeatBillingSummary(workspaces, creditState);
  return {
    pricing: DEFAULT_SEAT_PRICING,
    state: creditState,
    summary,
    accessible,
  };
}

const creditTransferSchema = z.object({
  targetBusinessId: z.string().min(4),
  amount: z.number().int().min(CREDIT_TRANSFER_MIN).max(CREDIT_TRANSFER_MAX),
  note: z.string().trim().max(200).optional(),
});

const seatTierPaiseRecordSchema = z
  .object({
    STARTER_SEAT: z.number().int().min(0).max(50_000_000).optional(),
    GROWTH_SEAT: z.number().int().min(0).max(50_000_000).optional(),
    ENTERPRISE_SEAT: z.number().int().min(0).max(50_000_000).optional(),
  })
  .optional();

agencyRouter.get("/credits-seats", async (req, res) => {
  const b = biz(req);
  const { pricing, state, summary } = await buildCreditSeatsPayload(req.userId!, b);
  res.json({ ok: true, pricing, state, summary });
});

agencyRouter.put("/credits-seats/policy", requireWorkspacePermission("workspace.billing"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      includedSeats: z.number().int().min(0).max(500).optional(),
      lowCreditThreshold: z.number().int().min(0).max(50_000).optional(),
      autoAlertOnLowCredits: z.boolean().optional(),
      tierWholesalePaise: seatTierPaiseRecordSchema,
      tierRetailPaise: seatTierPaiseRecordSchema,
      seatUpdate: z
        .object({
          businessId: z.string().min(4),
          seatTier: z.enum(SEAT_TIERS),
          monthlyCreditCap: z.number().int().min(0).max(1_000_000).optional(),
          customRetailPaise: z.number().int().min(0).max(50_000_000).nullable().optional(),
          billingActive: z.boolean().optional(),
        })
        .optional(),
    })
    .parse(req.body ?? {});

  const [prev, accessible] = await Promise.all([
    loadCreditSeatsState(b.id),
    loadAccessibleWorkspacesForUser(req.userId!),
  ]);

  const nextAssignments = { ...prev.assignments };
  if (body.seatUpdate) {
    const accessibleIds = new Set(accessible.map((w) => w.id));
    if (!accessibleIds.has(body.seatUpdate.businessId)) {
      throw new HttpError(403, "Target sub-account workspace is not accessible by your account.");
    }
    const existing = nextAssignments[body.seatUpdate.businessId];
    const tier: SeatTier = body.seatUpdate.seatTier;
    nextAssignments[body.seatUpdate.businessId] = {
      businessId: body.seatUpdate.businessId,
      seatTier: tier,
      monthlyCreditCap:
        body.seatUpdate.monthlyCreditCap ??
        existing?.monthlyCreditCap ??
        DEFAULT_SEAT_PRICING[tier].recommendedMonthlyCredits,
      customRetailPaise:
        body.seatUpdate.customRetailPaise !== undefined
          ? body.seatUpdate.customRetailPaise
          : (existing?.customRetailPaise ?? null),
      billingActive: body.seatUpdate.billingActive ?? existing?.billingActive ?? true,
    };
  }

  const next: AgencyCreditSeatsState = normalizeAgencyCreditSeatsState({
    ...prev,
    policy: {
      ...prev.policy,
      ...(body.includedSeats !== undefined ? { includedSeats: body.includedSeats } : {}),
      ...(body.lowCreditThreshold !== undefined ? { lowCreditThreshold: body.lowCreditThreshold } : {}),
      ...(body.autoAlertOnLowCredits !== undefined ? { autoAlertOnLowCredits: body.autoAlertOnLowCredits } : {}),
      tierWholesalePaise: {
        ...prev.policy.tierWholesalePaise,
        ...(body.tierWholesalePaise ?? {}),
      },
      tierRetailPaise: {
        ...prev.policy.tierRetailPaise,
        ...(body.tierRetailPaise ?? {}),
      },
    },
    assignments: nextAssignments,
    updatedAt: new Date().toISOString(),
  });

  await saveCreditSeatsState(b.id, next);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "AGENCY_SEAT_POLICY_UPDATED",
      targetType: "Business",
      targetId: body.seatUpdate?.businessId ?? b.id,
      meta: {
        includedSeats: next.policy.includedSeats,
        lowCreditThreshold: next.policy.lowCreditThreshold,
        seatUpdate: body.seatUpdate ?? null,
      } as Prisma.InputJsonValue,
    },
  });

  const { pricing, state, summary } = await buildCreditSeatsPayload(req.userId!, b, next);
  res.json({ ok: true, pricing, state, summary });
});

agencyRouter.post("/credits-seats/allocate", requireWorkspacePermission("workspace.billing"), async (req, res) => {
  const b = biz(req);
  const body = creditTransferSchema.parse(req.body ?? {});
  const [prev, accessible, actor] = await Promise.all([
    loadCreditSeatsState(b.id),
    loadAccessibleWorkspacesForUser(req.userId!),
    prisma.user.findUnique({ where: { id: req.userId! }, select: { name: true, email: true } }),
  ]);

  const accessibleIds = new Set(accessible.map((w) => w.id));
  const master = accessible.find((w) => w.id === b.id);
  const target = accessible.find((w) => w.id === body.targetBusinessId);

  const check = validateCreditTransfer({
    sourceBusinessId: b.id,
    targetBusinessId: body.targetBusinessId,
    amount: body.amount,
    sourceBalance: master?.aiCredits ?? 0,
    accessibleBusinessIds: accessibleIds,
  });
  if (!check.valid) {
    throw new HttpError(check.code === "TENANT_FORBIDDEN" ? 403 : 400, check.reason);
  }

  const note = body.note || `Allocated from ${master?.name ?? b.name}`;
  await prisma.$transaction(async (tx) => {
    await adjustCreditsInTx(tx, b.id, -body.amount, "ADMIN_ADJUST", {
      agencyTransfer: "ALLOCATE",
      targetBusinessId: target!.id,
      targetBusinessName: target!.name,
      note,
    });
    await adjustCreditsInTx(tx, target!.id, body.amount, "TOPUP", {
      agencyTransfer: "ALLOCATE",
      sourceBusinessId: b.id,
      sourceBusinessName: master?.name ?? b.name,
      note,
    });
  });

  const nowIso = new Date().toISOString();
  const transfer: AgencyCreditTransferRecord = {
    id: `xfr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: nowIso,
    direction: "ALLOCATE",
    sourceBusinessId: b.id,
    sourceBusinessName: master?.name ?? b.name,
    targetBusinessId: target!.id,
    targetBusinessName: target!.name,
    amount: body.amount,
    actorName: actor?.name || actor?.email || "Agency Admin",
    note,
  };

  const next: AgencyCreditSeatsState = {
    ...prev,
    transfers: [transfer, ...prev.transfers].slice(0, 100),
    updatedAt: nowIso,
  };

  await saveCreditSeatsState(b.id, next);
  await prisma.notification.create({
    data: {
      businessId: target!.id,
      title: `Received ${body.amount} AI credits`,
      body: `${master?.name ?? b.name} allocated ${body.amount} AI credits to ${target!.name}.`,
      type: "INFO",
      link: "/billing",
    },
  });
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "AGENCY_CREDITS_ALLOCATED",
      targetType: "Business",
      targetId: target!.id,
      meta: transfer as unknown as Prisma.InputJsonValue,
    },
  });

  const { pricing, state, summary } = await buildCreditSeatsPayload(req.userId!, b, next);
  res.status(201).json({ ok: true, transfer, pricing, state, summary });
});

agencyRouter.post("/credits-seats/reclaim", requireWorkspacePermission("workspace.billing"), async (req, res) => {
  const b = biz(req);
  const body = creditTransferSchema.parse(req.body ?? {});
  const [prev, accessible, actor] = await Promise.all([
    loadCreditSeatsState(b.id),
    loadAccessibleWorkspacesForUser(req.userId!),
    prisma.user.findUnique({ where: { id: req.userId! }, select: { name: true, email: true } }),
  ]);

  const accessibleIds = new Set(accessible.map((w) => w.id));
  const master = accessible.find((w) => w.id === b.id);
  const sourceSub = accessible.find((w) => w.id === body.targetBusinessId);

  const check = validateCreditTransfer({
    sourceBusinessId: body.targetBusinessId,
    targetBusinessId: b.id,
    amount: body.amount,
    sourceBalance: sourceSub?.aiCredits ?? 0,
    accessibleBusinessIds: accessibleIds,
  });
  if (!check.valid) {
    throw new HttpError(check.code === "TENANT_FORBIDDEN" ? 403 : 400, check.reason);
  }

  const note = body.note || `Reclaimed to ${master?.name ?? b.name}`;
  await prisma.$transaction(async (tx) => {
    await adjustCreditsInTx(tx, sourceSub!.id, -body.amount, "ADMIN_ADJUST", {
      agencyTransfer: "RECLAIM",
      targetBusinessId: b.id,
      targetBusinessName: master?.name ?? b.name,
      note,
    });
    await adjustCreditsInTx(tx, b.id, body.amount, "ADMIN_ADJUST", {
      agencyTransfer: "RECLAIM",
      sourceBusinessId: sourceSub!.id,
      sourceBusinessName: sourceSub!.name,
      note,
    });
  });

  const nowIso = new Date().toISOString();
  const transfer: AgencyCreditTransferRecord = {
    id: `xfr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: nowIso,
    direction: "RECLAIM",
    sourceBusinessId: sourceSub!.id,
    sourceBusinessName: sourceSub!.name,
    targetBusinessId: b.id,
    targetBusinessName: master?.name ?? b.name,
    amount: body.amount,
    actorName: actor?.name || actor?.email || "Agency Admin",
    note,
  };

  const next: AgencyCreditSeatsState = {
    ...prev,
    transfers: [transfer, ...prev.transfers].slice(0, 100),
    updatedAt: nowIso,
  };

  await saveCreditSeatsState(b.id, next);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "AGENCY_CREDITS_RECLAIMED",
      targetType: "Business",
      targetId: sourceSub!.id,
      meta: transfer as unknown as Prisma.InputJsonValue,
    },
  });

  const { pricing, state, summary } = await buildCreditSeatsPayload(req.userId!, b, next);
  res.status(201).json({ ok: true, transfer, pricing, state, summary });
});

agencyRouter.get("/credits-seats/export", async (req, res) => {
  const b = biz(req);
  const { state, summary } = await buildCreditSeatsPayload(req.userId!, b);
  const csv = formatCreditSeatsAuditCsv(summary, state.transfers);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-agency-credits-seats.csv"');
  res.send(csv);
});

// ── Phase 148: Prospecting Audit Tool (Instant Shareable Audit Report) ──────

async function loadProspectAuditStore(businessId: string): Promise<ProspectAuditStore> {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: AGENCY_PROSPECT_AUDITS_RULE_TYPE } },
  });
  return normalizeProspectAuditStore(rule?.config);
}

async function saveProspectAuditStore(businessId: string, store: ProspectAuditStore) {
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId, type: AGENCY_PROSPECT_AUDITS_RULE_TYPE } },
    update: { enabled: true, config: store as unknown as Prisma.InputJsonValue, lastRunAt: new Date() },
    create: {
      businessId,
      type: AGENCY_PROSPECT_AUDITS_RULE_TYPE,
      enabled: true,
      config: store as unknown as Prisma.InputJsonValue,
      lastRunAt: new Date(),
    },
  });
}

function sanitizeProspectAuditsForResponse(store: ProspectAuditStore) {
  return {
    ...store,
    audits: store.audits.map(({ tokenHash: _hidden, ...rest }) => rest),
  };
}

const createProspectAuditSchema = z.object({
  businessName: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(80).default("Local Business"),
  city: z.string().trim().min(2).max(80).default("Indore"),
  phone: z.string().trim().max(24).optional().default(""),
  websiteUrl: z.string().trim().max(200).optional().default(""),
  gbpClaimed: z.boolean().default(true),
  googleRating: z.number().min(0).max(5).default(4.1),
  reviewCount: z.number().int().min(0).max(100_000).default(18),
  repliedReviewPct: z.number().int().min(0).max(100).default(20),
  photoCount: z.number().int().min(0).max(5_000).default(6),
  postsLast30Days: z.number().int().min(0).max(100).default(0),
  hasWebsite: z.boolean().default(false),
  hasWhatsappBooking: z.boolean().default(false),
  hasSocialPresence: z.boolean().default(false),
  topCompetitorRating: z.number().min(0).max(5).optional(),
  topCompetitorReviews: z.number().int().min(0).max(100_000).optional(),
  notes: z.string().trim().max(400).optional(),
  expiresInDays: z.number().int().min(1).max(180).default(30),
});

agencyRouter.get("/prospect-audits", async (req, res) => {
  const b = biz(req);
  const store = await loadProspectAuditStore(b.id);
  const summary = buildProspectAuditSummary(store);
  res.json({
    ok: true,
    store: sanitizeProspectAuditsForResponse(store),
    summary,
  });
});

agencyRouter.post("/prospect-audits", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const b = biz(req);
  const body = createProspectAuditSchema.parse(req.body ?? {});
  const [prev, actor] = await Promise.all([
    loadProspectAuditStore(b.id),
    prisma.user.findUnique({ where: { id: req.userId! }, select: { name: true, email: true } }),
  ]);

  const input: ProspectAuditInput = {
    businessName: body.businessName,
    category: body.category,
    city: body.city,
    phone: body.phone,
    websiteUrl: body.websiteUrl,
    gbpClaimed: body.gbpClaimed,
    googleRating: body.googleRating,
    reviewCount: body.reviewCount,
    repliedReviewPct: body.repliedReviewPct,
    photoCount: body.photoCount,
    postsLast30Days: body.postsLast30Days,
    hasWebsite: body.hasWebsite || Boolean(body.websiteUrl),
    hasWhatsappBooking: body.hasWhatsappBooking,
    hasSocialPresence: body.hasSocialPresence,
    topCompetitorRating: body.topCompetitorRating,
    topCompetitorReviews: body.topCompetitorReviews,
    notes: body.notes,
  };

  const evaluation = evaluateProspectAudit(input);
  const { rawToken, tokenHash, tokenPrefix } = generateProspectAuditToken();
  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + body.expiresInDays * 86_400_000).toISOString();
  const slugBase = slugify(body.businessName) || "prospect";
  const slug = `${slugBase}-${Date.now().toString(36).slice(-5)}`;

  const record: ProspectAuditRecord = {
    id: `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    slug,
    businessName: body.businessName,
    category: body.category,
    city: body.city,
    phone: body.phone,
    websiteUrl: body.websiteUrl,
    status: "SHARED",
    input,
    evaluation,
    tokenHash,
    tokenPrefix,
    expiresAt,
    viewCount: 0,
    lastViewedAt: null,
    convertedLeadId: null,
    createdByName: actor?.name || actor?.email || "Agency Admin",
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const next: ProspectAuditStore = {
    audits: [record, ...prev.audits].slice(0, 100),
    updatedAt: nowIso,
  };

  await saveProspectAuditStore(b.id, next);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "AGENCY_PROSPECT_AUDIT_CREATED",
      targetType: "Business",
      targetId: b.id,
      meta: {
        auditId: record.id,
        businessName: record.businessName,
        score: evaluation.overallScore,
        grade: evaluation.grade,
      } as Prisma.InputJsonValue,
    },
  });

  const { tokenHash: _hidden, ...safeAudit } = record;
  res.status(201).json({
    ok: true,
    audit: safeAudit,
    shareToken: rawToken,
    auditPath: `/audit/${record.slug}?token=${rawToken}`,
    store: sanitizeProspectAuditsForResponse(next),
    summary: buildProspectAuditSummary(next),
  });
});

agencyRouter.patch("/prospect-audits/:auditId", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const b = biz(req);
  const auditId = String(req.params.auditId ?? "");
  const body = z
    .object({
      status: z.enum(PROSPECT_AUDIT_STATUSES).optional(),
    })
    .parse(req.body ?? {});

  const prev = await loadProspectAuditStore(b.id);
  const exists = prev.audits.some((a) => a.id === auditId);
  if (!exists) throw new HttpError(404, "Prospect audit not found.");

  const nowIso = new Date().toISOString();
  const next: ProspectAuditStore = {
    audits: prev.audits.map((a) =>
      a.id === auditId
        ? { ...a, status: body.status ?? a.status, updatedAt: nowIso }
        : a,
    ),
    updatedAt: nowIso,
  };

  await saveProspectAuditStore(b.id, next);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "AGENCY_PROSPECT_AUDIT_UPDATED",
      targetType: "Business",
      targetId: b.id,
      meta: { auditId, status: body.status } as Prisma.InputJsonValue,
    },
  });

  res.json({
    ok: true,
    store: sanitizeProspectAuditsForResponse(next),
    summary: buildProspectAuditSummary(next),
  });
});

agencyRouter.post("/prospect-audits/:auditId/convert-lead", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const b = biz(req);
  const auditId = String(req.params.auditId ?? "");
  const prev = await loadProspectAuditStore(b.id);
  const audit = prev.audits.find((a) => a.id === auditId);
  if (!audit) throw new HttpError(404, "Prospect audit not found.");

  const captured = await captureLeadIntoCrm(b.id, {
    channel: "WEB_FORM",
    name: audit.businessName,
    phone: audit.phone || null,
    company: `${audit.businessName} (${audit.city})`,
    productInterest: `Agency Local Growth Retainer (Audit Score ${audit.evaluation.overallScore}/100, Grade ${audit.evaluation.grade})`,
    notes: `Prospecting Audit ID: ${audit.id}. Top gaps: ${audit.evaluation.criticalGaps.slice(0, 2).join(" | ")}`,
    estimatedValuePaise: audit.evaluation.recommendedRetainerPaise,
    tags: ["Agency Prospect", audit.evaluation.opportunityLevel === "HIGH" ? "Hot Audit" : "Audit Lead"],
  });

  if (!captured.captured || !captured.lead) {
    throw new HttpError(400, "Could not convert prospect audit into CRM lead (check CRM lead capture settings).");
  }

  const nowIso = new Date().toISOString();
  const next: ProspectAuditStore = {
    audits: prev.audits.map((a) =>
      a.id === auditId
        ? { ...a, status: "CONVERTED", convertedLeadId: captured.lead.id, updatedAt: nowIso }
        : a,
    ),
    updatedAt: nowIso,
  };

  await saveProspectAuditStore(b.id, next);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "AGENCY_PROSPECT_CONVERTED_TO_LEAD",
      targetType: "CrmLead",
      targetId: captured.lead.id,
      meta: { auditId, businessName: audit.businessName } as Prisma.InputJsonValue,
    },
  });

  res.status(201).json({
    ok: true,
    leadId: captured.lead.id,
    store: sanitizeProspectAuditsForResponse(next),
    summary: buildProspectAuditSummary(next),
  });
});

agencyRouter.delete("/prospect-audits/:auditId", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const b = biz(req);
  const auditId = String(req.params.auditId ?? "");
  const prev = await loadProspectAuditStore(b.id);
  const next: ProspectAuditStore = {
    audits: prev.audits.filter((a) => a.id !== auditId),
    updatedAt: new Date().toISOString(),
  };

  await saveProspectAuditStore(b.id, next);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "AGENCY_PROSPECT_AUDIT_DELETED",
      targetType: "Business",
      targetId: b.id,
      meta: { auditId } as Prisma.InputJsonValue,
    },
  });

  res.json({
    ok: true,
    store: sanitizeProspectAuditsForResponse(next),
    summary: buildProspectAuditSummary(next),
  });
});

agencyRouter.get("/prospect-audits/:auditId/pdf-html", async (req, res) => {
  const b = biz(req);
  const auditId = String(req.params.auditId ?? "");
  const [store, agencyState] = await Promise.all([
    loadProspectAuditStore(b.id),
    loadAgencyState(b.id, { businessName: b.name, email: b.email, phone: b.phone }),
  ]);
  const audit = store.audits.find((a) => a.id === auditId);
  if (!audit) throw new HttpError(404, "Prospect audit not found.");

  const wl = await loadWhiteLabelConfig(b.id, {
    agencyName: agencyState.profile.agencyName,
    email: agencyState.profile.supportEmail || b.email,
  });

  const html = renderProspectAuditPdfHtml(audit, {
    brandName: wl.brandName,
    tagline: wl.tagline,
    primaryColor: wl.primaryColor,
    logoUrl: wl.logoUrl,
    supportEmail: wl.emailReplyTo || wl.emailSenderAddress || agencyState.profile.supportEmail || b.email || "",
    supportPhone: agencyState.profile.supportPhone || b.phone || "",
    hideDepioroBranding: wl.hideDepioroBranding,
  });

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src https: http: data:;");
  res.send(html);
});

agencyRouter.get("/prospect-audits/export", async (req, res) => {
  const b = biz(req);
  const store = await loadProspectAuditStore(b.id);
  const csv = formatProspectAuditsCsv(store.audits);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-agency-prospect-audits.csv"');
  res.send(csv);
});

// ── Phase 149: Agency Team Workload & Client Assignment ─────────────────────

async function loadTeamWorkloadState(businessId: string): Promise<AgencyTeamWorkloadState> {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: AGENCY_TEAM_WORKLOAD_RULE_TYPE } },
  });
  return normalizeTeamWorkloadState(rule?.config);
}

async function saveTeamWorkloadState(businessId: string, state: AgencyTeamWorkloadState) {
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId, type: AGENCY_TEAM_WORKLOAD_RULE_TYPE } },
    update: { enabled: true, config: state as unknown as Prisma.InputJsonValue, lastRunAt: new Date() },
    create: {
      businessId,
      type: AGENCY_TEAM_WORKLOAD_RULE_TYPE,
      enabled: true,
      config: state as unknown as Prisma.InputJsonValue,
      lastRunAt: new Date(),
    },
  });
}

async function loadAgencyTeamMembers(activeBizId: string): Promise<TeamMemberInput[]> {
  const [ownerBiz, memberships] = await Promise.all([
    prisma.business.findUnique({
      where: { id: activeBizId },
      select: {
        ownerId: true,
        owner: { select: { id: true, name: true, email: true } },
      },
    }),
    prisma.workspaceMember.findMany({
      where: { businessId: activeBizId },
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: { joinedAt: "asc" },
    }),
  ]);

  const map = new Map<string, TeamMemberInput>();
  if (ownerBiz?.owner) {
    map.set(ownerBiz.owner.id, {
      userId: ownerBiz.owner.id,
      name: ownerBiz.owner.name || ownerBiz.owner.email || "Agency Owner",
      email: ownerBiz.owner.email || "",
      role: "OWNER",
    });
  }
  for (const m of memberships) {
    if (map.has(m.userId)) continue;
    map.set(m.userId, {
      userId: m.userId,
      name: m.user.name || m.user.email || "Team Member",
      email: m.user.email || "",
      role: m.role,
    });
  }
  return Array.from(map.values());
}

async function buildTeamWorkloadPayload(
  userId: string,
  activeBiz: { id: string; name: string; email?: string | null; phone?: string | null },
  overrideState?: AgencyTeamWorkloadState,
) {
  const [agencyState, accessible, members, workloadState] = await Promise.all([
    loadAgencyState(activeBiz.id, {
      businessName: activeBiz.name,
      email: activeBiz.email,
      phone: activeBiz.phone,
    }),
    loadAccessibleWorkspacesForUser(userId),
    loadAgencyTeamMembers(activeBiz.id),
    overrideState ? Promise.resolve(overrideState) : loadTeamWorkloadState(activeBiz.id),
  ]);

  const bindingMap = new Map(agencyState.bindings.map((x) => [x.businessId, x]));
  const clients: TeamClientInput[] = accessible.map((w) => {
    const binding = bindingMap.get(w.id);
    return {
      businessId: w.id,
      name: w.name,
      city: w.city,
      groupName: binding?.groupName ?? agencyState.groups[0] ?? "Headquarters",
      clientCode: binding?.clientCode ?? w.branchCode ?? w.id.slice(0, 6).toUpperCase(),
      tier: binding?.tier ?? "STANDARD",
      status: binding?.status ?? "ACTIVE",
      monthlyRetainerPaise: binding?.monthlyRetainerPaise ?? 0,
    };
  });

  const { workloads, summary, unassignedClients } = computeMemberWorkloads(members, clients, workloadState);
  const suggestions = suggestClientRebalances(workloads, unassignedClients);

  return {
    state: workloadState,
    members,
    clients,
    workloads,
    summary,
    unassignedClients,
    suggestions,
    assignments: workloadState.assignments,
    rebalanceHistory: workloadState.rebalanceHistory,
    specialties: TEAM_SPECIALTIES,
    priorities: CLIENT_PRIORITIES,
  };
}

agencyRouter.get("/team-workload", async (req, res) => {
  const b = biz(req);
  const payload = await buildTeamWorkloadPayload(req.userId!, b);
  res.json({ ok: true, ...payload });
});

agencyRouter.put("/team-workload/capacity", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      defaultMaxClients: z.number().int().min(1).max(100).optional(),
      defaultMaxHoursPerWeek: z.number().int().min(5).max(80).optional(),
      userId: z.string().min(4).optional(),
      specialty: z.enum(TEAM_SPECIALTIES).optional(),
      maxClients: z.number().int().min(1).max(100).optional(),
      maxHoursPerWeek: z.number().int().min(5).max(80).optional(),
      isActive: z.boolean().optional(),
    })
    .parse(req.body ?? {});

  const [prev, members] = await Promise.all([
    loadTeamWorkloadState(b.id),
    loadAgencyTeamMembers(b.id),
  ]);

  const nextCapacities = { ...prev.capacities };
  if (body.userId) {
    if (!members.some((m) => m.userId === body.userId)) {
      throw new HttpError(400, "Target user is not a member of this agency workspace.");
    }
    const existing = nextCapacities[body.userId] ?? {
      userId: body.userId,
      specialty: "ACCOUNT_MANAGER" as TeamSpecialty,
      maxClients: prev.defaultMaxClients,
      maxHoursPerWeek: prev.defaultMaxHoursPerWeek,
      isActive: true,
    };
    nextCapacities[body.userId] = {
      userId: body.userId,
      specialty: body.specialty ?? existing.specialty,
      maxClients: body.maxClients ?? existing.maxClients,
      maxHoursPerWeek: body.maxHoursPerWeek ?? existing.maxHoursPerWeek,
      isActive: body.isActive ?? existing.isActive,
    };
  }

  const next = normalizeTeamWorkloadState({
    ...prev,
    defaultMaxClients: body.defaultMaxClients ?? prev.defaultMaxClients,
    defaultMaxHoursPerWeek: body.defaultMaxHoursPerWeek ?? prev.defaultMaxHoursPerWeek,
    capacities: nextCapacities,
    updatedAt: new Date().toISOString(),
  });

  await saveTeamWorkloadState(b.id, next);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "AGENCY_TEAM_CAPACITY_UPDATED",
      targetType: "Business",
      targetId: body.userId ?? b.id,
      meta: {
        defaultMaxClients: next.defaultMaxClients,
        defaultMaxHoursPerWeek: next.defaultMaxHoursPerWeek,
        updatedUserId: body.userId ?? null,
      } as Prisma.InputJsonValue,
    },
  });

  const payload = await buildTeamWorkloadPayload(req.userId!, b, next);
  res.json({ ok: true, ...payload });
});

agencyRouter.post("/team-workload/assign", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      businessId: z.string().min(4),
      assigneeUserId: z.string().min(4),
      backupUserId: z.string().trim().nullable().optional(),
      priority: z.enum(CLIENT_PRIORITIES).default("STANDARD"),
      estimatedHoursPerWeek: z.number().min(0.5).max(40).default(3),
      notes: z.string().trim().max(240).optional().default(""),
    })
    .parse(req.body ?? {});

  const [prev, members, accessible, actor] = await Promise.all([
    loadTeamWorkloadState(b.id),
    loadAgencyTeamMembers(b.id),
    loadAccessibleWorkspacesForUser(req.userId!),
    prisma.user.findUnique({ where: { id: req.userId! }, select: { name: true, email: true } }),
  ]);

  const check = validateClientAssignment(
    {
      businessId: body.businessId,
      assigneeUserId: body.assigneeUserId,
      backupUserId: body.backupUserId || null,
      estimatedHoursPerWeek: body.estimatedHoursPerWeek,
    },
    new Set(members.map((m) => m.userId)),
    new Set(accessible.map((w) => w.id)),
  );
  if (!check.valid) {
    throw new HttpError(check.code === "TENANT_FORBIDDEN" ? 403 : 400, check.reason || "Invalid client assignment.");
  }

  const nowIso = new Date().toISOString();
  const assignment: ClientAssignment = {
    businessId: body.businessId,
    assigneeUserId: body.assigneeUserId,
    backupUserId: body.backupUserId || null,
    priority: body.priority as ClientPriority,
    estimatedHoursPerWeek: Math.round(body.estimatedHoursPerWeek * 2) / 2,
    notes: body.notes,
    assignedAt: nowIso,
    assignedBy: actor?.name || actor?.email || "Agency Admin",
  };

  const next = normalizeTeamWorkloadState({
    ...prev,
    assignments: [...prev.assignments.filter((a) => a.businessId !== body.businessId), assignment],
    updatedAt: nowIso,
  });

  await saveTeamWorkloadState(b.id, next);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "AGENCY_CLIENT_ASSIGNED",
      targetType: "Business",
      targetId: body.businessId,
      meta: assignment as unknown as Prisma.InputJsonValue,
    },
  });

  const payload = await buildTeamWorkloadPayload(req.userId!, b, next);
  res.status(201).json({ ok: true, assignment, ...payload });
});

agencyRouter.delete("/team-workload/assign/:businessId", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const b = biz(req);
  const targetId = String(req.params.businessId ?? "");
  const prev = await loadTeamWorkloadState(b.id);
  const next = normalizeTeamWorkloadState({
    ...prev,
    assignments: prev.assignments.filter((a) => a.businessId !== targetId),
    updatedAt: new Date().toISOString(),
  });

  await saveTeamWorkloadState(b.id, next);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "AGENCY_CLIENT_UNASSIGNED",
      targetType: "Business",
      targetId,
    },
  });

  const payload = await buildTeamWorkloadPayload(req.userId!, b, next);
  res.json({ ok: true, ...payload });
});

agencyRouter.post("/team-workload/auto-rebalance", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const b = biz(req);
  const [prev, actor] = await Promise.all([
    loadTeamWorkloadState(b.id),
    prisma.user.findUnique({ where: { id: req.userId! }, select: { name: true, email: true } }),
  ]);
  const currentPayload = await buildTeamWorkloadPayload(req.userId!, b, prev);
  const suggestions = currentPayload.suggestions;

  if (suggestions.length === 0) {
    res.json({ ok: true, movedCount: 0, ...currentPayload });
    return;
  }

  const nowIso = new Date().toISOString();
  const actorName = actor?.name || actor?.email || "Agency Admin";
  const assignmentMap = new Map(prev.assignments.map((a) => [a.businessId, { ...a }]));

  for (const s of suggestions) {
    const existing = assignmentMap.get(s.businessId);
    assignmentMap.set(s.businessId, {
      businessId: s.businessId,
      assigneeUserId: s.toUserId,
      backupUserId: existing?.backupUserId && existing.backupUserId !== s.toUserId ? existing.backupUserId : null,
      priority: existing?.priority ?? s.priority,
      estimatedHoursPerWeek: existing?.estimatedHoursPerWeek ?? s.estimatedHoursPerWeek,
      notes: existing?.notes ?? (s.reason === "UNASSIGNED" ? "Auto-assigned via workload balancer" : "Rebalanced for overload relief"),
      assignedAt: nowIso,
      assignedBy: actorName,
    });
  }

  const summaryText = `Applied ${suggestions.length} assignment move${suggestions.length === 1 ? "" : "s"} (${suggestions.filter((s) => s.reason === "UNASSIGNED").length} assigned, ${suggestions.filter((s) => s.reason === "OVERLOAD_RELIEF").length} relieved)`;
  const next = normalizeTeamWorkloadState({
    ...prev,
    assignments: Array.from(assignmentMap.values()),
    rebalanceHistory: [
      {
        id: `reb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowIso,
        actorName,
        movedCount: suggestions.length,
        summary: summaryText,
      },
      ...prev.rebalanceHistory,
    ].slice(0, 30),
    updatedAt: nowIso,
  });

  await saveTeamWorkloadState(b.id, next);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "AGENCY_TEAM_REBALANCED",
      targetType: "Business",
      targetId: b.id,
      meta: { movedCount: suggestions.length, summary: summaryText } as Prisma.InputJsonValue,
    },
  });

  const payload = await buildTeamWorkloadPayload(req.userId!, b, next);
  res.json({ ok: true, movedCount: suggestions.length, ...payload });
});

agencyRouter.get("/team-workload/export", async (req, res) => {
  const b = biz(req);
  const payload = await buildTeamWorkloadPayload(req.userId!, b);
  const csv = formatTeamWorkloadCsv(payload.workloads, payload.clients, payload.assignments);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-agency-team-workload.csv"');
  res.send(csv);
});

// ── Phase 150: Agency Isolation & Bulk Operations QA ──────────────────────────

agencyRouter.get("/posture", async (_req, res) => {
  const posture = getAgencyPosture();
  const qa = runAgencyIsolationQaSuite();
  res.json({ ok: true, posture, qa });
});

agencyRouter.get("/posture/export", async (_req, res) => {
  const posture = getAgencyPosture();
  const qa = runAgencyIsolationQaSuite();
  const csv = formatAgencyPostureCsv(posture, qa);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-agency-posture-qa.csv"');
  res.send(csv);
});
