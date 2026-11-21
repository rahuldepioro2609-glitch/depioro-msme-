import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { biz } from "../lib/auth.js";
import { GST_RATES, STATES } from "../lib/gst.js";

export const reportsRouter = Router();

/** Midnight in India (IST, UTC+5:30) for the given instant, as a UTC Date. */
function startOfDayIST(d = new Date()) {
  const ist = new Date(d.getTime() + 330 * 60_000);
  ist.setUTCHours(0, 0, 0, 0);
  return new Date(ist.getTime() - 330 * 60_000);
}

function startOfMonthIST(d = new Date()) {
  const ist = new Date(d.getTime() + 330 * 60_000);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - 330 * 60_000);
}

reportsRouter.get("/dashboard", async (req, res) => {
  const b = biz(req);
  const today = startOfDayIST();
  const month = startOfMonthIST();
  const notCancelled = { businessId: b.id, status: { not: "CANCELLED" as const } };

  const [toCollect, toPay, todaySales, monthSales, unpaid, newOrders, dueCustomers, recentEntries, recentInvoices, lowStock, messagesToday, last7] =
    await Promise.all([
      prisma.customer.aggregate({ where: { businessId: b.id, balance: { gt: 0 } }, _sum: { balance: true }, _count: true }),
      prisma.customer.aggregate({ where: { businessId: b.id, balance: { lt: 0 } }, _sum: { balance: true } }),
      prisma.invoice.aggregate({ where: { ...notCancelled, date: { gte: today } }, _sum: { total: true }, _count: true }),
      prisma.invoice.aggregate({ where: { ...notCancelled, date: { gte: month } }, _sum: { total: true, paidAmount: true }, _count: true }),
      prisma.invoice.count({ where: { businessId: b.id, status: { in: ["UNPAID", "PARTIAL"] } } }),
      prisma.order.count({ where: { businessId: b.id, status: "NEW" } }),
      prisma.customer.findMany({ where: { businessId: b.id, balance: { gt: 0 } }, orderBy: { balance: "desc" }, take: 5 }),
      prisma.ledgerEntry.findMany({ where: { businessId: b.id }, include: { customer: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 8 }),
      prisma.invoice.findMany({ where: { businessId: b.id }, orderBy: { createdAt: "desc" }, take: 5 }),
      prisma.$queryRaw<{ id: string; name: string; stock: number; unit: string }[]>`
        SELECT id, name, stock, unit FROM "Product"
        WHERE "businessId" = ${b.id} AND active = true AND stock IS NOT NULL AND "lowStockAt" IS NOT NULL AND stock <= "lowStockAt"
        ORDER BY stock ASC LIMIT 10`,
      prisma.messageLog.count({ where: { businessId: b.id, createdAt: { gte: today } } }),
      prisma.invoice.findMany({
        where: { ...notCancelled, date: { gte: new Date(today.getTime() - 6 * 86400_000) } },
        select: { date: true, total: true },
      }),
    ]);

  // sales for each of the last 7 days (IST)
  const days = Array.from({ length: 7 }, (_, i) => {
    const start = new Date(today.getTime() - (6 - i) * 86400_000);
    const end = new Date(start.getTime() + 86400_000);
    const total = last7.filter((x) => x.date >= start && x.date < end).reduce((s, x) => s + x.total, 0);
    return { date: start.toISOString(), total };
  });

  res.json({
    toCollect: toCollect._sum.balance ?? 0,
    dueCustomersCount: toCollect._count,
    toPay: Math.abs(toPay._sum.balance ?? 0),
    todaySales: todaySales._sum.total ?? 0,
    todayBills: todaySales._count,
    monthSales: monthSales._sum.total ?? 0,
    monthCollected: monthSales._sum.paidAmount ?? 0,
    monthBills: monthSales._count,
    unpaidBills: unpaid,
    newOrders,
    messagesToday,
    dueCustomers,
    recentEntries,
    recentInvoices,
    lowStock,
    salesLast7Days: days,
  });
});

/** GST summary for a month: rate-wise taxable value and taxes, B2B vs B2C split (GSTR-1 helper). */
reportsRouter.get("/gst", async (req, res) => {
  const b = biz(req);
  const { month } = z.object({ month: z.string().regex(/^\d{4}-\d{2}$/).optional() }).parse(req.query);
  const now = new Date(Date.now() + 330 * 60_000);
  const [y, m] = month ? month.split("-").map(Number) : [now.getUTCFullYear(), now.getUTCMonth() + 1];
  const from = new Date(Date.UTC(y, m - 1, 1) - 330 * 60_000);
  const to = new Date(Date.UTC(y, m, 1) - 330 * 60_000);

  const invoices = await prisma.invoice.findMany({
    where: { businessId: b.id, status: { not: "CANCELLED" }, date: { gte: from, lt: to } },
    include: { items: true },
    orderBy: { date: "asc" },
  });

  const byRate = GST_RATES.map((rate) => ({ rate, taxable: 0, cgst: 0, sgst: 0, igst: 0 }));
  let b2b = { count: 0, taxable: 0, tax: 0 };
  let b2c = { count: 0, taxable: 0, tax: 0 };
  for (const inv of invoices) {
    for (const it of inv.items) {
      const row = byRate.find((r) => r.rate === it.gstRate) ?? byRate[0];
      row.taxable += it.taxableValue;
      if (inv.isInterState) row.igst += it.taxAmount;
      else {
        row.cgst += Math.floor(it.taxAmount / 2);
        row.sgst += it.taxAmount - Math.floor(it.taxAmount / 2);
      }
    }
    const tax = inv.cgst + inv.sgst + inv.igst;
    const bucket = inv.customerGstin ? b2b : b2c;
    bucket.count++;
    bucket.taxable += inv.subtotal;
    bucket.tax += tax;
  }

  res.json({
    month: `${y}-${String(m).padStart(2, "0")}`,
    isGstRegistered: Boolean(b.gstin),
    invoiceCount: invoices.length,
    totals: {
      taxable: invoices.reduce((s, i) => s + i.subtotal, 0),
      cgst: invoices.reduce((s, i) => s + i.cgst, 0),
      sgst: invoices.reduce((s, i) => s + i.sgst, 0),
      igst: invoices.reduce((s, i) => s + i.igst, 0),
      total: invoices.reduce((s, i) => s + i.total, 0),
    },
    byRate: byRate.filter((r) => r.taxable > 0),
    b2b,
    b2c,
    invoices: invoices.map((i) => ({
      id: i.id,
      number: i.number,
      date: i.date,
      customerName: i.customerName,
      customerGstin: i.customerGstin,
      placeOfSupply: STATES.find((s) => s.code === i.placeOfSupply)?.name ?? i.placeOfSupply,
      taxable: i.subtotal,
      tax: i.cgst + i.sgst + i.igst,
      total: i.total,
    })),
  });
});
