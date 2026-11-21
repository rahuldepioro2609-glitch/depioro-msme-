import type { Business } from "@prisma/client";
import { prisma } from "../db.js";
import { upcomingFestivals } from "../lib/festivals.js";
import { rupees } from "../lib/format.js";
import { sendWhatsApp } from "./notify.js";

const IST = 330 * 60_000;
/** YYYY-MM-DD in India time. */
export const istDate = (d = new Date()) => new Date(d.getTime() + IST).toISOString().slice(0, 10);
export const istHour = (d = new Date()) => new Date(d.getTime() + IST).getUTCHours();

/** Morning summary for the owner: yesterday's business, dues, Google and marketing to-dos. */
export async function buildDailyReport(b: Business): Promise<string> {
  const todayStart = new Date(`${istDate()}T00:00:00+05:30`);
  const yStart = new Date(todayStart.getTime() - 86400_000);
  const monthStart = new Date(`${istDate().slice(0, 8)}01T00:00:00+05:30`);
  const live = { businessId: b.id, status: { not: "CANCELLED" as const } };

  const [yesterday, month, collectedY, dues, topDue, newOrders, pendingReviews, newReviews, audit, low] = await Promise.all([
    prisma.invoice.aggregate({ where: { ...live, date: { gte: yStart, lt: todayStart } }, _sum: { total: true }, _count: true }),
    prisma.invoice.aggregate({ where: { ...live, date: { gte: monthStart } }, _sum: { total: true } }),
    prisma.ledgerEntry.aggregate({ where: { businessId: b.id, type: "GOT", date: { gte: yStart, lt: todayStart } }, _sum: { amount: true } }),
    prisma.customer.aggregate({ where: { businessId: b.id, balance: { gt: 0 } }, _sum: { balance: true }, _count: true }),
    prisma.customer.findFirst({ where: { businessId: b.id, balance: { gt: 0 } }, orderBy: { balance: "desc" } }),
    prisma.order.count({ where: { businessId: b.id, status: "NEW" } }),
    prisma.googleReview.count({ where: { businessId: b.id, replyStatus: { not: "REPLIED" } } }),
    prisma.googleReview.count({ where: { businessId: b.id, createdAt: { gte: yStart } } }),
    prisma.googleAudit.findFirst({ where: { businessId: b.id }, orderBy: { createdAt: "desc" } }),
    prisma.product.findMany({ where: { businessId: b.id, active: true, stock: { not: null } }, select: { name: true, stock: true, lowStockAt: true } }),
  ]);
  const lowStock = low.filter((p) => p.lowStockAt != null && p.stock! <= p.lowStockAt);
  const fest = upcomingFestivals(14)[0];

  const lines = [
    `📊 *${b.name}: Daily report* (${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })})`,
    "",
    `🧾 Kal ki sale: *${rupees(yesterday._sum.total ?? 0)}* (${yesterday._count} bills)`,
    `💰 Kal payment mila: ${rupees(collectedY._sum.amount ?? 0)}`,
    `📅 Is mahine: ${rupees(month._sum.total ?? 0)}`,
    `📒 Udhaar baaki: ${rupees(dues._sum.balance ?? 0)} (${dues._count} customers)${topDue ? `, sabse zyada ${topDue.name} ${rupees(topDue.balance)}` : ""}`,
    newOrders ? `🛒 ${newOrders} naye online order confirm karne hain` : null,
    audit ? `⭐ Google score: ${audit.score}/100` : `⭐ Google score check karein (Depioro AI → Google Score)`,
    newReviews ? `💬 ${newReviews} naye Google review aaye` : null,
    pendingReviews ? `✍️ ${pendingReviews} reviews ka reply baaki hai, Depioro AI se 1 click mein karein` : null,
    lowStock.length ? `⚠️ Stock kam: ${lowStock.slice(0, 3).map((p) => `${p.name} (${p.stock})`).join(", ")}` : null,
    fest ? `🎉 ${fest.name} ${fest.daysLeft === 0 ? "aaj hai" : `${fest.daysLeft} din mein`}! AI se post banayein.` : null,
    "",
    "Have a great day! 🙏 – Depioro",
  ];
  return lines.filter((l) => l !== null).join("\n");
}

export async function sendDailyReport(b: Business, automated: boolean) {
  const body = await buildDailyReport(b);
  return sendWhatsApp({ business: b, to: b.phone, body, kind: "REPORT", automated });
}
