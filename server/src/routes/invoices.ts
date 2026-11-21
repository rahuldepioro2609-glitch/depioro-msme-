import type { Business, Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { biz } from "../lib/auth.js";
import { calcInvoice, GST_RATES } from "../lib/gst.js";
import { HttpError, notFound, param } from "../lib/http.js";
import { publicId } from "../lib/ids.js";
import { publicBusiness } from "../lib/serialize.js";
import { dateInput, optional, optionalPhone, paise } from "../lib/validate.js";
import { waLink } from "../providers/whatsapp.js";
import { onInvoiceCreated, onPaymentReceived, onStockChanged } from "../services/automation.js";
import { addEntry, recomputeBalance } from "../services/ledger.js";
import { sendWhatsApp } from "../services/notify.js";
import { invoiceText, links } from "../services/templates.js";

export const invoicesRouter = Router();

const itemSchema = z.object({
  productId: z.string().optional().nullable(),
  name: z.string().trim().min(1).max(120),
  hsnCode: optional(z.string().max(8)),
  unit: z.string().max(15).default("pcs"),
  qty: z.number().positive().max(1_000_000),
  unitPrice: paise,
  gstRate: z.number().refine((r) => GST_RATES.includes(r), "Invalid GST rate").default(0),
});

export const invoiceSchema = z.object({
  customerId: z.string().optional().nullable(),
  // walk-in customer details (used when customerId is not given)
  customerName: z.string().trim().max(80).optional(),
  customerPhone: optionalPhone,
  customerAddress: optional(z.string().max(300)),
  customerGstin: optional(z.string().max(15)),
  placeOfSupply: z.string().length(2).optional(),
  date: dateInput.optional(),
  dueDate: dateInput.optional().nullable(),
  pricesIncludeTax: z.boolean().default(false),
  items: z.array(itemSchema).min(1, "Add at least one item").max(100),
  paidAmount: paise.default(0),
  paymentMode: optional(z.enum(["CASH", "UPI", "CARD", "BANK", "CHEQUE", "OTHER"])),
  notes: optional(z.string().max(500)),
  sendWhatsApp: z.boolean().optional(),
});

export type InvoiceInput = z.infer<typeof invoiceSchema>;

/**
 * Creates a GST invoice inside a transaction: numbering, tax maths, stock reduction
 * and khata entries (bill amount as "gave", any payment as "got").
 */
export async function createInvoice(b: Business, input: InvoiceInput, extra: { orderId?: string } = {}) {
  const result = await prisma.$transaction(async (tx) => {
    const customer = input.customerId ? await tx.customer.findFirst({ where: { id: input.customerId, businessId: b.id } }) : null;
    if (input.customerId && !customer) throw notFound("Customer");
    const name = customer?.name ?? input.customerName?.trim();
    if (!name) throw new HttpError(400, "Customer name is required");

    const placeOfSupply = input.placeOfSupply ?? customer?.stateCode ?? customer?.gstin?.slice(0, 2) ?? b.stateCode;
    const isGst = Boolean(b.gstin);
    const interState = isGst && placeOfSupply !== b.stateCode;
    const totals = calcInvoice(input.items, { isGst, interState, pricesIncludeTax: input.pricesIncludeTax });
    if (input.paidAmount > totals.total) throw new HttpError(400, "Paid amount is more than the bill total");
    if (!customer && input.paidAmount < totals.total) {
      throw new HttpError(400, "For credit (udhaar) bills, pick a saved customer so the dues go into their khata");
    }

    // atomically reserve the next invoice number
    const numbered = await tx.business.update({
      where: { id: b.id },
      data: { nextInvoiceNumber: { increment: 1 } },
      select: { nextInvoiceNumber: true },
    });
    const seq = numbered.nextInvoiceNumber - 1;
    const number = `${b.invoicePrefix}-${String(seq).padStart(4, "0")}`;

    const status = input.paidAmount >= totals.total ? "PAID" : input.paidAmount > 0 ? "PARTIAL" : "UNPAID";
    const invoice = await tx.invoice.create({
      data: {
        businessId: b.id,
        customerId: customer?.id ?? null,
        number,
        publicId: publicId(),
        date: input.date ?? new Date(),
        dueDate: input.dueDate ?? null,
        customerName: name,
        customerPhone: customer?.phone ?? input.customerPhone ?? null,
        customerAddress: customer?.address ?? input.customerAddress ?? null,
        customerGstin: customer?.gstin ?? input.customerGstin ?? null,
        placeOfSupply,
        isInterState: interState,
        isGst,
        pricesIncludeTax: input.pricesIncludeTax,
        subtotal: totals.subtotal,
        cgst: totals.cgst,
        sgst: totals.sgst,
        igst: totals.igst,
        roundOff: totals.roundOff,
        total: totals.total,
        paidAmount: input.paidAmount,
        status,
        paymentMode: input.paymentMode ?? null,
        notes: input.notes ?? null,
        orderId: extra.orderId ?? null,
        items: {
          create: input.items.map((it, i) => ({
            productId: it.productId ?? null,
            name: it.name,
            hsnCode: it.hsnCode ?? null,
            unit: it.unit,
            qty: it.qty,
            unitPrice: it.unitPrice,
            gstRate: isGst ? it.gstRate : 0,
            ...totals.lines[i],
          })),
        },
      },
      include: { items: true },
    });

    // reduce stock for tracked products
    const stockChanges: { before: Prisma.ProductGetPayload<object>; after: Prisma.ProductGetPayload<object> }[] = [];
    for (const it of input.items) {
      if (!it.productId) continue;
      const before = await tx.product.findFirst({ where: { id: it.productId, businessId: b.id } });
      if (!before || before.stock == null) continue;
      const after = await tx.product.update({ where: { id: before.id }, data: { stock: { decrement: Math.ceil(it.qty) } } });
      stockChanges.push({ before, after });
    }

    let updatedCustomer = customer;
    if (customer) {
      await addEntry(tx, { businessId: b.id, customerId: customer.id, type: "GAVE", amount: totals.total, note: `Bill ${number}`, invoiceId: invoice.id, date: invoice.date });
      if (input.paidAmount > 0) {
        updatedCustomer = (
          await addEntry(tx, { businessId: b.id, customerId: customer.id, type: "GOT", amount: input.paidAmount, note: `Payment for ${number}`, invoiceId: invoice.id, date: invoice.date })
        ).customer;
      } else {
        updatedCustomer = await tx.customer.findUniqueOrThrow({ where: { id: customer.id } });
      }
    }
    return { invoice, stockChanges, customer: updatedCustomer };
  });

  for (const s of result.stockChanges) onStockChanged(b, s.before, s.after);
  if (input.sendWhatsApp !== false) onInvoiceCreated(b, result.invoice);
  return result.invoice;
}

async function findInvoice(businessId: string, id: string) {
  const inv = await prisma.invoice.findFirst({ where: { id, businessId }, include: { items: true, customer: true } });
  if (!inv) throw notFound("Invoice");
  return inv;
}

invoicesRouter.get("/", async (req, res) => {
  const b = biz(req);
  const { q, status, from, to } = z
    .object({
      q: z.string().optional(),
      status: z.enum(["UNPAID", "PARTIAL", "PAID", "CANCELLED"]).optional(),
      from: dateInput.optional(),
      to: dateInput.optional(),
    })
    .parse(req.query);
  const invoices = await prisma.invoice.findMany({
    where: {
      businessId: b.id,
      ...(status ? { status } : {}),
      ...(from || to ? { date: { gte: from, lte: to } } : {}),
      ...(q ? { OR: [{ number: { contains: q, mode: "insensitive" } }, { customerName: { contains: q, mode: "insensitive" } }] } : {}),
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 300,
  });
  res.json(invoices);
});

invoicesRouter.post("/", async (req, res) => {
  const b = biz(req);
  const invoice = await createInvoice(b, invoiceSchema.parse(req.body));
  res.status(201).json(invoice);
});

invoicesRouter.get("/:id", async (req, res) => {
  const b = biz(req);
  const inv = await findInvoice(b.id, param(req, "id"));
  const text = invoiceText(b, inv);
  res.json({ invoice: inv, business: publicBusiness(b), shareLink: links.invoice(inv), waLink: inv.customerPhone ? waLink(inv.customerPhone, text) : null, shareText: text });
});

invoicesRouter.post("/:id/payments", async (req, res) => {
  const b = biz(req);
  const inv = await findInvoice(b.id, param(req, "id"));
  const { amount, mode } = z
    .object({ amount: paise.min(1), mode: z.enum(["CASH", "UPI", "CARD", "BANK", "CHEQUE", "OTHER"]).default("CASH") })
    .parse(req.body);
  if (inv.status === "CANCELLED") throw new HttpError(400, "Bill is cancelled");
  const due = inv.total - inv.paidAmount;
  if (amount > due) throw new HttpError(400, `Only ₹${(due / 100).toFixed(2)} is due on this bill`);

  const updated = await prisma.$transaction(async (tx) => {
    const paidAmount = inv.paidAmount + amount;
    const result = await tx.invoice.update({
      where: { id: inv.id },
      data: { paidAmount, paymentMode: mode, status: paidAmount >= inv.total ? "PAID" : "PARTIAL" },
    });
    let customer = null;
    if (inv.customerId) {
      customer = (
        await addEntry(tx, { businessId: b.id, customerId: inv.customerId, type: "GOT", amount, note: `Payment for ${inv.number} (${mode})`, invoiceId: inv.id })
      ).customer;
    }
    return { invoice: result, customer };
  });
  if (updated.customer) onPaymentReceived(b, updated.customer, amount);
  res.json(updated.invoice);
});

invoicesRouter.post("/:id/cancel", async (req, res) => {
  const b = biz(req);
  const inv = await findInvoice(b.id, param(req, "id"));
  if (inv.status === "CANCELLED") throw new HttpError(400, "Already cancelled");
  await prisma.$transaction(async (tx) => {
    await tx.invoice.update({ where: { id: inv.id }, data: { status: "CANCELLED" } });
    await tx.ledgerEntry.deleteMany({ where: { invoiceId: inv.id } });
    if (inv.customerId) await recomputeBalance(inv.customerId, tx);
    // put stock back
    for (const it of inv.items) {
      if (!it.productId) continue;
      await tx.product.updateMany({ where: { id: it.productId, stock: { not: null } }, data: { stock: { increment: Math.ceil(it.qty) } } });
    }
  });
  res.json({ ok: true });
});

invoicesRouter.post("/:id/send", async (req, res) => {
  const b = biz(req);
  const inv = await findInvoice(b.id, param(req, "id"));
  if (!inv.customerPhone) throw new HttpError(400, "This bill has no customer mobile number");
  const msg = await sendWhatsApp({ business: b, to: inv.customerPhone, body: invoiceText(b, inv), kind: "INVOICE", customerId: inv.customerId });
  if (msg.status === "FAILED") throw new HttpError(502, `Could not send: ${msg.error}`);
  res.json(msg);
});
