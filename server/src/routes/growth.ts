import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { biz } from "../lib/auth.js";
import {
  buildCanonicalNap,
  CITATION_DIRECTORIES,
  compareNapAgainstCanonical,
  DIRECTORY_KEYS,
  evaluateCitationPortfolio,
  formatCitationsCsv,
  type CitationStatus,
  type StoredCitationInput,
} from "../lib/citations.js";
import {
  buildCompetitorRadar,
  formatCompetitorRadarCsv,
  type CompetitorEntityInput,
} from "../lib/competitorRadar.js";
import { upcomingFestivals } from "../lib/festivals.js";
import {
  computeGeoGridMetrics,
  formatGeoGridCsv,
  generateGeoGridPoints,
  simulateGeoGridRank,
  type GeoGridPointResult,
  type GeoGridSize,
} from "../lib/geoGrid.js";
import { HttpError, notFound, param } from "../lib/http.js";
import { publicId } from "../lib/ids.js";
import {
  clusterTrackedKeywords,
  discoverLocalKeywordIdeas,
  formatKeywordClustersCsv,
} from "../lib/keywordClusters.js";
import { buildLocalSeoSchemaBundle } from "../lib/localSchema.js";
import { evaluateLocalSeoAudit, formatLocalSeoAuditMarkdown } from "../lib/localSeoAudit.js";
import {
  classifyRankMovement,
  normalizeRankSchedule,
  summarizeRankHistory,
} from "../lib/rankAlerts.js";
import { requireWorkspacePermission } from "../lib/rbac.js";
import {
  buildCampaignSlug,
  buildReviewRequestMessage,
  computeCampaignFunnelMetrics,
  REVIEW_CAMPAIGN_CHANNELS,
} from "../lib/reviewFunnel.js";
import { evaluateReputationHealth, formatReviewsIntelligenceCsv } from "../lib/reviewIntelligence.js";
import { reviewLinkOf } from "../lib/reviewLink.js";
import {
  buildPrintableKitHtml,
  QR_KIT_COPY,
  QR_KIT_FORMATS,
  QR_KIT_THEMES,
  resolveQrKitConfig,
} from "../lib/reviewPosterKit.js";
import { evaluateEscalationSla, evaluateReviewRouting, normalizeReviewPolicy } from "../lib/reviewSla.js";
import {
  normalizeBrandVoice,
  renderReviewTemplate,
  REVIEW_REPLY_LANGUAGES,
  REVIEW_REPLY_TONES,
  REVIEW_TEMPLATE_CATEGORIES,
  STARTER_REVIEW_TEMPLATES,
  TEMPLATE_VARIABLES,
} from "../lib/reviewTemplates.js";
import {
  aggregateMultiPlatformReviews,
  buildExternalReviewKey,
  normalizePlatformConnections,
  normalizePlatformId,
  parseBulkReviewsCsv,
  REVIEW_PLATFORM_IDS,
  REVIEW_PLATFORMS,
  sanitizePlatformUrl,
  type ReviewPlatformId,
} from "../lib/reviewAggregator.js";
import {
  benchmarkReviewsAgainstCompetitors,
  computeReviewVelocity,
  formatReviewBenchmarkCsv,
  normalizeVelocityGoal,
} from "../lib/reviewVelocity.js";
import {
  buildReputationExecutiveReport,
  formatReputationReportMarkdown,
  renderReputationReportHtml,
  type ReputationWhiteLabelInput,
} from "../lib/reputationReport.js";
import {
  buildReviewWidgetPayload,
  generateWidgetEmbedSnippets,
  normalizeReviewWidgetConfig,
  WIDGET_LAYOUTS,
  WIDGET_THEMES,
} from "../lib/reviewWidget.js";
import {
  buildLocalSeoExecutiveReport,
  formatLocalSeoExecutiveReportMarkdown,
  renderLocalSeoExecutiveReportHtml,
  type WhiteLabelBrandingInput,
} from "../lib/localSeoReport.js";
import { buildLocalSeoActionPlan, formatSeoActionPlanMarkdown } from "../lib/seoActionPlan.js";
import { findCompetitors, placesEnabled, rankForKeyword, type CompetitorRow } from "../providers/places.js";
import { competitorInsights, keywordIdeas, reviewReplies, type Lang } from "../services/ai.js";
import { withAiCredits } from "../services/credits.js";
import { buildDailyReport, sendDailyReport } from "../services/dailyReport.js";
import { scoreLabel } from "../services/googleScore.js";
import { runKeywordRankCheck } from "../services/rankTracker.js";
import { sendWhatsApp } from "../services/notify.js";
import { postReplyToGoogle, syncReviews } from "../services/reviews.js";
import { gbpConnected } from "../providers/googleBusiness.js";
import { sampleCompetitors } from "../services/sampleGoogle.js";

/** Dhanda-style growth tools: overview, reviews inbox, competitors, keyword ranks, daily report. */
export const growthRouter = Router();

const langOf = (b: { aiLanguage: string }): Lang => (["hinglish", "hindi", "english"].includes(b.aiLanguage) ? (b.aiLanguage as Lang) : "hinglish");
const categoryOf = (b: { googleCategory: string | null; category: string | null }) =>
  (b.googleCategory ?? b.category ?? "shop").replace(/\s*\/.*$/, "").replace(/kirana/i, "kirana store").trim();

// ---------------------------------------------------------------- overview (AI home)

growthRouter.get("/overview", async (req, res) => {
  const b = biz(req);
  const monthAgo = new Date(Date.now() - 30 * 86400_000);
  const [audits, reviewsTotal, reviewsPending, avgRating, keywords, snapshot, posts, report] = await Promise.all([
    prisma.googleAudit.findMany({ where: { businessId: b.id }, orderBy: { createdAt: "desc" }, take: 2 }),
    prisma.googleReview.count({ where: { businessId: b.id } }),
    prisma.googleReview.count({ where: { businessId: b.id, replyStatus: { not: "REPLIED" } } }),
    prisma.googleReview.aggregate({ where: { businessId: b.id }, _avg: { rating: true } }),
    prisma.keywordRank.findMany({ where: { businessId: b.id } }),
    prisma.competitorSnapshot.findFirst({ where: { businessId: b.id }, orderBy: { createdAt: "desc" } }),
    prisma.socialPost.count({ where: { businessId: b.id, status: "PUBLISHED", publishedAt: { gte: monthAgo } } }),
    prisma.automationRule.findUnique({ where: { businessId_type: { businessId: b.id, type: "DAILY_REPORT" } } }),
  ]);
  const latest = audits[0] ?? null;
  const rows = (snapshot?.rows as unknown as CompetitorRow[] | undefined) ?? [];
  const you = snapshot?.you as { rating: number | null; reviewCount: number } | undefined;
  const ratingRank = you ? 1 + rows.filter((r) => (r.rating ?? 0) > (you.rating ?? 0)).length : null;
  res.json({
    google: latest
      ? { score: latest.score, label: scoreLabel(latest.score), change: audits[1] ? latest.score - audits[1].score : null, checkedAt: latest.createdAt, breakdown: latest.breakdown, profile: latest.profile }
      : null,
    reviews: { total: reviewsTotal, pending: reviewsPending, avgRating: avgRating._avg.rating },
    keywords: { total: keywords.length, top3: keywords.filter((k) => k.rank != null && k.rank <= 3).length, checked: keywords.filter((k) => k.checkedAt).length },
    competitors: snapshot ? { count: rows.length, ratingRank, sample: snapshot.sample, checkedAt: snapshot.createdAt } : null,
    postsLast30Days: posts,
    nextFestival: upcomingFestivals(60)[0] ?? null,
    dailyReport: { enabled: report?.enabled ?? false, hour: (report?.config as { hour?: number } | null)?.hour ?? 9 },
    google_connected: Boolean(b.googlePlaceId),
    placesEnabled: placesEnabled(),
  });
});

// ---------------------------------------------------------------- reviews inbox

growthRouter.get("/reviews", async (req, res) => {
  const b = biz(req);
  const { status, source } = z
    .object({
      status: z.enum(["PENDING", "DRAFTED", "REPLIED"]).optional(),
      source: z.string().trim().min(1).max(32).optional(),
    })
    .parse(req.query);
  const normalizedSource = source ? normalizePlatformId(source) : undefined;
  const [reviews, counts, sourceGroups] = await Promise.all([
    prisma.googleReview.findMany({
      where: {
        businessId: b.id,
        ...(status ? { replyStatus: status } : {}),
        ...(normalizedSource ? { source: normalizedSource } : {}),
      },
      orderBy: [{ reviewedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      take: 200,
    }),
    prisma.googleReview.groupBy({
      by: ["replyStatus"],
      where: { businessId: b.id, ...(normalizedSource ? { source: normalizedSource } : {}) },
      _count: true,
    }),
    prisma.googleReview.groupBy({ by: ["source"], where: { businessId: b.id }, _count: true }),
  ]);
  res.json({
    reviews,
    counts: Object.fromEntries(counts.map((c) => [c.replyStatus, c._count])),
    sourceCounts: Object.fromEntries(sourceGroups.map((g) => [normalizePlatformId(g.source), g._count])),
    mapsUrl: b.googleMapsUrl,
    canSync: gbpConnected(b) || (placesEnabled() && Boolean(b.googlePlaceId)),
    gbpConnected: gbpConnected(b),
  });
});

growthRouter.get("/reviews/intelligence", async (req, res) => {
  const b = biz(req);
  const reviews = await prisma.googleReview.findMany({
    where: { businessId: b.id },
    orderBy: [{ reviewedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    take: 500,
  });
  res.json({
    generatedAt: new Date().toISOString(),
    report: evaluateReputationHealth(reviews),
  });
});

growthRouter.get("/reviews/export", async (req, res) => {
  const b = biz(req);
  const reviews = await prisma.googleReview.findMany({
    where: { businessId: b.id },
    orderBy: [{ reviewedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    take: 500,
  });
  const report = evaluateReputationHealth(reviews);
  const slug = b.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "business";
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${slug}-reviews-intelligence.csv"`);
  res.send(formatReviewsIntelligenceCsv(report.analyzedReviews));
});

growthRouter.get("/reviews/automation", async (req, res) => {
  const b = biz(req);
  const [rule, reviews] = await Promise.all([
    prisma.automationRule.findUnique({ where: { businessId_type: { businessId: b.id, type: "REVIEW_AUTO_REPLY" } } }),
    prisma.googleReview.findMany({
      where: { businessId: b.id },
      orderBy: [{ reviewedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      take: 500,
    }),
  ]);
  const policy = normalizeReviewPolicy(rule?.config, rule?.enabled ?? false);
  const sla = evaluateEscalationSla(reviews, policy);
  res.json({
    policy,
    lastRunAt: rule?.lastRunAt ?? null,
    gbpConnected: gbpConnected(b),
    sla,
  });
});

growthRouter.put("/reviews/automation", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      enabled: z.boolean(),
      minAutoReplyStars: z.union([z.literal(3), z.literal(4), z.literal(5)]).default(4),
      tone: z.enum(["friendly", "professional", "concise"]).default("friendly"),
      requireReviewText: z.boolean().default(false),
      escalationMaxStars: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(2),
      slaHours: z.number().int().min(1).max(72).default(4),
      notifyInApp: z.boolean().default(true),
    })
    .parse(req.body ?? {});

  const policy = normalizeReviewPolicy(body, body.enabled);
  const rule = await prisma.automationRule.upsert({
    where: { businessId_type: { businessId: b.id, type: "REVIEW_AUTO_REPLY" } },
    update: { enabled: policy.enabled, config: { ...policy, minStars: policy.minAutoReplyStars } as object },
    create: {
      businessId: b.id,
      type: "REVIEW_AUTO_REPLY",
      enabled: policy.enabled,
      config: { ...policy, minStars: policy.minAutoReplyStars } as object,
    },
  });
  const reviews = await prisma.googleReview.findMany({
    where: { businessId: b.id },
    orderBy: [{ reviewedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    take: 500,
  });
  res.json({
    policy,
    lastRunAt: rule.lastRunAt,
    gbpConnected: gbpConnected(b),
    sla: evaluateEscalationSla(reviews, policy),
  });
});

growthRouter.post("/reviews/automation/run", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const [rule, pendingReviews] = await Promise.all([
    prisma.automationRule.findUnique({ where: { businessId_type: { businessId: b.id, type: "REVIEW_AUTO_REPLY" } } }),
    prisma.googleReview.findMany({
      where: { businessId: b.id, replyStatus: { not: "REPLIED" } },
      orderBy: { createdAt: "asc" },
      take: 25,
    }),
  ]);
  const policy = normalizeReviewPolicy(rule?.config, rule?.enabled ?? false);
  const sla = evaluateEscalationSla(pendingReviews, policy);

  // 1. Emit in-app escalation notifications for breached/at-risk negative reviews
  let alertsCreated = 0;
  if (policy.notifyInApp) {
    const urgent = sla.escalatedItems.filter((i) => i.slaState === "BREACHED" || i.slaState === "AT_RISK");
    for (const item of urgent.slice(0, 5)) {
      await prisma.notification.create({
        data: {
          businessId: b.id,
          type: "WARNING",
          title: `${item.slaState === "BREACHED" ? "SLA Breached" : "SLA At Risk"}: ${item.rating}★ review from ${item.author}`,
          body: item.text ? item.text.slice(0, 160) : "Customer left a low star rating awaiting your personal reply.",
          link: "/ai?tab=reviews",
        },
      });
      alertsCreated++;
    }
  }

  // 2. Auto-reply to eligible high-star reviews when enabled & GBP-connected, and draft approval-queue items
  let autoReplied = 0;
  let draftedForApproval = 0;
  const autoTargets = pendingReviews.filter(
    (r) => evaluateReviewRouting(r, policy) === "AUTO_REPLY" && Boolean(r.googleName),
  );
  if (policy.enabled && gbpConnected(b) && autoTargets.length > 0) {
    const batch = autoTargets.slice(0, 5);
    const replies = await withAiCredits(b.id, "AI_REPLY", () =>
      reviewReplies(b, batch.map((r) => ({ author: r.author, rating: r.rating, text: r.text })), langOf(b), policy.tone),
    );
    for (const [i, r] of batch.entries()) {
      const reply = r.reply || replies[i];
      if (!reply) continue;
      try {
        await postReplyToGoogle(b, r.id, reply);
        autoReplied++;
      } catch {
        // Keep pending if GBP API rejects
      }
    }
  }

  const draftTargets = pendingReviews.filter(
    (r) => r.replyStatus === "PENDING" && evaluateReviewRouting(r, policy) === "APPROVAL_QUEUE",
  );
  if (draftTargets.length > 0) {
    const batch = draftTargets.slice(0, 5);
    const replies = await withAiCredits(b.id, "AI_REPLY", () =>
      reviewReplies(b, batch.map((r) => ({ author: r.author, rating: r.rating, text: r.text })), langOf(b), policy.tone),
    );
    await prisma.$transaction(
      batch.map((r, i) =>
        prisma.googleReview.update({
          where: { id: r.id },
          data: { reply: replies[i] || r.reply, replyStatus: "DRAFTED" },
        }),
      ),
    );
    draftedForApproval = batch.length;
  }

  if (rule) {
    await prisma.automationRule.update({ where: { id: rule.id }, data: { lastRunAt: new Date() } });
  }

  res.json({ autoReplied, draftedForApproval, alertsCreated, sla });
});

// ---------------------------------------------------------------- review generation campaigns & smart funnel

growthRouter.get("/reviews/campaigns", async (req, res) => {
  const b = biz(req);
  const { unresolved } = z
    .object({ unresolved: z.enum(["true", "false"]).optional() })
    .parse(req.query);

  const [campaigns, responses, unresolvedCount] = await Promise.all([
    prisma.reviewCampaign.findMany({
      where: { businessId: b.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.reviewFunnelResponse.findMany({
      where: {
        businessId: b.id,
        ...(unresolved === "true" ? { routeTaken: "PRIVATE_FEEDBACK", resolved: false } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 40,
      include: { campaign: { select: { id: true, name: true } } },
    }),
    prisma.reviewFunnelResponse.count({
      where: { businessId: b.id, routeTaken: "PRIVATE_FEEDBACK", resolved: false },
    }),
  ]);

  const enriched = campaigns.map((c) => ({
    ...c,
    funnelUrl: `${config.webUrl}/r/${c.slug}`,
    metrics: computeCampaignFunnelMetrics(c),
  }));

  const summary = {
    totalCampaigns: campaigns.length,
    activeCampaigns: campaigns.filter((c) => c.status === "ACTIVE").length,
    totalSent: campaigns.reduce((s, c) => s + c.sentCount, 0),
    totalClicks: campaigns.reduce((s, c) => s + c.clicksCount, 0),
    totalPositiveRedirects: campaigns.reduce((s, c) => s + c.positiveCount, 0),
    totalPrivateFeedback: campaigns.reduce((s, c) => s + c.privateFeedbackCount, 0),
    unresolvedFeedbackCount: unresolvedCount,
  };

  res.json({
    campaigns: enriched,
    responses,
    summary,
    googleReviewLink: reviewLinkOf(b) ?? b.googleMapsUrl ?? null,
  });
});

growthRouter.post("/reviews/campaigns", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      name: z.string().trim().min(2).max(80),
      channel: z.enum(REVIEW_CAMPAIGN_CHANNELS as [string, ...string[]]).default("WHATSAPP"),
      minHappyStars: z.number().int().min(3).max(5).default(4),
      customPrompt: z.string().trim().max(300).nullable().optional(),
      thankYouMessage: z.string().trim().max(300).nullable().optional(),
    })
    .parse(req.body ?? {});

  const slug = buildCampaignSlug(b.name, body.name, publicId(4));
  const created = await prisma.reviewCampaign.create({
    data: {
      businessId: b.id,
      name: body.name,
      slug,
      channel: body.channel,
      minHappyStars: body.minHappyStars,
      customPrompt: body.customPrompt || null,
      thankYouMessage: body.thankYouMessage || null,
    },
  });
  res.status(201).json({
    ...created,
    funnelUrl: `${config.webUrl}/r/${created.slug}`,
    metrics: computeCampaignFunnelMetrics(created),
  });
});

growthRouter.patch("/reviews/campaigns/:id", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const existing = await prisma.reviewCampaign.findFirst({ where: { id: param(req, "id"), businessId: b.id } });
  if (!existing) throw notFound("Review campaign");

  const body = z
    .object({
      name: z.string().trim().min(2).max(80).optional(),
      status: z.enum(["ACTIVE", "PAUSED"]).optional(),
      channel: z.enum(REVIEW_CAMPAIGN_CHANNELS as [string, ...string[]]).optional(),
      minHappyStars: z.number().int().min(3).max(5).optional(),
      customPrompt: z.string().trim().max(300).nullable().optional(),
      thankYouMessage: z.string().trim().max(300).nullable().optional(),
    })
    .parse(req.body ?? {});

  const updated = await prisma.reviewCampaign.update({
    where: { id: existing.id },
    data: body,
  });
  res.json({
    ...updated,
    funnelUrl: `${config.webUrl}/r/${updated.slug}`,
    metrics: computeCampaignFunnelMetrics(updated),
  });
});

growthRouter.delete("/reviews/campaigns/:id", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const existing = await prisma.reviewCampaign.findFirst({ where: { id: param(req, "id"), businessId: b.id } });
  if (!existing) throw notFound("Review campaign");
  await prisma.reviewCampaign.delete({ where: { id: existing.id } });
  res.json({ ok: true });
});

growthRouter.post("/reviews/campaigns/:id/dispatch", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const campaign = await prisma.reviewCampaign.findFirst({ where: { id: param(req, "id"), businessId: b.id } });
  if (!campaign) throw notFound("Review campaign");
  if (campaign.status !== "ACTIVE") throw new HttpError(400, "Resume this campaign before sending review requests.");

  const { limit } = z.object({ limit: z.number().int().min(1).max(25).default(5) }).parse(req.body ?? {});
  const funnelUrl = `${config.webUrl}/r/${campaign.slug}`;

  const asked = await prisma.messageLog.findMany({
    where: { businessId: b.id, kind: "REVIEW_REQUEST", createdAt: { gte: new Date(Date.now() - 30 * 86400_000) } },
    select: { customerId: true },
  });
  const skip = new Set(asked.map((m) => m.customerId).filter(Boolean) as string[]);

  const [recentInvoices, contacts] = await Promise.all([
    prisma.invoice.findMany({
      where: { businessId: b.id, customerId: { not: null }, status: { not: "CANCELLED" } },
      orderBy: { date: "desc" },
      take: 100,
      select: { customer: true },
    }),
    prisma.customer.findMany({ where: { businessId: b.id, phone: { not: null } }, orderBy: { createdAt: "desc" }, take: 200 }),
  ]);

  const seen = new Set<string>();
  const targets = [...recentInvoices.map((r) => r.customer!), ...contacts]
    .filter((c) => c.phone && !skip.has(c.id) && !seen.has(c.id) && seen.add(c.id))
    .slice(0, limit);

  if (!targets.length) {
    throw new HttpError(400, "No eligible customers found (everyone recent was asked in the last 30 days).");
  }

  let sent = 0;
  for (const c of targets) {
    const body = buildReviewRequestMessage({
      businessName: b.name,
      customerName: c.name,
      funnelUrl,
      customPrompt: campaign.customPrompt,
    });
    const m = await sendWhatsApp({ business: b, to: c.phone!, body, kind: "REVIEW_REQUEST", customerId: c.id, automated: false });
    if (m.status === "SENT") sent++;
  }

  if (sent > 0) {
    await prisma.reviewCampaign.update({
      where: { id: campaign.id },
      data: { sentCount: { increment: sent } },
    });
  }

  res.json({ sent, attempted: targets.length, funnelUrl });
});

growthRouter.patch("/reviews/funnel-responses/:id/resolve", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const existing = await prisma.reviewFunnelResponse.findFirst({
    where: { id: param(req, "id"), businessId: b.id },
  });
  if (!existing) throw notFound("Funnel feedback");
  const updated = await prisma.reviewFunnelResponse.update({
    where: { id: existing.id },
    data: { resolved: true, resolvedAt: new Date() },
  });
  res.json(updated);
});

// ---------------------------------------------------------------- review QR poster studio & printable kits

growthRouter.get("/reviews/qr-kit", async (req, res) => {
  const b = biz(req);
  const campaigns = await prisma.reviewCampaign.findMany({
    where: { businessId: b.id, status: "ACTIVE" },
    orderBy: { createdAt: "desc" },
    take: 25,
    select: { id: true, name: true, slug: true, channel: true, minHappyStars: true },
  });
  res.json({
    business: { name: b.name, city: b.city, storeSlug: b.storeSlug, aiLanguage: b.aiLanguage },
    googleReviewLink: reviewLinkOf(b),
    campaigns: campaigns.map((c) => ({
      ...c,
      funnelUrl: `${config.webUrl}/r/${c.slug}`,
    })),
    formats: QR_KIT_FORMATS,
    themes: QR_KIT_THEMES,
    languages: Object.values(QR_KIT_COPY),
  });
});

growthRouter.post("/reviews/qr-kit/export", async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      format: z.enum(["A4_POSTER", "A5_TENT", "COUNTER_CARD", "RECEIPT_STICKER"]).default("A4_POSTER"),
      theme: z.enum(["emerald", "midnight", "royal", "saffron", "minimal"]).default("emerald"),
      language: z.enum(["hinglish", "hindi", "english"]).default("hinglish"),
      targetType: z.enum(["GOOGLE_DIRECT", "SMART_FUNNEL"]).default("GOOGLE_DIRECT"),
      campaignId: z.string().optional(),
      customHeadline: z.string().trim().max(90).nullable().optional(),
      incentiveNote: z.string().trim().max(120).nullable().optional(),
      hideBranding: z.boolean().optional(),
      qrDataUrl: z.string().min(40).max(2_000_000),
    })
    .parse(req.body ?? {});

  let targetUrl = reviewLinkOf(b);
  let targetLabel = "Google Review";

  if (body.targetType === "SMART_FUNNEL") {
    if (!body.campaignId) throw new HttpError(400, "Select a smart review campaign first.");
    const campaign = await prisma.reviewCampaign.findFirst({
      where: { id: body.campaignId, businessId: b.id },
      select: { name: true, slug: true },
    });
    if (!campaign) throw notFound("Review campaign");
    targetUrl = `${config.webUrl}/r/${campaign.slug}`;
    targetLabel = campaign.name;
  }

  if (!targetUrl) {
    throw new HttpError(400, "Configure your Google review link or choose a Smart Funnel campaign first.");
  }

  let html: string;
  try {
    const resolved = resolveQrKitConfig({
      businessName: b.name,
      city: b.city,
      targetUrl,
      targetLabel,
      format: body.format,
      theme: body.theme,
      language: body.language,
      customHeadline: body.customHeadline,
      incentiveNote: body.incentiveNote,
      hideBranding: body.hideBranding,
    });
    html = buildPrintableKitHtml(resolved, body.qrDataUrl);
  } catch (err) {
    throw new HttpError(400, err instanceof Error ? err.message : "Invalid QR kit configuration");
  }

  const slug = b.storeSlug || "business";
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:;");
  res.setHeader("Content-Disposition", `attachment; filename="${slug}-${body.format.toLowerCase()}-qr-kit.html"`);
  res.send(html);
});

// ---------------------------------------------------------------- review reply templates & brand voice

growthRouter.get("/reviews/templates", async (req, res) => {
  const b = biz(req);
  const [templates, voiceRule] = await Promise.all([
    prisma.reviewReplyTemplate.findMany({
      where: { businessId: b.id },
      orderBy: [{ isDefault: "desc" }, { usageCount: "desc" }, { createdAt: "desc" }],
      take: 100,
    }),
    prisma.automationRule.findUnique({ where: { businessId_type: { businessId: b.id, type: "REVIEW_BRAND_VOICE" } } }),
  ]);
  const brandVoice = normalizeBrandVoice(voiceRule?.config, b.aiLanguage, b.phone);
  res.json({
    templates,
    brandVoice,
    variables: TEMPLATE_VARIABLES,
    categories: REVIEW_TEMPLATE_CATEGORIES,
    languages: REVIEW_REPLY_LANGUAGES,
    tones: REVIEW_REPLY_TONES,
    starterCount: STARTER_REVIEW_TEMPLATES.length,
  });
});

growthRouter.post("/reviews/templates", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      name: z.string().trim().min(2).max(80),
      category: z.enum(REVIEW_TEMPLATE_CATEGORIES as [string, ...string[]]).default("POSITIVE_5STAR"),
      language: z.enum(REVIEW_REPLY_LANGUAGES as [string, ...string[]]).default("hinglish"),
      tone: z.enum(REVIEW_REPLY_TONES as [string, ...string[]]).default("friendly"),
      body: z.string().trim().min(10).max(2000),
      isDefault: z.boolean().optional().default(false),
    })
    .parse(req.body ?? {});

  const created = await prisma.reviewReplyTemplate.create({
    data: { businessId: b.id, ...body },
  });
  res.status(201).json(created);
});

growthRouter.post("/reviews/templates/seed", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const existing = await prisma.reviewReplyTemplate.findMany({
    where: { businessId: b.id },
    select: { name: true, language: true },
  });
  const seen = new Set(existing.map((e) => `${e.name.toLowerCase()}::${e.language}`));
  const toCreate = STARTER_REVIEW_TEMPLATES.filter((t) => !seen.has(`${t.name.toLowerCase()}::${t.language}`));
  if (toCreate.length > 0) {
    await prisma.reviewReplyTemplate.createMany({
      data: toCreate.map((t) => ({ businessId: b.id, ...t })),
    });
  }
  res.status(201).json({ added: toCreate.length, total: existing.length + toCreate.length });
});

growthRouter.patch("/reviews/templates/:id", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const existing = await prisma.reviewReplyTemplate.findFirst({ where: { id: param(req, "id"), businessId: b.id } });
  if (!existing) throw notFound("Reply template");
  const body = z
    .object({
      name: z.string().trim().min(2).max(80).optional(),
      category: z.enum(REVIEW_TEMPLATE_CATEGORIES as [string, ...string[]]).optional(),
      language: z.enum(REVIEW_REPLY_LANGUAGES as [string, ...string[]]).optional(),
      tone: z.enum(REVIEW_REPLY_TONES as [string, ...string[]]).optional(),
      body: z.string().trim().min(10).max(2000).optional(),
      isDefault: z.boolean().optional(),
    })
    .parse(req.body ?? {});
  res.json(await prisma.reviewReplyTemplate.update({ where: { id: existing.id }, data: body }));
});

growthRouter.delete("/reviews/templates/:id", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const existing = await prisma.reviewReplyTemplate.findFirst({ where: { id: param(req, "id"), businessId: b.id } });
  if (!existing) throw notFound("Reply template");
  await prisma.reviewReplyTemplate.delete({ where: { id: existing.id } });
  res.json({ ok: true });
});

growthRouter.put("/reviews/brand-voice", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      defaultLanguage: z.enum(REVIEW_REPLY_LANGUAGES as [string, ...string[]]).default("hinglish"),
      defaultTone: z.enum(REVIEW_REPLY_TONES as [string, ...string[]]).default("friendly"),
      signature: z.string().trim().max(120).default(""),
      escalationPhone: z.string().trim().max(30).default(""),
      includeEmojis: z.boolean().default(true),
      forbiddenPhrases: z.array(z.string().trim().max(40)).max(15).default([]),
      customInstructions: z.string().trim().max(400).default(""),
    })
    .parse(req.body ?? {});

  const voice = normalizeBrandVoice(body, b.aiLanguage, b.phone);
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId: b.id, type: "REVIEW_BRAND_VOICE" } },
    update: { enabled: true, config: voice as object },
    create: { businessId: b.id, type: "REVIEW_BRAND_VOICE", enabled: true, config: voice as object },
  });
  res.json({ brandVoice: voice });
});

growthRouter.post("/reviews/templates/:id/apply", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const template = await prisma.reviewReplyTemplate.findFirst({ where: { id: param(req, "id"), businessId: b.id } });
  if (!template) throw notFound("Reply template");
  const body = z
    .object({
      reviewId: z.string().optional(),
      customerName: z.string().trim().max(80).optional(),
      rating: z.number().int().min(1).max(5).optional(),
    })
    .parse(req.body ?? {});

  const voiceRule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: "REVIEW_BRAND_VOICE" } },
  });
  const brandVoice = normalizeBrandVoice(voiceRule?.config, b.aiLanguage, b.phone);

  if (body.reviewId) {
    const review = await prisma.googleReview.findFirst({ where: { id: body.reviewId, businessId: b.id } });
    if (!review) throw notFound("Review");
    const rendered = renderReviewTemplate(
      template.body,
      {
        customerName: review.author,
        businessName: b.name,
        rating: review.rating,
        city: b.city,
        phone: b.phone,
      },
      brandVoice,
    );
    const [updatedReview] = await prisma.$transaction([
      prisma.googleReview.update({
        where: { id: review.id },
        data: { reply: rendered, replyStatus: review.replyStatus === "REPLIED" ? "REPLIED" : "DRAFTED" },
      }),
      prisma.reviewReplyTemplate.update({
        where: { id: template.id },
        data: { usageCount: { increment: 1 } },
      }),
    ]);
    res.json({ rendered, review: updatedReview });
    return;
  }

  const rendered = renderReviewTemplate(
    template.body,
    {
      customerName: body.customerName || "Rahul",
      businessName: b.name,
      rating: body.rating ?? 5,
      city: b.city,
      phone: b.phone,
    },
    brandVoice,
  );
  res.json({ rendered });
});

// ---------------------------------------------------------------- embeddable review widgets & trust badges

async function resolveBusinessWidgetState(b: ReturnType<typeof biz>, reqOrigin: string) {
  const [widgetRule, reviews, activeCampaign] = await Promise.all([
    prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: "REVIEW_WIDGET_CONFIG" } },
    }),
    prisma.googleReview.findMany({
      where: { businessId: b.id },
      orderBy: [{ reviewedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      take: 100,
      select: {
        id: true,
        author: true,
        rating: true,
        text: true,
        reply: true,
        replyStatus: true,
        reviewedAt: true,
        createdAt: true,
      },
    }),
    prisma.reviewCampaign.findFirst({
      where: { businessId: b.id, status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
      select: { slug: true },
    }),
  ]);

  const widgetConfig = normalizeReviewWidgetConfig(
    widgetRule ? { ...(widgetRule.config as object), enabled: widgetRule.enabled } : null,
    b.brandColor,
  );
  const ctaUrl = activeCampaign
    ? `${config.webUrl}/r/${activeCampaign.slug}`
    : reviewLinkOf(b) ?? b.googleMapsUrl ?? null;
  const payload = buildReviewWidgetPayload({
    business: { name: b.name, city: b.city, category: b.category, slug: b.storeSlug },
    reviews,
    config: widgetConfig,
    ctaUrl,
  });
  const snippets = generateWidgetEmbedSnippets({
    apiOrigin: reqOrigin,
    slug: b.storeSlug,
    businessName: b.name,
    layout: widgetConfig.layout,
    reviewCount: payload.reviews.length,
    storeUrl: b.storeEnabled ? `${config.webUrl}/s/${b.storeSlug}` : undefined,
  });

  return {
    config: widgetConfig,
    payload,
    snippets,
    layouts: WIDGET_LAYOUTS,
    themes: WIDGET_THEMES,
    storeUrl: b.storeEnabled ? `${config.webUrl}/s/${b.storeSlug}` : null,
    eligibleReviews: reviews.slice(0, 25).map((r) => ({
      id: r.id,
      author: r.author,
      rating: r.rating,
      text: (r.text ?? "").slice(0, 120),
    })),
  };
}

growthRouter.get("/reviews/widget", async (req, res) => {
  const b = biz(req);
  const proto = (req.headers["x-forwarded-proto"] as string)?.split(",")[0]?.trim() || req.protocol || "http";
  const host = req.get("host") || "localhost:4000";
  const origin = `${proto}://${host}`;
  res.json(await resolveBusinessWidgetState(b, origin));
});

growthRouter.put("/reviews/widget", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      enabled: z.boolean().optional(),
      layout: z.enum(WIDGET_LAYOUTS as unknown as [string, ...string[]]).optional(),
      theme: z.enum(WIDGET_THEMES as unknown as [string, ...string[]]).optional(),
      accentColor: z.string().trim().max(20).optional(),
      minRating: z.number().int().min(1).max(5).optional(),
      maxReviews: z.number().int().min(1).max(12).optional(),
      showReviewerName: z.boolean().optional(),
      showDate: z.boolean().optional(),
      showReply: z.boolean().optional(),
      showWriteReviewCta: z.boolean().optional(),
      ctaText: z.string().trim().max(48).optional(),
      showOnStorefront: z.boolean().optional(),
      hideDepioroBadge: z.boolean().optional(),
      pinnedReviewIds: z.array(z.string().trim().min(1)).max(6).optional(),
    })
    .parse(req.body ?? {});

  const existing = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: "REVIEW_WIDGET_CONFIG" } },
  });
  const merged = normalizeReviewWidgetConfig(
    { ...(existing?.config as object | undefined), ...body },
    b.brandColor,
  );

  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId: b.id, type: "REVIEW_WIDGET_CONFIG" } },
    update: { enabled: merged.enabled, config: merged as object },
    create: { businessId: b.id, type: "REVIEW_WIDGET_CONFIG", enabled: merged.enabled, config: merged as object },
  });

  prisma.auditLog
    .create({
      data: {
        actorId: req.userId ?? null,
        businessId: b.id,
        action: "REVIEW_WIDGET_UPDATED",
        targetType: "Business",
        targetId: b.id,
        meta: { layout: merged.layout, theme: merged.theme, showOnStorefront: merged.showOnStorefront } as object,
        ip: req.ip,
      },
    })
    .catch(() => {});

  const proto = (req.headers["x-forwarded-proto"] as string)?.split(",")[0]?.trim() || req.protocol || "http";
  const host = req.get("host") || "localhost:4000";
  res.json(await resolveBusinessWidgetState(b, `${proto}://${host}`));
});

growthRouter.post("/reviews/sync", async (req, res) => {
  res.json(await syncReviews(biz(req)));
});

/** Publish a reply on Google (needs the Google Business Profile connection). */
growthRouter.post("/reviews/:id/post-reply", async (req, res) => {
  const { reply } = z.object({ reply: z.string().trim().min(2).max(4000) }).parse(req.body);
  res.json(await postReplyToGoogle(biz(req), param(req, "id"), reply));
});

// ---------------------------------------------------------------- multi-platform review aggregator & bulk import

async function resolveBusinessPlatformRollup(b: ReturnType<typeof biz>) {
  const [rule, reviews] = await Promise.all([
    prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: "REVIEW_PLATFORMS" } },
    }),
    prisma.googleReview.findMany({
      where: { businessId: b.id },
      select: { source: true, rating: true, replyStatus: true },
      take: 1000,
    }),
  ]);
  const connections = normalizePlatformConnections(rule?.config, b.googleMapsUrl);
  const rollup = aggregateMultiPlatformReviews(reviews, connections);
  return { rollup, connections, catalog: REVIEW_PLATFORMS };
}

growthRouter.get("/reviews/platforms", async (req, res) => {
  res.json(await resolveBusinessPlatformRollup(biz(req)));
});

growthRouter.put("/reviews/platforms", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      platform: z.enum(REVIEW_PLATFORM_IDS as unknown as [string, ...string[]]),
      enabled: z.boolean().optional(),
      profileUrl: z.string().trim().max(500).nullable().optional(),
    })
    .parse(req.body ?? {});

  const existing = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: "REVIEW_PLATFORMS" } },
  });
  const connections = normalizePlatformConnections(existing?.config, b.googleMapsUrl);
  const pid = body.platform as ReviewPlatformId;
  const cleanUrl = body.profileUrl === undefined ? connections[pid].profileUrl : sanitizePlatformUrl(body.profileUrl);
  if (body.profileUrl && !cleanUrl) {
    throw new HttpError(400, "Profile URL must start with http:// or https://");
  }
  connections[pid] = {
    ...connections[pid],
    enabled: body.enabled ?? (cleanUrl ? true : connections[pid].enabled),
    profileUrl: cleanUrl,
  };

  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId: b.id, type: "REVIEW_PLATFORMS" } },
    update: { enabled: true, config: connections as object },
    create: { businessId: b.id, type: "REVIEW_PLATFORMS", enabled: true, config: connections as object },
  });

  prisma.auditLog
    .create({
      data: {
        actorId: req.userId ?? null,
        businessId: b.id,
        action: "REVIEW_PLATFORM_UPDATED",
        targetType: "Business",
        targetId: b.id,
        meta: { platform: pid, enabled: connections[pid].enabled, hasUrl: Boolean(cleanUrl) } as object,
        ip: req.ip,
      },
    })
    .catch(() => {});

  res.json(await resolveBusinessPlatformRollup(b));
});

growthRouter.post("/reviews/import", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      defaultSource: z.string().trim().max(32).optional(),
      csv: z.string().max(150_000).optional(),
      reviews: z
        .array(
          z.object({
            source: z.string().trim().max(32).optional(),
            author: z.string().trim().min(1).max(60),
            rating: z.number().int().min(1).max(5),
            text: z.string().trim().max(2000).default(""),
            reviewedAt: z.coerce.date().optional(),
            reviewUrl: z.string().trim().max(500).nullable().optional(),
          }),
        )
        .max(100)
        .optional(),
    })
    .parse(req.body ?? {});

  const defaultSource = normalizePlatformId(body.defaultSource ?? "JUSTDIAL");
  let parsedRows: {
    source: ReviewPlatformId;
    author: string;
    rating: number;
    text: string;
    reviewedAt: Date | null;
    reviewUrl: string | null;
    externalKey: string;
  }[] = [];
  let errors: { row: number; reason: string }[] = [];

  if (body.csv && body.csv.trim().length > 0) {
    const parsed = parseBulkReviewsCsv(body.csv, defaultSource, 100);
    parsedRows = parsed.reviews;
    errors = parsed.errors;
  } else if (body.reviews && body.reviews.length > 0) {
    parsedRows = body.reviews.map((item) => {
      const source = item.source ? normalizePlatformId(item.source) : defaultSource;
      const reviewUrl = sanitizePlatformUrl(item.reviewUrl);
      const reviewedAt = item.reviewedAt ?? null;
      return {
        source,
        author: item.author,
        rating: item.rating,
        text: item.text,
        reviewedAt,
        reviewUrl,
        externalKey: buildExternalReviewKey({ source, author: item.author, rating: item.rating, text: item.text, reviewedAt }),
      };
    });
  } else {
    throw new HttpError(400, "Provide either CSV text or an array of reviews to import.");
  }

  if (parsedRows.length === 0) {
    res.status(400).json({ error: errors[0]?.reason ?? "No valid review rows found", errors });
    return;
  }

  const dedupedMap = new Map<string, (typeof parsedRows)[number]>();
  for (const row of parsedRows) {
    if (!dedupedMap.has(row.externalKey)) dedupedMap.set(row.externalKey, row);
  }
  const uniqueRows = [...dedupedMap.values()];

  const result = await prisma.googleReview.createMany({
    data: uniqueRows.map((r) => ({
      businessId: b.id,
      source: r.source,
      externalKey: r.externalKey,
      author: r.author,
      rating: r.rating,
      text: r.text,
      reviewedAt: r.reviewedAt,
      reviewUrl: r.reviewUrl,
    })),
    skipDuplicates: true,
  });

  const imported = result.count;
  const skippedDuplicates = parsedRows.length - imported;

  const existing = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: "REVIEW_PLATFORMS" } },
  });
  const connections = normalizePlatformConnections(existing?.config, b.googleMapsUrl);
  const nowIso = new Date().toISOString();
  const touchedPlatforms = new Set(uniqueRows.map((r) => r.source));
  for (const pid of touchedPlatforms) {
    connections[pid] = { ...connections[pid], enabled: true, lastImportedAt: nowIso };
  }
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId: b.id, type: "REVIEW_PLATFORMS" } },
    update: { enabled: true, config: connections as object },
    create: { businessId: b.id, type: "REVIEW_PLATFORMS", enabled: true, config: connections as object },
  });

  prisma.auditLog
    .create({
      data: {
        actorId: req.userId ?? null,
        businessId: b.id,
        action: "REVIEWS_BULK_IMPORTED",
        targetType: "Business",
        targetId: b.id,
        meta: { imported, skippedDuplicates, platforms: [...touchedPlatforms], errorsCount: errors.length } as object,
        ip: req.ip,
      },
    })
    .catch(() => {});

  res.status(201).json({
    imported,
    skippedDuplicates,
    errors,
    totalProcessed: parsedRows.length,
  });
});

// ---------------------------------------------------------------- competitor review benchmarking & review velocity analytics

async function resolveBusinessReviewBenchmark(b: ReturnType<typeof biz>) {
  const [reviews, snapshot, audit, goalRule] = await Promise.all([
    prisma.googleReview.findMany({
      where: { businessId: b.id },
      select: {
        rating: true,
        replyStatus: true,
        reviewedAt: true,
        createdAt: true,
        repliedAt: true,
        source: true,
      },
      orderBy: [{ reviewedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      take: 1000,
    }),
    prisma.competitorSnapshot.findFirst({ where: { businessId: b.id }, orderBy: { createdAt: "desc" } }),
    prisma.googleAudit.findFirst({ where: { businessId: b.id }, orderBy: { createdAt: "desc" } }),
    prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: "REVIEW_VELOCITY_GOAL" } },
    }),
  ]);

  const goal = normalizeVelocityGoal(goalRule?.config);
  const velocity = computeReviewVelocity(reviews, goal);

  const auditProfile = audit?.profile as { name?: string; rating?: number | null; reviewCount?: number } | undefined;
  const snapYou = snapshot?.you as { name?: string; rating?: number | null; reviewCount?: number } | undefined;
  const you = {
    name: snapYou?.name ?? auditProfile?.name ?? b.name,
    rating: snapYou?.rating ?? auditProfile?.rating ?? velocity.currentAvgRating,
    reviewCount: Math.max(snapYou?.reviewCount ?? auditProfile?.reviewCount ?? 0, velocity.totalReviews),
    mapsUrl: b.googleMapsUrl,
  };

  const competitors = ((snapshot?.rows as unknown as CompetitorRow[] | undefined) ?? []).map((r) => ({
    name: r.name,
    rating: r.rating,
    reviewCount: r.reviewCount,
    distanceKm: r.distanceKm,
    mapsUrl: r.mapsUrl,
  }));

  const benchmark = benchmarkReviewsAgainstCompetitors(you, competitors, velocity.velocityPerMonth);
  return {
    generatedAt: new Date().toISOString(),
    goal,
    velocity,
    benchmark,
    hasCompetitorSnapshot: Boolean(snapshot),
    snapshotDate: snapshot?.createdAt ?? null,
    sample: snapshot?.sample ?? false,
  };
}

growthRouter.get("/reviews/benchmark", async (req, res) => {
  res.json(await resolveBusinessReviewBenchmark(biz(req)));
});

growthRouter.put("/reviews/benchmark/goal", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      monthlyTarget: z.number().int().min(1).max(500).optional(),
      targetRating: z.number().min(3.0).max(5.0).optional(),
    })
    .parse(req.body ?? {});

  const existing = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: "REVIEW_VELOCITY_GOAL" } },
  });
  const goal = normalizeVelocityGoal({ ...(existing?.config as object | undefined), ...body });

  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId: b.id, type: "REVIEW_VELOCITY_GOAL" } },
    update: { enabled: true, config: goal as object },
    create: { businessId: b.id, type: "REVIEW_VELOCITY_GOAL", enabled: true, config: goal as object },
  });

  prisma.auditLog
    .create({
      data: {
        actorId: req.userId ?? null,
        businessId: b.id,
        action: "REVIEW_VELOCITY_GOAL_UPDATED",
        targetType: "Business",
        targetId: b.id,
        meta: goal as object,
        ip: req.ip,
      },
    })
    .catch(() => {});

  res.json(await resolveBusinessReviewBenchmark(b));
});

growthRouter.get("/reviews/benchmark/export", async (req, res) => {
  const b = biz(req);
  const data = await resolveBusinessReviewBenchmark(b);
  const slug = b.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "business";
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${slug}-review-benchmark.csv"`);
  res.send(formatReviewBenchmarkCsv(data.benchmark));
});

// ---------------------------------------------------------------- executive reputation report & white-label export

const reputationBrandingSchema = z.object({
  agencyName: z.string().trim().max(80).nullable().optional(),
  agencyTagline: z.string().trim().max(140).nullable().optional(),
  agencyWebsite: z.string().trim().max(300).nullable().optional(),
  accentColor: z.string().trim().max(20).nullable().optional(),
  preparedFor: z.string().trim().max(80).nullable().optional(),
  executiveNote: z.string().trim().max(500).nullable().optional(),
  hideDepioroBranding: z.union([z.boolean(), z.enum(["true", "false"]).transform((v) => v === "true")]).optional(),
});

async function computeBusinessReputationExecutiveReport(
  b: ReturnType<typeof biz>,
  branding?: ReputationWhiteLabelInput,
) {
  const [
    reviews,
    slaRule,
    campaigns,
    unresolvedFeedback,
    platformRollup,
    benchmarkData,
    templatesCount,
    voiceRule,
    widgetRule,
  ] = await Promise.all([
    prisma.googleReview.findMany({
      where: { businessId: b.id },
      orderBy: [{ reviewedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      take: 500,
    }),
    prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: "REVIEW_AUTO_REPLY" } },
    }),
    prisma.reviewCampaign.findMany({
      where: { businessId: b.id },
      select: {
        status: true,
        sentCount: true,
        clicksCount: true,
        positiveCount: true,
        privateFeedbackCount: true,
      },
      take: 100,
    }),
    prisma.reviewFunnelResponse.count({
      where: { businessId: b.id, routeTaken: "PRIVATE_FEEDBACK", resolved: false },
    }),
    resolveBusinessPlatformRollup(b),
    resolveBusinessReviewBenchmark(b),
    prisma.reviewReplyTemplate.count({ where: { businessId: b.id } }),
    prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: "REVIEW_BRAND_VOICE" } },
    }),
    prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: "REVIEW_WIDGET_CONFIG" } },
    }),
  ]);

  const health = evaluateReputationHealth(reviews);
  const policy = normalizeReviewPolicy(slaRule?.config, slaRule?.enabled ?? false);
  const sla = evaluateEscalationSla(reviews, policy);
  const widgetConfig = normalizeReviewWidgetConfig(
    widgetRule ? { ...(widgetRule.config as object), enabled: widgetRule.enabled } : null,
    b.brandColor,
  );

  return buildReputationExecutiveReport({
    business: {
      name: b.name,
      category: b.googleCategory ?? b.category,
      city: b.city,
      googleMapsUrl: b.googleMapsUrl,
    },
    generatedAt: new Date().toISOString(),
    health: {
      healthScore: health.healthScore,
      grade: health.grade,
      label: health.label,
      totalReviews: health.totalReviews,
      avgRating: health.avgRating,
      replyRatePct: health.replyRatePct,
      positivePct: health.sentiment.positivePct,
      urgentUnrepliedCount: health.urgentUnrepliedCount,
      topPraiseTopics: health.topPraiseTopics.map((t) => t.topic),
      topComplaintTopics: health.topComplaintTopics.map((t) => t.topic),
    },
    sla: {
      autoReplyEnabled: policy.enabled,
      slaHours: policy.slaHours,
      compliancePct: sla.compliancePct,
      breachedCount: sla.breachedCount,
      atRiskCount: sla.atRiskCount,
    },
    funnel: {
      activeCampaigns: campaigns.filter((c) => c.status === "ACTIVE").length,
      totalSent: campaigns.reduce((s, c) => s + c.sentCount, 0),
      totalClicks: campaigns.reduce((s, c) => s + c.clicksCount, 0),
      positiveRedirects: campaigns.reduce((s, c) => s + c.positiveCount, 0),
      privateFeedback: campaigns.reduce((s, c) => s + c.privateFeedbackCount, 0),
      unresolvedFeedback,
    },
    platforms: {
      activePlatformsCount: platformRollup.rollup.summary.activePlatformsCount,
      connectedPlatformsCount: platformRollup.rollup.summary.connectedPlatformsCount,
      weightedAverageRating: platformRollup.rollup.summary.weightedAverageRating,
      topPlatforms: platformRollup.rollup.platforms
        .filter((p) => p.count > 0)
        .sort((a, b) => b.count - a.count)
        .slice(0, 6)
        .map((p) => ({
          label: p.shortLabel,
          count: p.count,
          avgRating: p.avgRating,
          responseRatePct: p.responseRatePct,
        })),
    },
    velocity: {
      last30d: benchmarkData.velocity.last30d,
      prev30d: benchmarkData.velocity.prev30d,
      momGrowthPct: benchmarkData.velocity.momGrowthPct,
      momentum: benchmarkData.velocity.momentum,
      monthlyTarget: benchmarkData.goal.monthlyTarget,
      goalProgressPct: benchmarkData.velocity.goalProgressPct,
      avgResponseHours: benchmarkData.velocity.avgResponseHours,
      targetRating: benchmarkData.goal.targetRating,
      fiveStarNeeded: benchmarkData.velocity.fiveStarNeededForTargetRating,
    },
    benchmark: {
      hasSnapshot: benchmarkData.hasCompetitorSnapshot,
      yourRatingRank: benchmarkData.benchmark.yourRatingRank,
      yourVolumeRank: benchmarkData.benchmark.yourVolumeRank,
      totalEntities: benchmarkData.benchmark.totalEntities,
      marketAvgRating: benchmarkData.benchmark.marketAvgRating,
      marketAvgReviews: benchmarkData.benchmark.marketAvgReviews,
      leaderName: benchmarkData.benchmark.leaderName,
      leaderReviews: benchmarkData.benchmark.leaderReviews,
      reviewsToBeatLeader: benchmarkData.benchmark.reviewsToBeatLeader,
      monthsToOvertakeLeader: benchmarkData.benchmark.monthsToOvertakeLeader,
    },
    readiness: {
      templatesCount,
      brandVoiceConfigured: Boolean(voiceRule),
      widgetEnabled: widgetConfig.enabled,
      storefrontProofEnabled: widgetConfig.showOnStorefront,
    },
    branding,
  });
}

growthRouter.get("/reviews/executive-report", async (req, res) => {
  const b = biz(req);
  const branding = reputationBrandingSchema.parse(req.query);
  const report = await computeBusinessReputationExecutiveReport(b, branding);
  res.json({ report });
});

growthRouter.get("/reviews/executive-report/export", async (req, res) => {
  const b = biz(req);
  const { format, ...branding } = reputationBrandingSchema
    .extend({ format: z.enum(["html", "md"]).default("html") })
    .parse(req.query);
  const report = await computeBusinessReputationExecutiveReport(b, branding);
  const slug = b.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "business";

  prisma.auditLog
    .create({
      data: {
        actorId: req.userId ?? null,
        businessId: b.id,
        action: "REPUTATION_REPORT_EXPORTED",
        targetType: "Business",
        targetId: b.id,
        meta: { format, whiteLabel: Boolean(branding.hideDepioroBranding || branding.agencyName) } as object,
        ip: req.ip,
      },
    })
    .catch(() => {});

  if (format === "md") {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${slug}-reputation-executive-report.md"`);
    res.send(formatReputationReportMarkdown(report));
    return;
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:;");
  res.setHeader("Content-Disposition", `attachment; filename="${slug}-reputation-executive-report.html"`);
  res.send(renderReputationReportHtml(report));
});

growthRouter.post("/reviews/executive-report/export", async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      format: z.enum(["html", "md"]).default("html"),
      branding: reputationBrandingSchema.optional(),
    })
    .parse(req.body ?? {});
  const report = await computeBusinessReputationExecutiveReport(b, body.branding);
  const slug = b.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "business";

  prisma.auditLog
    .create({
      data: {
        actorId: req.userId ?? null,
        businessId: b.id,
        action: "REPUTATION_REPORT_EXPORTED",
        targetType: "Business",
        targetId: b.id,
        meta: {
          format: body.format,
          whiteLabel: Boolean(body.branding?.hideDepioroBranding || body.branding?.agencyName),
        } as object,
        ip: req.ip,
      },
    })
    .catch(() => {});

  if (body.format === "md") {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${slug}-reputation-executive-report.md"`);
    res.send(formatReputationReportMarkdown(report));
    return;
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:;");
  res.setHeader("Content-Disposition", `attachment; filename="${slug}-reputation-executive-report.html"`);
  res.send(renderReputationReportHtml(report));
});

growthRouter.post("/reviews", async (req, res) => {
  const b = biz(req);
  const data = z
    .object({
      author: z.string().trim().min(1).max(60),
      rating: z.number().int().min(1).max(5),
      text: z.string().trim().max(2000).default(""),
      reviewedAt: z.coerce.date().optional(),
      source: z.string().trim().max(32).optional(),
      reviewUrl: z.string().trim().max(500).nullable().optional(),
    })
    .parse(req.body);
  const source = normalizePlatformId(data.source ?? "MANUAL");
  const reviewUrl = sanitizePlatformUrl(data.reviewUrl);
  const review = await prisma.googleReview.create({
    data: {
      author: data.author,
      rating: data.rating,
      text: data.text,
      reviewedAt: data.reviewedAt,
      reviewUrl,
      businessId: b.id,
      source,
      externalKey: `${source.toLowerCase()}-${publicId(10)}`,
    },
  });
  res.status(201).json(review);
});

/** AI reply drafts for one review or every unanswered review (max 10 at a time). */
growthRouter.post("/reviews/draft", async (req, res) => {
  const b = biz(req);
  const { ids, tone } = z
    .object({
      ids: z.array(z.string()).max(10).optional(),
      tone: z.enum(["professional", "friendly", "concise"]).default("friendly"),
    })
    .parse(req.body ?? {});
  const targets = await prisma.googleReview.findMany({
    where: { businessId: b.id, ...(ids?.length ? { id: { in: ids } } : { replyStatus: "PENDING" }) },
    orderBy: { createdAt: "desc" },
    take: 10,
  });
  if (!targets.length) return res.json({ drafted: 0 });
  const replies = await withAiCredits(b.id, "AI_REPLY", () =>
    reviewReplies(b, targets.map((r) => ({ author: r.author, rating: r.rating, text: r.text })), langOf(b), tone),
  );
  await prisma.$transaction(
    targets.map((r, i) =>
      prisma.googleReview.update({ where: { id: r.id }, data: { reply: replies[i] || r.reply, replyStatus: r.replyStatus === "REPLIED" ? "REPLIED" : "DRAFTED" } }),
    ),
  );
  res.json({ drafted: targets.length });
});

growthRouter.put("/reviews/:id", async (req, res) => {
  const b = biz(req);
  const r = await prisma.googleReview.findFirst({ where: { id: param(req, "id"), businessId: b.id } });
  if (!r) throw notFound("Review");
  const data = z.object({ reply: z.string().max(4000).optional(), replyStatus: z.enum(["PENDING", "DRAFTED", "REPLIED"]).optional() }).parse(req.body);
  res.json(
    await prisma.googleReview.update({
      where: { id: r.id },
      data: { ...data, repliedAt: data.replyStatus === "REPLIED" ? new Date() : data.replyStatus ? null : undefined },
    }),
  );
});

growthRouter.delete("/reviews/:id", async (req, res) => {
  const b = biz(req);
  const r = await prisma.googleReview.findFirst({ where: { id: param(req, "id"), businessId: b.id } });
  if (!r) throw notFound("Review");
  await prisma.googleReview.delete({ where: { id: r.id } });
  res.json({ ok: true });
});

// ---------------------------------------------------------------- competitors

async function computeBusinessCompetitorRadar(b: ReturnType<typeof biz>) {
  const [snapshot, keywords, geoGridScans, audit] = await Promise.all([
    prisma.competitorSnapshot.findFirst({ where: { businessId: b.id }, orderBy: { createdAt: "desc" } }),
    prisma.keywordRank.findMany({
      where: { businessId: b.id },
      select: { keyword: true, rank: true, topResults: true },
    }),
    prisma.geoGridScan.findMany({
      where: { businessId: b.id },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { keyword: true, points: true },
    }),
    prisma.googleAudit.findFirst({ where: { businessId: b.id }, orderBy: { createdAt: "desc" } }),
  ]);

  const auditProfile = audit?.profile as { name?: string; rating?: number | null; reviewCount?: number; photoCount?: number } | undefined;
  const snapYou = snapshot?.you as CompetitorEntityInput | undefined;
  const you: CompetitorEntityInput = snapYou ?? {
    name: auditProfile?.name ?? b.name,
    rating: auditProfile?.rating ?? null,
    reviewCount: auditProfile?.reviewCount ?? 0,
    photoCount: auditProfile?.photoCount ?? 0,
  };
  const competitors = ((snapshot?.rows as unknown as CompetitorRow[] | undefined) ?? []).map((r) => ({
    placeId: r.placeId,
    name: r.name,
    rating: r.rating,
    reviewCount: r.reviewCount,
    photoCount: r.photoCount,
    distanceKm: r.distanceKm,
    mapsUrl: r.mapsUrl,
  }));

  const radar = buildCompetitorRadar({
    you,
    competitors,
    keywords: keywords.map((k) => ({
      keyword: k.keyword,
      rank: k.rank,
      topResults: Array.isArray(k.topResults) ? (k.topResults as string[]) : null,
    })),
    geoGridScans: geoGridScans.map((g) => ({
      keyword: g.keyword,
      points: Array.isArray(g.points) ? (g.points as { rank: number | null; topCompetitors?: string[] }[]) : [],
    })),
  });

  return { radar, hasSnapshot: Boolean(snapshot), snapshotDate: snapshot?.createdAt ?? null, sample: snapshot?.sample ?? false };
}

growthRouter.get("/competitors", async (req, res) => {
  const b = biz(req);
  res.json({ snapshot: await prisma.competitorSnapshot.findFirst({ where: { businessId: b.id }, orderBy: { createdAt: "desc" } }), placesEnabled: placesEnabled(), defaultQuery: `${categoryOf(b)} ${b.city ?? ""}`.trim() });
});

growthRouter.get("/competitors/radar", async (req, res) => {
  res.json(await computeBusinessCompetitorRadar(biz(req)));
});

growthRouter.get("/competitors/export", async (req, res) => {
  const { radar } = await computeBusinessCompetitorRadar(biz(req));
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-competitor-radar.csv"');
  res.send(formatCompetitorRadarCsv(radar));
});

growthRouter.post("/competitors/analyze", async (req, res) => {
  const b = biz(req);
  const { query } = z.object({ query: z.string().trim().min(3).max(120).optional() }).parse(req.body ?? {});
  const q = query ?? `${categoryOf(b)} ${b.city ?? ""}`.trim();
  const audit = await prisma.googleAudit.findFirst({ where: { businessId: b.id }, orderBy: { createdAt: "desc" } });
  const profile = audit?.profile as { name?: string; rating?: number | null; reviewCount?: number; photoCount?: number } | undefined;
  const you = { name: profile?.name ?? b.name, rating: profile?.rating ?? null, reviewCount: profile?.reviewCount ?? 0, photoCount: profile?.photoCount ?? 0 };

  const sample = !placesEnabled();
  const center = b.googleLat != null && b.googleLng != null ? { lat: b.googleLat, lng: b.googleLng } : null;
  const rows = sample ? sampleCompetitors(categoryOf(b), b.city ?? "your city") : await findCompetitors(q, center, b.googlePlaceId);
  if (!rows.length) throw new HttpError(404, "No competitors found for this search. Try a different category or city.");
  const insights = await withAiCredits(b.id, "AI_COMPETITOR", () => competitorInsights(b, you, rows, langOf(b)));
  const snapshot = await prisma.competitorSnapshot.create({
    data: { businessId: b.id, query: q, you: you as object, rows: rows as unknown as object[], insights: insights as object, sample },
  });
  res.status(201).json(snapshot);
});

// ---------------------------------------------------------------- keyword ranks

growthRouter.get("/keywords", async (req, res) => {
  const b = biz(req);
  res.json({
    keywords: await prisma.keywordRank.findMany({ where: { businessId: b.id }, orderBy: [{ rank: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }] }),
    placesEnabled: placesEnabled(),
    googleConnected: Boolean(b.googlePlaceId),
  });
});

growthRouter.get("/keywords/clusters", async (req, res) => {
  const b = biz(req);
  const [keywords, products] = await Promise.all([
    prisma.keywordRank.findMany({
      where: { businessId: b.id },
      orderBy: [{ rank: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    }),
    prisma.product.findMany({
      where: { businessId: b.id, active: true, showInStore: true },
      select: { name: true },
      take: 10,
    }),
  ]);
  const { clusters, summary } = clusterTrackedKeywords(keywords, b.name);
  const discoveryIdeas = discoverLocalKeywordIdeas({
    name: b.name,
    category: categoryOf(b),
    city: b.city,
    address: b.address,
    productNames: products.map((p) => p.name),
    existingKeywords: keywords.map((k) => k.keyword),
  });
  res.json({ clusters, summary, discoveryIdeas, maxKeywords: 20 });
});

growthRouter.post("/keywords/bulk-add", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const { keywords } = z
    .object({
      keywords: z
        .array(z.string().trim().toLowerCase().min(3).max(80))
        .min(1)
        .max(10),
    })
    .parse(req.body ?? {});

  const existing = await prisma.keywordRank.findMany({
    where: { businessId: b.id },
    select: { keyword: true },
  });
  const existingSet = new Set(existing.map((e) => e.keyword.toLowerCase()));
  const uniqueNew = Array.from(new Set(keywords)).filter((k) => !existingSet.has(k));
  const remainingSlots = Math.max(0, 20 - existing.length);
  if (remainingSlots === 0 && uniqueNew.length > 0) {
    throw new HttpError(400, "You can track up to 20 keywords");
  }
  const toAdd = uniqueNew.slice(0, remainingSlots);
  for (const kw of toAdd) {
    await prisma.keywordRank.upsert({
      where: { businessId_keyword: { businessId: b.id, keyword: kw } },
      update: {},
      create: { businessId: b.id, keyword: kw, popularity: "MEDIUM" },
    });
  }
  res.status(201).json({ added: toAdd.length, total: existing.length + toAdd.length });
});

growthRouter.get("/keywords/export", async (req, res) => {
  const b = biz(req);
  const keywords = await prisma.keywordRank.findMany({
    where: { businessId: b.id },
    orderBy: [{ rank: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
  });
  const { clusters } = clusterTrackedKeywords(keywords, b.name);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-keyword-clusters.csv"');
  res.send(formatKeywordClustersCsv(clusters));
});

growthRouter.post("/keywords/suggest", async (req, res) => {
  const b = biz(req);
  const ideas = await withAiCredits(b.id, "AI_KEYWORDS", () => keywordIdeas(b, categoryOf(b), b.city ?? "India", 8));
  for (const k of ideas) {
    await prisma.keywordRank.upsert({
      where: { businessId_keyword: { businessId: b.id, keyword: k.keyword } },
      update: { popularity: k.popularity },
      create: { businessId: b.id, keyword: k.keyword, popularity: k.popularity },
    });
  }
  res.json({ added: ideas.length });
});

growthRouter.post("/keywords", async (req, res) => {
  const b = biz(req);
  const { keyword } = z.object({ keyword: z.string().trim().toLowerCase().min(3).max(80) }).parse(req.body);
  const count = await prisma.keywordRank.count({ where: { businessId: b.id } });
  if (count >= 20) throw new HttpError(400, "You can track up to 20 keywords");
  res.status(201).json(
    await prisma.keywordRank.upsert({ where: { businessId_keyword: { businessId: b.id, keyword } }, update: {}, create: { businessId: b.id, keyword, popularity: "MEDIUM" } }),
  );
});

growthRouter.delete("/keywords/:id", async (req, res) => {
  const b = biz(req);
  const k = await prisma.keywordRank.findFirst({ where: { id: param(req, "id"), businessId: b.id } });
  if (!k) throw notFound("Keyword");
  await prisma.keywordRank.delete({ where: { id: k.id } });
  res.json({ ok: true });
});

/** Check where the shop ranks on Google Maps for each tracked keyword, record history snapshots, and emit drop alerts. */
growthRouter.post("/keywords/check", async (req, res) => {
  const b = biz(req);
  const sample = !placesEnabled();
  if (!sample && !b.googlePlaceId) throw new HttpError(400, "First find your business in the Google Score tab");
  const count = await prisma.keywordRank.count({ where: { businessId: b.id } });
  if (!count) throw new HttpError(400, "Add keywords first");
  const result = await runKeywordRankCheck(b);
  res.json({
    checked: result.checked,
    sample: result.sample,
    snapshotsCreated: result.snapshotsCreated,
    alertsCount: result.alerts.length,
    alerts: result.alerts,
  });
});

growthRouter.get("/keywords/schedule", async (req, res) => {
  const b = biz(req);
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: "RANK_TRACKING" } },
  });
  res.json({
    enabled: rule?.enabled ?? false,
    config: normalizeRankSchedule(rule?.config),
    lastRunAt: rule?.lastRunAt ?? null,
  });
});

growthRouter.put("/keywords/schedule", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      enabled: z.boolean(),
      cadence: z.enum(["DAILY", "WEEKLY"]).default("WEEKLY"),
      hour: z.number().int().min(0).max(23).default(8),
      dropThreshold: z.number().int().min(1).max(10).default(3),
      notifyInApp: z.boolean().default(true),
    })
    .parse(req.body ?? {});

  const config = normalizeRankSchedule(body);
  const rule = await prisma.automationRule.upsert({
    where: { businessId_type: { businessId: b.id, type: "RANK_TRACKING" } },
    update: { enabled: body.enabled, config: config as object },
    create: { businessId: b.id, type: "RANK_TRACKING", enabled: body.enabled, config: config as object },
  });
  res.json({
    enabled: rule.enabled,
    config,
    lastRunAt: rule.lastRunAt,
  });
});

growthRouter.get("/keywords/history", async (req, res) => {
  const b = biz(req);
  const { keyword, limit } = z
    .object({
      keyword: z.string().trim().min(1).max(80).optional(),
      limit: z.coerce.number().int().min(5).max(100).default(40),
    })
    .parse(req.query);

  const [snapshots, rule] = await Promise.all([
    prisma.keywordRankHistory.findMany({
      where: {
        businessId: b.id,
        ...(keyword ? { keyword: keyword.toLowerCase() } : {}),
      },
      orderBy: { checkedAt: "desc" },
      take: limit,
    }),
    prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: "RANK_TRACKING" } },
    }),
  ]);

  const cfg = normalizeRankSchedule(rule?.config);
  const summary = summarizeRankHistory(snapshots);
  const alerts = snapshots
    .map((s) =>
      classifyRankMovement({
        keyword: s.keyword,
        previousRank: s.previousRank,
        currentRank: s.rank,
        dropThreshold: cfg.dropThreshold,
      }),
    )
    .filter((a): a is NonNullable<typeof a> => a != null)
    .slice(0, 12);

  res.json({ snapshots, summary, alerts, dropThreshold: cfg.dropThreshold });
});

// ---------------------------------------------------------------- Geo-Grid multi-point rank matrix

growthRouter.get("/geogrid", async (req, res) => {
  const b = biz(req);
  const scans = await prisma.geoGridScan.findMany({
    where: { businessId: b.id },
    orderBy: { createdAt: "desc" },
    take: 15,
  });
  res.json({
    scans,
    defaultCenter: {
      lat: b.googleLat ?? 22.7196,
      lng: b.googleLng ?? 75.8577,
      hasBusinessCoords: b.googleLat != null && b.googleLng != null,
    },
    placesEnabled: placesEnabled(),
    googleConnected: Boolean(b.googlePlaceId),
  });
});

growthRouter.post("/geogrid/scan", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      keyword: z.string().trim().min(2).max(80),
      gridSize: z.union([z.literal(3), z.literal(5), z.literal(7)]).default(3),
      radiusKm: z.number().min(1).max(25).default(5),
      centerLat: z.number().min(-85).max(85).optional(),
      centerLng: z.number().min(-180).max(180).optional(),
    })
    .parse(req.body ?? {});

  const centerLat = body.centerLat ?? b.googleLat ?? 22.7196;
  const centerLng = body.centerLng ?? b.googleLng ?? 75.8577;
  const coords = generateGeoGridPoints({
    centerLat,
    centerLng,
    gridSize: body.gridSize as GeoGridSize,
    radiusKm: body.radiusKm,
  });

  const useLivePlaces = placesEnabled() && Boolean(b.googlePlaceId);
  const points: GeoGridPointResult[] = [];

  if (useLivePlaces) {
    const batchSize = 5;
    for (let i = 0; i < coords.length; i += batchSize) {
      const batch = coords.slice(i, i + batchSize);
      const results = await Promise.all(
        batch.map(async (c) => {
          const r = await rankForKeyword(body.keyword, { lat: c.lat, lng: c.lng }, b.googlePlaceId!);
          return { ...c, rank: r.rank, topCompetitors: r.top };
        }),
      );
      points.push(...results);
    }
  } else {
    for (const c of coords) {
      const sim = simulateGeoGridRank(body.keyword, c, body.radiusKm, b.name);
      points.push({ ...c, rank: sim.rank, topCompetitors: sim.topCompetitors });
    }
  }

  const metrics = computeGeoGridMetrics(points);
  const scan = await prisma.geoGridScan.create({
    data: {
      businessId: b.id,
      keyword: body.keyword.toLowerCase(),
      gridSize: body.gridSize,
      radiusKm: body.radiusKm,
      centerLat,
      centerLng,
      solv: metrics.solv,
      arp: metrics.arp,
      atrp: metrics.atrp,
      top3Count: metrics.top3Count,
      top10Count: metrics.top10Count,
      unrankedCount: metrics.unrankedCount,
      totalPoints: metrics.totalPoints,
      points: points as unknown as object[],
      sample: !useLivePlaces,
    },
  });

  res.status(201).json({ scan, metrics });
});

growthRouter.get("/geogrid/:id/export", async (req, res) => {
  const b = biz(req);
  const scan = await prisma.geoGridScan.findFirst({
    where: { id: param(req, "id"), businessId: b.id },
  });
  if (!scan) throw notFound("Geo-Grid scan");
  const pts = (scan.points as unknown as GeoGridPointResult[]) ?? [];
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="depioro-geogrid-${scan.gridSize}x${scan.gridSize}.csv"`);
  res.send(formatGeoGridCsv({ keyword: scan.keyword, gridSize: scan.gridSize, radiusKm: scan.radiusKm, points: pts }));
});

growthRouter.delete("/geogrid/:id", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const scan = await prisma.geoGridScan.findFirst({
    where: { id: param(req, "id"), businessId: b.id },
  });
  if (!scan) throw notFound("Geo-Grid scan");
  await prisma.geoGridScan.delete({ where: { id: scan.id } });
  res.json({ ok: true });
});

// ---------------------------------------------------------------- Deep 40-Point Local SEO Audit

async function computeBusinessLocalSeoAudit(b: ReturnType<typeof biz>) {
  const now = Date.now();
  const since30d = new Date(now - 30 * 86400_000);
  const since14d = new Date(now - 14 * 86400_000);

  const [
    postsLast30d,
    failedPosts,
    activeProductsCount,
    totalQuestions,
    unansweredQuestions,
    mediaRows,
    failedMediaCount,
    reviewAgg,
    repliedReviewsCount,
    latestReview,
    keywords,
    latestGeoGrid,
    geoGridScansCount,
    competitorCount,
  ] = await Promise.all([
    prisma.googlePost.count({ where: { businessId: b.id, status: "POSTED", postedAt: { gte: since30d } } }),
    prisma.googlePost.count({ where: { businessId: b.id, status: "FAILED" } }),
    prisma.product.count({ where: { businessId: b.id, active: true, showInStore: true } }),
    prisma.googleQuestion.count({ where: { businessId: b.id } }),
    prisma.googleQuestion.count({ where: { businessId: b.id, status: { not: "PUBLISHED" } } }),
    prisma.googleMedia.findMany({
      where: { businessId: b.id, status: "UPLOADED" },
      select: { category: true },
    }),
    prisma.googleMedia.count({ where: { businessId: b.id, status: "FAILED" } }),
    prisma.googleReview.aggregate({ where: { businessId: b.id }, _count: { _all: true }, _avg: { rating: true } }),
    prisma.googleReview.count({ where: { businessId: b.id, replyStatus: "REPLIED" } }),
    prisma.googleReview.findFirst({
      where: { businessId: b.id },
      orderBy: [{ reviewedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      select: { reviewedAt: true, createdAt: true },
    }),
    prisma.keywordRank.findMany({
      where: { businessId: b.id },
      select: { rank: true, checkedAt: true },
    }),
    prisma.geoGridScan.findFirst({
      where: { businessId: b.id },
      orderBy: { createdAt: "desc" },
      select: { solv: true },
    }),
    prisma.geoGridScan.count({ where: { businessId: b.id } }),
    prisma.competitorSnapshot.count({ where: { businessId: b.id } }),
  ]);

  const hasBusinessHours = Boolean(
    b.businessHours && typeof b.businessHours === "object" && Object.keys(b.businessHours as Record<string, unknown>).length > 0,
  );
  const specialHoursCount = Array.isArray(b.specialHours) ? b.specialHours.length : 0;
  const latestReviewDate = latestReview?.reviewedAt ?? latestReview?.createdAt ?? null;
  const daysSinceLatestReview = latestReviewDate
    ? Math.max(0, Math.round((now - latestReviewDate.getTime()) / 86400_000))
    : null;

  return evaluateLocalSeoAudit({
    name: b.name,
    category: b.category,
    phone: b.phone,
    address: b.address,
    city: b.city,
    pincode: b.pincode,
    websiteUrl: b.websiteUrl,
    storeEnabled: b.storeEnabled,
    description: b.description,
    hasBusinessHours,
    specialHoursCount,
    gbpConnected: gbpConnected(b),
    hasGooglePlaceOrMaps: Boolean(b.googlePlaceId || b.googleMapsUrl),
    hasGeoCoords: b.googleLat != null && b.googleLng != null,
    postsLast30d,
    failedPosts,
    activeProductsCount,
    totalQuestions,
    unansweredQuestions,
    hasLogo: Boolean(b.logoUrl),
    hasCover: Boolean(b.coverUrl),
    uploadedMediaCount: mediaRows.length,
    failedMediaCount,
    mediaCategories: mediaRows.map((m) => m.category),
    reviewCount: reviewAgg._count._all,
    avgRating: reviewAgg._avg.rating != null ? Math.round(reviewAgg._avg.rating * 10) / 10 : null,
    daysSinceLatestReview,
    repliedReviewsCount,
    hasReviewUrl: Boolean(b.googleReviewUrl),
    trackedKeywordsCount: keywords.length,
    keywordsCheckedRecently: keywords.some((k) => k.checkedAt != null && k.checkedAt >= since14d),
    top3KeywordsCount: keywords.filter((k) => k.rank != null && k.rank <= 3).length,
    geoGridScansCount,
    latestGeoGridSolv: latestGeoGrid?.solv ?? null,
    hasCompetitorSnapshot: competitorCount > 0,
  });
}

growthRouter.get("/local-seo-audit", async (req, res) => {
  const b = biz(req);
  const report = await computeBusinessLocalSeoAudit(b);
  res.json({ businessName: b.name, checkedAt: new Date().toISOString(), report });
});

growthRouter.get("/local-seo-audit/export", async (req, res) => {
  const b = biz(req);
  const report = await computeBusinessLocalSeoAudit(b);
  const slug = b.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "business";
  res.setHeader("Content-Type", "text/markdown; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${slug}-40pt-local-seo-audit.md"`);
  res.send(formatLocalSeoAuditMarkdown(report, b.name));
});

growthRouter.get("/local-seo/schema", async (req, res) => {
  const b = biz(req);
  const [products, faqs, reviewAgg, keywords] = await Promise.all([
    prisma.product.findMany({
      where: { businessId: b.id, active: true, showInStore: true },
      select: { name: true, description: true, price: true, gstRate: true, stock: true, imageUrl: true },
      take: 12,
      orderBy: { name: "asc" },
    }),
    prisma.googleQuestion.findMany({
      where: { businessId: b.id, status: "PUBLISHED", answer: { not: null } },
      select: { question: true, answer: true },
      take: 10,
      orderBy: { answeredAt: "desc" },
    }),
    prisma.googleReview.aggregate({ where: { businessId: b.id }, _count: { _all: true }, _avg: { rating: true } }),
    prisma.keywordRank.findMany({
      where: { businessId: b.id },
      select: { keyword: true },
      take: 8,
      orderBy: [{ rank: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    }),
  ]);

  const storeUrl = `${config.webUrl}/s/${b.storeSlug}`;
  const bundle = buildLocalSeoSchemaBundle({
    name: b.name,
    category: b.googleCategory ?? b.category,
    phone: b.phone,
    email: b.email,
    address: b.address,
    city: b.city,
    pincode: b.pincode,
    description: b.description,
    storeTagline: b.storeTagline,
    storeUrl,
    websiteUrl: b.websiteUrl,
    logoUrl: b.logoUrl,
    coverUrl: b.coverUrl,
    lat: b.googleLat,
    lng: b.googleLng,
    googleMapsUrl: b.googleMapsUrl,
    businessHours: b.businessHours,
    socialLinks: (b.socialLinks as { instagram?: string | null; facebook?: string | null; youtube?: string | null } | null) ?? null,
    rating: reviewAgg._avg.rating,
    reviewCount: reviewAgg._count._all,
    keywords: keywords.map((k) => k.keyword),
    products: products.map((p) => ({
      name: p.name,
      description: p.description,
      pricePaise: b.gstin ? Math.round(p.price * (1 + p.gstRate / 100)) : p.price,
      inStock: p.stock == null || p.stock > 0,
      imageUrl: p.imageUrl,
    })),
    faqs: faqs
      .filter((f): f is { question: string; answer: string } => Boolean(f.answer))
      .map((f) => ({ question: f.question, answer: f.answer })),
  });

  res.json({ storeUrl, storeEnabled: b.storeEnabled, bundle });
});

// ---------------------------------------------------------------- Local Citations & NAP Consistency Audit

function buildBusinessCitationsPayload(
  b: ReturnType<typeof biz>,
  rows: {
    directoryKey: string;
    listingUrl: string | null;
    listedName: string | null;
    listedPhone: string | null;
    listedAddress: string | null;
    status: string;
    notes: string | null;
    lastCheckedAt: Date | null;
  }[],
) {
  const canonicalNap = buildCanonicalNap({
    name: b.name,
    phone: b.phone,
    address: b.address,
    city: b.city,
    pincode: b.pincode,
  });

  const merged: StoredCitationInput[] = rows.map((r) => ({
    directoryKey: r.directoryKey,
    listingUrl: r.listingUrl,
    listedName: r.listedName,
    listedPhone: r.listedPhone,
    listedAddress: r.listedAddress,
    status: (["NOT_LISTED", "LISTED", "NEEDS_FIX", "VERIFIED"].includes(r.status)
      ? r.status
      : "NOT_LISTED") as CitationStatus,
    notes: r.notes,
    lastCheckedAt: r.lastCheckedAt,
  }));

  const storedKeys = new Set(merged.map((m) => m.directoryKey));
  const social = (b.socialLinks as { facebook?: string | null; instagram?: string | null } | null) ?? null;

  if (!storedKeys.has("google_business") && (gbpConnected(b) || b.googlePlaceId || b.googleMapsUrl)) {
    merged.push({
      directoryKey: "google_business",
      listingUrl: b.googleMapsUrl,
      listedName: b.gbpLocationTitle ?? b.name,
      listedPhone: b.phone,
      listedAddress: canonicalNap.fullAddress || null,
      status: gbpConnected(b) ? "VERIFIED" : "LISTED",
    });
  }
  if (!storedKeys.has("facebook_page") && social?.facebook) {
    merged.push({
      directoryKey: "facebook_page",
      listingUrl: social.facebook,
      status: "LISTED",
    });
  }
  if (!storedKeys.has("instagram_bio") && social?.instagram) {
    merged.push({
      directoryKey: "instagram_bio",
      listingUrl: social.instagram,
      status: "LISTED",
    });
  }

  const { summary, directories } = evaluateCitationPortfolio(canonicalNap, merged);
  return { canonicalNap, summary, directories };
}

growthRouter.get("/citations", async (req, res) => {
  const b = biz(req);
  const rows = await prisma.localCitation.findMany({ where: { businessId: b.id } });
  res.json(buildBusinessCitationsPayload(b, rows));
});

growthRouter.put("/citations/:directoryKey", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const directoryKey = param(req, "directoryKey").trim().toLowerCase();
  if (!DIRECTORY_KEYS.has(directoryKey)) {
    throw new HttpError(400, "Unknown directory key");
  }
  const def = CITATION_DIRECTORIES.find((d) => d.key === directoryKey)!;

  const body = z
    .object({
      status: z.enum(["NOT_LISTED", "LISTED", "NEEDS_FIX", "VERIFIED"]),
      listingUrl: z
        .string()
        .trim()
        .max(500)
        .refine((v) => /^https?:\/\//i.test(v), "URL must start with http:// or https://")
        .nullable()
        .optional(),
      listedName: z.string().trim().max(160).nullable().optional(),
      listedPhone: z.string().trim().max(40).nullable().optional(),
      listedAddress: z.string().trim().max(300).nullable().optional(),
      notes: z.string().trim().max(500).nullable().optional(),
    })
    .parse(req.body ?? {});

  const canonicalNap = buildCanonicalNap({
    name: b.name,
    phone: b.phone,
    address: b.address,
    city: b.city,
    pincode: b.pincode,
  });

  const hasNapInput = Boolean(body.listedName || body.listedPhone || body.listedAddress);
  const comparison =
    body.status === "NOT_LISTED"
      ? { napScore: null, mismatches: [] as string[] }
      : hasNapInput
        ? compareNapAgainstCanonical(canonicalNap, {
            name: body.listedName,
            phone: body.listedPhone,
            address: body.listedAddress,
          })
        : { napScore: 100, mismatches: [] as string[] };

  const effectiveStatus =
    body.status !== "NOT_LISTED" && comparison.mismatches.length > 0 ? "NEEDS_FIX" : body.status;

  await prisma.localCitation.upsert({
    where: { businessId_directoryKey: { businessId: b.id, directoryKey } },
    update: {
      directoryName: def.name,
      status: effectiveStatus,
      listingUrl: body.listingUrl ?? null,
      listedName: body.listedName ?? null,
      listedPhone: body.listedPhone ?? null,
      listedAddress: body.listedAddress ?? null,
      notes: body.notes ?? null,
      napScore: comparison.napScore,
      lastCheckedAt: new Date(),
    },
    create: {
      businessId: b.id,
      directoryKey,
      directoryName: def.name,
      status: effectiveStatus,
      listingUrl: body.listingUrl ?? null,
      listedName: body.listedName ?? null,
      listedPhone: body.listedPhone ?? null,
      listedAddress: body.listedAddress ?? null,
      notes: body.notes ?? null,
      napScore: comparison.napScore,
      lastCheckedAt: new Date(),
    },
  });

  const rows = await prisma.localCitation.findMany({ where: { businessId: b.id } });
  res.json(buildBusinessCitationsPayload(b, rows));
});

growthRouter.post("/citations/auto-audit", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const rows = await prisma.localCitation.findMany({
    where: { businessId: b.id, status: { not: "NOT_LISTED" } },
  });
  const canonicalNap = buildCanonicalNap({
    name: b.name,
    phone: b.phone,
    address: b.address,
    city: b.city,
    pincode: b.pincode,
  });

  let needsFix = 0;
  const now = new Date();
  for (const r of rows) {
    const hasNapInput = Boolean(r.listedName || r.listedPhone || r.listedAddress);
    const cmp = hasNapInput
      ? compareNapAgainstCanonical(canonicalNap, {
          name: r.listedName,
          phone: r.listedPhone,
          address: r.listedAddress,
        })
      : { napScore: 100, mismatches: [] };
    const nextStatus = cmp.mismatches.length > 0 ? "NEEDS_FIX" : r.status === "NEEDS_FIX" ? "VERIFIED" : r.status;
    if (nextStatus === "NEEDS_FIX") needsFix++;
    await prisma.localCitation.update({
      where: { id: r.id },
      data: { status: nextStatus, napScore: cmp.napScore, lastCheckedAt: now },
    });
  }

  res.json({ audited: rows.length, needsFix });
});

growthRouter.get("/citations/export", async (req, res) => {
  const b = biz(req);
  const rows = await prisma.localCitation.findMany({ where: { businessId: b.id } });
  const { directories } = buildBusinessCitationsPayload(b, rows);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-local-citations.csv"');
  res.send(formatCitationsCsv(directories));
});

// ---------------------------------------------------------------- Local SEO Action Plan & 30-Day Sprint

async function computeBusinessActionPlan(b: ReturnType<typeof biz>) {
  const [auditReport, citationRows, products, faqs, reviewAgg, keywords, recentHistory, latestGeoGrid, radarResult, completedRows] =
    await Promise.all([
      computeBusinessLocalSeoAudit(b),
      prisma.localCitation.findMany({ where: { businessId: b.id } }),
      prisma.product.findMany({
        where: { businessId: b.id, active: true, showInStore: true },
        select: { name: true, description: true, price: true, gstRate: true, stock: true, imageUrl: true },
        take: 12,
      }),
      prisma.googleQuestion.findMany({
        where: { businessId: b.id, status: "PUBLISHED", answer: { not: null } },
        select: { question: true, answer: true },
        take: 10,
      }),
      prisma.googleReview.aggregate({ where: { businessId: b.id }, _count: { _all: true }, _avg: { rating: true } }),
      prisma.keywordRank.findMany({ where: { businessId: b.id }, select: { keyword: true } }),
      prisma.keywordRankHistory.findMany({
        where: { businessId: b.id },
        orderBy: { checkedAt: "desc" },
        take: 30,
      }),
      prisma.geoGridScan.findFirst({
        where: { businessId: b.id },
        orderBy: { createdAt: "desc" },
        select: { solv: true },
      }),
      computeBusinessCompetitorRadar(b),
      prisma.localSeoTask.findMany({ where: { businessId: b.id } }),
    ]);

  const citations = buildBusinessCitationsPayload(b, citationRows);
  const schema = buildLocalSeoSchemaBundle({
    name: b.name,
    category: b.googleCategory ?? b.category,
    phone: b.phone,
    email: b.email,
    address: b.address,
    city: b.city,
    pincode: b.pincode,
    description: b.description,
    storeTagline: b.storeTagline,
    storeUrl: `${config.webUrl}/s/${b.storeSlug}`,
    websiteUrl: b.websiteUrl,
    logoUrl: b.logoUrl,
    coverUrl: b.coverUrl,
    lat: b.googleLat,
    lng: b.googleLng,
    googleMapsUrl: b.googleMapsUrl,
    businessHours: b.businessHours,
    socialLinks: (b.socialLinks as { instagram?: string | null; facebook?: string | null; youtube?: string | null } | null) ?? null,
    rating: reviewAgg._avg.rating,
    reviewCount: reviewAgg._count._all,
    keywords: keywords.map((k) => k.keyword),
    products: products.map((p) => ({
      name: p.name,
      description: p.description,
      pricePaise: b.gstin ? Math.round(p.price * (1 + p.gstRate / 100)) : p.price,
      inStock: p.stock == null || p.stock > 0,
      imageUrl: p.imageUrl,
    })),
    faqs: faqs
      .filter((f): f is { question: string; answer: string } => Boolean(f.answer))
      .map((f) => ({ question: f.question, answer: f.answer })),
  });

  const historySummary = summarizeRankHistory(recentHistory);
  const completedTasks: Record<string, string> = {};
  for (const row of completedRows) {
    completedTasks[row.taskKey] = row.completedAt.toISOString();
  }

  return buildLocalSeoActionPlan({
    auditScore: auditReport.score,
    failedAuditQuickWins: auditReport.quickWins.map((q) => ({
      key: q.id,
      label: q.label,
      tip: q.tip,
      pillar: q.pillar,
    })),
    citationHealthScore: citations.summary.healthScore,
    citationNeedsFixCount: citations.summary.needsFixCount,
    citationMissingCount: citations.summary.missingCount,
    schemaScore: schema.audit.score,
    missingSchemaKeys: schema.audit.checks.filter((c) => !c.passed).map((c) => c.key),
    trackedKeywordsCount: keywords.length,
    top3ExitsCount: historySummary.top3Exits,
    rankDropsCount: historySummary.droppedCount,
    hasGeoGridScan: Boolean(latestGeoGrid),
    latestGeoGridSolv: latestGeoGrid?.solv ?? null,
    reviewsNeededToBeatAvg: radarResult.radar.benchmarks.reviewsNeededToBeatAvg,
    photosGapToAvg: radarResult.radar.benchmarks.photosGapToAvg,
    completedTasks,
  });
}

growthRouter.get("/local-seo/action-plan", async (req, res) => {
  const b = biz(req);
  const plan = await computeBusinessActionPlan(b);
  res.json({ generatedAt: new Date().toISOString(), plan });
});

growthRouter.post("/local-seo/action-plan/:taskKey/toggle", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const taskKey = param(req, "taskKey").trim();
  if (!/^[a-z0-9_:-]{2,80}$/i.test(taskKey)) {
    throw new HttpError(400, "Invalid task key");
  }
  const existing = await prisma.localSeoTask.findUnique({
    where: { businessId_taskKey: { businessId: b.id, taskKey } },
  });
  if (existing) {
    await prisma.localSeoTask.delete({ where: { id: existing.id } });
    res.json({ taskKey, completed: false, completedAt: null });
    return;
  }
  const created = await prisma.localSeoTask.create({
    data: { businessId: b.id, taskKey, completedById: req.userId ?? null },
  });
  res.json({ taskKey, completed: true, completedAt: created.completedAt.toISOString() });
});

growthRouter.get("/local-seo/action-plan/export", async (req, res) => {
  const b = biz(req);
  const plan = await computeBusinessActionPlan(b);
  const slug = b.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "business";
  res.setHeader("Content-Type", "text/markdown; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${slug}-30day-local-seo-sprint.md"`);
  res.send(formatSeoActionPlanMarkdown(plan, b.name));
});

// ---------------------------------------------------------------- Local SEO Executive Report & White-Label Export

const whiteLabelBrandingSchema = z.object({
  agencyName: z.string().trim().max(80).nullable().optional(),
  agencyTagline: z.string().trim().max(140).nullable().optional(),
  agencyWebsite: z.string().trim().max(300).nullable().optional(),
  accentColor: z.string().trim().max(20).nullable().optional(),
  preparedFor: z.string().trim().max(80).nullable().optional(),
  executiveNote: z.string().trim().max(500).nullable().optional(),
  hideDepioroBranding: z.union([z.boolean(), z.enum(["true", "false"]).transform((v) => v === "true")]).optional(),
});

async function computeBusinessExecutiveReport(b: ReturnType<typeof biz>, branding?: WhiteLabelBrandingInput) {
  const [
    auditReport,
    citationRows,
    products,
    faqs,
    reviewAgg,
    keywords,
    recentHistory,
    latestGeoGrid,
    geoGridCount,
    radarResult,
    completedRows,
  ] = await Promise.all([
    computeBusinessLocalSeoAudit(b),
    prisma.localCitation.findMany({ where: { businessId: b.id } }),
    prisma.product.findMany({
      where: { businessId: b.id, active: true, showInStore: true },
      select: { name: true, description: true, price: true, gstRate: true, stock: true, imageUrl: true },
      take: 12,
    }),
    prisma.googleQuestion.findMany({
      where: { businessId: b.id, status: "PUBLISHED", answer: { not: null } },
      select: { question: true, answer: true },
      take: 10,
    }),
    prisma.googleReview.aggregate({ where: { businessId: b.id }, _count: { _all: true }, _avg: { rating: true } }),
    prisma.keywordRank.findMany({
      where: { businessId: b.id },
      orderBy: [{ rank: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
      select: { keyword: true, rank: true, popularity: true },
    }),
    prisma.keywordRankHistory.findMany({
      where: { businessId: b.id },
      orderBy: { checkedAt: "desc" },
      take: 30,
    }),
    prisma.geoGridScan.findFirst({
      where: { businessId: b.id },
      orderBy: { createdAt: "desc" },
      select: { keyword: true, gridSize: true, solv: true, arp: true, top3Count: true, totalPoints: true },
    }),
    prisma.geoGridScan.count({ where: { businessId: b.id } }),
    computeBusinessCompetitorRadar(b),
    prisma.localSeoTask.findMany({ where: { businessId: b.id } }),
  ]);

  const storeUrl = `${config.webUrl}/s/${b.storeSlug}`;
  const citations = buildBusinessCitationsPayload(b, citationRows);
  const schema = buildLocalSeoSchemaBundle({
    name: b.name,
    category: b.googleCategory ?? b.category,
    phone: b.phone,
    email: b.email,
    address: b.address,
    city: b.city,
    pincode: b.pincode,
    description: b.description,
    storeTagline: b.storeTagline,
    storeUrl,
    websiteUrl: b.websiteUrl,
    logoUrl: b.logoUrl,
    coverUrl: b.coverUrl,
    lat: b.googleLat,
    lng: b.googleLng,
    googleMapsUrl: b.googleMapsUrl,
    businessHours: b.businessHours,
    socialLinks: (b.socialLinks as { instagram?: string | null; facebook?: string | null; youtube?: string | null } | null) ?? null,
    rating: reviewAgg._avg.rating,
    reviewCount: reviewAgg._count._all,
    keywords: keywords.map((k) => k.keyword),
    products: products.map((p) => ({
      name: p.name,
      description: p.description,
      pricePaise: b.gstin ? Math.round(p.price * (1 + p.gstRate / 100)) : p.price,
      inStock: p.stock == null || p.stock > 0,
      imageUrl: p.imageUrl,
    })),
    faqs: faqs
      .filter((f): f is { question: string; answer: string } => Boolean(f.answer))
      .map((f) => ({ question: f.question, answer: f.answer })),
  });

  const historySummary = summarizeRankHistory(recentHistory);
  const completedTasks: Record<string, string> = {};
  for (const row of completedRows) {
    completedTasks[row.taskKey] = row.completedAt.toISOString();
  }

  const actionPlan = buildLocalSeoActionPlan({
    auditScore: auditReport.score,
    failedAuditQuickWins: auditReport.quickWins.map((q) => ({
      key: q.id,
      label: q.label,
      tip: q.tip,
      pillar: q.pillar,
    })),
    citationHealthScore: citations.summary.healthScore,
    citationNeedsFixCount: citations.summary.needsFixCount,
    citationMissingCount: citations.summary.missingCount,
    schemaScore: schema.audit.score,
    missingSchemaKeys: schema.audit.checks.filter((c) => !c.passed).map((c) => c.key),
    trackedKeywordsCount: keywords.length,
    top3ExitsCount: historySummary.top3Exits,
    rankDropsCount: historySummary.droppedCount,
    hasGeoGridScan: Boolean(latestGeoGrid),
    latestGeoGridSolv: latestGeoGrid?.solv ?? null,
    reviewsNeededToBeatAvg: radarResult.radar.benchmarks.reviewsNeededToBeatAvg,
    photosGapToAvg: radarResult.radar.benchmarks.photosGapToAvg,
    completedTasks,
  });

  const rankedKws = keywords.filter((k) => k.rank != null);
  const avgRank = rankedKws.length
    ? Math.round((rankedKws.reduce((s, k) => s + (k.rank ?? 0), 0) / rankedKws.length) * 10) / 10
    : null;

  const yourEntity = radarResult.radar.entities.find((e) => e.isYou);
  const topRivals = radarResult.radar.entities
    .filter((e) => !e.isYou)
    .slice(0, 5)
    .map((e) => ({
      name: e.name,
      authorityScore: e.authorityScore,
      rating: e.rating,
      reviewCount: e.reviewCount,
      threatLevel: e.threatLevel ?? "LOW",
    }));

  return buildLocalSeoExecutiveReport({
    business: {
      name: b.name,
      category: b.googleCategory ?? b.category,
      city: b.city,
      address: b.address,
      phone: b.phone,
      websiteUrl: b.websiteUrl,
      storeUrl,
      googleMapsUrl: b.googleMapsUrl,
    },
    generatedAt: new Date().toISOString(),
    audit: {
      score: auditReport.score,
      grade: auditReport.grade,
      label: auditReport.label,
      passedChecks: auditReport.passedChecks,
      totalChecks: auditReport.totalChecks,
      pillars: auditReport.pillars.map((p) => ({
        id: p.id,
        title: p.title,
        score: p.score,
        maxScore: p.maxScore,
        passedCount: p.passedCount,
        totalCount: p.totalCount,
      })),
      quickWins: auditReport.quickWins.map((q) => ({
        label: q.label,
        tip: q.tip,
        maxPoints: q.maxPoints,
      })),
    },
    citations: {
      healthScore: citations.summary.healthScore,
      verifiedCount: citations.summary.verifiedCount,
      listedCount: citations.summary.listedCount,
      needsFixCount: citations.summary.needsFixCount,
      missingCount: citations.summary.missingCount,
      totalDirectories: citations.summary.totalDirectories,
    },
    schema: {
      score: schema.audit.score,
      schemaType: schema.schemaType,
      passedChecks: schema.audit.passedCount,
      totalChecks: schema.audit.totalChecks,
    },
    geoGrid: latestGeoGrid
      ? {
          scansCount: geoGridCount,
          latestKeyword: latestGeoGrid.keyword,
          latestGridSize: latestGeoGrid.gridSize,
          latestSolv: latestGeoGrid.solv,
          latestArp: latestGeoGrid.arp,
          top3Count: latestGeoGrid.top3Count,
          totalPoints: latestGeoGrid.totalPoints,
        }
      : null,
    keywords: {
      total: keywords.length,
      top3: keywords.filter((k) => k.rank != null && k.rank <= 3).length,
      avgRank,
      top3Exits: historySummary.top3Exits,
      droppedCount: historySummary.droppedCount,
      improvedCount: historySummary.improvedCount,
      topKeywords: keywords.slice(0, 8).map((k) => ({
        keyword: k.keyword,
        rank: k.rank,
        popularity: k.popularity,
      })),
    },
    competitors: {
      hasSnapshot: radarResult.hasSnapshot,
      yourAuthority: yourEntity?.authorityScore ?? 0,
      marketRank: radarResult.radar.you.marketRank,
      totalEntities: radarResult.radar.entities.length,
      yourSovPct: yourEntity?.sovPct ?? 0,
      reviewsNeededToBeatAvg: radarResult.radar.benchmarks.reviewsNeededToBeatAvg,
      photosGapToAvg: radarResult.radar.benchmarks.photosGapToAvg,
      topRivals,
    },
    actionPlan: {
      totalTasks: actionPlan.summary.totalTasks,
      completedTasks: actionPlan.summary.completedTasks,
      completionPct: actionPlan.summary.completionPct,
      quickWinCount: actionPlan.summary.quadrantCounts.QUICK_WIN,
      topPendingTasks: actionPlan.tasks
        .filter((t) => !t.completed)
        .slice(0, 8)
        .map((t) => ({
          title: t.title,
          quadrant: t.quadrant,
          week: t.sprintWeek,
          impact: t.impact,
          effort: t.effort,
          category: t.category,
        })),
    },
    branding,
  });
}

growthRouter.get("/local-seo/executive-report", async (req, res) => {
  const b = biz(req);
  const branding = whiteLabelBrandingSchema.parse(req.query);
  const report = await computeBusinessExecutiveReport(b, branding);
  res.json({ report });
});

growthRouter.get("/local-seo/executive-report/export", async (req, res) => {
  const b = biz(req);
  const { format, ...branding } = whiteLabelBrandingSchema
    .extend({ format: z.enum(["html", "md"]).default("html") })
    .parse(req.query);
  const report = await computeBusinessExecutiveReport(b, branding);
  const slug = b.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "business";
  if (format === "md") {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${slug}-local-seo-executive-report.md"`);
    res.send(formatLocalSeoExecutiveReportMarkdown(report));
    return;
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:;");
  res.setHeader("Content-Disposition", `attachment; filename="${slug}-local-seo-executive-report.html"`);
  res.send(renderLocalSeoExecutiveReportHtml(report));
});

growthRouter.post("/local-seo/executive-report/export", async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      format: z.enum(["html", "md"]).default("html"),
      branding: whiteLabelBrandingSchema.optional(),
    })
    .parse(req.body ?? {});
  const report = await computeBusinessExecutiveReport(b, body.branding);
  const slug = b.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "business";
  if (body.format === "md") {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${slug}-local-seo-executive-report.md"`);
    res.send(formatLocalSeoExecutiveReportMarkdown(report));
    return;
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:;");
  res.setHeader("Content-Disposition", `attachment; filename="${slug}-local-seo-executive-report.html"`);
  res.send(renderLocalSeoExecutiveReportHtml(report));
});

// ---------------------------------------------------------------- daily WhatsApp report

growthRouter.get("/report/preview", async (req, res) => {
  res.json({ text: await buildDailyReport(biz(req)) });
});

growthRouter.post("/report/send", async (req, res) => {
  const msg = await sendDailyReport(biz(req), false);
  if (msg.status === "FAILED") throw new HttpError(502, `Could not send: ${msg.error}`);
  res.json(msg);
});
