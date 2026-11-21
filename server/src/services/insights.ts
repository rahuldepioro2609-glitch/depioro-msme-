import type { Business } from "@prisma/client";
import { prisma } from "../db.js";
import { rupees } from "../lib/format.js";
import { upcomingFestivals } from "../lib/festivals.js";
import { links } from "./templates.js";

/** A compact, plain-text picture of the business for Depioro AI to answer questions from. */
export async function businessSnapshot(b: Business): Promise<string> {
  const now = Date.now();
  const dayStart = new Date(new Date(now + 330 * 60_000).toISOString().slice(0, 10) + "T00:00:00+05:30");
  const d30 = new Date(now - 30 * 86400_000);
  const d60 = new Date(now - 60 * 86400_000);
  const live = { businessId: b.id, status: { not: "CANCELLED" as const } };

  const [today, last30, prev30, due, advance, topDues, customers, items, lowStock, orders, campaigns, posts, audit] = await Promise.all([
    prisma.invoice.aggregate({ where: { ...live, date: { gte: dayStart } }, _sum: { total: true }, _count: true }),
    prisma.invoice.aggregate({ where: { ...live, date: { gte: d30 } }, _sum: { total: true, paidAmount: true }, _count: true }),
    prisma.invoice.aggregate({ where: { ...live, date: { gte: d60, lt: d30 } }, _sum: { total: true }, _count: true }),
    prisma.customer.aggregate({ where: { businessId: b.id, balance: { gt: 0 } }, _sum: { balance: true }, _count: true }),
    prisma.customer.aggregate({ where: { businessId: b.id, balance: { lt: 0 } }, _sum: { balance: true } }),
    prisma.customer.findMany({ where: { businessId: b.id, balance: { gt: 0 } }, orderBy: { balance: "desc" }, take: 10 }),
    prisma.customer.count({ where: { businessId: b.id } }),
    prisma.invoiceItem.findMany({ where: { invoice: { ...live, date: { gte: d30 } } }, select: { name: true, qty: true, total: true } }),
    prisma.product.findMany({ where: { businessId: b.id, active: true, stock: { not: null } }, select: { name: true, stock: true, lowStockAt: true, unit: true } }),
    prisma.order.groupBy({ by: ["status"], where: { businessId: b.id }, _count: true }),
    prisma.campaign.findMany({ where: { businessId: b.id }, orderBy: { createdAt: "desc" }, take: 3 }),
    prisma.socialPost.count({ where: { businessId: b.id, status: "PUBLISHED", publishedAt: { gte: d30 } } }),
    prisma.googleAudit.findFirst({ where: { businessId: b.id }, orderBy: { createdAt: "desc" } }),
  ]);

  const byProduct = new Map<string, { qty: number; total: number }>();
  for (const it of items) {
    const row = byProduct.get(it.name) ?? { qty: 0, total: 0 };
    row.qty += it.qty;
    row.total += it.total;
    byProduct.set(it.name, row);
  }
  const top = [...byProduct.entries()].sort((a, c) => c[1].total - a[1].total).slice(0, 5);
  const low = lowStock.filter((p) => p.lowStockAt != null && p.stock! <= p.lowStockAt);
  const festivals = upcomingFestivals(45).slice(0, 4);
  const daysAgo = (d: Date | null) => (d ? `${Math.max(0, Math.round((now - d.getTime()) / 86400_000))} days ago` : "never");

  return [
    `Business: ${b.name} (${b.category ?? "business"}, ${b.city ?? "India"}), GST: ${b.gstin ? "registered" : "not registered"}`,
    `Today's date (IST): ${new Date(now + 330 * 60_000).toISOString().slice(0, 10)}`,
    `Sales today: ${rupees(today._sum.total ?? 0)} from ${today._count} bills`,
    `Sales last 30 days: ${rupees(last30._sum.total ?? 0)} from ${last30._count} bills (collected ${rupees(last30._sum.paidAmount ?? 0)}); previous 30 days: ${rupees(prev30._sum.total ?? 0)} from ${prev30._count} bills`,
    `Top products (30 days): ${top.length ? top.map(([n, v]) => `${n} ${rupees(v.total)} (qty ${v.qty})`).join("; ") : "no bills yet"}`,
    `Total to collect (udhaar): ${rupees(due._sum.balance ?? 0)} from ${due._count} customers; advance held: ${rupees(Math.abs(advance._sum.balance ?? 0))}`,
    `Top dues: ${topDues.length ? topDues.map((c) => `${c.name} ${rupees(c.balance)} (last reminder ${daysAgo(c.lastReminderAt)})`).join("; ") : "none"}`,
    `Customers in khata: ${customers}`,
    `Low stock: ${low.length ? low.map((p) => `${p.name} ${p.stock} ${p.unit}`).join("; ") : "none"}`,
    `Online orders by status: ${orders.length ? orders.map((o) => `${o.status} ${o._count}`).join(", ") : "none yet"}; store link ${links.store(b)}`,
    `Recent WhatsApp campaigns: ${campaigns.length ? campaigns.map((c) => `"${c.name}" ${c.status.toLowerCase()} to ${c.sentCount}`).join("; ") : "none"}`,
    `Social posts published in last 30 days: ${posts}`,
    `Google profile score: ${audit ? `${audit.score}/100 (checked ${daysAgo(audit.createdAt)})` : "not checked yet"}`,
    `Upcoming festivals: ${festivals.map((f) => `${f.name} in ${f.daysLeft} days`).join("; ") || "none in next 45 days"}`,
  ].join("\n");
}
