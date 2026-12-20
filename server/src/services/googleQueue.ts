import type { Business } from "@prisma/client";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { FESTIVALS } from "../lib/festivals.js";
import { computeRetrySchedule } from "../lib/gbpPosts.js";
import { googleBusiness } from "../providers/googleBusiness.js";
import { links } from "./templates.js";
import { googlePostText, type Lang } from "./ai.js";
import { listRules } from "./automation.js";
import { addDays, istAt } from "./contentAgent.js";
import { istDate } from "./dailyReport.js";

/** Plan Google profile updates for the next 7 days (one every `everyDays` days), rotating tracked keywords. */
export async function ensureGooglePosts(b: Business): Promise<number> {
  const rule = (await listRules(b.id)).find((r) => r.type === "GOOGLE_POSTS")!;
  if (!rule.enabled) return 0;
  const cfg = rule.config as { hour?: number; everyDays?: number };
  const hour = Number(cfg.hour ?? 10);
  const every = Math.max(1, Number(cfg.everyDays ?? 2));
  const today = istDate();
  const windowStart = istAt(today, 0);
  const windowEnd = istAt(addDays(today, 7), 0);

  // Batched read: replaces 3 per-day queries inside the 7-day loop (21 -> 4 total reads).
  const [keywords, upcomingPosts, latestPost, initialCount] = await Promise.all([
    prisma.keywordRank.findMany({
      where: { businessId: b.id },
      orderBy: [{ rank: { sort: "desc", nulls: "first" } }],
    }),
    prisma.googlePost.findMany({
      where: { businessId: b.id, scheduledAt: { gte: windowStart, lt: windowEnd } },
      select: { scheduledAt: true },
    }),
    prisma.googlePost.findFirst({
      where: { businessId: b.id },
      orderBy: { scheduledAt: "desc" },
      select: { scheduledAt: true },
    }),
    prisma.googlePost.count({ where: { businessId: b.id } }),
  ]);

  const occupiedDays = new Set(upcomingPosts.map((p) => istDate(p.scheduledAt)));
  let latestScheduledMs = latestPost?.scheduledAt.getTime() ?? null;
  let totalCount = initialCount;

  const language = (["hinglish", "hindi", "english"].includes(b.aiLanguage) ? b.aiLanguage : "english") as Lang;
  const toCreate: Array<{
    businessId: string;
    summary: string;
    keyword: string | null;
    source: string;
    status: string;
    scheduledAt: Date;
  }> = [];

  const nowMs = Date.now();
  for (let i = 0; i < 7; i++) {
    const date = addDays(today, i);
    const at = istAt(date, hour);
    const atMs = at.getTime();
    if (atMs < nowMs) continue;
    if (occupiedDays.has(date)) continue;
    if (latestScheduledMs !== null && (atMs - latestScheduledMs) / 86400_000 < every - 0.01) continue;

    const keyword = keywords.length ? keywords[totalCount % keywords.length].keyword : null;
    const occasion = FESTIVALS.find((f) => f.date === date)?.name ?? null;
    const summary = await googlePostText(b, keyword, occasion, language);
    toCreate.push({
      businessId: b.id,
      summary,
      keyword,
      source: "AGENT",
      status: "SCHEDULED",
      scheduledAt: at,
    });
    occupiedDays.add(date);
    latestScheduledMs = atMs;
    totalCount += 1;
  }

  if (toCreate.length > 0) {
    await prisma.googlePost.createMany({ data: toCreate });
  }
  return toCreate.length;
}

/** Send due Google posts and photos to the Google Business Profile with exponential retry backoff. */
export async function publishDueGoogle() {
  const now = new Date();
  const [posts, media] = await Promise.all([
    prisma.googlePost.findMany({
      where: {
        status: "SCHEDULED",
        scheduledAt: { lte: now },
        OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }],
      },
      include: { business: true },
    }),
    prisma.googleMedia.findMany({
      where: {
        status: "SCHEDULED",
        scheduledAt: { lte: now },
        OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }],
      },
      include: { business: true },
    }),
  ]);

  const postUpdates = [];
  for (const p of posts) {
    const r = await googleBusiness.createPost(p.business, p, links.store(p.business));
    if (r.ok) {
      postUpdates.push(
        prisma.googlePost.update({
          where: { id: p.id },
          data: {
            status: "POSTED",
            postedAt: now,
            lastAttemptAt: now,
            nextRetryAt: null,
            provider: r.provider,
            error: null,
          },
        }),
      );
    } else {
      const retry = computeRetrySchedule(p.retryCount, p.maxRetries, now);
      postUpdates.push(
        prisma.googlePost.update({
          where: { id: p.id },
          data: {
            status: retry.nextStatus,
            retryCount: retry.nextRetryCount,
            nextRetryAt: retry.nextRetryAt,
            lastAttemptAt: now,
            provider: r.provider,
            error: r.error ?? "Publishing failed",
          },
        }),
      );
    }
  }

  const mediaUpdates = [];
  for (const m of media) {
    const r = await googleBusiness.uploadPhoto(m.business, `${config.publicApiUrl}${m.imagePath}`, m.category);
    if (r.ok) {
      mediaUpdates.push(
        prisma.googleMedia.update({
          where: { id: m.id },
          data: {
            status: "UPLOADED",
            uploadedAt: now,
            lastAttemptAt: now,
            nextRetryAt: null,
            provider: r.provider,
            error: null,
          },
        }),
      );
    } else {
      const retry = computeRetrySchedule(m.retryCount, m.maxRetries, now);
      mediaUpdates.push(
        prisma.googleMedia.update({
          where: { id: m.id },
          data: {
            status: retry.nextStatus,
            retryCount: retry.nextRetryCount,
            nextRetryAt: retry.nextRetryAt,
            lastAttemptAt: now,
            provider: r.provider,
            error: r.error ?? "Photo upload failed",
          },
        }),
      );
    }
  }

  const allUpdates = [...postUpdates, ...mediaUpdates];
  if (allUpdates.length > 0) {
    await prisma.$transaction(allUpdates);
  }
  return { posts: posts.length, media: media.length };
}
