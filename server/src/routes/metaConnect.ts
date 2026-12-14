import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { biz } from "../lib/auth.js";
import { HttpError, notFound, param } from "../lib/http.js";
import {
  computeMetaConnectionState,
  consumeMetaStateNonce,
  createMetaOAuthState,
  encryptMetaToken,
  filterMetaPages,
  getMetaTokenEncryptionState,
  META_REQUIRED_SCOPES,
  verifyMetaOAuthState,
} from "../lib/metaLifecycle.js";
import {
  buildSocialCalendarView,
  formatCalendarCsv,
  formatCalendarIcs,
  getMonthUtcBounds,
  istDateTimeToUtc,
  normalizeMonthKey,
  planBulkScheduleSlots,
  toIstDateAndTime,
} from "../lib/socialCalendar.js";
import {
  buildSocialPerformanceAnalytics,
  formatSocialAnalyticsCsv,
  type StoredPostMetricsMap,
} from "../lib/socialAnalytics.js";
import {
  buildLinkInBioPayload,
  buildRecycledCaption,
  extractRecycleCount,
  normalizeEvergreenPolicy,
  selectEvergreenCandidates,
  SOCIAL_EVERGREEN_RULE_TYPE,
} from "../lib/socialEvergreen.js";
import {
  computeHashtagAttribution,
  evaluateAbExperiment,
  evaluateSocialCompetitorBenchmark,
  formatHashtagAttributionCsv,
  normalizeBenchmarkStore,
  SOCIAL_BENCHMARK_RULE_TYPE,
  type SocialBenchmarkStore,
} from "../lib/socialExperiments.js";
import {
  buildSocialExecutiveReport,
  formatSocialExecutiveReportMarkdown,
  renderSocialExecutiveReportHtml,
  type SocialReportBranding,
} from "../lib/socialExecutiveReport.js";
import {
  extractFormatConfig,
  SOCIAL_FORMAT_SPECS,
  summarizeMultiFormatPosts,
  validateSocialFormatConfig,
} from "../lib/socialFormats.js";
import {
  draftSocialCommentReply,
  formatSocialInboxCsv,
  mergeSocialComments,
  normalizeInboxStore,
  SOCIAL_INBOX_RULE_TYPE,
  summarizeSocialInbox,
  type SocialInboxStore,
} from "../lib/socialInbox.js";
import {
  formatPublishQueueCsv,
  summarizeSocialPublishQueue,
  validateSocialPostPreflight,
} from "../lib/socialPublishQueue.js";
import { requireWorkspacePermission } from "../lib/rbac.js";
import { publicBusiness } from "../lib/serialize.js";
import { optional } from "../lib/validate.js";
import {
  buildMetaOAuthUrl,
  exchangeMetaCodeForLongLivedToken,
  fetchMetaPostComments,
  fetchMetaPostInsights,
  listMetaPagesWithIg,
  metaOAuthConfigured,
  replyToMetaComment,
  verifyMetaTokenHealth,
  type SocialChannel,
} from "../providers/social.js";
import { retrySocialPost } from "../services/posts.js";

/**
 * Public Meta OAuth callback router (mounted at /api/meta-social before requireAuth).
 * Validates signed JWT state + single-use nonce before persisting AES-256-GCM encrypted token.
 */
export const metaPublicRouter = Router();

const redirectToSettings = (status: string, message?: string) => {
  const qs = new URLSearchParams({ tab: "settings", meta: status });
  if (message) qs.set("meta_msg", message.slice(0, 140));
  return `${config.webUrl}/ai?${qs.toString()}`;
};

metaPublicRouter.get("/oauth/callback", async (req, res) => {
  const code = typeof req.query.code === "string" ? req.query.code : "";
  const rawState = typeof req.query.state === "string" ? req.query.state : "";
  const oauthErr = typeof req.query.error_message === "string"
    ? req.query.error_message
    : typeof req.query.error === "string"
      ? req.query.error
      : "";

  if (oauthErr) {
    return res.redirect(redirectToSettings("error", oauthErr));
  }
  if (!code || !rawState) {
    return res.redirect(redirectToSettings("error", "Missing OAuth code or state"));
  }
  if (!metaOAuthConfigured()) {
    return res.redirect(redirectToSettings("error", "Meta OAuth is not configured on this server"));
  }

  const state = verifyMetaOAuthState(rawState);
  if (!state) {
    return res.redirect(redirectToSettings("error", "Invalid or expired Meta OAuth state"));
  }

  const nonceFresh = await consumeMetaStateNonce(state.nonce);
  if (!nonceFresh) {
    return res.redirect(redirectToSettings("error", "Meta OAuth state was already used"));
  }

  const business = await prisma.business.findFirst({
    where: { id: state.bid, archivedAt: null },
  });
  if (!business) {
    return res.redirect(redirectToSettings("error", "Workspace not found or archived"));
  }

  try {
    const exchanged = await exchangeMetaCodeForLongLivedToken(code);
    const encrypted = encryptMetaToken(exchanged.accessToken);
    await prisma.business.update({
      where: { id: business.id },
      data: { metaAccessToken: encrypted },
    });

    await prisma.auditLog.create({
      data: {
        actorId: state.uid,
        businessId: business.id,
        action: "META_OAUTH_CONNECTED",
        targetType: "Business",
        targetId: business.id,
        meta: { encrypted: true, expiresInSec: exchanged.expiresInSec },
        ip: req.ip ?? null,
      },
    });

    return res.redirect(redirectToSettings("connected"));
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Meta OAuth exchange failed";
    return res.redirect(redirectToSettings("error", msg));
  }
});

/**
 * Authenticated Meta Social Publishing connection router (mounted at /api/meta-social).
 */
export const metaRouter = Router();

metaRouter.get("/status", (req, res) => {
  const b = biz(req);
  const encryptionState = getMetaTokenEncryptionState(b.metaAccessToken);
  const hasToken = encryptionState !== "NONE";
  const connectionState = computeMetaConnectionState({
    provider: config.social.provider,
    hasToken,
    hasPageId: Boolean(b.metaPageId),
    hasIgUserId: Boolean(b.metaIgUserId),
  });

  res.json({
    provider: config.social.provider,
    graphVersion: config.social.graphVersion,
    oauthConfigured: metaOAuthConfigured(),
    connectionState,
    tokenEncryption: encryptionState,
    facebookConnected: Boolean(hasToken && b.metaPageId),
    instagramConnected: Boolean(hasToken && b.metaIgUserId),
    metaPageId: b.metaPageId ?? null,
    metaIgUserId: b.metaIgUserId ?? null,
    requiredScopes: META_REQUIRED_SCOPES,
  });
});

metaRouter.post("/oauth/start", requireWorkspacePermission("workspace.marketing.manage"), (req, res) => {
  const b = biz(req);
  if (!metaOAuthConfigured()) {
    throw new HttpError(400, "Meta OAuth is not configured on this server. Paste a Page access token manually or set META_APP_ID & META_APP_SECRET.");
  }
  const { state } = createMetaOAuthState(b.id, req.userId ?? b.ownerId);
  res.json({ url: buildMetaOAuthUrl(state) });
});

metaRouter.post("/health/check", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const health = await verifyMetaTokenHealth(b);

  // Lazy SEC-01 migration: if a legacy plaintext token was read, encrypt it in place automatically.
  let migratedToEncrypted = false;
  if (health.wasPlaintext && b.metaAccessToken) {
    await prisma.business.update({
      where: { id: b.id },
      data: { metaAccessToken: encryptMetaToken(b.metaAccessToken) },
    });
    migratedToEncrypted = true;
  }

  const connectionState = computeMetaConnectionState({
    provider: config.social.provider,
    hasToken: Boolean(b.metaAccessToken),
    hasPageId: Boolean(b.metaPageId),
    hasIgUserId: Boolean(b.metaIgUserId),
    tokenExpired: health.reconnectRequired && health.code === "TOKEN_EXPIRED",
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: migratedToEncrypted ? "META_TOKEN_ENCRYPTED_MIGRATION" : "META_HEALTH_CHECKED",
      targetType: "Business",
      targetId: b.id,
      meta: {
        valid: health.valid,
        code: health.code ?? null,
        reconnectRequired: health.reconnectRequired,
        migratedToEncrypted,
      },
      ip: req.ip ?? null,
    },
  });

  res.json({
    ...health,
    connectionState,
    tokenEncryption: b.metaAccessToken ? "ENCRYPTED" : "NONE",
    migratedToEncrypted,
  });
});

metaRouter.get("/pages", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  if (!b.metaAccessToken) {
    throw new HttpError(400, "Connect Meta or save a Page access token first to discover Pages & Instagram accounts.");
  }
  const q = typeof req.query.q === "string" ? req.query.q : "";
  const { provider, pages } = await listMetaPagesWithIg(b);
  const filtered = filterMetaPages(pages, q).map(({ pageAccessToken: _strip, ...safePage }) => safePage);
  res.json({
    provider,
    total: pages.length,
    pages: filtered,
  });
});

metaRouter.post("/select-page", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      metaPageId: z.string().regex(/^\d{5,25}$/, "Facebook Page ID must be numeric"),
      metaIgUserId: optional(z.string().regex(/^\d{5,25}$/, "Instagram account ID must be numeric")),
    })
    .parse(req.body ?? {});

  // If live Meta mode and we have a connected user token, fetch page-scoped access token if available and encrypt it.
  let nextEncryptedToken: string | undefined;
  if (b.metaAccessToken && config.social.provider === "meta") {
    try {
      const { pages } = await listMetaPagesWithIg(b);
      const match = pages.find((p) => p.pageId === body.metaPageId);
      if (match?.pageAccessToken) {
        nextEncryptedToken = encryptMetaToken(match.pageAccessToken);
      }
    } catch {
      // Keep existing encrypted token if /me/accounts is unavailable for a direct Page token
    }
  }

  const updated = await prisma.business.update({
    where: { id: b.id },
    data: {
      metaPageId: body.metaPageId,
      metaIgUserId: body.metaIgUserId ?? null,
      ...(nextEncryptedToken ? { metaAccessToken: nextEncryptedToken } : {}),
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "META_PAGE_SELECTED",
      targetType: "Business",
      targetId: b.id,
      meta: {
        metaPageId: body.metaPageId,
        hasIgUserId: Boolean(body.metaIgUserId),
        pageTokenEncrypted: Boolean(nextEncryptedToken),
      },
      ip: req.ip ?? null,
    },
  });

  res.json({ ok: true, business: publicBusiness(updated) });
});

metaRouter.post("/disconnect", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const updated = await prisma.business.update({
    where: { id: b.id },
    data: {
      metaAccessToken: null,
      metaPageId: null,
      metaIgUserId: null,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "META_DISCONNECTED",
      targetType: "Business",
      targetId: b.id,
      meta: {},
      ip: req.ip ?? null,
    },
  });

  res.json({ ok: true, business: publicBusiness(updated) });
});

// ---------------------------------------------------------------- social publishing queue & retries (Phase 82)

metaRouter.get("/queue", async (req, res) => {
  const b = biz(req);
  const posts = await prisma.socialPost.findMany({
    where: { businessId: b.id },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 80,
    select: {
      id: true,
      headline: true,
      caption: true,
      hashtags: true,
      imagePath: true,
      channels: true,
      status: true,
      approval: true,
      scheduledAt: true,
      publishedAt: true,
      results: true,
      createdAt: true,
    },
  });

  const summary = summarizeSocialPublishQueue(posts, {
    provider: config.social.provider,
    hasMetaToken: Boolean(b.metaAccessToken),
    hasPageId: Boolean(b.metaPageId),
    hasIgUserId: Boolean(b.metaIgUserId),
  });

  res.json({
    provider: config.social.provider,
    ...summary,
  });
});

metaRouter.post("/queue/:postId/preflight", async (req, res) => {
  const b = biz(req);
  const postId = param(req, "postId");
  const post = await prisma.socialPost.findFirst({ where: { id: postId, businessId: b.id } });
  if (!post) throw notFound("Post");

  const body = z
    .object({
      channels: z.array(z.enum(["FACEBOOK", "INSTAGRAM"])).optional(),
    })
    .parse(req.body ?? {});

  const channels = body.channels?.length
    ? body.channels
    : (post.channels.filter((c) => c === "FACEBOOK" || c === "INSTAGRAM") as ("FACEBOOK" | "INSTAGRAM")[]);

  const preflight = validateSocialPostPreflight({
    channels: channels.length ? channels : ["FACEBOOK"],
    caption: post.caption,
    hashtags: post.hashtags,
    hasImage: Boolean(post.imagePath),
    provider: config.social.provider,
    hasMetaToken: Boolean(b.metaAccessToken),
    hasPageId: Boolean(b.metaPageId),
    hasIgUserId: Boolean(b.metaIgUserId),
  });

  res.json({ postId: post.id, preflight });
});

metaRouter.post("/queue/:postId/retry", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const postId = param(req, "postId");
  const body = z
    .object({ mode: z.enum(["now", "requeue"]).default("now") })
    .parse(req.body ?? {});

  const existing = await prisma.socialPost.findFirst({ where: { id: postId, businessId: b.id } });
  if (!existing) throw notFound("Post");
  if (existing.status === "PUBLISHED") {
    throw new HttpError(400, "Post is already published.");
  }
  if (!existing.channels.length) {
    throw new HttpError(400, "Assign at least one channel before retrying.");
  }

  const updated = await retrySocialPost(b.id, postId, body.mode);
  if (!updated) throw notFound("Post");

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "SOCIAL_POST_RETRIED",
      targetType: "SocialPost",
      targetId: postId,
      meta: { mode: body.mode, status: updated.status },
      ip: req.ip ?? null,
    },
  });

  res.json({ ok: true, post: updated });
});

metaRouter.get("/queue/export", async (req, res) => {
  const b = biz(req);
  const posts = await prisma.socialPost.findMany({
    where: { businessId: b.id },
    orderBy: { createdAt: "desc" },
    take: 150,
    select: {
      id: true,
      headline: true,
      caption: true,
      hashtags: true,
      imagePath: true,
      channels: true,
      status: true,
      approval: true,
      scheduledAt: true,
      publishedAt: true,
      results: true,
      createdAt: true,
    },
  });

  const summary = summarizeSocialPublishQueue(posts, {
    provider: config.social.provider,
    hasMetaToken: Boolean(b.metaAccessToken),
    hasPageId: Boolean(b.metaPageId),
    hasIgUserId: Boolean(b.metaIgUserId),
  });

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-social-publish-queue.csv"');
  return res.send(formatPublishQueueCsv(summary));
});

// ---------------------------------------------------------------- visual social calendar & bulk IST scheduler (Phase 83)

async function loadMonthlyCalendarData(businessId: string, rawMonth?: string) {
  const month = normalizeMonthKey(rawMonth);
  const { startUtc, endUtc } = getMonthUtcBounds(month);

  const [socialPosts, googlePosts, unscheduledDrafts] = await Promise.all([
    prisma.socialPost.findMany({
      where: {
        businessId,
        OR: [
          { scheduledAt: { gte: startUtc, lte: endUtc } },
          { publishedAt: { gte: startUtc, lte: endUtc } },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 250,
      select: {
        id: true,
        headline: true,
        caption: true,
        channels: true,
        status: true,
        imagePath: true,
        scheduledAt: true,
        publishedAt: true,
        forDate: true,
      },
    }),
    prisma.googlePost.findMany({
      where: {
        businessId,
        OR: [
          { scheduledAt: { gte: startUtc, lte: endUtc } },
          { postedAt: { gte: startUtc, lte: endUtc } },
        ],
      },
      orderBy: { scheduledAt: "asc" },
      take: 200,
      select: {
        id: true,
        summary: true,
        topicType: true,
        status: true,
        scheduledAt: true,
        postedAt: true,
      },
    }),
    prisma.socialPost.findMany({
      where: { businessId, status: "DRAFT" },
      orderBy: { createdAt: "desc" },
      take: 25,
      select: {
        id: true,
        headline: true,
        caption: true,
        channels: true,
        imagePath: true,
        createdAt: true,
      },
    }),
  ]);

  const view = buildSocialCalendarView({ month, socialPosts, googlePosts });
  return { view, unscheduledDrafts };
}

metaRouter.get("/calendar", async (req, res) => {
  const b = biz(req);
  const rawMonth = typeof req.query.month === "string" ? req.query.month : undefined;
  const { view, unscheduledDrafts } = await loadMonthlyCalendarData(b.id, rawMonth);
  res.json({
    calendar: view,
    unscheduledDrafts: unscheduledDrafts.map((d) => ({
      id: d.id,
      headline: d.headline,
      captionPreview: d.caption.slice(0, 100),
      channels: d.channels,
      hasImage: Boolean(d.imagePath),
      createdAt: d.createdAt.toISOString(),
    })),
  });
});

metaRouter.patch("/calendar/:postId/reschedule", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const postId = param(req, "postId");
  const body = z
    .object({
      scheduledAt: z.string().min(10).max(40),
      channels: z.array(z.enum(["FACEBOOK", "INSTAGRAM"])).min(1).optional(),
    })
    .parse(req.body ?? {});

  const existing = await prisma.socialPost.findFirst({ where: { id: postId, businessId: b.id } });
  if (!existing) throw notFound("Post");
  if (existing.status === "PUBLISHED") {
    throw new HttpError(400, "Published posts cannot be rescheduled.");
  }

  const nextDate = new Date(body.scheduledAt);
  if (Number.isNaN(nextDate.getTime())) {
    throw new HttpError(400, "Invalid scheduledAt timestamp.");
  }

  const targetChannels = (body.channels ?? existing.channels.filter((c) => c === "FACEBOOK" || c === "INSTAGRAM")) as (
    | "FACEBOOK"
    | "INSTAGRAM"
  )[];
  const resolvedChannels: ("FACEBOOK" | "INSTAGRAM")[] = targetChannels.length ? targetChannels : ["FACEBOOK"];

  const preflight = validateSocialPostPreflight({
    channels: resolvedChannels,
    caption: existing.caption,
    hashtags: existing.hashtags,
    hasImage: Boolean(existing.imagePath),
    provider: config.social.provider,
    hasMetaToken: Boolean(b.metaAccessToken),
    hasPageId: Boolean(b.metaPageId),
    hasIgUserId: Boolean(b.metaIgUserId),
  });
  if (!preflight.ok) {
    throw new HttpError(400, preflight.errors[0] ?? "Post failed pre-flight validation");
  }

  const { dateIst } = toIstDateAndTime(nextDate);
  const updated = await prisma.socialPost.update({
    where: { id: existing.id },
    data: {
      channels: resolvedChannels,
      status: "SCHEDULED",
      scheduledAt: nextDate,
      forDate: dateIst,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "SOCIAL_POST_RESCHEDULED",
      targetType: "SocialPost",
      targetId: existing.id,
      meta: { scheduledAt: nextDate.toISOString(), dateIst, channels: resolvedChannels },
      ip: req.ip ?? null,
    },
  });

  res.json({ ok: true, post: updated });
});

metaRouter.post("/calendar/bulk-schedule", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      postIds: z.array(z.string().min(1)).min(1).max(20),
      startDateIst: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD start date"),
      hourIst: z.number().int().min(7).max(21).default(11),
      cadence: z.enum(["DAILY", "ALTERNATE_DAYS", "WEEKDAYS_ONLY"]).default("ALTERNATE_DAYS"),
      channels: z.array(z.enum(["FACEBOOK", "INSTAGRAM"])).min(1).default(["FACEBOOK"]),
      skipOccupiedDays: z.boolean().default(true),
    })
    .parse(req.body ?? {});

  const drafts = await prisma.socialPost.findMany({
    where: { businessId: b.id, id: { in: body.postIds }, status: { in: ["DRAFT", "FAILED"] } },
  });
  if (!drafts.length) {
    throw new HttpError(400, "No eligible draft or failed posts found to schedule.");
  }

  const existingScheduled = await prisma.socialPost.findMany({
    where: { businessId: b.id, status: "SCHEDULED", scheduledAt: { gte: new Date() } },
    select: { scheduledAt: true },
  });
  const occupiedDates = new Set(
    existingScheduled
      .map((p) => (p.scheduledAt ? toIstDateAndTime(p.scheduledAt).dateIst : ""))
      .filter(Boolean),
  );

  const eligibleIds: string[] = [];
  const skipped: { postId: string; reason: string }[] = [];
  const draftMap = new Map(drafts.map((d) => [d.id, d]));

  for (const id of body.postIds) {
    const d = draftMap.get(id);
    if (!d) continue;
    const preflight = validateSocialPostPreflight({
      channels: body.channels,
      caption: d.caption,
      hashtags: d.hashtags,
      hasImage: Boolean(d.imagePath),
      provider: config.social.provider,
      hasMetaToken: Boolean(b.metaAccessToken),
      hasPageId: Boolean(b.metaPageId),
      hasIgUserId: Boolean(b.metaIgUserId),
    });
    if (!preflight.ok) {
      skipped.push({ postId: d.id, reason: preflight.errors[0] ?? "Pre-flight check failed" });
    } else {
      eligibleIds.push(d.id);
    }
  }

  const slots = planBulkScheduleSlots({
    postIds: eligibleIds,
    startDateIst: body.startDateIst,
    hourIst: body.hourIst,
    cadence: body.cadence,
    occupiedDatesIst: occupiedDates,
    skipOccupiedDays: body.skipOccupiedDays,
  });

  if (slots.length) {
    await prisma.$transaction(
      slots.map((s) =>
        prisma.socialPost.update({
          where: { id: s.postId },
          data: {
            channels: body.channels,
            status: "SCHEDULED",
            scheduledAt: s.scheduledAt,
            forDate: s.dateIst,
          },
        }),
      ),
    );
  }

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "SOCIAL_CALENDAR_BULK_SCHEDULED",
      targetType: "Business",
      targetId: b.id,
      meta: {
        scheduledCount: slots.length,
        skippedCount: skipped.length,
        cadence: body.cadence,
        channels: body.channels,
      },
      ip: req.ip ?? null,
    },
  });

  res.status(201).json({
    ok: true,
    scheduledCount: slots.length,
    skippedCount: skipped.length,
    slots: slots.map((s) => ({ postId: s.postId, dateIst: s.dateIst, isoIst: s.isoIst })),
    skipped,
  });
});

metaRouter.get("/calendar/export", async (req, res) => {
  const b = biz(req);
  const rawMonth = typeof req.query.month === "string" ? req.query.month : undefined;
  const format = req.query.format === "csv" ? "csv" : "ics";
  const { view } = await loadMonthlyCalendarData(b.id, rawMonth);

  if (format === "csv") {
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="depioro-social-calendar-${view.month}.csv"`);
    return res.send(formatCalendarCsv(view));
  }
  res.setHeader("Content-Type", "text/calendar; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="depioro-social-calendar-${view.month}.ics"`);
  return res.send(formatCalendarIcs(b.name, view));
});

// ---------------------------------------------------------------- multi-format social publishing: Carousels, Reels & First-Comment (Phase 84)

const formatPayloadSchema = z.object({
  format: z.enum(["SINGLE_IMAGE", "CAROUSEL", "REEL"]).default("SINGLE_IMAGE"),
  carouselSlides: z
    .array(
      z.object({
        imageUrl: z.string().max(2048),
        altText: z.string().max(120).optional(),
      }),
    )
    .max(12)
    .optional(),
  reel: z
    .object({
      videoUrl: z.string().max(2048),
      coverUrl: z.string().max(2048).optional(),
      durationSec: z.number().min(1).max(300).default(15),
      shareToFeed: z.boolean().default(true),
      audioName: z.string().max(80).optional(),
    })
    .optional(),
  firstComment: z
    .object({
      enabled: z.boolean().default(false),
      text: z.string().max(2500).default(""),
      delayMinutes: z.number().int().min(0).max(120).default(0),
      channels: z.array(z.enum(["FACEBOOK", "INSTAGRAM"])).default(["INSTAGRAM", "FACEBOOK"]),
    })
    .optional(),
});

metaRouter.get("/formats", async (req, res) => {
  const b = biz(req);
  const posts = await prisma.socialPost.findMany({
    where: { businessId: b.id },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      headline: true,
      status: true,
      channels: true,
      imagePath: true,
      scheduledAt: true,
      results: true,
    },
  });

  const summary = summarizeMultiFormatPosts(posts);
  res.json({
    specs: SOCIAL_FORMAT_SPECS,
    ...summary,
  });
});

metaRouter.post("/formats/validate", (req, res) => {
  const parsed = formatPayloadSchema.parse(req.body ?? {});
  const validation = validateSocialFormatConfig(parsed);
  res.json(validation);
});

metaRouter.put("/formats/:postId", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const postId = param(req, "postId");
  const existing = await prisma.socialPost.findFirst({ where: { id: postId, businessId: b.id } });
  if (!existing) throw notFound("Post");
  if (existing.status === "PUBLISHED") {
    throw new HttpError(400, "Published posts cannot change media format.");
  }

  const parsed = formatPayloadSchema.parse(req.body ?? {});
  const validation = validateSocialFormatConfig(parsed);
  if (!validation.ok) {
    throw new HttpError(400, validation.errors[0] ?? "Invalid social format configuration");
  }

  const priorResults =
    existing.results && typeof existing.results === "object"
      ? (existing.results as Record<string, unknown>)
      : {};

  const nextResults = {
    ...priorResults,
    _format: validation.normalized,
  };

  const updated = await prisma.socialPost.update({
    where: { id: existing.id },
    data: { results: nextResults as unknown as object },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "SOCIAL_POST_FORMAT_UPDATED",
      targetType: "SocialPost",
      targetId: existing.id,
      meta: {
        format: validation.normalized.format,
        slideCount: validation.normalized.carouselSlides?.length ?? 0,
        hasReel: Boolean(validation.normalized.reel?.videoUrl),
        firstCommentEnabled: Boolean(validation.normalized.firstComment?.enabled),
      },
      ip: req.ip ?? null,
    },
  });

  res.json({
    ok: true,
    postId: updated.id,
    formatConfig: validation.normalized,
    warnings: validation.warnings,
  });
});

// ---------------------------------------------------------------- social engagement inbox: FB/IG comments sync, triage & replies (Phase 85)

async function loadSocialInboxStore(businessId: string): Promise<SocialInboxStore> {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: SOCIAL_INBOX_RULE_TYPE } },
    select: { config: true },
  });
  return normalizeInboxStore(rule?.config);
}

async function saveSocialInboxStore(businessId: string, store: SocialInboxStore): Promise<void> {
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId, type: SOCIAL_INBOX_RULE_TYPE } },
    create: {
      businessId,
      type: SOCIAL_INBOX_RULE_TYPE,
      enabled: true,
      config: store as unknown as object,
      lastRunAt: new Date(),
    },
    update: {
      config: store as unknown as object,
      lastRunAt: new Date(),
    },
  });
}

metaRouter.get("/inbox", async (req, res) => {
  const b = biz(req);
  const store = await loadSocialInboxStore(b.id);
  const summary = summarizeSocialInbox(store.comments, {
    channel: typeof req.query.channel === "string" ? req.query.channel : undefined,
    status: typeof req.query.status === "string" ? req.query.status : undefined,
    intent: typeof req.query.intent === "string" ? req.query.intent : undefined,
    q: typeof req.query.q === "string" ? req.query.q : undefined,
  });

  res.json({
    provider: config.social.provider,
    lastSyncedAt: store.lastSyncedAt,
    ...summary,
  });
});

metaRouter.post("/inbox/sync", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const store = await loadSocialInboxStore(b.id);

  const published = await prisma.socialPost.findMany({
    where: { businessId: b.id, status: "PUBLISHED" },
    orderBy: { publishedAt: "desc" },
    take: 8,
    select: { id: true, headline: true, channels: true, results: true },
  });

  const incoming: Array<{
    externalId: string;
    postId: string | null;
    postHeadline: string;
    channel: SocialChannel;
    authorName: string;
    text: string;
    createdAt: string;
  }> = [];

  const targets: Array<{ postId: string | null; headline: string; channel: SocialChannel; ref: string }> = [];
  for (const post of published) {
    const resObj = (post.results && typeof post.results === "object" ? post.results : {}) as Record<
      string,
      { ok?: boolean; ref?: string }
    >;
    for (const ch of ["INSTAGRAM", "FACEBOOK"] as SocialChannel[]) {
      const r = resObj[ch];
      if (r?.ok && r.ref) {
        targets.push({ postId: post.id, headline: post.headline, channel: ch, ref: r.ref });
      }
    }
  }

  // In mock mode when no published posts exist yet, seed sample inbox comments so teams can test triage immediately.
  if (targets.length === 0 && config.social.provider !== "meta") {
    targets.push(
      { postId: null, headline: `${b.name} Latest Offer`, channel: "INSTAGRAM", ref: "mock-ig-demo" },
      { postId: null, headline: `${b.name} Store Update`, channel: "FACEBOOK", ref: "mock-fb-demo" },
    );
  }

  let syncErrors = 0;
  for (const t of targets.slice(0, 10)) {
    try {
      const fetched = await fetchMetaPostComments(b, t.channel, t.ref, t.headline);
      for (const c of fetched.comments) {
        incoming.push({
          externalId: c.externalId,
          postId: t.postId,
          postHeadline: t.headline,
          channel: t.channel,
          authorName: c.authorName,
          text: c.text,
          createdAt: c.createdAt,
        });
      }
    } catch {
      syncErrors++;
    }
  }

  const { merged, addedCount } = mergeSocialComments(store.comments, incoming);
  const nextStore: SocialInboxStore = {
    lastSyncedAt: new Date().toISOString(),
    comments: merged,
  };
  await saveSocialInboxStore(b.id, nextStore);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "SOCIAL_INBOX_SYNCED",
      targetType: "Business",
      targetId: b.id,
      meta: { addedCount, total: merged.length, syncErrors },
      ip: req.ip ?? null,
    },
  });

  const summary = summarizeSocialInbox(merged);
  res.json({
    ok: true,
    addedCount,
    syncErrors,
    lastSyncedAt: nextStore.lastSyncedAt,
    ...summary,
  });
});

metaRouter.post("/inbox/:commentId/draft", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const commentId = param(req, "commentId");
  const body = z
    .object({ language: z.enum(["hinglish", "hindi", "english"]).optional() })
    .parse(req.body ?? {});

  const store = await loadSocialInboxStore(b.id);
  const idx = store.comments.findIndex((c) => c.id === commentId);
  if (idx === -1) throw notFound("Comment");

  const target = store.comments[idx];
  const lang = (body.language ?? b.aiLanguage ?? "hinglish") as "hinglish" | "hindi" | "english";
  const draft = draftSocialCommentReply({
    comment: target,
    businessName: b.name,
    city: b.city,
    phone: b.phone,
    language: lang,
  });

  store.comments[idx] = {
    ...target,
    replyDraft: draft,
    status: target.status === "OPEN" ? "DRAFTED" : target.status,
  };
  await saveSocialInboxStore(b.id, store);

  res.json({ ok: true, comment: store.comments[idx], draft });
});

metaRouter.post("/inbox/:commentId/reply", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const commentId = param(req, "commentId");
  const body = z
    .object({ replyText: z.string().trim().min(1, "Reply cannot be empty").max(2200) })
    .parse(req.body ?? {});

  const store = await loadSocialInboxStore(b.id);
  const idx = store.comments.findIndex((c) => c.id === commentId);
  if (idx === -1) throw notFound("Comment");

  const target = store.comments[idx];
  const result = await replyToMetaComment(b, target.channel, target.externalId, body.replyText);
  if (!result.ok) {
    throw new HttpError(502, result.error ?? "Failed to send reply via Meta Graph API");
  }

  store.comments[idx] = {
    ...target,
    replyText: body.replyText,
    replyDraft: body.replyText,
    repliedAt: new Date().toISOString(),
    replyRef: result.ref ?? null,
    status: "REPLIED",
  };
  await saveSocialInboxStore(b.id, store);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "SOCIAL_COMMENT_REPLIED",
      targetType: "SocialInboxComment",
      targetId: target.id,
      meta: { channel: target.channel, intent: target.intent, provider: result.provider },
      ip: req.ip ?? null,
    },
  });

  res.json({ ok: true, comment: store.comments[idx] });
});

metaRouter.patch("/inbox/:commentId/status", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const commentId = param(req, "commentId");
  const body = z
    .object({ status: z.enum(["OPEN", "HIDDEN", "REPLIED"]) })
    .parse(req.body ?? {});

  const store = await loadSocialInboxStore(b.id);
  const idx = store.comments.findIndex((c) => c.id === commentId);
  if (idx === -1) throw notFound("Comment");

  store.comments[idx] = { ...store.comments[idx], status: body.status };
  await saveSocialInboxStore(b.id, store);

  res.json({ ok: true, comment: store.comments[idx] });
});

metaRouter.get("/inbox/export", async (req, res) => {
  const b = biz(req);
  const store = await loadSocialInboxStore(b.id);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-social-inbox.csv"');
  return res.send(formatSocialInboxCsv(store.comments));
});

// ---------------------------------------------------------------- social post performance & engagement analytics (Phase 86)

function parseAnalyticsDays(raw: unknown): number {
  const n = Number(raw);
  return n === 7 || n === 90 ? n : 30;
}

metaRouter.get("/analytics", async (req, res) => {
  const b = biz(req);
  const windowDays = parseAnalyticsDays(req.query.days);
  const since = new Date(Date.now() - windowDays * 2 * 86_400_000);

  const posts = await prisma.socialPost.findMany({
    where: {
      businessId: b.id,
      status: "PUBLISHED",
      OR: [{ publishedAt: { gte: since } }, { createdAt: { gte: since } }],
    },
    orderBy: { publishedAt: "desc" },
    take: 200,
    select: {
      id: true,
      headline: true,
      channels: true,
      status: true,
      publishedAt: true,
      createdAt: true,
      results: true,
    },
  });

  const report = buildSocialPerformanceAnalytics({ posts, windowDays });
  res.json({ provider: config.social.provider, ...report });
});

metaRouter.post("/analytics/sync", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const published = await prisma.socialPost.findMany({
    where: { businessId: b.id, status: "PUBLISHED" },
    orderBy: { publishedAt: "desc" },
    take: 25,
    select: { id: true, channels: true, results: true },
  });

  let syncedCount = 0;
  let errorCount = 0;

  for (const post of published) {
    const resObj = (post.results && typeof post.results === "object" ? post.results : {}) as Record<
      string,
      unknown
    >;
    const fmt = extractFormatConfig(resObj).format;
    const nextMetrics: StoredPostMetricsMap = {
      ...((resObj._metrics && typeof resObj._metrics === "object"
        ? (resObj._metrics as StoredPostMetricsMap)
        : {})),
    };

    let changed = false;
    for (const ch of ["INSTAGRAM", "FACEBOOK"] as SocialChannel[]) {
      const chRes = resObj[ch] as { ok?: boolean; ref?: string } | undefined;
      const hasChannel = post.channels.includes(ch);
      const ref = chRes?.ref || (hasChannel && config.social.provider !== "meta" ? `mock-${post.id}-${ch}` : null);
      if (!ref) continue;
      try {
        nextMetrics[ch] = await fetchMetaPostInsights(b, ch, ref, fmt);
        changed = true;
      } catch {
        errorCount++;
      }
    }

    if (changed) {
      await prisma.socialPost.update({
        where: { id: post.id },
        data: { results: { ...resObj, _metrics: nextMetrics } as unknown as object },
      });
      syncedCount++;
    }
  }

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "SOCIAL_ANALYTICS_SYNCED",
      targetType: "Business",
      targetId: b.id,
      meta: { syncedCount, errorCount, provider: config.social.provider },
      ip: req.ip ?? null,
    },
  });

  res.json({ ok: true, syncedCount, errorCount });
});

metaRouter.get("/analytics/export", async (req, res) => {
  const b = biz(req);
  const windowDays = parseAnalyticsDays(req.query.days);
  const since = new Date(Date.now() - windowDays * 2 * 86_400_000);

  const posts = await prisma.socialPost.findMany({
    where: {
      businessId: b.id,
      status: "PUBLISHED",
      OR: [{ publishedAt: { gte: since } }, { createdAt: { gte: since } }],
    },
    orderBy: { publishedAt: "desc" },
    take: 200,
    select: {
      id: true,
      headline: true,
      channels: true,
      status: true,
      publishedAt: true,
      createdAt: true,
      results: true,
    },
  });

  const report = buildSocialPerformanceAnalytics({ posts, windowDays });
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="depioro-social-analytics-${windowDays}d.csv"`,
  );
  return res.send(formatSocialAnalyticsCsv(report));
});

// ---------------------------------------------------------------- evergreen recycling & link-in-bio sync (Phase 87)

async function loadEvergreenPolicy(businessId: string) {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: SOCIAL_EVERGREEN_RULE_TYPE } },
    select: { enabled: true, config: true },
  });
  return normalizeEvergreenPolicy(
    rule ? { ...(rule.config as Record<string, unknown>), enabled: rule.enabled } : null,
  );
}

metaRouter.get("/evergreen", async (req, res) => {
  const b = biz(req);
  const [policy, posts, products] = await Promise.all([
    loadEvergreenPolicy(b.id),
    prisma.socialPost.findMany({
      where: { businessId: b.id, status: "PUBLISHED" },
      orderBy: { publishedAt: "desc" },
      take: 150,
      select: {
        id: true,
        kind: true,
        headline: true,
        caption: true,
        hashtags: true,
        imagePath: true,
        channels: true,
        status: true,
        publishedAt: true,
        createdAt: true,
        results: true,
      },
    }),
    prisma.product.findMany({
      where: { businessId: b.id, active: true, showInStore: true },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { id: true, name: true, price: true, imageUrl: true },
    }),
  ]);

  const selection = selectEvergreenCandidates({ posts, policy });
  const linkInBio = buildLinkInBioPayload({
    business: {
      storeSlug: b.storeSlug,
      name: b.name,
      category: b.category,
      city: b.city,
      phone: b.phone,
      brandColor: b.brandColor,
      logoUrl: b.logoUrl,
      googleMapsUrl: b.googleMapsUrl,
      googleReviewUrl: b.googleReviewUrl,
    },
    policy,
    webUrl: config.webUrl,
    products,
    recentPosts: posts.slice(0, 6).map((p) => ({
      id: p.id,
      headline: p.headline,
      imagePath: p.imagePath,
      publishedAt: p.publishedAt,
    })),
  });

  res.json({
    policy,
    kpis: selection.kpis,
    candidates: selection.candidates,
    linkInBio,
    bioFeedUrl: `${config.webUrl.replace(/\/+$/, "")}/api/public/bio/${b.storeSlug}`,
  });
});

metaRouter.put("/evergreen/policy", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const policy = normalizeEvergreenPolicy(req.body ?? {});

  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId: b.id, type: SOCIAL_EVERGREEN_RULE_TYPE } },
    create: {
      businessId: b.id,
      type: SOCIAL_EVERGREEN_RULE_TYPE,
      enabled: policy.enabled,
      config: policy as unknown as object,
    },
    update: {
      enabled: policy.enabled,
      config: policy as unknown as object,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "SOCIAL_EVERGREEN_POLICY_UPDATED",
      targetType: "Business",
      targetId: b.id,
      meta: {
        enabled: policy.enabled,
        cooldownDays: policy.cooldownDays,
        maxRecyclesPerPost: policy.maxRecyclesPerPost,
        preferredHourIst: policy.preferredHourIst,
        bioLinksCount: policy.bioLinks.length,
      },
      ip: req.ip ?? null,
    },
  });

  res.json({ ok: true, policy });
});

metaRouter.post("/evergreen/recycle", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      postIds: z.array(z.string().min(1)).min(1).max(10),
      channels: z.array(z.enum(["FACEBOOK", "INSTAGRAM"])).min(1).optional(),
    })
    .parse(req.body ?? {});

  const policy = await loadEvergreenPolicy(b.id);
  const originals = await prisma.socialPost.findMany({
    where: { businessId: b.id, id: { in: body.postIds }, status: "PUBLISHED" },
  });
  if (!originals.length) {
    throw new HttpError(400, "No eligible published posts found to recycle.");
  }

  const now = new Date();
  const created: Array<{ id: string; sourcePostId: string; headline: string; scheduledAt: string }> = [];
  let skippedCount = 0;

  for (let i = 0; i < originals.length; i++) {
    const orig = originals[i];
    const prevCount = extractRecycleCount(orig.results);
    if (prevCount >= policy.maxRecyclesPerPost) {
      skippedCount++;
      continue;
    }

    const nextCount = prevCount + 1;
    const targetChannels =
      body.channels ??
      (orig.channels.filter((c) => c === "FACEBOOK" || c === "INSTAGRAM") as ("FACEBOOK" | "INSTAGRAM")[]);
    const resolvedChannels = targetChannels.length ? targetChannels : policy.channels;

    const slotDay = new Date(now.getTime() + (created.length + 1) * 86_400_000);
    const yyyy = slotDay.getUTCFullYear();
    const mm = String(slotDay.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(slotDay.getUTCDate()).padStart(2, "0");
    const scheduledAt = istDateTimeToUtc(`${yyyy}-${mm}-${dd}`, policy.preferredHourIst);
    const { dateIst } = toIstDateAndTime(scheduledAt);

    const cloned = await prisma.socialPost.create({
      data: {
        businessId: b.id,
        kind: orig.kind,
        language: orig.language,
        headline: orig.headline,
        subtext: orig.subtext,
        badge: orig.badge,
        theme: orig.theme,
        caption: buildRecycledCaption(orig.caption, nextCount - 1),
        hashtags: orig.hashtags,
        imagePath: orig.imagePath,
        channels: resolvedChannels,
        status: "SCHEDULED",
        scheduledAt,
        forDate: dateIst,
        results: {
          _evergreen: {
            recycledFromPostId: orig.id,
            recycleCount: 0,
          },
        } as unknown as object,
      },
    });

    const origResults =
      orig.results && typeof orig.results === "object" ? (orig.results as Record<string, unknown>) : {};
    await prisma.socialPost.update({
      where: { id: orig.id },
      data: {
        results: {
          ...origResults,
          _evergreen: {
            recycleCount: nextCount,
            lastRecycledAt: now.toISOString(),
          },
        } as unknown as object,
      },
    });

    created.push({
      id: cloned.id,
      sourcePostId: orig.id,
      headline: cloned.headline,
      scheduledAt: scheduledAt.toISOString(),
    });
  }

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "SOCIAL_EVERGREEN_RECYCLED",
      targetType: "Business",
      targetId: b.id,
      meta: { recycledCount: created.length, skippedCount },
      ip: req.ip ?? null,
    },
  });

  res.status(201).json({
    ok: true,
    recycledCount: created.length,
    skippedCount,
    posts: created,
  });
});

// ---------------------------------------------------------------- social competitor benchmarking, hashtag attribution & A/B experiments (Phase 88)

async function loadBenchmarkStore(businessId: string): Promise<SocialBenchmarkStore> {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: SOCIAL_BENCHMARK_RULE_TYPE } },
    select: { config: true },
  });
  return normalizeBenchmarkStore(rule?.config);
}

async function saveBenchmarkStore(businessId: string, store: SocialBenchmarkStore): Promise<void> {
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId, type: SOCIAL_BENCHMARK_RULE_TYPE } },
    create: {
      businessId,
      type: SOCIAL_BENCHMARK_RULE_TYPE,
      enabled: true,
      config: store as unknown as object,
    },
    update: {
      config: store as unknown as object,
    },
  });
}

metaRouter.get("/benchmarks", async (req, res) => {
  const b = biz(req);
  const [store, posts] = await Promise.all([
    loadBenchmarkStore(b.id),
    prisma.socialPost.findMany({
      where: { businessId: b.id, status: "PUBLISHED" },
      orderBy: { publishedAt: "desc" },
      take: 150,
      select: {
        id: true,
        headline: true,
        hashtags: true,
        channels: true,
        status: true,
        publishedAt: true,
        createdAt: true,
        results: true,
      },
    }),
  ]);

  const hashtags = computeHashtagAttribution(posts);
  const postMap = new Map(posts.map((p) => [p.id, p]));
  const experiments = store.experiments.map((exp) => evaluateAbExperiment(exp, postMap));
  const competitorBenchmark = evaluateSocialCompetitorBenchmark({
    posts,
    competitors: store.competitors,
  });

  res.json({
    hashtags,
    experiments,
    competitorBenchmark,
    publishedPosts: posts.slice(0, 40).map((p) => ({ id: p.id, headline: p.headline })),
  });
});

metaRouter.put("/benchmarks/competitors", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const store = await loadBenchmarkStore(b.id);
  const rawList = Array.isArray((req.body as { competitors?: unknown })?.competitors)
    ? (req.body as { competitors: unknown[] }).competitors
    : [];
  const normalized = normalizeBenchmarkStore({ competitors: rawList, experiments: store.experiments });
  await saveBenchmarkStore(b.id, normalized);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "SOCIAL_COMPETITORS_UPDATED",
      targetType: "Business",
      targetId: b.id,
      meta: { count: normalized.competitors.length },
      ip: req.ip ?? null,
    },
  });

  res.json({ ok: true, competitors: normalized.competitors });
});

metaRouter.post("/benchmarks/experiments", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      name: z.string().trim().min(2).max(80),
      dimension: z.enum(["HOOK", "FORMAT", "TIME_SLOT", "HASHTAGS", "CTA"]).default("HOOK"),
      variantAPostId: z.string().min(1),
      variantBPostId: z.string().min(1),
    })
    .parse(req.body ?? {});

  if (body.variantAPostId === body.variantBPostId) {
    throw new HttpError(400, "Select two different posts for Variant A and Variant B.");
  }

  const found = await prisma.socialPost.findMany({
    where: { businessId: b.id, id: { in: [body.variantAPostId, body.variantBPostId] } },
    select: { id: true },
  });
  if (found.length < 2) {
    throw new HttpError(404, "Both selected posts must belong to this workspace.");
  }

  const store = await loadBenchmarkStore(b.id);
  const nextExp = {
    id: `ab-${Date.now().toString(36)}`,
    name: body.name,
    dimension: body.dimension,
    variantAPostId: body.variantAPostId,
    variantBPostId: body.variantBPostId,
    createdAt: new Date().toISOString(),
  };

  const nextStore = normalizeBenchmarkStore({
    competitors: store.competitors,
    experiments: [nextExp, ...store.experiments],
  });
  await saveBenchmarkStore(b.id, nextStore);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "SOCIAL_AB_EXPERIMENT_CREATED",
      targetType: "Business",
      targetId: b.id,
      meta: { name: nextExp.name, dimension: nextExp.dimension },
      ip: req.ip ?? null,
    },
  });

  res.status(201).json({ ok: true, experiment: nextExp });
});

metaRouter.delete("/benchmarks/experiments/:experimentId", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const expId = param(req, "experimentId");
  const store = await loadBenchmarkStore(b.id);
  const filtered = store.experiments.filter((e) => e.id !== expId);
  if (filtered.length === store.experiments.length) throw notFound("Experiment");

  await saveBenchmarkStore(b.id, { ...store, experiments: filtered });
  res.json({ ok: true });
});

metaRouter.get("/benchmarks/export", async (req, res) => {
  const b = biz(req);
  const posts = await prisma.socialPost.findMany({
    where: { businessId: b.id, status: "PUBLISHED" },
    orderBy: { publishedAt: "desc" },
    take: 150,
    select: {
      id: true,
      headline: true,
      hashtags: true,
      channels: true,
      status: true,
      publishedAt: true,
      createdAt: true,
      results: true,
    },
  });

  const report = computeHashtagAttribution(posts);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-hashtag-attribution.csv"');
  return res.send(formatHashtagAttributionCsv(report));
});

// ---------------------------------------------------------------- social executive report & white-label export (Phase 89)

async function assembleSocialExecutiveReport(
  b: ReturnType<typeof biz>,
  windowDays: number,
  branding?: Partial<SocialReportBranding>,
) {
  const since = new Date(Date.now() - windowDays * 2 * 86_400_000);
  const [posts, scheduledCount, failedCount, inboxStore, evergreenPolicy, benchStore] = await Promise.all([
    prisma.socialPost.findMany({
      where: {
        businessId: b.id,
        status: "PUBLISHED",
        OR: [{ publishedAt: { gte: since } }, { createdAt: { gte: since } }],
      },
      orderBy: { publishedAt: "desc" },
      take: 200,
      select: {
        id: true,
        headline: true,
        hashtags: true,
        channels: true,
        status: true,
        publishedAt: true,
        createdAt: true,
        results: true,
      },
    }),
    prisma.socialPost.count({ where: { businessId: b.id, status: "SCHEDULED" } }),
    prisma.socialPost.count({ where: { businessId: b.id, status: "FAILED" } }),
    loadSocialInboxStore(b.id),
    loadEvergreenPolicy(b.id),
    loadBenchmarkStore(b.id),
  ]);

  const analytics = buildSocialPerformanceAnalytics({ posts, windowDays });
  const inboxSummary = summarizeSocialInbox(inboxStore.comments);
  const hashtags = computeHashtagAttribution(posts);
  const encryptionState = getMetaTokenEncryptionState(b.metaAccessToken);
  const evergreenRecycledCount = posts.reduce((sum, p) => sum + extractRecycleCount(p.results), 0);

  return buildSocialExecutiveReport({
    businessName: b.name,
    city: b.city,
    windowDays,
    tokenEncrypted: encryptionState === "ENCRYPTED",
    facebookConnected: Boolean(encryptionState !== "NONE" && b.metaPageId),
    instagramConnected: Boolean(encryptionState !== "NONE" && b.metaIgUserId),
    publishedCount: analytics.totals.posts,
    scheduledCount,
    failedCount,
    totalReach: analytics.totals.reach,
    totalEngagements: analytics.totals.engagements,
    avgEngagementRatePct: analytics.totals.avgEngagementRatePct,
    reachDeltaPct: analytics.deltas.reachDeltaPct ?? 0,
    inboxTotal: inboxSummary.kpis.total,
    inboxReplied: inboxSummary.kpis.replied,
    inboxHighIntentLeads: inboxSummary.kpis.highIntentLeads,
    evergreenEnabled: evergreenPolicy.enabled,
    evergreenRecycledCount,
    topHashtag: hashtags.rows[0]?.tag ?? null,
    abExperimentsCount: benchStore.experiments.length,
    topPosts: analytics.topPosts.map((p) => ({
      headline: p.headline,
      format: p.format,
      reach: p.reach,
      engagements: p.engagements,
      engagementRatePct: p.engagementRatePct,
    })),
    branding,
  });
}

metaRouter.get("/executive-report", async (req, res) => {
  const b = biz(req);
  const windowDays = parseAnalyticsDays(req.query.days);
  const report = await assembleSocialExecutiveReport(b, windowDays);
  res.json(report);
});

metaRouter.post("/executive-report/export", async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      days: z.number().int().optional(),
      format: z.enum(["html", "md"]).default("html"),
      branding: z
        .object({
          agencyName: z.string().max(64).optional(),
          accentColor: z.string().max(20).optional(),
          executiveNote: z.string().max(400).optional(),
          hideDepioroBranding: z.boolean().optional(),
        })
        .optional(),
    })
    .parse(req.body ?? {});

  const windowDays = parseAnalyticsDays(body.days);
  const report = await assembleSocialExecutiveReport(b, windowDays, body.branding);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "SOCIAL_EXECUTIVE_REPORT_EXPORTED",
      targetType: "Business",
      targetId: b.id,
      meta: { windowDays, format: body.format, overallScore: report.overallScore },
      ip: req.ip ?? null,
    },
  });

  if (body.format === "md") {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="depioro-social-executive-report-${windowDays}d.md"`,
    );
    return res.send(formatSocialExecutiveReportMarkdown(report));
  }

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:;",
  );
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="depioro-social-executive-report-${windowDays}d.html"`,
  );
  return res.send(renderSocialExecutiveReportHtml(report));
});
