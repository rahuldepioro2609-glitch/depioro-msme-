import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { biz } from "../lib/auth.js";
import { computePeriodComparison, formatGbpInsightsCsv } from "../lib/gbpInsights.js";
import { GBP_MEDIA_CATEGORIES, summarizeMediaCoverage, validateGbpMediaUpload } from "../lib/gbpMedia.js";
import { validateGbpPostFields } from "../lib/gbpPosts.js";
import { reviewLinkOf } from "../lib/reviewLink.js";
import { HttpError, notFound, param } from "../lib/http.js";
import { publicId } from "../lib/ids.js";
import { requireWorkspacePermission } from "../lib/rbac.js";
import { dateInput } from "../lib/validate.js";
import { dailyInsights, gbpConnected, googleBusiness } from "../providers/googleBusiness.js";
import { links } from "../services/templates.js";
import { googlePostText, type Lang } from "../services/ai.js";
import { addDays, agentConfig, calendarMonth, ensureAgentPosts, generateAgentPost, istAt, rejectAgentPost } from "../services/contentAgent.js";
import { istDate } from "../services/dailyReport.js";
import { ensureGooglePosts } from "../services/googleQueue.js";
import { growthActions } from "../services/growthActions.js";
import { autoApproveAt } from "../services/posts.js";
import { sendWhatsApp } from "../services/notify.js";
import { storeImage } from "../services/images.js";

/** Content agent (approve/reject + calendar), growth actions, performance, Google posts & photos. */
export const agentRouter = Router();

const langOf = (b: { aiLanguage: string }): Lang => (["hinglish", "hindi", "english"].includes(b.aiLanguage) ? (b.aiLanguage as Lang) : "hinglish");

// ---------------------------------------------------------------- content agent

agentRouter.get("/agent", async (req, res) => {
  const b = biz(req);
  await ensureAgentPosts(b);
  const config = await agentConfig(b.id);
  const upcoming = await prisma.socialPost.findMany({
    where: { businessId: b.id, status: "SCHEDULED", approval: { not: "REJECTED" } },
    orderBy: { scheduledAt: "asc" },
    take: 20,
  });
  const pending = upcoming.filter((p) => p.approval === "PENDING");
  // with auto-post on, the countdown runs to the auto-approval (2 h before posting); otherwise to the post time, when it expires
  const first = pending[0]?.scheduledAt ?? null;
  res.json({ config, next: upcoming[0] ?? null, upcoming, pendingCount: pending.length, nextAutoPostAt: autoApproveAt(first, config.autoPost) ?? first });
});

agentRouter.get("/calendar", async (req, res) => {
  const b = biz(req);
  const { month } = z.object({ month: z.string().regex(/^\d{4}-\d{2}$/).default(istDate().slice(0, 7)) }).parse(req.query);
  res.json({ month, days: await calendarMonth(b.id, month) });
});

async function findPost(businessId: string, id: string) {
  const p = await prisma.socialPost.findFirst({ where: { id, businessId } });
  if (!p) throw notFound("Post");
  return p;
}

agentRouter.post("/agent/posts/:id/approve", async (req, res) => {
  const b = biz(req);
  const p = await findPost(b.id, param(req, "id"));
  if (p.status !== "SCHEDULED") throw new HttpError(400, "This post is no longer scheduled");
  res.json(await prisma.socialPost.update({ where: { id: p.id }, data: { approval: "APPROVED" } }));
});

agentRouter.post("/agent/posts/:id/reject", async (req, res) => {
  const b = biz(req);
  const p = await findPost(b.id, param(req, "id"));
  if (p.status !== "SCHEDULED") throw new HttpError(400, "This post is no longer scheduled");
  const replacement = await rejectAgentPost(b, p);
  res.json({ rejected: p.id, replacement });
});

/** Ask the agent for one more post on the next free day (within a week). */
agentRouter.post("/agent/generate", async (req, res) => {
  const b = biz(req);
  const cfg = await agentConfig(b.id);
  const today = istDate();
  for (let i = 0; i < 7; i++) {
    const date = addDays(today, i);
    if (Date.now() > istAt(date, cfg.hour).getTime()) continue;
    const taken = await prisma.socialPost.findFirst({ where: { businessId: b.id, source: "AGENT", forDate: date, approval: { not: "REJECTED" } } });
    if (!taken) return res.status(201).json(await generateAgentPost(b, date, cfg));
  }
  throw new HttpError(400, "The next 7 days already have posts planned");
});

// ---------------------------------------------------------------- growth actions + performance

agentRouter.get("/growth", async (req, res) => {
  res.json(await growthActions(biz(req)));
});

agentRouter.get("/performance", async (req, res) => {
  const b = biz(req);
  const { days } = z.object({ days: z.coerce.number().int().min(7).max(90).default(30) }).parse(req.query);
  const dates = Array.from({ length: days }, (_, i) => addDays(istDate(), i - days + 1));
  const from = new Date(`${dates[0]}T00:00:00+05:30`);
  const [stats, orders, bills] = await Promise.all([
    prisma.storeStat.findMany({ where: { businessId: b.id, date: { gte: dates[0] } } }),
    prisma.order.findMany({ where: { businessId: b.id, createdAt: { gte: from } }, select: { createdAt: true } }),
    prisma.invoice.findMany({ where: { businessId: b.id, status: { not: "CANCELLED" }, date: { gte: from } }, select: { date: true } }),
  ]);
  const series = dates.map((d) => ({
    date: d,
    views: stats.find((s) => s.date === d)?.views ?? 0,
    leads: orders.filter((o) => istDate(o.createdAt) === d).length,
    bills: bills.filter((x) => istDate(x.date) === d).length,
  }));
  const sum = (k: "views" | "leads" | "bills") => series.reduce((s, x) => s + x[k], 0);
  res.json({ days, totals: { views: sum("views"), leads: sum("leads"), bills: sum("bills") }, series });
});

/** Google Business Profile views / calls / directions / website clicks with period-over-period trends. */
agentRouter.get("/google-insights", async (req, res) => {
  const b = biz(req);
  if (!gbpConnected(b)) return res.json({ connected: false });
  const { days } = z.object({ days: z.coerce.number().int().min(7).max(90).default(30) }).parse(req.query);
  // Google's numbers lag by a few days, so end the range 3 days ago
  const to = addDays(istDate(), -3);
  const from = addDays(to, -days + 1);
  const previousTo = addDays(from, -1);
  const previousFrom = addDays(previousTo, -days + 1);

  const rows = await dailyInsights(b, previousFrom, to);
  const byDate = new Map(rows.map((r) => [r.date, r]));
  const fill = (start: string) =>
    Array.from({ length: days }, (_, i) => {
      const date = addDays(start, i);
      return byDate.get(date) ?? { date, views: 0, calls: 0, directions: 0, website: 0 };
    });

  const previousSeries = fill(previousFrom);
  const series = fill(from);
  const comparison = computePeriodComparison(series, previousSeries);

  res.json({
    connected: true,
    from,
    to,
    previousFrom,
    previousTo,
    ...comparison,
    series,
  });
});

agentRouter.get("/google-insights/export", async (req, res) => {
  const b = biz(req);
  if (!gbpConnected(b)) throw new HttpError(400, "Connect Google Business Profile to export insights.");
  const { days } = z.object({ days: z.coerce.number().int().min(7).max(90).default(30) }).parse(req.query);
  const to = addDays(istDate(), -3);
  const from = addDays(to, -days + 1);
  const rows = await dailyInsights(b, from, to);
  const byDate = new Map(rows.map((r) => [r.date, r]));
  const series = Array.from({ length: days }, (_, i) => {
    const date = addDays(from, i);
    return byDate.get(date) ?? { date, views: 0, calls: 0, directions: 0, website: 0 };
  });
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="depioro-gbp-insights-${days}d.csv"`);
  res.send(formatGbpInsightsCsv(series));
});

// ---------------------------------------------------------------- reviews: trend + review requests

agentRouter.get("/reviews/trend", async (req, res) => {
  const b = biz(req);
  const { month } = z.object({ month: z.string().regex(/^\d{4}-\d{2}$/).default(istDate().slice(0, 7)) }).parse(req.query);
  const reviews = await prisma.googleReview.findMany({ where: { businessId: b.id }, select: { reviewedAt: true, createdAt: true, rating: true } });
  const weeks = [1, 2, 3, 4, 5].map((w) => ({ label: `W${w}`, count: 0, ratingSum: 0 }));
  for (const r of reviews) {
    const d = istDate(r.reviewedAt ?? r.createdAt);
    if (!d.startsWith(month)) continue;
    const w = weeks[Math.min(4, Math.floor((Number(d.slice(8, 10)) - 1) / 7))];
    w.count++;
    w.ratingSum += r.rating;
  }
  const daysInMonth = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  res.json({
    month,
    weeks: weeks.slice(0, daysInMonth > 28 ? 5 : 4).map((w) => ({ label: w.label, count: w.count, avgRating: w.count ? Math.round((w.ratingSum / w.count) * 10) / 10 : null })),
  });
});

/** WhatsApp recent customers a link to review the shop on Google (skips anyone asked in the last 30 days). */
agentRouter.post("/reviews/request", async (req, res) => {
  const b = biz(req);
  const { limit } = z.object({ limit: z.number().int().min(1).max(25).default(5) }).parse(req.body ?? {});
  const link = reviewLinkOf(b) ?? b.googleMapsUrl ?? `https://www.google.com/search?q=${encodeURIComponent(`${b.name} ${b.city ?? ""}`.trim())}`;
  const asked = await prisma.messageLog.findMany({
    where: { businessId: b.id, kind: "REVIEW_REQUEST", createdAt: { gte: new Date(Date.now() - 30 * 86400_000) } },
    select: { customerId: true },
  });
  const skip = new Set(asked.map((m) => m.customerId).filter(Boolean) as string[]);
  // customers who bought recently first, then the newest contacts
  const [recent, contacts] = await Promise.all([
    prisma.invoice.findMany({
      where: { businessId: b.id, customerId: { not: null }, status: { not: "CANCELLED" } },
      orderBy: { date: "desc" },
      take: 100,
      select: { customer: true },
    }),
    prisma.customer.findMany({ where: { businessId: b.id, phone: { not: null } }, orderBy: { createdAt: "desc" }, take: 200 }),
  ]);
  const seen = new Set<string>();
  const targets = [...recent.map((r) => r.customer!), ...contacts]
    .filter((c) => c.phone && !skip.has(c.id) && !seen.has(c.id) && seen.add(c.id))
    .slice(0, limit);
  if (!targets.length) throw new HttpError(400, "No new customers to ask right now (everyone recent was asked in the last 30 days)");
  let sent = 0;
  for (const c of targets) {
    const body = `Namaste ${c.name} ji 🙏\n${b.name} se kharidari ke liye dhanyavaad! Agar aapko hamari seva achhi lagi, to kripya Google par 1 minute ka review dein:\n${link}\n\nAapka review humein bahut madad karta hai. 😊`;
    const m = await sendWhatsApp({ business: b, to: c.phone!, body, kind: "REVIEW_REQUEST", customerId: c.id, automated: false });
    if (m.status === "SENT") sent++;
  }
  res.json({ sent, link });
});

// ---------------------------------------------------------------- Google profile posts

agentRouter.get("/google-posts", async (req, res) => {
  const b = biz(req);
  await ensureGooglePosts(b);
  const posts = await prisma.googlePost.findMany({ where: { businessId: b.id }, orderBy: { scheduledAt: "desc" }, take: 100 });
  res.json({ posts, live: gbpConnected(b), keywords: await prisma.keywordRank.count({ where: { businessId: b.id } }) });
});

agentRouter.post("/google-posts", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      summary: z.string().trim().min(10).max(1500),
      keyword: z.string().trim().max(80).nullable().optional(),
      topicType: z.string().optional(),
      ctaType: z.string().nullable().optional(),
      ctaUrl: z.string().max(500).nullable().optional(),
      offerTitle: z.string().max(120).nullable().optional(),
      couponCode: z.string().max(40).nullable().optional(),
      eventTitle: z.string().max(120).nullable().optional(),
      eventStartDate: z.string().nullable().optional(),
      eventEndDate: z.string().nullable().optional(),
      scheduledAt: dateInput.optional(),
    })
    .parse(req.body);
  const fields = validateGbpPostFields(body);
  res.status(201).json(
    await prisma.googlePost.create({
      data: {
        businessId: b.id,
        summary: body.summary,
        keyword: body.keyword || null,
        ...fields,
        source: "MANUAL",
        scheduledAt: body.scheduledAt ?? new Date(Date.now() + 5 * 60_000),
      },
    }),
  );
});

agentRouter.post("/google-posts/generate", async (req, res) => {
  const b = biz(req);
  const { keyword } = z.object({ keyword: z.string().trim().max(80).optional() }).parse(req.body ?? {});
  const summary = await googlePostText(b, keyword ?? null, null, langOf(b));
  res.json({ summary });
});

agentRouter.post("/google-posts/:id/now", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const p = await prisma.googlePost.findFirst({ where: { id: param(req, "id"), businessId: b.id } });
  if (!p) throw notFound("Post");
  const now = new Date();
  const r = await googleBusiness.createPost(b, p, links.store(b));
  res.json(
    await prisma.googlePost.update({
      where: { id: p.id },
      data: {
        status: r.ok ? "POSTED" : "FAILED",
        postedAt: r.ok ? now : null,
        lastAttemptAt: now,
        nextRetryAt: null,
        provider: r.provider,
        error: r.error ?? null,
      },
    }),
  );
});

agentRouter.post("/google-posts/:id/retry", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const { immediate } = z.object({ immediate: z.boolean().optional().default(true) }).parse(req.body ?? {});
  const p = await prisma.googlePost.findFirst({ where: { id: param(req, "id"), businessId: b.id } });
  if (!p) throw notFound("Post");
  if (p.status === "POSTED") throw new HttpError(400, "This post is already published.");

  const now = new Date();
  if (!immediate) {
    res.json(
      await prisma.googlePost.update({
        where: { id: p.id },
        data: { status: "SCHEDULED", retryCount: 0, nextRetryAt: null, error: null, scheduledAt: now },
      }),
    );
    return;
  }

  const r = await googleBusiness.createPost(b, p, links.store(b));
  res.json(
    await prisma.googlePost.update({
      where: { id: p.id },
      data: {
        status: r.ok ? "POSTED" : "FAILED",
        postedAt: r.ok ? now : null,
        lastAttemptAt: now,
        retryCount: r.ok ? p.retryCount : p.retryCount + 1,
        nextRetryAt: null,
        provider: r.provider,
        error: r.error ?? null,
      },
    }),
  );
});

agentRouter.delete("/google-posts/:id", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const p = await prisma.googlePost.findFirst({ where: { id: param(req, "id"), businessId: b.id } });
  if (!p) throw notFound("Post");
  await prisma.googlePost.delete({ where: { id: p.id } });
  res.json({ ok: true });
});

// ---------------------------------------------------------------- Google profile photos

agentRouter.get("/google-media", async (req, res) => {
  const b = biz(req);
  const media = await prisma.googleMedia.findMany({ where: { businessId: b.id }, orderBy: { scheduledAt: "desc" }, take: 100 });
  res.json({ media, live: gbpConnected(b), coverage: summarizeMediaCoverage(media) });
});

agentRouter.post("/google-media", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      dataUrl: z.string().max(8_000_000),
      category: z.enum(GBP_MEDIA_CATEGORIES).default("ADDITIONAL"),
      caption: z.string().trim().max(200).nullable().optional(),
      scheduledAt: dateInput.optional(),
    })
    .parse(req.body);
  const validated = validateGbpMediaUpload(body.dataUrl);
  const imagePath = `/uploads/google/${b.id}-${publicId(8)}.${validated.ext}`;
  // spread uploads out: one photo per day after the last scheduled one
  const last = await prisma.googleMedia.findFirst({ where: { businessId: b.id, status: "SCHEDULED" }, orderBy: { scheduledAt: "desc" } });
  const next = body.scheduledAt ?? (last ? new Date(Math.max(last.scheduledAt.getTime() + 86400_000, Date.now() + 5 * 60_000)) : new Date(Date.now() + 5 * 60_000));
  const media = await prisma.$transaction(async (tx) => {
    const created = await tx.googleMedia.create({
      data: {
        businessId: b.id,
        imagePath,
        category: body.category,
        caption: body.caption || null,
        width: validated.width,
        height: validated.height,
        sizeBytes: validated.sizeBytes,
        scheduledAt: next,
      },
    });
    await storeImage(tx, { path: imagePath, businessId: b.id, mediaId: created.id, mime: validated.mime, data: validated.buffer });
    return created;
  });
  res.status(201).json({ ...media, qualityWarning: validated.qualityWarning });
});

agentRouter.post("/google-media/:id/now", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const m = await prisma.googleMedia.findFirst({ where: { id: param(req, "id"), businessId: b.id } });
  if (!m) throw notFound("Photo");
  const now = new Date();
  const r = await googleBusiness.uploadPhoto(b, `${config.publicApiUrl}${m.imagePath}`, m.category);
  res.json(
    await prisma.googleMedia.update({
      where: { id: m.id },
      data: {
        status: r.ok ? "UPLOADED" : "FAILED",
        uploadedAt: r.ok ? now : null,
        lastAttemptAt: now,
        nextRetryAt: null,
        provider: r.provider,
        error: r.error ?? null,
      },
    }),
  );
});

agentRouter.post("/google-media/:id/retry", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const { immediate } = z.object({ immediate: z.boolean().optional().default(true) }).parse(req.body ?? {});
  const m = await prisma.googleMedia.findFirst({ where: { id: param(req, "id"), businessId: b.id } });
  if (!m) throw notFound("Photo");
  if (m.status === "UPLOADED") throw new HttpError(400, "This photo is already uploaded.");

  const now = new Date();
  if (!immediate) {
    res.json(
      await prisma.googleMedia.update({
        where: { id: m.id },
        data: { status: "SCHEDULED", retryCount: 0, nextRetryAt: null, error: null, scheduledAt: now },
      }),
    );
    return;
  }

  const r = await googleBusiness.uploadPhoto(b, `${config.publicApiUrl}${m.imagePath}`, m.category);
  res.json(
    await prisma.googleMedia.update({
      where: { id: m.id },
      data: {
        status: r.ok ? "UPLOADED" : "FAILED",
        uploadedAt: r.ok ? now : null,
        lastAttemptAt: now,
        retryCount: r.ok ? m.retryCount : m.retryCount + 1,
        nextRetryAt: null,
        provider: r.provider,
        error: r.error ?? null,
      },
    }),
  );
});

agentRouter.delete("/google-media/:id", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const m = await prisma.googleMedia.findFirst({ where: { id: param(req, "id"), businessId: b.id } });
  if (!m) throw notFound("Photo");
  await prisma.googleMedia.delete({ where: { id: m.id } });
  res.json({ ok: true });
});
