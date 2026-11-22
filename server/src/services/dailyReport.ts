import type { Business } from "@prisma/client";
import { prisma } from "../db.js";
import { upcomingFestivals } from "../lib/festivals.js";
import { rupees } from "../lib/format.js";
import { sendWhatsApp } from "./notify.js";

const IST = 330 * 60_000;
/** YYYY-MM-DD in India time. */
export const istDate = (d = new Date()) => new Date(d.getTime() + IST).toISOString().slice(0, 10);
export const istHour = (d = new Date()) => new Date(d.getTime() + IST).getUTCHours();

/** Morning marketing summary for the owner: Google, reviews, posts, website and festivals (+ sales if used). */
export async function buildDailyReport(b: Business): Promise<string> {
  const todayStart = new Date(`${istDate()}T00:00:00+05:30`);
  const yStart = new Date(todayStart.getTime() - 86400_000);
  const yDate = istDate(yStart);
  const soon = new Date(Date.now() + 3 * 86400_000);
  const live = { businessId: b.id, status: { not: "CANCELLED" as const } };

  const [audit, pendingReviews, newReviews, pendingPosts, nextPost, postedY, gScheduled, views, newOrders, yesterday, dues] = await Promise.all([
    prisma.googleAudit.findFirst({ where: { businessId: b.id }, orderBy: { createdAt: "desc" } }),
    prisma.googleReview.count({ where: { businessId: b.id, replyStatus: { not: "REPLIED" } } }),
    prisma.googleReview.count({ where: { businessId: b.id, createdAt: { gte: yStart } } }),
    prisma.socialPost.count({ where: { businessId: b.id, approval: "PENDING", status: "SCHEDULED", scheduledAt: { lte: soon } } }),
    prisma.socialPost.findFirst({ where: { businessId: b.id, status: "SCHEDULED", approval: { not: "REJECTED" } }, orderBy: { scheduledAt: "asc" } }),
    prisma.socialPost.count({ where: { businessId: b.id, status: "PUBLISHED", publishedAt: { gte: yStart, lt: todayStart } } }),
    prisma.googlePost.count({ where: { businessId: b.id, status: "SCHEDULED" } }),
    prisma.storeStat.findUnique({ where: { businessId_date: { businessId: b.id, date: yDate } } }),
    prisma.order.count({ where: { businessId: b.id, status: "NEW" } }),
    prisma.invoice.aggregate({ where: { ...live, date: { gte: yStart, lt: todayStart } }, _sum: { total: true }, _count: true }),
    prisma.customer.aggregate({ where: { businessId: b.id, balance: { gt: 0 } }, _sum: { balance: true } }),
  ]);
  const fest = upcomingFestivals(14)[0];
  const at = (d: Date) => d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

  const lines = [
    `📊 *${b.name}: Marketing report* (${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })})`,
    "",
    audit ? `⭐ Google score: *${audit.score}/100*` : `⭐ Google score check karein (Depioro → Google Score)`,
    newReviews ? `💬 ${newReviews} naye Google review aaye` : null,
    pendingReviews ? `✍️ ${pendingReviews} reviews ka reply baaki hai, AI se 1 click mein karein` : `✅ Saare reviews ka reply ho chuka hai`,
    postedY ? `📣 Kal ${postedY} post publish hui` : null,
    pendingPosts ? `🖼️ ${pendingPosts} AI posts aapki approval ka intezaar kar rahe hain` : null,
    nextPost?.scheduledAt ? `⏰ Agla post: ${at(nextPost.scheduledAt)}` : null,
    gScheduled ? `🔎 ${gScheduled} Google updates scheduled` : null,
    `🌐 Website visits kal: ${views?.views ?? 0}${newOrders ? ` · ${newOrders} naye orders` : ""}`,
    yesterday._count ? `🧾 Kal ki sale: ${rupees(yesterday._sum.total ?? 0)} (${yesterday._count} bills)` : null,
    dues._sum.balance ? `📒 Udhaar baaki: ${rupees(dues._sum.balance)}` : null,
    fest ? `🎉 ${fest.name} ${fest.daysLeft === 0 ? "aaj hai" : `${fest.daysLeft} din mein`}! AI post ready karein.` : null,
    "",
    "Have a great day! 🙏 – Depioro",
  ];
  return lines.filter((l) => l !== null).join("\n");
}

export async function sendDailyReport(b: Business, automated: boolean) {
  const body = await buildDailyReport(b);
  return sendWhatsApp({ business: b, to: b.phone, body, kind: "REPORT", automated });
}
