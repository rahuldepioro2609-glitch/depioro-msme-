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
  const keywords = await prisma.keywordRank.findMany({ where: { businessId: b.id }, orderBy: [{ rank: { sort: "desc", nulls: "first" } }] });
  const language = (["hinglish", "hindi", "english"].includes(b.aiLanguage) ? b.aiLanguage : "english") as Lang;
  const today = istDate();
  let created = 0;
  for (let i = 0; i < 7; i++) {
    const date = addDays(today, i);
    const at = istAt(date, hour);
    if (at.getTime() < Date.now()) continue;
    const exists = await prisma.googlePost.findFirst({ where: { businessId: b.id, scheduledAt: { gte: istAt(date, 0), lt: istAt(addDays(date, 1), 0) } } });
    if (exists) continue;
    const latest = await prisma.googlePost.findFirst({ where: { businessId: b.id }, orderBy: { scheduledAt: "desc" } });
    if (latest && (at.getTime() - latest.scheduledAt.getTime()) / 86400_000 < every - 0.01) continue;
    const count = await prisma.googlePost.count({ where: { businessId: b.id } });
    const keyword = keywords.length ? keywords[count % keywords.length].keyword : null;
    const occasion = FESTIVALS.find((f) => f.date === date)?.name ?? null;
    const summary = await googlePostText(b, keyword, occasion, language);
    await prisma.googlePost.create({ data: { businessId: b.id, summary, keyword, source: "AGENT", status: "SCHEDULED", scheduledAt: at } });
    created++;
  }
  return created;
}

/** Send due Google posts and photos to the Google Business Profile with exponential retry backoff. */
export async function publishDueGoogle() {
  const now = new Date();
  const posts = await prisma.googlePost.findMany({
    where: {
      status: "SCHEDULED",
      scheduledAt: { lte: now },
      OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }],
    },
    include: { business: true },
  });
  for (const p of posts) {
    const r = await googleBusiness.createPost(p.business, p, links.store(p.business));
    if (r.ok) {
      await prisma.googlePost.update({
        where: { id: p.id },
        data: {
          status: "POSTED",
          postedAt: now,
          lastAttemptAt: now,
          nextRetryAt: null,
          provider: r.provider,
          error: null,
        },
      });
    } else {
      const retry = computeRetrySchedule(p.retryCount, p.maxRetries, now);
      await prisma.googlePost.update({
        where: { id: p.id },
        data: {
          status: retry.nextStatus,
          retryCount: retry.nextRetryCount,
          nextRetryAt: retry.nextRetryAt,
          lastAttemptAt: now,
          provider: r.provider,
          error: r.error ?? "Publishing failed",
        },
      });
    }
  }
  const media = await prisma.googleMedia.findMany({
    where: {
      status: "SCHEDULED",
      scheduledAt: { lte: now },
      OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }],
    },
    include: { business: true },
  });
  for (const m of media) {
    const r = await googleBusiness.uploadPhoto(m.business, `${config.publicApiUrl}${m.imagePath}`, m.category);
    if (r.ok) {
      await prisma.googleMedia.update({
        where: { id: m.id },
        data: {
          status: "UPLOADED",
          uploadedAt: now,
          lastAttemptAt: now,
          nextRetryAt: null,
          provider: r.provider,
          error: null,
        },
      });
    } else {
      const retry = computeRetrySchedule(m.retryCount, m.maxRetries, now);
      await prisma.googleMedia.update({
        where: { id: m.id },
        data: {
          status: retry.nextStatus,
          retryCount: retry.nextRetryCount,
          nextRetryAt: retry.nextRetryAt,
          lastAttemptAt: now,
          provider: r.provider,
          error: r.error ?? "Photo upload failed",
        },
      });
    }
  }
  return { posts: posts.length, media: media.length };
}
