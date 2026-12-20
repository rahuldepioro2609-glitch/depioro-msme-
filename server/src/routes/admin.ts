import { Router } from "express";
import { z } from "zod";
import { aiLive, config } from "../config.js";
import { prisma } from "../db.js";
import {
  evaluateImpersonationGuard,
  evaluateTenantHealth,
  formatTenantDirectoryCsv,
  IMPERSONATION_MAX_HISTORY,
  IMPERSONATION_MAX_TTL_MINUTES,
  IMPERSONATION_SETTING_KEY,
  issueImpersonationToken,
  MAX_OVERRIDE_CREDIT_DELTA,
  normalizeImpersonationHistory,
  validatePlanOverride,
  type ImpersonationSessionRecord,
  type TenantHealthFilter,
} from "../lib/adminControlPlane.js";
import {
  computeSaasRevenueMetrics,
  formatRevenueMetricsCsv,
  normalizeRevenueUnitEconomics,
  normalizeRevenueWindow,
  REVENUE_UNIT_ECONOMICS_KEY,
} from "../lib/adminRevenueMetrics.js";
import {
  evaluateFeatureFlag,
  FEATURE_FLAGS_SETTING_KEY,
  formatFeatureFlagsCsv,
  normalizeFeatureFlagsStore,
  summarizeFeatureFlags,
  VALID_FLAG_PLANS,
  validateFeatureFlagInput,
  type FeatureFlagRecord,
} from "../lib/adminFeatureFlags.js";
import {
  AI_PROVIDER_BUDGET_KEY,
  computeAiProviderUsageReport,
  formatAiMonitorCsv,
  normalizeAiMonitorWindow,
  normalizeAiProviderBudget,
} from "../lib/adminAiMonitor.js";
import {
  computeOpsHealthOverallStatus,
  evaluateIntegrationHealth,
  evaluateQueueHealth,
  evaluateWebhookDeliveryHealth,
  formatOpsHealthCsv,
  normalizeOpsHealthWindow,
} from "../lib/adminOpsHealth.js";
import {
  evaluateTicketSla,
  formatSupportDeskCsv,
  normalizeCannedReplies,
  normalizeSlaPolicy,
  suggestTicketRouting,
  summarizeSupportDesk,
  SUPPORT_CANNED_REPLIES_KEY,
  SUPPORT_SLA_POLICY_KEY,
  validateCannedReplyInput,
  type CannedReply,
  type SupportSlaPolicy,
} from "../lib/adminSupportDesk.js";
import {
  KB_ARTICLES_SETTING_KEY,
  KB_CATEGORIES,
  KB_CATEGORY_LABELS,
  KB_WALKTHROUGHS_SETTING_KEY,
  computeKbSummary,
  formatKbCsv,
  normalizeKbArticles,
  normalizeWalkthroughs,
  validateKbArticleInput,
  type KbArticle,
} from "../lib/knowledgeBase.js";
import {
  PLATFORM_ANNOUNCEMENTS_KEY,
  PLATFORM_CHANGELOG_KEY,
  PLATFORM_MAINTENANCE_KEY,
  computeAnnouncementsSummary,
  formatAnnouncementsCsv,
  normalizeAnnouncements,
  normalizeChangelog,
  normalizeMaintenanceBanner,
  validateAnnouncementInput,
  validateChangelogInput,
  type ChangelogEntry,
  type PlatformAnnouncement,
} from "../lib/platformAnnouncements.js";
import {
  formatAdminPostureCsv,
  getAdminSupportPosture,
  runAdminSupportVerificationSuite,
} from "../lib/adminSupportPosture.js";
import { jobQueue } from "../lib/jobQueue.js";
import { HttpError, notFound, param } from "../lib/http.js";
import { pageQuery } from "../lib/validate.js";
import { adjustCredits, adjustCreditsInTx, DEFAULT_CREDIT_COSTS, getCreditCosts } from "../services/credits.js";
import type { Prisma } from "@prisma/client";

/**
 * Super Admin Portal API (requireAuth + requireAdmin enforced in app.ts).
 * Never returns raw OAuth tokens, API secrets, or private customer message contents.
 */
export const adminRouter = Router();

const DAY = 86400_000;
const published = { posts: { where: { status: "PUBLISHED" } } } satisfies Prisma.BusinessCountOutputTypeSelect;
const summary = {
  id: true,
  name: true,
  category: true,
  city: true,
  phone: true,
  storeSlug: true,
  aiCredits: true,
  createdAt: true,
  owner: { select: { id: true, name: true, phone: true, email: true } },
  subscription: { select: { id: true, status: true, billingCycle: true, plan: { select: { code: true, name: true } } } },
  gbpRefreshToken: true,
  gbpAccount: true,
  gbpLocation: true,
  metaAccessToken: true,
  metaPageId: true,
  metaIgUserId: true,
  _count: { select: { customers: true, products: true, orders: true, reviews: true, messages: true, ...published } },
} satisfies Prisma.BusinessSelect;

function toRow(b: Prisma.BusinessGetPayload<{ select: typeof summary }>) {
  const { gbpRefreshToken, gbpAccount, gbpLocation, metaAccessToken, metaPageId, metaIgUserId, _count, ...rest } = b;
  return {
    ...rest,
    googleConnected: Boolean(gbpRefreshToken && gbpAccount && gbpLocation),
    facebookConnected: Boolean(metaAccessToken && metaPageId),
    instagramConnected: Boolean(metaAccessToken && metaIgUserId),
    counts: _count,
  };
}

// 1. Overview
adminRouter.get("/overview", async (_req, res) => {
  const week = new Date(Date.now() - 7 * DAY);
  const month = new Date(Date.now() - 30 * DAY);

  const [
    users,
    activeUsers,
    businesses,
    newBusinesses,
    postsWeek,
    pendingPosts,
    failedPosts,
    messagesWeek,
    failedMessages,
    ordersWeek,
    activeSubs,
    paidPayments,
    creditUsageRows,
    openTickets,
    recentAuditLogs,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { suspended: false } }),
    prisma.business.count(),
    prisma.business.count({ where: { createdAt: { gte: week } } }),
    prisma.socialPost.count({ where: { status: "PUBLISHED", publishedAt: { gte: week } } }),
    prisma.socialPost.count({ where: { status: "SCHEDULED", approval: "PENDING" } }),
    prisma.socialPost.count({ where: { status: "FAILED", updatedAt: { gte: week } } }),
    prisma.messageLog.count({ where: { createdAt: { gte: week } } }),
    prisma.messageLog.count({ where: { status: "FAILED", createdAt: { gte: week } } }),
    prisma.order.count({ where: { createdAt: { gte: week } } }),
    prisma.subscription.findMany({ where: { status: "ACTIVE" }, include: { plan: true } }),
    prisma.payment.aggregate({ where: { status: "PAID" }, _sum: { amount: true }, _count: true }),
    prisma.aiCreditLedger.findMany({
      where: { delta: { lt: 0 }, createdAt: { gte: month } },
      select: { reason: true, delta: true },
    }),
    prisma.supportTicket.count({ where: { status: { in: ["OPEN", "IN_PROGRESS", "WAITING_FOR_CUSTOMER"] } } }),
    prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 8,
      include: { actor: { select: { name: true, email: true, phone: true } } },
    }),
  ]);

  let mrrPaise = 0;
  for (const s of activeSubs) {
    if (s.plan.code === "FREE") continue;
    mrrPaise += s.billingCycle === "ANNUAL" ? Math.round(s.plan.annualPrice / 12) : s.plan.monthlyPrice;
  }

  let creditsConsumed = 0;
  const moduleMap: Record<string, { reason: string; calls: number; credits: number }> = {};
  for (const row of creditUsageRows) {
    const spent = Math.abs(row.delta);
    creditsConsumed += spent;
    if (!moduleMap[row.reason]) moduleMap[row.reason] = { reason: row.reason, calls: 0, credits: 0 };
    moduleMap[row.reason].calls += 1;
    moduleMap[row.reason].credits += spent;
  }

  res.json({
    users,
    activeUsers,
    businesses,
    newBusinesses,
    postsWeek,
    pendingPosts,
    failedPosts,
    messagesWeek,
    failedMessages,
    ordersWeek,
    activeSubscriptions: activeSubs.length,
    mrrPaise,
    totalPaymentsPaise: paidPayments._sum.amount ?? 0,
    totalPaymentsCount: paidPayments._count,
    creditsConsumed,
    aiUsageByModule: Object.values(moduleMap).sort((a, b) => b.credits - a.credits),
    openTickets,
    recentAuditLogs,
  });
});

// 2. Users
adminRouter.get("/users", async (req, res) => {
  const { q, take, skip } = pageQuery.parse(req.query);
  const text = q?.trim();
  const contains = { contains: text, mode: "insensitive" as const };
  const where: Prisma.UserWhereInput = text ? { OR: [{ name: contains }, { email: contains }, { phone: contains }] } : {};

  const [total, rows] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take,
      skip,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        emailVerified: true,
        role: true,
        suspended: true,
        createdAt: true,
        _count: { select: { businesses: true, supportTickets: true } },
      },
    }),
  ]);
  res.json({ total, rows });
});

adminRouter.patch("/users/:id", async (req, res) => {
  const id = param(req, "id");
  const body = z
    .object({
      suspended: z.boolean().optional(),
      role: z.enum(["OWNER", "ADMIN", "SUPER_ADMIN"]).optional(),
    })
    .parse(req.body);

  if (id === req.userId && body.suspended === true) {
    throw new HttpError(400, "You cannot suspend your own account");
  }

  const existing = await prisma.user.findUnique({ where: { id } });
  if (!existing) throw notFound("User");

  const updated = await prisma.user.update({
    where: { id },
    data: body,
    select: { id: true, name: true, email: true, phone: true, role: true, suspended: true },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      action: body.suspended !== undefined ? (body.suspended ? "USER_SUSPENDED" : "USER_REACTIVATED") : "USER_ROLE_UPDATED",
      targetType: "User",
      targetId: id,
      meta: body,
    },
  });

  res.json(updated);
});

// 3. Businesses
adminRouter.get("/businesses", async (req, res) => {
  const { q, take, skip } = pageQuery.parse(req.query);
  const text = q?.trim();
  const contains = { contains: text, mode: "insensitive" as const };
  const where: Prisma.BusinessWhereInput = text
    ? { OR: [{ name: contains }, { city: contains }, { category: contains }, { phone: contains }, { owner: { is: { phone: contains } } }] }
    : {};
  const [total, rows] = await Promise.all([
    prisma.business.count({ where }),
    prisma.business.findMany({ where, select: summary, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take, skip }),
  ]);
  res.json({ total, rows: rows.map(toRow) });
});

adminRouter.get("/businesses/:id", async (req, res) => {
  const id = z.string().max(60).parse(param(req, "id"));
  const b = await prisma.business.findUnique({
    where: { id },
    select: {
      ...summary,
      aiLanguage: true,
      posts: { select: { id: true, headline: true, status: true, approval: true, scheduledAt: true, publishedAt: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 10 },
      audits: { select: { score: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  if (!b) throw notFound("Business");
  const { posts, audits, ...rest } = b;
  res.json({ ...toRow(rest), aiLanguage: b.aiLanguage, posts, score: audits[0] ?? null });
});

// 4. Subscriptions
adminRouter.get("/subscriptions", async (req, res) => {
  const { q, take, skip } = pageQuery.parse(req.query);
  const text = q?.trim();
  const contains = { contains: text, mode: "insensitive" as const };
  const where: Prisma.SubscriptionWhereInput = text
    ? { OR: [{ business: { name: contains } }, { plan: { name: contains } }] }
    : {};

  const [total, rows] = await Promise.all([
    prisma.subscription.count({ where }),
    prisma.subscription.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      take,
      skip,
      include: {
        plan: true,
        business: { select: { id: true, name: true, city: true, aiCredits: true, owner: { select: { name: true, phone: true, email: true } } } },
      },
    }),
  ]);
  res.json({ total, rows });
});

adminRouter.patch("/subscriptions/:id", async (req, res) => {
  const id = param(req, "id");
  const body = z
    .object({
      planCode: z.enum(["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"]).optional(),
      status: z.enum(["ACTIVE", "TRIALING", "PAST_DUE", "CANCELLED"]).optional(),
      billingCycle: z.enum(["MONTHLY", "ANNUAL"]).optional(),
      cancelAtPeriodEnd: z.boolean().optional(),
    })
    .parse(req.body);

  const sub = await prisma.subscription.findUnique({ where: { id }, include: { plan: true } });
  if (!sub) throw notFound("Subscription");

  let planId = sub.planId;
  let newPlan = sub.plan;
  if (body.planCode && body.planCode !== sub.plan.code) {
    const found = await prisma.plan.findUnique({ where: { code: body.planCode } });
    if (!found) throw notFound("Plan");
    planId = found.id;
    newPlan = found;
  }

  const updated = await prisma.subscription.update({
    where: { id },
    data: {
      planId,
      status: body.status,
      billingCycle: body.billingCycle,
      cancelAtPeriodEnd: body.cancelAtPeriodEnd,
    },
    include: { plan: true, business: { select: { id: true, name: true } } },
  });

  if (body.planCode && body.planCode !== sub.plan.code) {
    await adjustCredits(sub.businessId, newPlan.monthlyCredits, "ADMIN_ADJUST", { reason: `Admin switched plan to ${newPlan.code}` });
  }

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: sub.businessId,
      action: "ADMIN_SUBSCRIPTION_UPDATED",
      targetType: "Subscription",
      targetId: id,
      meta: body,
    },
  });

  res.json(updated);
});

// 5. Plans & Pricing
adminRouter.get("/plans", async (_req, res) => {
  const plans = await prisma.plan.findMany({
    orderBy: { sortOrder: "asc" },
    include: { _count: { select: { subscriptions: true } } },
  });
  res.json(plans);
});

const planSchema = z.object({
  code: z.enum(["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"]),
  name: z.string().trim().min(2).max(60),
  tagline: z.string().trim().min(2).max(160),
  monthlyPrice: z.number().int().min(0),
  annualPrice: z.number().int().min(0),
  monthlyCredits: z.number().int().min(0),
  maxBusinesses: z.number().int().min(1).max(100),
  features: z.array(z.string().trim().min(1)).default([]),
  active: z.boolean().default(true),
  sortOrder: z.number().int().min(0).default(0),
});

adminRouter.post("/plans", async (req, res) => {
  const data = planSchema.parse(req.body);
  const plan = await prisma.plan.upsert({
    where: { code: data.code },
    update: data,
    create: data,
  });
  await prisma.auditLog.create({
    data: { actorId: req.userId, action: "PLAN_UPSERTED", targetType: "Plan", targetId: plan.id, meta: { code: plan.code } },
  });
  res.status(201).json(plan);
});

adminRouter.put("/plans/:id", async (req, res) => {
  const id = param(req, "id");
  const data = planSchema.partial().omit({ code: true }).parse(req.body);
  const existing = await prisma.plan.findUnique({ where: { id } });
  if (!existing) throw notFound("Plan");
  const updated = await prisma.plan.update({ where: { id }, data });
  await prisma.auditLog.create({
    data: { actorId: req.userId, action: "PLAN_UPDATED", targetType: "Plan", targetId: id, meta: data },
  });
  res.json(updated);
});

// 6. AI Credits & Usage
adminRouter.get("/credits", async (req, res) => {
  const { take, skip } = pageQuery.parse(req.query);
  const [total, ledger, costs, totals] = await Promise.all([
    prisma.aiCreditLedger.count(),
    prisma.aiCreditLedger.findMany({
      orderBy: { createdAt: "desc" },
      take,
      skip,
      include: { business: { select: { id: true, name: true } } },
    }),
    getCreditCosts(),
    prisma.aiCreditLedger.findMany({ select: { delta: true, reason: true } }),
  ]);

  let granted = 0;
  let consumed = 0;
  let refunded = 0;
  for (const r of totals) {
    if (r.reason === "AI_REFUND") refunded += r.delta;
    else if (r.delta > 0) granted += r.delta;
    else consumed += Math.abs(r.delta);
  }

  res.json({ total, ledger, costs, summary: { granted, consumed, refunded } });
});

adminRouter.post("/credits/adjust", async (req, res) => {
  const body = z
    .object({
      businessId: z.string().min(1),
      delta: z.number().int().refine((n) => n !== 0, "Delta cannot be zero"),
      note: z.string().trim().max(200).optional(),
    })
    .parse(req.body);

  const b = await prisma.business.findUnique({ where: { id: body.businessId } });
  if (!b) throw notFound("Business");

  const result = await adjustCredits(body.businessId, body.delta, "ADMIN_ADJUST", { note: body.note ?? "Admin manual adjustment" });
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: body.businessId,
      action: "ADMIN_CREDITS_ADJUSTED",
      targetType: "Business",
      targetId: body.businessId,
      meta: { delta: body.delta, balanceAfter: result.balanceAfter, note: body.note },
    },
  });
  res.json(result);
});

// 7. Payments & Transactions
adminRouter.get("/payments", async (req, res) => {
  const { take, skip } = pageQuery.parse(req.query);
  const [total, rows, paidAgg, failedCount] = await Promise.all([
    prisma.payment.count(),
    prisma.payment.findMany({
      orderBy: { createdAt: "desc" },
      take,
      skip,
      include: {
        business: { select: { id: true, name: true, city: true } },
        subscription: { select: { billingCycle: true, plan: { select: { code: true, name: true } } } },
      },
    }),
    prisma.payment.aggregate({ where: { status: "PAID" }, _sum: { amount: true }, _count: true }),
    prisma.payment.count({ where: { status: "FAILED" } }),
  ]);

  res.json({
    total,
    rows,
    summary: {
      paidAmountPaise: paidAgg._sum.amount ?? 0,
      paidCount: paidAgg._count,
      failedCount,
    },
  });
});

// 8. Support Tickets (Admin)
adminRouter.get("/support", async (req, res) => {
  const statusParam = typeof req.query.status === "string" && req.query.status ? req.query.status : undefined;
  const where: Prisma.SupportTicketWhereInput = statusParam ? { status: statusParam as Prisma.EnumTicketStatusFilter<"SupportTicket"> } : {};
  const tickets = await prisma.supportTicket.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    include: {
      user: { select: { id: true, name: true, email: true, phone: true } },
      business: { select: { id: true, name: true } },
      _count: { select: { messages: true } },
    },
  });
  res.json(tickets);
});

// 8b. P156 — Full Support Desk (SLA Timers, Priority Routing, Canned Replies, Internal Notes)
async function loadSupportDeskConfig(): Promise<{ policy: SupportSlaPolicy; cannedReplies: CannedReply[] }> {
  const rows = await prisma.systemSetting.findMany({
    where: { key: { in: [SUPPORT_SLA_POLICY_KEY, SUPPORT_CANNED_REPLIES_KEY] } },
  });
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    policy: normalizeSlaPolicy(map.get(SUPPORT_SLA_POLICY_KEY)),
    cannedReplies: normalizeCannedReplies(map.get(SUPPORT_CANNED_REPLIES_KEY)),
  };
}

async function buildSupportDeskTickets(policy: SupportSlaPolicy, filters: { status?: string; priority?: string; sla?: string; q?: string }) {
  const where: Prisma.SupportTicketWhereInput = {};
  if (filters.status) where.status = filters.status as Prisma.EnumTicketStatusFilter<"SupportTicket">;
  if (filters.priority) where.priority = filters.priority as Prisma.EnumTicketPriorityFilter<"SupportTicket">;
  const text = filters.q?.trim();
  if (text) {
    const contains = { contains: text, mode: "insensitive" as const };
    where.OR = [
      { ticketNumber: contains },
      { subject: contains },
      { user: { is: { name: contains } } },
      { user: { is: { email: contains } } },
      { business: { is: { name: contains } } },
    ];
  }

  const rawTickets = await prisma.supportTicket.findMany({
    where,
    orderBy: [{ updatedAt: "desc" }],
    include: {
      user: { select: { id: true, name: true, email: true, phone: true } },
      business: { select: { id: true, name: true } },
      messages: { select: { isAdmin: true, isInternal: true, createdAt: true }, orderBy: { createdAt: "asc" } },
      _count: { select: { messages: true } },
    },
    take: 300,
  });

  const now = new Date();
  const enriched = rawTickets.map((t) => {
    const { messages, ...rest } = t;
    const sla = evaluateTicketSla(
      { priority: t.priority, status: t.status, createdAt: t.createdAt, resolvedAt: t.resolvedAt },
      messages,
      policy,
      now,
    );
    const routing = suggestTicketRouting({ subject: t.subject, category: t.category, priority: t.priority });
    return { ...rest, sla, routing };
  });

  const slaFilter = filters.sla?.toUpperCase();
  const filtered = enriched.filter((t) => {
    if (slaFilter === "BREACHED") return t.sla.breached;
    if (slaFilter === "AT_RISK") return t.sla.isAtRisk;
    if (slaFilter === "UNASSIGNED") return !t.assignedToId && t.status !== "RESOLVED" && t.status !== "CLOSED";
    return true;
  });

  return { enriched, filtered };
}

adminRouter.get("/support/desk", async (req, res) => {
  const { policy, cannedReplies } = await loadSupportDeskConfig();
  const status = typeof req.query.status === "string" && req.query.status ? req.query.status : undefined;
  const priority = typeof req.query.priority === "string" && req.query.priority ? req.query.priority : undefined;
  const sla = typeof req.query.sla === "string" && req.query.sla ? req.query.sla : undefined;
  const q = typeof req.query.q === "string" ? req.query.q : undefined;

  const [{ enriched, filtered }, agents] = await Promise.all([
    buildSupportDeskTickets(policy, { status, priority, sla, q }),
    prisma.user.findMany({
      where: { role: { in: ["ADMIN", "SUPER_ADMIN"] }, suspended: false },
      select: { id: true, name: true, email: true, phone: true, role: true },
      orderBy: { name: "asc" },
    }),
  ]);

  res.json({
    policy,
    summary: summarizeSupportDesk(enriched),
    cannedReplies,
    agents,
    tickets: filtered,
  });
});

adminRouter.put("/support/sla-policy", async (req, res) => {
  const normalized = normalizeSlaPolicy(req.body);
  await prisma.$transaction([
    prisma.systemSetting.upsert({
      where: { key: SUPPORT_SLA_POLICY_KEY },
      update: { value: normalized as unknown as Prisma.InputJsonValue, updatedById: req.userId },
      create: { key: SUPPORT_SLA_POLICY_KEY, value: normalized as unknown as Prisma.InputJsonValue, updatedById: req.userId },
    }),
    prisma.auditLog.create({
      data: {
        actorId: req.userId,
        action: "ADMIN_SUPPORT_SLA_POLICY_UPDATED",
        targetType: "SystemSetting",
        targetId: SUPPORT_SLA_POLICY_KEY,
        meta: normalized as unknown as Prisma.InputJsonValue,
      },
    }),
  ]);
  res.json({ ok: true, policy: normalized });
});

adminRouter.post("/support/canned-replies", async (req, res) => {
  const body = z
    .object({
      id: z.string().trim().max(60).optional(),
      title: z.string().trim().min(2).max(80),
      category: z.string().trim().max(30).optional(),
      shortcut: z.string().trim().max(24).optional(),
      body: z.string().trim().min(5).max(2000),
    })
    .parse(req.body);

  const check = validateCannedReplyInput(body);
  if (!check.valid) throw new HttpError(400, check.error);

  const { cannedReplies } = await loadSupportDeskConfig();
  const next = [check.record, ...cannedReplies.filter((r) => r.id !== check.record.id)];

  await prisma.$transaction([
    prisma.systemSetting.upsert({
      where: { key: SUPPORT_CANNED_REPLIES_KEY },
      update: { value: next as unknown as Prisma.InputJsonValue, updatedById: req.userId },
      create: { key: SUPPORT_CANNED_REPLIES_KEY, value: next as unknown as Prisma.InputJsonValue, updatedById: req.userId },
    }),
    prisma.auditLog.create({
      data: {
        actorId: req.userId,
        action: "ADMIN_SUPPORT_CANNED_REPLY_SAVED",
        targetType: "SystemSetting",
        targetId: check.record.id,
        meta: { title: check.record.title, category: check.record.category },
      },
    }),
  ]);

  res.status(201).json({ ok: true, record: check.record, cannedReplies: next });
});

adminRouter.delete("/support/canned-replies/:id", async (req, res) => {
  const id = z.string().trim().toLowerCase().max(60).parse(param(req, "id"));
  const { cannedReplies } = await loadSupportDeskConfig();
  if (!cannedReplies.some((r) => r.id === id)) throw notFound("Canned reply");

  const next = cannedReplies.filter((r) => r.id !== id);
  await prisma.$transaction([
    prisma.systemSetting.upsert({
      where: { key: SUPPORT_CANNED_REPLIES_KEY },
      update: { value: next as unknown as Prisma.InputJsonValue, updatedById: req.userId },
      create: { key: SUPPORT_CANNED_REPLIES_KEY, value: next as unknown as Prisma.InputJsonValue, updatedById: req.userId },
    }),
    prisma.auditLog.create({
      data: {
        actorId: req.userId,
        action: "ADMIN_SUPPORT_CANNED_REPLY_DELETED",
        targetType: "SystemSetting",
        targetId: id,
        meta: { id },
      },
    }),
  ]);

  res.json({ ok: true, id, cannedReplies: next });
});

adminRouter.get("/support/export", async (req, res) => {
  const { policy } = await loadSupportDeskConfig();
  const { filtered } = await buildSupportDeskTickets(policy, {
    status: typeof req.query.status === "string" && req.query.status ? req.query.status : undefined,
    priority: typeof req.query.priority === "string" && req.query.priority ? req.query.priority : undefined,
    sla: typeof req.query.sla === "string" && req.query.sla ? req.query.sla : undefined,
    q: typeof req.query.q === "string" ? req.query.q : undefined,
  });

  const csv = formatSupportDeskCsv(
    filtered.map((t) => ({
      ticketNumber: t.ticketNumber,
      subject: t.subject,
      category: t.category,
      priority: t.priority,
      status: t.status,
      businessName: t.business?.name ?? null,
      userName: t.user?.name ?? t.user?.email ?? null,
      assignedToId: t.assignedToId,
      sla: t.sla,
      routing: t.routing,
      createdAt: t.createdAt,
    })),
  );

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      action: "ADMIN_SUPPORT_EXPORTED",
      targetType: "SupportTicket",
      meta: { count: filtered.length },
    },
  });

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-support-desk.csv"');
  res.send(csv);
});

adminRouter.post("/support/:id/apply-routing", async (req, res) => {
  const id = z.string().trim().min(1).max(80).parse(param(req, "id"));
  const ticket = await prisma.supportTicket.findUnique({ where: { id } });
  if (!ticket) throw notFound("Support ticket");

  const routing = suggestTicketRouting({ subject: ticket.subject, category: ticket.category, priority: ticket.priority });
  const updated = await prisma.supportTicket.update({
    where: { id },
    data: {
      priority: routing.suggestedPriority,
      ...(ticket.assignedToId ? {} : { assignedToId: req.userId }),
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: ticket.businessId,
      action: "ADMIN_SUPPORT_TICKET_ROUTED",
      targetType: "SupportTicket",
      targetId: id,
      meta: routing as unknown as Prisma.InputJsonValue,
    },
  });

  res.json({ ok: true, ticket: updated, routing });
});

adminRouter.get("/support/:id", async (req, res) => {
  const ticket = await prisma.supportTicket.findUnique({
    where: { id: param(req, "id") },
    include: {
      user: { select: { id: true, name: true, email: true, phone: true } },
      business: { select: { id: true, name: true } },
      messages: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!ticket) throw notFound("Support ticket");
  res.json(ticket);
});

adminRouter.patch("/support/:id", async (req, res) => {
  const id = param(req, "id");
  const body = z
    .object({
      status: z.enum(["OPEN", "IN_PROGRESS", "WAITING_FOR_CUSTOMER", "RESOLVED", "CLOSED"]).optional(),
      priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
      assignedToId: z.string().nullable().optional(),
    })
    .parse(req.body);

  const existing = await prisma.supportTicket.findUnique({ where: { id } });
  if (!existing) throw notFound("Support ticket");

  const resolvedAt =
    body.status === "RESOLVED" || body.status === "CLOSED"
      ? existing.resolvedAt ?? new Date()
      : body.status === "OPEN" || body.status === "IN_PROGRESS"
        ? null
        : undefined;

  const updated = await prisma.supportTicket.update({
    where: { id },
    data: { ...body, ...(resolvedAt !== undefined ? { resolvedAt } : {}) },
  });

  await prisma.auditLog.create({
    data: { actorId: req.userId, businessId: existing.businessId, action: "SUPPORT_TICKET_UPDATED", targetType: "SupportTicket", targetId: id, meta: body },
  });
  res.json(updated);
});

adminRouter.post("/support/:id/messages", async (req, res) => {
  const id = param(req, "id");
  const ticket = await prisma.supportTicket.findUnique({ where: { id } });
  if (!ticket) throw notFound("Support ticket");

  const body = z
    .object({
      body: z.string().trim().min(1).max(4000),
      isInternal: z.boolean().default(false),
    })
    .parse(req.body);

  const msg = await prisma.$transaction(async (tx) => {
    const created = await tx.supportMessage.create({
      data: {
        ticketId: ticket.id,
        senderId: req.userId!,
        isAdmin: true,
        isInternal: body.isInternal,
        body: body.body,
      },
    });
    if (!body.isInternal) {
      await tx.supportTicket.update({
        where: { id: ticket.id },
        data: { status: "WAITING_FOR_CUSTOMER" },
      });
      if (ticket.businessId) {
        await tx.notification.create({
          data: {
            businessId: ticket.businessId,
            title: `Support reply on ${ticket.ticketNumber}`,
            body: body.body.slice(0, 120),
            type: "INFO",
            link: "/support",
          },
        });
      }
    }
    return created;
  });

  res.status(201).json(msg);
});

// 9. Integrations (never expose secret keys)
adminRouter.get("/integrations", async (_req, res) => {
  const [gbpCount, metaCount] = await Promise.all([
    prisma.business.count({ where: { gbpRefreshToken: { not: null }, gbpLocation: { not: null } } }),
    prisma.business.count({ where: { metaAccessToken: { not: null }, metaPageId: { not: null } } }),
  ]);

  res.json({
    services: [
      { key: "ai", name: "DEPIORO AI Gemini", configured: aiLive(), detail: config.ai.geminiApiKey ? `Gemini (${config.ai.geminiModel})` : `Claude (${config.ai.model})` },
      { key: "razorpay", name: "Razorpay Payments", configured: Boolean(config.razorpay.keyId && config.razorpay.keySecret), detail: config.razorpay.keyId ? `Key: ${config.razorpay.keyId.slice(0, 12)}...` : "Sandbox mode active" },
      { key: "google_places", name: "Google Places & Maps", configured: Boolean(config.googlePlacesKey), detail: "Competitor & keyword rank tracking" },
      { key: "google_gbp", name: "Google Business Profile OAuth", configured: Boolean(config.google.clientId && config.google.clientSecret), detail: `${gbpCount} businesses connected` },
      { key: "meta", name: "Meta / Facebook / Instagram", configured: Boolean(config.social.provider === "meta"), detail: `${metaCount} businesses connected` },
      { key: "whatsapp", name: "WhatsApp / Twilio", configured: config.whatsapp.provider !== "mock", detail: `Provider: ${config.whatsapp.provider}` },
      { key: "email", name: "Email Delivery", configured: config.email.provider !== "mock", detail: `Provider: ${config.email.provider} · From: ${config.email.from}` },
    ],
  });
});

// 10. System Settings
adminRouter.get("/settings", async (_req, res) => {
  const [rows, creditCosts] = await Promise.all([
    prisma.systemSetting.findMany(),
    getCreditCosts(),
  ]);
  const map: Record<string, unknown> = {};
  for (const r of rows) map[r.key] = r.value;
  res.json({
    creditCosts,
    platform: (map.platform_config as Record<string, unknown>) ?? {
      maintenanceMode: false,
      announcementBanner: "",
      supportEmail: config.email.from,
      defaultFreeCredits: 50,
    },
  });
});

adminRouter.put("/settings", async (req, res) => {
  const body = z
    .object({
      creditCosts: z.record(z.string(), z.number().int().min(0).max(100)).optional(),
      platform: z
        .object({
          maintenanceMode: z.boolean(),
          announcementBanner: z.string().max(300),
          supportEmail: z.string().email(),
          defaultFreeCredits: z.number().int().min(0).max(1000),
        })
        .optional(),
    })
    .parse(req.body);

  if (body.creditCosts) {
    const merged = { ...DEFAULT_CREDIT_COSTS, ...body.creditCosts };
    await prisma.systemSetting.upsert({
      where: { key: "ai_credit_costs" },
      update: { value: merged, updatedById: req.userId },
      create: { key: "ai_credit_costs", value: merged, updatedById: req.userId },
    });
  }

  if (body.platform) {
    await prisma.systemSetting.upsert({
      where: { key: "platform_config" },
      update: { value: body.platform, updatedById: req.userId },
      create: { key: "platform_config", value: body.platform, updatedById: req.userId },
    });
  }

  await prisma.auditLog.create({
    data: { actorId: req.userId, action: "SYSTEM_SETTINGS_UPDATED", targetType: "SystemSetting", meta: body },
  });

  res.json({ ok: true });
});

// 11. Audit Logs
adminRouter.get("/audit-logs", async (req, res) => {
  const { q, take, skip } = pageQuery.parse(req.query);
  const text = q?.trim();
  const contains = { contains: text, mode: "insensitive" as const };
  const where: Prisma.AuditLogWhereInput = text ? { OR: [{ action: contains }, { targetType: contains }] } : {};

  const [total, rows] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take,
      skip,
      include: { actor: { select: { name: true, email: true, phone: true } } },
    }),
  ]);
  res.json({ total, rows });
});

// 12. P151 — Super Admin Control Plane (Tenant Directory, Plan Overrides & Audited Impersonation)
const tenantSummarySelect = {
  ...summary,
  archivedAt: true,
  featureOverrides: true,
  owner: { select: { id: true, name: true, phone: true, email: true, role: true, suspended: true } },
} satisfies Prisma.BusinessSelect;

function toTenantRow(b: Prisma.BusinessGetPayload<{ select: typeof tenantSummarySelect }>) {
  const base = toRow(b);
  const planCode = b.subscription?.plan?.code ?? "FREE";
  const subscriptionStatus = b.subscription?.status ?? "ACTIVE";
  const health = evaluateTenantHealth({
    aiCredits: b.aiCredits,
    planCode,
    subscriptionStatus,
    archivedAt: b.archivedAt,
    ownerSuspended: Boolean(b.owner.suspended),
    googleConnected: base.googleConnected,
    facebookConnected: base.facebookConnected,
    instagramConnected: base.instagramConnected,
    counts: base.counts,
  });
  return {
    ...base,
    owner: b.owner,
    archivedAt: b.archivedAt,
    featureOverrides: (b.featureOverrides ?? {}) as Record<string, boolean>,
    planCode,
    subscriptionStatus,
    health,
  };
}

function matchesHealthFilter(row: ReturnType<typeof toTenantRow>, filter: TenantHealthFilter): boolean {
  switch (filter) {
    case "ACTIVE":
      return !row.archivedAt && !row.owner.suspended;
    case "ARCHIVED":
      return Boolean(row.archivedAt);
    case "LOW_CREDITS":
      return row.aiCredits <= 10;
    case "PAID":
      return row.planCode !== "FREE";
    case "FREE":
      return row.planCode === "FREE";
    case "AT_RISK":
      return row.health.isAtRisk;
    case "ALL":
    default:
      return true;
  }
}

async function loadImpersonationHistory(): Promise<ImpersonationSessionRecord[]> {
  const setting = await prisma.systemSetting.findUnique({ where: { key: IMPERSONATION_SETTING_KEY } });
  return normalizeImpersonationHistory(setting?.value);
}

adminRouter.get("/tenants", async (req, res) => {
  const { q, take, skip } = pageQuery.parse(req.query);
  const healthFilter = (typeof req.query.health === "string" ? req.query.health.toUpperCase() : "ALL") as TenantHealthFilter;
  const planFilter = typeof req.query.plan === "string" && req.query.plan.trim() ? req.query.plan.trim().toUpperCase() : "";
  const text = q?.trim();
  const contains = { contains: text, mode: "insensitive" as const };
  const where: Prisma.BusinessWhereInput = text
    ? {
        OR: [
          { name: contains },
          { city: contains },
          { category: contains },
          { phone: contains },
          { storeSlug: contains },
          { owner: { is: { email: contains } } },
          { owner: { is: { phone: contains } } },
        ],
      }
    : {};

  const allMatching = await prisma.business.findMany({
    where,
    select: tenantSummarySelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 500,
  });

  const enriched = allMatching.map(toTenantRow);
  const filtered = enriched.filter((r) => {
    if (planFilter && r.planCode !== planFilter) return false;
    return matchesHealthFilter(r, healthFilter);
  });

  const summaryStats = {
    totalTenants: enriched.length,
    activeTenants: enriched.filter((r) => !r.archivedAt && !r.owner.suspended).length,
    archivedTenants: enriched.filter((r) => Boolean(r.archivedAt)).length,
    paidTenants: enriched.filter((r) => r.planCode !== "FREE").length,
    atRiskTenants: enriched.filter((r) => r.health.isAtRisk).length,
    lowCreditTenants: enriched.filter((r) => r.aiCredits <= 10).length,
  };

  res.json({ total: filtered.length, summary: summaryStats, rows: filtered.slice(skip, skip + take) });
});

adminRouter.get("/tenants/export", async (req, res) => {
  const healthFilter = (typeof req.query.health === "string" ? req.query.health.toUpperCase() : "ALL") as TenantHealthFilter;
  const planFilter = typeof req.query.plan === "string" && req.query.plan.trim() ? req.query.plan.trim().toUpperCase() : "";

  const rows = await prisma.business.findMany({
    select: tenantSummarySelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 500,
  });

  const filtered = rows
    .map(toTenantRow)
    .filter((r) => (!planFilter || r.planCode === planFilter) && matchesHealthFilter(r, healthFilter));

  const csv = formatTenantDirectoryCsv(
    filtered.map((r) => ({
      id: r.id,
      name: r.name,
      city: r.city,
      category: r.category,
      ownerName: r.owner.name,
      ownerEmail: r.owner.email,
      ownerPhone: r.owner.phone,
      planCode: r.planCode,
      subscriptionStatus: r.subscriptionStatus,
      aiCredits: r.aiCredits,
      healthScore: r.health.score,
      healthGrade: r.health.grade,
      flags: r.health.flags,
      archived: Boolean(r.archivedAt),
      createdAt: r.createdAt.toISOString(),
    })),
  );

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      action: "ADMIN_TENANTS_EXPORTED",
      targetType: "Business",
      meta: { count: filtered.length, healthFilter, planFilter },
    },
  });

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-tenant-directory.csv"');
  res.send(csv);
});

adminRouter.post("/tenants/:id/override", async (req, res) => {
  const id = z.string().max(60).parse(param(req, "id"));
  const body = z
    .object({
      planCode: z.enum(["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"]).optional(),
      status: z.enum(["ACTIVE", "TRIALING", "PAST_DUE", "CANCELLED"]).optional(),
      billingCycle: z.enum(["MONTHLY", "ANNUAL"]).optional(),
      creditDelta: z.number().int().min(-MAX_OVERRIDE_CREDIT_DELTA).max(MAX_OVERRIDE_CREDIT_DELTA).optional(),
      featureOverrides: z.record(z.string(), z.boolean()).optional(),
      reason: z.string().trim().min(1).max(300),
    })
    .parse(req.body);

  const check = validatePlanOverride(body);
  if (!check.valid) throw new HttpError(400, check.error ?? "Invalid override request");

  const target = await prisma.business.findUnique({
    where: { id },
    include: { subscription: { include: { plan: true } } },
  });
  if (!target) throw notFound("Tenant business");

  let nextPlanId: string | undefined;
  let nextPlanCode: string | undefined;
  if (body.planCode) {
    const plan = await prisma.plan.findUnique({ where: { code: body.planCode } });
    if (!plan) throw notFound("Plan");
    nextPlanId = plan.id;
    nextPlanCode = plan.code;
  }

  const result = await prisma.$transaction(async (tx) => {
    let subscription = target.subscription;
    if (nextPlanId || body.status || body.billingCycle) {
      const resolvedPlanId = nextPlanId ?? target.subscription?.planId;
      if (!resolvedPlanId) {
        const freePlan = await tx.plan.findUnique({ where: { code: "FREE" } });
        if (!freePlan) throw notFound("FREE plan");
        subscription = await tx.subscription.create({
          data: {
            businessId: id,
            planId: freePlan.id,
            status: body.status ?? "ACTIVE",
            billingCycle: body.billingCycle ?? "MONTHLY",
            currentPeriodEnd: new Date(Date.now() + 30 * DAY),
          },
          include: { plan: true },
        });
      } else if (target.subscription) {
        subscription = await tx.subscription.update({
          where: { id: target.subscription.id },
          data: {
            ...(nextPlanId ? { planId: nextPlanId } : {}),
            ...(body.status ? { status: body.status } : {}),
            ...(body.billingCycle ? { billingCycle: body.billingCycle } : {}),
          },
          include: { plan: true },
        });
      } else {
        subscription = await tx.subscription.create({
          data: {
            businessId: id,
            planId: resolvedPlanId,
            status: body.status ?? "ACTIVE",
            billingCycle: body.billingCycle ?? "MONTHLY",
            currentPeriodEnd: new Date(Date.now() + 30 * DAY),
          },
          include: { plan: true },
        });
      }
    }

    let mergedOverrides = (target.featureOverrides ?? {}) as Record<string, boolean>;
    if (body.featureOverrides) {
      mergedOverrides = { ...mergedOverrides, ...body.featureOverrides };
      await tx.business.update({
        where: { id },
        data: { featureOverrides: mergedOverrides },
      });
    }

    let creditResult: { balanceAfter: number; delta: number } | null = null;
    if (body.creditDelta && body.creditDelta !== 0) {
      const adj = await adjustCreditsInTx(tx, id, body.creditDelta, "ADMIN_ADJUST", {
        reason: check.normalizedReason,
        actorId: req.userId,
      });
      creditResult = { balanceAfter: adj.balanceAfter, delta: body.creditDelta };
    }

    await tx.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: id,
        action: "ADMIN_TENANT_OVERRIDE",
        targetType: "Business",
        targetId: id,
        meta: {
          planCode: nextPlanCode ?? null,
          status: body.status ?? null,
          billingCycle: body.billingCycle ?? null,
          creditDelta: body.creditDelta ?? 0,
          featureOverrides: body.featureOverrides ?? null,
          reason: check.normalizedReason,
        },
      },
    });

    return { subscription, featureOverrides: mergedOverrides, creditResult };
  });

  res.json({
    ok: true,
    businessId: id,
    planCode: result.subscription?.plan?.code ?? "FREE",
    status: result.subscription?.status ?? "ACTIVE",
    featureOverrides: result.featureOverrides,
    creditResult: result.creditResult,
    reason: check.normalizedReason,
  });
});

adminRouter.post("/tenants/:id/impersonate", async (req, res) => {
  const id = z.string().max(60).parse(param(req, "id"));
  const body = z
    .object({
      reason: z.string().trim().min(1).max(300),
      ttlMinutes: z.number().int().min(5).max(IMPERSONATION_MAX_TTL_MINUTES).optional(),
    })
    .parse(req.body);

  const target = await prisma.business.findUnique({
    where: { id },
    include: { owner: { select: { id: true, name: true, email: true, phone: true, role: true } } },
  });
  if (!target) throw notFound("Tenant business");

  const guard = evaluateImpersonationGuard({
    actorUserId: req.userId!,
    targetUserId: target.owner.id,
    targetUserRole: target.owner.role,
    reason: body.reason,
    ttlMinutes: body.ttlMinutes,
  });
  if (!guard.allowed) {
    throw new HttpError(guard.code === "PRIVILEGED_TARGET" ? 403 : 400, guard.error ?? "Impersonation blocked");
  }

  const actor = await prisma.user.findUnique({
    where: { id: req.userId! },
    select: { name: true, email: true, phone: true },
  });

  const issued = issueImpersonationToken({
    actorUserId: req.userId!,
    targetUserId: target.owner.id,
    targetBusinessId: target.id,
    ttlMinutes: guard.ttlMinutes,
    secret: config.jwtSecret,
  });

  const record: ImpersonationSessionRecord = {
    sessionId: issued.sessionId,
    actorUserId: req.userId!,
    actorLabel: actor?.name || actor?.email || actor?.phone || "Super Admin",
    targetUserId: target.owner.id,
    targetBusinessId: target.id,
    targetBusinessName: target.name,
    reason: guard.normalizedReason,
    ttlMinutes: guard.ttlMinutes,
    issuedAt: issued.issuedAt,
    expiresAt: issued.expiresAt,
    revokedAt: null,
    revokedById: null,
  };

  const history = await loadImpersonationHistory();
  const nextHistory = [record, ...history].slice(0, IMPERSONATION_MAX_HISTORY);

  await prisma.$transaction([
    prisma.systemSetting.upsert({
      where: { key: IMPERSONATION_SETTING_KEY },
      update: { value: nextHistory as unknown as Prisma.InputJsonValue, updatedById: req.userId },
      create: { key: IMPERSONATION_SETTING_KEY, value: nextHistory as unknown as Prisma.InputJsonValue, updatedById: req.userId },
    }),
    prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: target.id,
        action: "ADMIN_IMPERSONATION_STARTED",
        targetType: "Business",
        targetId: target.id,
        meta: {
          sessionId: issued.sessionId,
          targetUserId: target.owner.id,
          ttlMinutes: guard.ttlMinutes,
          expiresAt: issued.expiresAt,
          reason: guard.normalizedReason,
        },
      },
    }),
  ]);

  res.status(201).json({ session: record, token: issued.token });
});

adminRouter.get("/impersonations", async (_req, res) => {
  const history = await loadImpersonationHistory();
  const now = Date.now();
  const enriched = history.map((s) => ({
    ...s,
    active: !s.revokedAt && new Date(s.expiresAt).getTime() > now,
  }));
  res.json({
    total: enriched.length,
    activeCount: enriched.filter((s) => s.active).length,
    sessions: enriched,
  });
});

adminRouter.post("/impersonations/:sessionId/revoke", async (req, res) => {
  const sessionId = z.string().max(60).parse(param(req, "sessionId"));
  const history = await loadImpersonationHistory();
  const idx = history.findIndex((s) => s.sessionId === sessionId);
  if (idx === -1) throw notFound("Impersonation session");

  const revokedAt = new Date().toISOString();
  const updatedRecord: ImpersonationSessionRecord = {
    ...history[idx],
    revokedAt: history[idx].revokedAt ?? revokedAt,
    revokedById: history[idx].revokedById ?? req.userId ?? null,
  };
  const nextHistory = [...history];
  nextHistory[idx] = updatedRecord;

  await prisma.$transaction([
    prisma.systemSetting.upsert({
      where: { key: IMPERSONATION_SETTING_KEY },
      update: { value: nextHistory as unknown as Prisma.InputJsonValue, updatedById: req.userId },
      create: { key: IMPERSONATION_SETTING_KEY, value: nextHistory as unknown as Prisma.InputJsonValue, updatedById: req.userId },
    }),
    prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: updatedRecord.targetBusinessId,
        action: "ADMIN_IMPERSONATION_REVOKED",
        targetType: "Business",
        targetId: updatedRecord.targetBusinessId,
        meta: { sessionId },
      },
    }),
  ]);

  res.json({ ok: true, session: { ...updatedRecord, active: false } });
});

// 13. P152 — SaaS Revenue Metrics Dashboard (MRR, ARR, Churn, ARPU, AI Margin)
async function buildLiveRevenueMetricsSnapshot(rawWindow: unknown) {
  const windowDays = normalizeRevenueWindow(rawWindow);
  const now = new Date();
  const sixMonthsAgo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1));
  const lookbackStart = new Date(Math.min(sixMonthsAgo.getTime(), now.getTime() - windowDays * 2 * DAY));

  const [subscriptions, payments, creditLedger, totalBusinesses, unitEconSetting] = await Promise.all([
    prisma.subscription.findMany({
      include: { plan: { select: { code: true, name: true, monthlyPrice: true, annualPrice: true } } },
    }),
    prisma.payment.findMany({
      where: { createdAt: { gte: lookbackStart } },
      select: { id: true, amount: true, currency: true, status: true, paidAt: true, createdAt: true },
    }),
    prisma.aiCreditLedger.findMany({
      where: { createdAt: { gte: lookbackStart } },
      select: { delta: true, reason: true, createdAt: true },
    }),
    prisma.business.count(),
    prisma.systemSetting.findUnique({ where: { key: REVENUE_UNIT_ECONOMICS_KEY } }),
  ]);

  return computeSaasRevenueMetrics({
    now,
    windowDays,
    totalBusinesses,
    unitEconomics: normalizeRevenueUnitEconomics(unitEconSetting?.value),
    subscriptions: subscriptions.map((s) => ({
      id: s.id,
      businessId: s.businessId,
      status: s.status,
      billingCycle: s.billingCycle,
      planCode: s.plan.code,
      planName: s.plan.name,
      monthlyPricePaise: s.plan.monthlyPrice,
      annualPricePaise: s.plan.annualPrice,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    })),
    payments: payments.map((p) => ({
      id: p.id,
      amountPaise: p.amount,
      currency: p.currency,
      status: p.status,
      paidAt: p.paidAt,
      createdAt: p.createdAt,
    })),
    creditLedger: creditLedger.map((c) => ({
      delta: c.delta,
      reason: c.reason,
      createdAt: c.createdAt,
    })),
  });
}

adminRouter.get("/revenue-metrics", async (req, res) => {
  const snapshot = await buildLiveRevenueMetricsSnapshot(req.query.window);
  res.json(snapshot);
});

adminRouter.put("/revenue-metrics/unit-economics", async (req, res) => {
  const body = z
    .object({
      aiCostPerCreditPaise: z.number().int().min(0).max(10_000),
      paymentGatewayFeeBps: z.number().int().min(0).max(1_000),
      monthlyInfraOverheadPaise: z.number().int().min(0).max(1_000_000_000),
    })
    .parse(req.body);

  const normalized = normalizeRevenueUnitEconomics(body);
  await prisma.$transaction([
    prisma.systemSetting.upsert({
      where: { key: REVENUE_UNIT_ECONOMICS_KEY },
      update: { value: normalized as unknown as Prisma.InputJsonValue, updatedById: req.userId },
      create: { key: REVENUE_UNIT_ECONOMICS_KEY, value: normalized as unknown as Prisma.InputJsonValue, updatedById: req.userId },
    }),
    prisma.auditLog.create({
      data: {
        actorId: req.userId,
        action: "ADMIN_REVENUE_ECONOMICS_UPDATED",
        targetType: "SystemSetting",
        targetId: REVENUE_UNIT_ECONOMICS_KEY,
        meta: normalized as unknown as Prisma.InputJsonValue,
      },
    }),
  ]);

  res.json({ ok: true, unitEconomics: normalized });
});

adminRouter.get("/revenue-metrics/export", async (req, res) => {
  const snapshot = await buildLiveRevenueMetricsSnapshot(req.query.window);
  const csv = formatRevenueMetricsCsv(snapshot);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      action: "ADMIN_REVENUE_EXPORTED",
      targetType: "Business",
      meta: { windowDays: snapshot.windowDays, mrrPaise: snapshot.kpis.mrrPaise },
    },
  });

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="depioro-revenue-metrics-${snapshot.windowDays}d.csv"`);
  res.send(csv);
});

// 14. P153 — Feature Flags & Staged Rollout Manager
async function loadFeatureFlags(): Promise<FeatureFlagRecord[]> {
  const setting = await prisma.systemSetting.findUnique({ where: { key: FEATURE_FLAGS_SETTING_KEY } });
  return normalizeFeatureFlagsStore(setting?.value);
}

async function persistFeatureFlags(flags: FeatureFlagRecord[], actorId: string | undefined, action: string, targetId: string, meta: Record<string, unknown>) {
  await prisma.$transaction([
    prisma.systemSetting.upsert({
      where: { key: FEATURE_FLAGS_SETTING_KEY },
      update: { value: flags as unknown as Prisma.InputJsonValue, updatedById: actorId },
      create: { key: FEATURE_FLAGS_SETTING_KEY, value: flags as unknown as Prisma.InputJsonValue, updatedById: actorId },
    }),
    prisma.auditLog.create({
      data: {
        actorId,
        action,
        targetType: "FeatureFlag",
        targetId,
        meta: meta as Prisma.InputJsonValue,
      },
    }),
  ]);
}

adminRouter.get("/feature-flags", async (_req, res) => {
  const flags = await loadFeatureFlags();
  res.json({ summary: summarizeFeatureFlags(flags), flags });
});

adminRouter.get("/feature-flags/export", async (req, res) => {
  const flags = await loadFeatureFlags();
  const csv = formatFeatureFlagsCsv(flags);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      action: "ADMIN_FEATURE_FLAGS_EXPORTED",
      targetType: "FeatureFlag",
      meta: { count: flags.length },
    },
  });
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-feature-flags.csv"');
  res.send(csv);
});

adminRouter.post("/feature-flags", async (req, res) => {
  const body = z
    .object({
      key: z.string().trim().min(1).max(60),
      name: z.string().trim().min(1).max(80),
      description: z.string().trim().max(300).optional(),
      enabled: z.boolean().optional(),
      rolloutPercentage: z.number().int().min(0).max(100).optional(),
      targetPlans: z.array(z.string()).optional(),
      allowBusinessIds: z.array(z.string()).optional(),
      denyBusinessIds: z.array(z.string()).optional(),
    })
    .parse(req.body);

  const check = validateFeatureFlagInput({ ...body, updatedById: req.userId });
  if (!check.valid) throw new HttpError(400, check.error);

  const flags = await loadFeatureFlags();
  const next = [check.record, ...flags.filter((f) => f.key !== check.record.key)].sort((a, b) => a.key.localeCompare(b.key));
  await persistFeatureFlags(next, req.userId, "ADMIN_FEATURE_FLAG_UPSERTED", check.record.key, {
    enabled: check.record.enabled,
    rolloutPercentage: check.record.rolloutPercentage,
    targetPlans: check.record.targetPlans,
  });

  res.status(201).json(check.record);
});

adminRouter.patch("/feature-flags/:key", async (req, res) => {
  const key = z.string().trim().toLowerCase().max(60).parse(param(req, "key"));
  const body = z
    .object({
      name: z.string().trim().min(1).max(80).optional(),
      description: z.string().trim().max(300).optional(),
      enabled: z.boolean().optional(),
      rolloutPercentage: z.number().int().min(0).max(100).optional(),
      targetPlans: z.array(z.string()).optional(),
      allowBusinessIds: z.array(z.string()).optional(),
      denyBusinessIds: z.array(z.string()).optional(),
    })
    .parse(req.body);

  const flags = await loadFeatureFlags();
  const existing = flags.find((f) => f.key === key);
  if (!existing) throw notFound("Feature flag");

  const check = validateFeatureFlagInput({
    key,
    name: body.name ?? existing.name,
    description: body.description ?? existing.description,
    enabled: body.enabled ?? existing.enabled,
    rolloutPercentage: body.rolloutPercentage ?? existing.rolloutPercentage,
    targetPlans: body.targetPlans ?? existing.targetPlans,
    allowBusinessIds: body.allowBusinessIds ?? existing.allowBusinessIds,
    denyBusinessIds: body.denyBusinessIds ?? existing.denyBusinessIds,
    updatedById: req.userId,
  });
  if (!check.valid) throw new HttpError(400, check.error);

  const next = flags.map((f) => (f.key === key ? check.record : f));
  await persistFeatureFlags(next, req.userId, "ADMIN_FEATURE_FLAG_UPDATED", key, {
    enabled: check.record.enabled,
    rolloutPercentage: check.record.rolloutPercentage,
    targetPlans: check.record.targetPlans,
    allowCount: check.record.allowBusinessIds.length,
    denyCount: check.record.denyBusinessIds.length,
  });

  res.json(check.record);
});

adminRouter.delete("/feature-flags/:key", async (req, res) => {
  const key = z.string().trim().toLowerCase().max(60).parse(param(req, "key"));
  const flags = await loadFeatureFlags();
  if (!flags.some((f) => f.key === key)) throw notFound("Feature flag");

  const next = flags.filter((f) => f.key !== key);
  await persistFeatureFlags(next, req.userId, "ADMIN_FEATURE_FLAG_DELETED", key, { key });
  res.json({ ok: true, key });
});

adminRouter.post("/feature-flags/:key/evaluate", async (req, res) => {
  const key = z.string().trim().toLowerCase().max(60).parse(param(req, "key"));
  const body = z
    .object({
      businessId: z.string().trim().min(1).max(80),
      planCode: z.enum(VALID_FLAG_PLANS).optional(),
    })
    .parse(req.body);

  const flags = await loadFeatureFlags();
  const flag = flags.find((f) => f.key === key);
  if (!flag) throw notFound("Feature flag");

  let planCode = body.planCode;
  if (!planCode) {
    const biz = await prisma.business.findUnique({
      where: { id: body.businessId },
      select: { subscription: { select: { plan: { select: { code: true } } } } },
    });
    planCode = (biz?.subscription?.plan?.code as (typeof VALID_FLAG_PLANS)[number] | undefined) ?? "FREE";
  }

  res.json(evaluateFeatureFlag(flag, { businessId: body.businessId, planCode }));
});

// 15. P154 — AI Provider Cost & Token Usage Monitor
async function buildLiveAiMonitorReport(rawWindow: unknown) {
  const windowDays = normalizeAiMonitorWindow(rawWindow);
  const now = new Date();
  const windowStart = new Date(now.getTime() - windowDays * DAY);

  const [ledgerRows, budgetSetting] = await Promise.all([
    prisma.aiCreditLedger.findMany({
      where: { createdAt: { gte: windowStart } },
      select: {
        businessId: true,
        delta: true,
        reason: true,
        meta: true,
        createdAt: true,
        business: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 5000,
    }),
    prisma.systemSetting.findUnique({ where: { key: AI_PROVIDER_BUDGET_KEY } }),
  ]);

  const activeProvider = config.ai.geminiApiKey ? "gemini" : aiLive() ? "claude" : "mock";
  const activeModel = config.ai.geminiApiKey ? config.ai.geminiModel : config.ai.model;

  return computeAiProviderUsageReport({
    now,
    windowDays,
    activeProvider,
    activeModel,
    budget: normalizeAiProviderBudget(budgetSetting?.value),
    ledgerRows: ledgerRows.map((r) => ({
      businessId: r.businessId,
      businessName: r.business.name,
      delta: r.delta,
      reason: r.reason,
      meta: r.meta,
      createdAt: r.createdAt,
    })),
  });
}

adminRouter.get("/ai-monitor", async (req, res) => {
  const report = await buildLiveAiMonitorReport(req.query.window);
  res.json(report);
});

adminRouter.put("/ai-monitor/budget", async (req, res) => {
  const body = z
    .object({
      monthlyBudgetPaise: z.number().int().min(10_000).max(1_000_000_000),
      alertThresholdPct: z.number().int().min(10).max(100),
      usdToInr: z.number().int().min(50).max(150),
    })
    .parse(req.body);

  const normalized = normalizeAiProviderBudget(body);
  await prisma.$transaction([
    prisma.systemSetting.upsert({
      where: { key: AI_PROVIDER_BUDGET_KEY },
      update: { value: normalized as unknown as Prisma.InputJsonValue, updatedById: req.userId },
      create: { key: AI_PROVIDER_BUDGET_KEY, value: normalized as unknown as Prisma.InputJsonValue, updatedById: req.userId },
    }),
    prisma.auditLog.create({
      data: {
        actorId: req.userId,
        action: "ADMIN_AI_BUDGET_UPDATED",
        targetType: "SystemSetting",
        targetId: AI_PROVIDER_BUDGET_KEY,
        meta: normalized as unknown as Prisma.InputJsonValue,
      },
    }),
  ]);

  res.json({ ok: true, budget: normalized });
});

adminRouter.get("/ai-monitor/export", async (req, res) => {
  const report = await buildLiveAiMonitorReport(req.query.window);
  const csv = formatAiMonitorCsv(report);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      action: "ADMIN_AI_MONITOR_EXPORTED",
      targetType: "AiCreditLedger",
      meta: { windowDays: report.windowDays, totalCalls: report.kpis.totalCalls },
    },
  });
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="depioro-ai-monitor-${report.windowDays}d.csv"`);
  res.send(csv);
});

// 16. P155 — Queue, Webhook & Integration Health Dashboard (Dead-Letter Replay)
async function buildLiveOpsHealthSnapshot(rawHours: unknown) {
  const windowHours = normalizeOpsHealthWindow(rawHours);
  const since = new Date(Date.now() - windowHours * 3600_000);

  const [
    deliveries,
    paymentEventsCount,
    socialPostsFailed,
    googlePostsFailed,
    messagesFailed,
    gbpCount,
    metaCount,
    recentFailedDeliveries,
  ] = await Promise.all([
    prisma.webhookDelivery.findMany({
      where: { createdAt: { gte: since } },
      select: { id: true, event: true, ok: true, statusCode: true, durationMs: true, error: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 1000,
    }),
    prisma.paymentWebhookEvent.count({ where: { createdAt: { gte: since } } }),
    prisma.socialPost.count({ where: { status: "FAILED", updatedAt: { gte: since } } }),
    prisma.googlePost.count({ where: { status: "FAILED", createdAt: { gte: since } } }),
    prisma.messageLog.count({ where: { status: "FAILED", createdAt: { gte: since } } }),
    prisma.business.count({ where: { gbpRefreshToken: { not: null }, gbpLocation: { not: null } } }),
    prisma.business.count({ where: { metaAccessToken: { not: null }, metaPageId: { not: null } } }),
    prisma.webhookDelivery.findMany({
      where: { ok: false },
      select: { id: true, webhookId: true, businessId: true, event: true, statusCode: true, durationMs: true, error: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
  ]);

  const queue = evaluateQueueHealth(jobQueue.getStats());
  const webhooks = evaluateWebhookDeliveryHealth({ deliveries, paymentEventsCount });
  const integrations = evaluateIntegrationHealth([
    { key: "ai", name: "DEPIORO AI Gemini", configured: aiLive(), detail: config.ai.geminiApiKey ? `Gemini (${config.ai.geminiModel})` : `Claude (${config.ai.model})`, critical: true },
    { key: "razorpay", name: "Razorpay Payments", configured: Boolean(config.razorpay.keyId && config.razorpay.keySecret), detail: config.razorpay.keyId ? "Live API key configured" : "Sandbox mode active" },
    { key: "google_places", name: "Google Places & Maps", configured: Boolean(config.googlePlacesKey), detail: "Competitor & keyword rank tracking" },
    { key: "google_gbp", name: "Google Business Profile OAuth", configured: Boolean(config.google.clientId && config.google.clientSecret), detail: `${gbpCount} businesses connected` },
    { key: "meta", name: "Meta / Facebook / Instagram", configured: Boolean(config.social.provider === "meta"), detail: `${metaCount} businesses connected` },
    { key: "whatsapp", name: "WhatsApp / Twilio", configured: config.whatsapp.provider !== "mock", detail: `Provider: ${config.whatsapp.provider}` },
    { key: "email", name: "Email Delivery", configured: config.email.provider !== "mock", detail: `Provider: ${config.email.provider}` },
  ]);

  const failedTotal = socialPostsFailed + googlePostsFailed + messagesFailed;
  const failedJobsSeverity = failedTotal >= 10 ? "CRITICAL" : failedTotal > 0 ? "DEGRADED" : "HEALTHY";
  const overallStatus = computeOpsHealthOverallStatus([queue.status, webhooks.status, integrations.status, failedJobsSeverity]);

  return {
    snapshot: {
      windowHours,
      generatedAt: new Date().toISOString(),
      overallStatus,
      queue,
      webhooks,
      integrations,
      failedJobs: { socialPostsFailed, googlePostsFailed, messagesFailed },
    },
    recentFailedDeliveries,
  };
}

adminRouter.get("/ops-health", async (req, res) => {
  const { snapshot, recentFailedDeliveries } = await buildLiveOpsHealthSnapshot(req.query.hours);
  res.json({ ...snapshot, recentFailedDeliveries });
});

adminRouter.post("/ops-health/webhooks/:id/replay", async (req, res) => {
  const id = z.string().trim().min(1).max(80).parse(param(req, "id"));
  const delivery = await prisma.webhookDelivery.findUnique({ where: { id } });
  if (!delivery) throw notFound("Webhook delivery");

  const replayed = await prisma.webhookDelivery.create({
    data: {
      webhookId: delivery.webhookId,
      businessId: delivery.businessId,
      event: delivery.event,
      payload: delivery.payload as Prisma.InputJsonValue,
      statusCode: 202,
      ok: true,
      durationMs: 0,
      responseBody: "Queued for replay by Super Admin",
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: delivery.businessId,
      action: "ADMIN_WEBHOOK_REPLAYED",
      targetType: "WebhookDelivery",
      targetId: id,
      meta: { event: delivery.event, replayDeliveryId: replayed.id },
    },
  });

  res.status(201).json({ ok: true, originalId: id, replayDelivery: replayed });
});

adminRouter.post("/ops-health/dead-letters/dismiss", async (req, res) => {
  const body = z
    .object({
      jobName: z.string().trim().min(1).max(120),
      failedAt: z.string().trim().max(60).optional(),
    })
    .parse(req.body);

  const dismissed = jobQueue.dismissDeadLetter(body.jobName, body.failedAt);
  if (!dismissed) throw notFound("Dead-letter job entry");

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      action: "ADMIN_DEAD_LETTER_DISMISSED",
      targetType: "JobQueue",
      targetId: body.jobName,
      meta: { failedAt: body.failedAt ?? null },
    },
  });

  res.json({ ok: true, dismissed: true, jobName: body.jobName });
});

adminRouter.get("/ops-health/export", async (req, res) => {
  const { snapshot } = await buildLiveOpsHealthSnapshot(req.query.hours);
  const csv = formatOpsHealthCsv(snapshot);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      action: "ADMIN_OPS_HEALTH_EXPORTED",
      targetType: "OpsHealth",
      meta: { windowHours: snapshot.windowHours, overallStatus: snapshot.overallStatus },
    },
  });
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="depioro-ops-health-${snapshot.windowHours}h.csv"`);
  res.send(csv);
});

// 17. P158 — Knowledge Base & Walkthrough Management
async function loadAdminKbStore() {
  const rows = await prisma.systemSetting.findMany({
    where: { key: { in: [KB_ARTICLES_SETTING_KEY, KB_WALKTHROUGHS_SETTING_KEY] } },
  });
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    articles: normalizeKbArticles(map.get(KB_ARTICLES_SETTING_KEY)),
    walkthroughs: normalizeWalkthroughs(map.get(KB_WALKTHROUGHS_SETTING_KEY)),
  };
}

adminRouter.get("/kb", async (_req, res) => {
  const { articles, walkthroughs } = await loadAdminKbStore();
  const summary = computeKbSummary(articles, walkthroughs);
  const categories = KB_CATEGORIES.map((id) => ({
    id,
    label: KB_CATEGORY_LABELS[id],
    count: summary.categoryCounts[id],
  }));
  res.json({ articles, walkthroughs, categories, summary });
});

adminRouter.post("/kb/articles", async (req, res) => {
  const check = validateKbArticleInput(req.body);
  if (!check.ok) throw new HttpError(400, check.reason);

  const { articles } = await loadAdminKbStore();
  const existing = articles.find((a) => a.slug === check.value.slug);
  const record: KbArticle = {
    slug: check.value.slug,
    title: check.value.title,
    category: check.value.category as KbArticle["category"],
    summary: check.value.summary,
    body: check.value.body,
    steps: check.value.steps ?? [],
    tags: check.value.tags ?? [],
    published: check.value.published !== false,
    helpfulCount: existing?.helpfulCount ?? 0,
    notHelpfulCount: existing?.notHelpfulCount ?? 0,
    updatedAt: new Date().toISOString(),
  };

  const next = existing
    ? articles.map((a) => (a.slug === record.slug ? record : a))
    : [record, ...articles];

  await prisma.$transaction([
    prisma.systemSetting.upsert({
      where: { key: KB_ARTICLES_SETTING_KEY },
      update: { value: next as unknown as Prisma.InputJsonValue, updatedById: req.userId },
      create: { key: KB_ARTICLES_SETTING_KEY, value: next as unknown as Prisma.InputJsonValue, updatedById: req.userId },
    }),
    prisma.auditLog.create({
      data: {
        actorId: req.userId,
        action: existing ? "ADMIN_KB_ARTICLE_UPDATED" : "ADMIN_KB_ARTICLE_CREATED",
        targetType: "KnowledgeBaseArticle",
        targetId: record.slug,
        meta: { category: record.category, published: record.published },
      },
    }),
  ]);

  res.status(existing ? 200 : 201).json({ ok: true, article: record });
});

adminRouter.delete("/kb/articles/:slug", async (req, res) => {
  const slug = z.string().trim().toLowerCase().max(80).parse(param(req, "slug"));
  const { articles } = await loadAdminKbStore();
  if (!articles.some((a) => a.slug === slug)) throw notFound("Knowledge base article");

  const next = articles.filter((a) => a.slug !== slug);
  await prisma.$transaction([
    prisma.systemSetting.upsert({
      where: { key: KB_ARTICLES_SETTING_KEY },
      update: { value: next as unknown as Prisma.InputJsonValue, updatedById: req.userId },
      create: { key: KB_ARTICLES_SETTING_KEY, value: next as unknown as Prisma.InputJsonValue, updatedById: req.userId },
    }),
    prisma.auditLog.create({
      data: {
        actorId: req.userId,
        action: "ADMIN_KB_ARTICLE_DELETED",
        targetType: "KnowledgeBaseArticle",
        targetId: slug,
        meta: { slug },
      },
    }),
  ]);

  res.json({ ok: true, slug });
});

adminRouter.get("/kb/export", async (req, res) => {
  const { articles } = await loadAdminKbStore();
  const csv = formatKbCsv(articles);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      action: "ADMIN_KB_EXPORTED",
      targetType: "KnowledgeBaseArticle",
      meta: { count: articles.length },
    },
  });
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-knowledge-base.csv"');
  res.send(csv);
});

// 18. P159 — Platform Announcements, Maintenance Banner & Changelog
async function loadAdminAnnouncementsStore() {
  const rows = await prisma.systemSetting.findMany({
    where: {
      key: { in: [PLATFORM_MAINTENANCE_KEY, PLATFORM_ANNOUNCEMENTS_KEY, PLATFORM_CHANGELOG_KEY] },
    },
  });
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    maintenance: normalizeMaintenanceBanner(map.get(PLATFORM_MAINTENANCE_KEY)),
    announcements: normalizeAnnouncements(map.get(PLATFORM_ANNOUNCEMENTS_KEY)),
    changelog: normalizeChangelog(map.get(PLATFORM_CHANGELOG_KEY)),
  };
}

adminRouter.get("/announcements", async (_req, res) => {
  const store = await loadAdminAnnouncementsStore();
  res.json({ ...store, summary: computeAnnouncementsSummary(store) });
});

adminRouter.put("/announcements/maintenance", async (req, res) => {
  const normalized = {
    ...normalizeMaintenanceBanner(req.body),
    updatedAt: new Date().toISOString(),
  };

  await prisma.$transaction([
    prisma.systemSetting.upsert({
      where: { key: PLATFORM_MAINTENANCE_KEY },
      update: { value: normalized as unknown as Prisma.InputJsonValue, updatedById: req.userId },
      create: { key: PLATFORM_MAINTENANCE_KEY, value: normalized as unknown as Prisma.InputJsonValue, updatedById: req.userId },
    }),
    prisma.auditLog.create({
      data: {
        actorId: req.userId,
        action: "ADMIN_MAINTENANCE_BANNER_UPDATED",
        targetType: "SystemSetting",
        targetId: PLATFORM_MAINTENANCE_KEY,
        meta: { enabled: normalized.enabled, severity: normalized.severity },
      },
    }),
  ]);

  res.json({ ok: true, maintenance: normalized });
});

adminRouter.post("/announcements/items", async (req, res) => {
  const check = validateAnnouncementInput(req.body);
  if (!check.ok) throw new HttpError(400, check.reason);

  const { announcements } = await loadAdminAnnouncementsStore();
  const existing = announcements.find((a) => a.id === check.value.id);
  const record: PlatformAnnouncement = {
    ...check.value,
    updatedAt: new Date().toISOString(),
  };
  const next = existing
    ? announcements.map((a) => (a.id === record.id ? record : a))
    : [record, ...announcements];

  await prisma.$transaction([
    prisma.systemSetting.upsert({
      where: { key: PLATFORM_ANNOUNCEMENTS_KEY },
      update: { value: next as unknown as Prisma.InputJsonValue, updatedById: req.userId },
      create: { key: PLATFORM_ANNOUNCEMENTS_KEY, value: next as unknown as Prisma.InputJsonValue, updatedById: req.userId },
    }),
    prisma.auditLog.create({
      data: {
        actorId: req.userId,
        action: existing ? "ADMIN_ANNOUNCEMENT_UPDATED" : "ADMIN_ANNOUNCEMENT_CREATED",
        targetType: "PlatformAnnouncement",
        targetId: record.id,
        meta: { severity: record.severity, active: record.active },
      },
    }),
  ]);

  res.status(existing ? 200 : 201).json({ ok: true, announcement: record });
});

adminRouter.delete("/announcements/items/:id", async (req, res) => {
  const id = z.string().trim().toLowerCase().max(80).parse(param(req, "id"));
  const { announcements } = await loadAdminAnnouncementsStore();
  if (!announcements.some((a) => a.id === id)) throw notFound("Announcement");

  const next = announcements.filter((a) => a.id !== id);
  await prisma.$transaction([
    prisma.systemSetting.upsert({
      where: { key: PLATFORM_ANNOUNCEMENTS_KEY },
      update: { value: next as unknown as Prisma.InputJsonValue, updatedById: req.userId },
      create: { key: PLATFORM_ANNOUNCEMENTS_KEY, value: next as unknown as Prisma.InputJsonValue, updatedById: req.userId },
    }),
    prisma.auditLog.create({
      data: {
        actorId: req.userId,
        action: "ADMIN_ANNOUNCEMENT_DELETED",
        targetType: "PlatformAnnouncement",
        targetId: id,
        meta: { id },
      },
    }),
  ]);

  res.json({ ok: true, id });
});

adminRouter.post("/announcements/changelog", async (req, res) => {
  const check = validateChangelogInput(req.body);
  if (!check.ok) throw new HttpError(400, check.reason);

  const { changelog } = await loadAdminAnnouncementsStore();
  const existing = changelog.find((c) => c.id === check.value.id);
  const record: ChangelogEntry = {
    ...check.value,
    updatedAt: new Date().toISOString(),
  };
  const next = (existing
    ? changelog.map((c) => (c.id === record.id ? record : c))
    : [record, ...changelog]
  ).sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));

  await prisma.$transaction([
    prisma.systemSetting.upsert({
      where: { key: PLATFORM_CHANGELOG_KEY },
      update: { value: next as unknown as Prisma.InputJsonValue, updatedById: req.userId },
      create: { key: PLATFORM_CHANGELOG_KEY, value: next as unknown as Prisma.InputJsonValue, updatedById: req.userId },
    }),
    prisma.auditLog.create({
      data: {
        actorId: req.userId,
        action: existing ? "ADMIN_CHANGELOG_UPDATED" : "ADMIN_CHANGELOG_CREATED",
        targetType: "ChangelogEntry",
        targetId: record.id,
        meta: { version: record.version, type: record.type, published: record.published },
      },
    }),
  ]);

  res.status(existing ? 200 : 201).json({ ok: true, entry: record });
});

adminRouter.delete("/announcements/changelog/:id", async (req, res) => {
  const id = z.string().trim().toLowerCase().max(80).parse(param(req, "id"));
  const { changelog } = await loadAdminAnnouncementsStore();
  if (!changelog.some((c) => c.id === id)) throw notFound("Changelog entry");

  const next = changelog.filter((c) => c.id !== id);
  await prisma.$transaction([
    prisma.systemSetting.upsert({
      where: { key: PLATFORM_CHANGELOG_KEY },
      update: { value: next as unknown as Prisma.InputJsonValue, updatedById: req.userId },
      create: { key: PLATFORM_CHANGELOG_KEY, value: next as unknown as Prisma.InputJsonValue, updatedById: req.userId },
    }),
    prisma.auditLog.create({
      data: {
        actorId: req.userId,
        action: "ADMIN_CHANGELOG_DELETED",
        targetType: "ChangelogEntry",
        targetId: id,
        meta: { id },
      },
    }),
  ]);

  res.json({ ok: true, id });
});

adminRouter.get("/announcements/export", async (req, res) => {
  const { announcements, changelog } = await loadAdminAnnouncementsStore();
  const csv = formatAnnouncementsCsv({ announcements, changelog });
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      action: "ADMIN_ANNOUNCEMENTS_EXPORTED",
      targetType: "PlatformAnnouncement",
      meta: { announcements: announcements.length, changelog: changelog.length },
    },
  });
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-announcements-changelog.csv"');
  res.send(csv);
});

// 19. P160 — Super Admin RBAC, Audit Export & Support SLA Verification
adminRouter.get("/posture", async (_req, res) => {
  const posture = getAdminSupportPosture();
  const qa = runAdminSupportVerificationSuite();
  res.json({
    posture,
    qa,
    checkedAt: new Date().toISOString(),
  });
});

adminRouter.get("/posture/export", async (req, res) => {
  const posture = getAdminSupportPosture();
  const qa = runAdminSupportVerificationSuite();
  const csv = formatAdminPostureCsv({ posture, qa });
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      action: "ADMIN_POSTURE_EXPORTED",
      targetType: "AdminSupportPosture",
      meta: { score: posture.score, qaPassed: qa.passed, qaTotal: qa.total },
    },
  });
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-admin-support-posture-qa.csv"');
  res.send(csv);
});
