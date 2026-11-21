import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { biz } from "../lib/auth.js";
import { HttpError, notFound, param } from "../lib/http.js";
import { publicId } from "../lib/ids.js";
import { onOrderStatusChanged } from "../services/automation.js";
import { createInvoice } from "./invoices.js";

export const ordersRouter = Router();

ordersRouter.get("/", async (req, res) => {
  const b = biz(req);
  const { status } = z.object({ status: z.enum(["NEW", "ACCEPTED", "READY", "DELIVERED", "CANCELLED"]).optional() }).parse(req.query);
  res.json(
    await prisma.order.findMany({
      where: { businessId: b.id, ...(status ? { status } : {}) },
      include: { items: true, invoice: { select: { id: true, number: true } } },
      orderBy: { createdAt: "desc" },
      take: 300,
    }),
  );
});

ordersRouter.put("/:id/status", async (req, res) => {
  const b = biz(req);
  const { status } = z.object({ status: z.enum(["NEW", "ACCEPTED", "READY", "DELIVERED", "CANCELLED"]) }).parse(req.body);
  const order = await prisma.order.findFirst({ where: { id: param(req, "id"), businessId: b.id } });
  if (!order) throw notFound("Order");
  if (order.status === status) return res.json(order);
  const updated = await prisma.order.update({ where: { id: order.id }, data: { status } });
  onOrderStatusChanged(b, updated);
  res.json(updated);
});

/** Turn an online order into a GST bill. The customer is added to the khata if new. */
ordersRouter.post("/:id/invoice", async (req, res) => {
  const b = biz(req);
  const { paid } = z.object({ paid: z.boolean().default(true) }).parse(req.body ?? {});
  const order = await prisma.order.findFirst({
    where: { id: param(req, "id"), businessId: b.id },
    include: { items: { include: { product: true } }, invoice: true },
  });
  if (!order) throw notFound("Order");
  if (order.invoice) throw new HttpError(409, `Already billed as ${order.invoice.number}`);

  let customer = await prisma.customer.findFirst({ where: { businessId: b.id, phone: order.customerPhone } });
  if (!customer) {
    customer = await prisma.customer.create({
      data: { businessId: b.id, name: order.customerName, phone: order.customerPhone, address: order.address, publicId: publicId(), tags: ["online"] },
    });
  }
  const items = order.items.map((it) => ({
    productId: it.productId,
    name: it.name,
    hsnCode: it.product?.hsnCode ?? null,
    unit: it.product?.unit ?? "pcs",
    qty: it.qty,
    unitPrice: it.price,
    gstRate: it.product?.gstRate ?? 0,
  }));
  // store prices are what the customer saw, so treat them as tax-inclusive
  const total = order.items.reduce((s, it) => s + it.total, 0);
  const invoice = await createInvoice(
    b,
    {
      customerId: customer.id,
      items,
      pricesIncludeTax: true,
      paidAmount: paid ? Math.round(total / 100) * 100 : 0,
      notes: `Online order #${order.number}`,
    },
    { orderId: order.id },
  );
  res.status(201).json(invoice);
});
