import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { biz } from "../lib/auth.js";
import { GSTIN_REGEX } from "../lib/gst.js";
import { HttpError, notFound, param } from "../lib/http.js";
import { publicId } from "../lib/ids.js";
import { dateInput, optional, optionalPhone, paise } from "../lib/validate.js";
import { onPaymentReceived, sendReminder } from "../services/automation.js";
import { addEntry, recomputeBalance } from "../services/ledger.js";
import { links, reminderText } from "../services/templates.js";
import { waLink } from "../providers/whatsapp.js";

export const customersRouter = Router();

const customerSchema = z.object({
  name: z.string().trim().min(1).max(80),
  phone: optionalPhone,
  address: optional(z.string().max(300)),
  gstin: z.preprocess(
    (v) => (typeof v === "string" ? v.trim().toUpperCase() || null : v),
    z.string().regex(GSTIN_REGEX, "Invalid GSTIN").nullable().optional(),
  ),
  stateCode: optional(z.string().max(2)),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).optional(),
  notes: optional(z.string().max(500)),
});

async function findCustomer(businessId: string, id: string) {
  const c = await prisma.customer.findFirst({ where: { id, businessId } });
  if (!c) throw notFound("Customer");
  return c;
}

customersRouter.get("/", async (req, res) => {
  const b = biz(req);
  const { q, filter, sort } = z
    .object({
      q: z.string().optional(),
      filter: z.enum(["all", "due", "advance"]).default("all"),
      sort: z.enum(["recent", "name", "amount"]).default("recent"),
    })
    .parse(req.query);
  const customers = await prisma.customer.findMany({
    where: {
      businessId: b.id,
      ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }] } : {}),
      ...(filter === "due" ? { balance: { gt: 0 } } : filter === "advance" ? { balance: { lt: 0 } } : {}),
    },
    orderBy: sort === "name" ? { name: "asc" } : sort === "amount" ? { balance: "desc" } : { updatedAt: "desc" },
    take: 500,
  });
  const totals = await prisma.customer.aggregate({ where: { businessId: b.id, balance: { gt: 0 } }, _sum: { balance: true } });
  const advance = await prisma.customer.aggregate({ where: { businessId: b.id, balance: { lt: 0 } }, _sum: { balance: true } });
  res.json({
    customers,
    summary: { toCollect: totals._sum.balance ?? 0, toPay: Math.abs(advance._sum.balance ?? 0) },
  });
});

customersRouter.post("/", async (req, res) => {
  const b = biz(req);
  const data = customerSchema.extend({ openingBalance: paise.optional(), openingType: z.enum(["GAVE", "GOT"]).optional() }).parse(req.body);
  const { openingBalance, openingType, ...rest } = data;
  if (rest.phone) {
    const dup = await prisma.customer.findFirst({ where: { businessId: b.id, phone: rest.phone } });
    if (dup) throw new HttpError(409, `${dup.name} already has this number`);
  }
  const customer = await prisma.$transaction(async (tx) => {
    const c = await tx.customer.create({ data: { ...rest, tags: rest.tags ?? [], businessId: b.id, publicId: publicId() } });
    if (openingBalance) {
      return (await addEntry(tx, { businessId: b.id, customerId: c.id, type: openingType ?? "GAVE", amount: openingBalance, note: "Opening balance" }))
        .customer;
    }
    return c;
  });
  res.status(201).json(customer);
});

customersRouter.get("/tags", async (req, res) => {
  const b = biz(req);
  const rows = await prisma.customer.findMany({ where: { businessId: b.id }, select: { tags: true } });
  res.json([...new Set(rows.flatMap((r) => r.tags))].sort());
});

customersRouter.get("/:id", async (req, res) => {
  const b = biz(req);
  const c = await findCustomer(b.id, param(req, "id"));
  const [entries, invoices, messages] = await Promise.all([
    prisma.ledgerEntry.findMany({ where: { customerId: c.id }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 300 }),
    prisma.invoice.findMany({ where: { customerId: c.id }, orderBy: { date: "desc" }, take: 50 }),
    prisma.messageLog.findMany({ where: { customerId: c.id }, orderBy: { createdAt: "desc" }, take: 20 }),
  ]);
  res.json({
    customer: c,
    entries,
    invoices,
    messages,
    payLink: links.pay(c),
    reminder: c.phone && c.balance > 0 ? { text: reminderText(b, c), waLink: waLink(c.phone, reminderText(b, c)) } : null,
  });
});

customersRouter.put("/:id", async (req, res) => {
  const b = biz(req);
  const c = await findCustomer(b.id, param(req, "id"));
  const data = customerSchema.partial().parse(req.body);
  res.json(await prisma.customer.update({ where: { id: c.id }, data }));
});

customersRouter.delete("/:id", async (req, res) => {
  const b = biz(req);
  const c = await findCustomer(b.id, param(req, "id"));
  await prisma.customer.delete({ where: { id: c.id } });
  res.json({ ok: true });
});

// ---------- Khata entries ----------

customersRouter.post("/:id/entries", async (req, res) => {
  const b = biz(req);
  const c = await findCustomer(b.id, param(req, "id"));
  const data = z
    .object({
      type: z.enum(["GAVE", "GOT"]),
      amount: paise.min(1, "Amount must be more than 0"),
      note: optional(z.string().max(200)),
      date: dateInput.optional(),
    })
    .parse(req.body);
  const result = await prisma.$transaction((tx) => addEntry(tx, { ...data, businessId: b.id, customerId: c.id }));
  if (data.type === "GOT") onPaymentReceived(b, result.customer, data.amount);
  res.status(201).json(result);
});

customersRouter.delete("/:id/entries/:entryId", async (req, res) => {
  const b = biz(req);
  const c = await findCustomer(b.id, param(req, "id"));
  const entry = await prisma.ledgerEntry.findFirst({ where: { id: param(req, "entryId"), customerId: c.id } });
  if (!entry) throw notFound("Entry");
  if (entry.invoiceId) throw new HttpError(400, "This entry belongs to a bill. Cancel the bill instead.");
  const customer = await prisma.$transaction(async (tx) => {
    await tx.ledgerEntry.delete({ where: { id: entry.id } });
    return recomputeBalance(c.id, tx);
  });
  res.json({ customer });
});

// ---------- Reminders ----------

customersRouter.post("/:id/remind", async (req, res) => {
  const b = biz(req);
  const c = await findCustomer(b.id, param(req, "id"));
  const { channel } = z.object({ channel: z.enum(["WHATSAPP", "CALL"]).default("WHATSAPP") }).parse(req.body);
  if (!c.phone) throw new HttpError(400, "Add a mobile number for this customer first");
  if (c.balance <= 0) throw new HttpError(400, "No pending amount for this customer");
  const msg = await sendReminder(b, c, channel, false);
  if (msg.status === "FAILED") throw new HttpError(502, `Could not send: ${msg.error}`);
  res.json(msg);
});
