import type { Business } from "@prisma/client";
import { prisma } from "../db.js";
import { istDate } from "./dailyReport.js";

/** Monday 00:00 IST of the current week. */
export function weekStartIST(now = new Date()) {
  const today = istDate(now);
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  const back = (dow + 6) % 7;
  return new Date(new Date(`${today}T00:00:00+05:30`).getTime() - back * 86400_000);
}

export interface GrowthAction {
  key: string;
  title: string;
  why: string;
  progress: number;
  target: number;
  done: boolean;
  tab: string; // where in Depioro AI to do it
}

/** Ten weekly goals that move the marketing score; progress is read from what the shop actually did. */
export async function growthActions(b: Business): Promise<{ weekStart: Date; actions: GrowthAction[]; done: number }> {
  const since = weekStartIST();
  const monthAgo = new Date(Date.now() - 30 * 86400_000);
  const soon = new Date(Date.now() + 3 * 86400_000);
  const [pendingReviews, pendingPosts, published, requests, audit, checked, snapshot, campaign, gPosts, gMedia] = await Promise.all([
    prisma.googleReview.count({ where: { businessId: b.id, replyStatus: { not: "REPLIED" } } }),
    prisma.socialPost.count({ where: { businessId: b.id, approval: "PENDING", status: "SCHEDULED", scheduledAt: { lte: soon } } }),
    prisma.socialPost.count({ where: { businessId: b.id, status: "PUBLISHED", publishedAt: { gte: since } } }),
    prisma.messageLog.count({ where: { businessId: b.id, kind: "REVIEW_REQUEST", status: "SENT", createdAt: { gte: since } } }),
    prisma.googleAudit.count({ where: { businessId: b.id, createdAt: { gte: since } } }),
    prisma.keywordRank.count({ where: { businessId: b.id, checkedAt: { gte: since } } }),
    prisma.competitorSnapshot.count({ where: { businessId: b.id, createdAt: { gte: monthAgo } } }),
    prisma.campaign.count({ where: { businessId: b.id, status: "SENT", sentAt: { gte: since } } }),
    prisma.googlePost.count({ where: { businessId: b.id, status: "POSTED", postedAt: { gte: since } } }),
    prisma.googleMedia.count({ where: { businessId: b.id, createdAt: { gte: since } } }),
  ]);
  const a = (key: string, title: string, why: string, progress: number, target: number, tab: string): GrowthAction => ({
    key,
    title,
    why,
    progress: Math.min(progress, target),
    target,
    done: progress >= target,
    tab,
  });
  const actions = [
    a("reply", "Reply to every Google review", "Replies show Google and customers you care", pendingReviews === 0 ? 1 : 0, 1, "reviews"),
    a("approve", "Approve your upcoming AI posts", "Approved posts go out on time with your poster", pendingPosts === 0 ? 1 : 0, 1, "posts"),
    a("social", "Publish 3 social posts this week", "Regular posting keeps your shop in customers' feeds", published, 3, "posts"),
    a("ask", "Ask 5 customers for a Google review", "More fresh reviews = higher Google ranking", requests, 5, "reviews"),
    a("gpost", "Post 2 updates on Google", "Active profiles rank higher on Google Maps", gPosts, 2, "gposts"),
    a("gmedia", "Add 3 new photos to Google", "Listings with photos get more calls and visits", gMedia, 3, "gmedia"),
    a("score", "Check your Google score", "See what changed and what to fix next", audit, 1, "google"),
    a("keywords", "Check your keyword ranks", "Know where you appear when people search", checked > 0 ? 1 : 0, 1, "keywords"),
    a("competitors", "Analyse competitors (monthly)", "Learn what nearby shops do better", snapshot > 0 ? 1 : 0, 1, "competitors"),
    a("campaign", "Send one WhatsApp offer", "Bring regular customers back this week", campaign, 1, "campaign"),
  ];
  return { weekStart: since, actions, done: actions.filter((x) => x.done).length };
}
