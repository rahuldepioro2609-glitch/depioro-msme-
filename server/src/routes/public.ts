import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { getOpenStatus } from "../lib/businessProfile.js";
import { buildLocalSeoSchemaBundle } from "../lib/localSchema.js";
import { HttpError, notFound, param } from "../lib/http.js";
import { evaluateInviteEligibility, hashInviteToken, maskInviteEmail } from "../lib/invites.js";
import { normalizePhone } from "../lib/phone.js";
import { onOrderPlaced } from "../services/automation.js";

/** Unauthenticated endpoints used by customers: online store, shared bills and pay pages. */
export const publicRouter = Router();

const publicBusiness = {
  id: true,
  name: true,
  category: true,
  phone: true,
  address: true,
  city: true,
  stateCode: true,
  pincode: true,
  gstin: true,
  upiId: true,
  storeSlug: true,
  storeTagline: true,
  storeDeliveryNote: true,
  brandColor: true,
  logoUrl: true,
  coverUrl: true,
  description: true,
  websiteUrl: true,
  branchLabel: true,
  timezone: true,
  businessHours: true,
  socialLinks: true,
  invoiceTerms: true,
} as const;

publicRouter.get("/store/:slug", async (req, res) => {
  const b = await prisma.business.findUnique({
    where: { storeSlug: param(req, "slug") },
    select: {
      ...publicBusiness,
      googleLat: true,
      googleLng: true,
      googleMapsUrl: true,
      googleCategory: true,
      storeEnabled: true,
      archivedAt: true,
    },
  });
  if (!b || !b.storeEnabled || b.archivedAt) throw notFound("Store");
  // count a store view for the performance chart (fire and forget)
  const day = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  prisma.storeStat
    .upsert({ where: { businessId_date: { businessId: b.id, date: day } }, update: { views: { increment: 1 } }, create: { businessId: b.id, date: day, views: 1 } })
    .catch(() => {});
  const [products, faqs, reviewAgg] = await Promise.all([
    prisma.product.findMany({
      where: { businessId: b.id, active: true, showInStore: true },
      select: { id: true, name: true, description: true, category: true, unit: true, price: true, mrp: true, gstRate: true, imageUrl: true, stock: true },
      orderBy: [{ category: "asc" }, { name: "asc" }],
    }),
    prisma.googleQuestion.findMany({
      where: { businessId: b.id, status: "PUBLISHED", answer: { not: null } },
      select: { question: true, answer: true },
      take: 8,
      orderBy: { answeredAt: "desc" },
    }),
    prisma.googleReview.aggregate({ where: { businessId: b.id }, _count: { _all: true }, _avg: { rating: true } }),
  ]);
  const pricedProducts = products.map((p) => ({
    ...p,
    price: b.gstin ? Math.round(p.price * (1 + p.gstRate / 100)) : p.price,
    inStock: p.stock == null || p.stock > 0,
    stock: undefined,
  }));
  const schemaBundle = buildLocalSeoSchemaBundle({
    name: b.name,
    category: b.googleCategory ?? b.category,
    phone: b.phone,
    address: b.address,
    city: b.city,
    pincode: b.pincode,
    description: b.description,
    storeTagline: b.storeTagline,
    storeUrl: `${config.webUrl}/s/${b.storeSlug}`,
    websiteUrl: b.websiteUrl,
    logoUrl: b.logoUrl,
    coverUrl: b.coverUrl,
    lat: b.googleLat,
    lng: b.googleLng,
    googleMapsUrl: b.googleMapsUrl,
    businessHours: b.businessHours,
    socialLinks: (b.socialLinks as { instagram?: string | null; facebook?: string | null; youtube?: string | null } | null) ?? null,
    rating: reviewAgg._avg.rating,
    reviewCount: reviewAgg._count._all,
    products: pricedProducts.slice(0, 12).map((p) => ({
      name: p.name,
      description: p.description,
      pricePaise: p.price,
      inStock: p.inStock,
      imageUrl: p.imageUrl,
    })),
    faqs: faqs
      .filter((f): f is { question: string; answer: string } => Boolean(f.answer))
      .map((f) => ({ question: f.question, answer: f.answer })),
  });
  res.json({
    business: {
      ...b,
      openStatus: getOpenStatus(b.businessHours, new Date(), b.timezone),
    },
    // the store shows final prices including GST
    products: pricedProducts,
    seo: {
      meta: schemaBundle.meta,
      jsonLd: schemaBundle.jsonLd,
    },
  });
});

const orderSchema = z.object({
  customerName: z.string().trim().min(2).max(80),
  customerPhone: z.string().min(10).max(16),
  address: z.string().trim().max(300).optional(),
  note: z.string().trim().max(300).optional(),
  items: z
    .array(z.object({ productId: z.string(), qty: z.number().int().min(1).max(999) }))
    .min(1)
    .max(50),
});

publicRouter.post("/store/:slug/orders", async (req, res) => {
  const b = await prisma.business.findUnique({ where: { storeSlug: param(req, "slug") } });
  if (!b || !b.storeEnabled || b.archivedAt) throw notFound("Store");
  const data = orderSchema.parse(req.body);
  const phone = normalizePhone(data.customerPhone);

  // simple abuse guard: max 5 orders per phone per hour per store
  const recent = await prisma.order.count({ where: { businessId: b.id, customerPhone: phone, createdAt: { gt: new Date(Date.now() - 3600_000) } } });
  if (recent >= 5) throw new HttpError(429, "Too many orders, please call the shop");

  const products = await prisma.product.findMany({
    where: { businessId: b.id, id: { in: data.items.map((i) => i.productId) }, active: true, showInStore: true },
  });
  const items = data.items.map((i) => {
    const p = products.find((x) => x.id === i.productId);
    if (!p) throw new HttpError(400, "A product in your cart is no longer available");
    if (p.stock != null && p.stock < i.qty) throw new HttpError(400, `Only ${Math.max(p.stock, 0)} ${p.unit} of ${p.name} left`);
    const price = b.gstin ? Math.round(p.price * (1 + p.gstRate / 100)) : p.price;
    return { productId: p.id, name: p.name, qty: i.qty, price, total: price * i.qty };
  });

  const order = await prisma.$transaction(async (tx) => {
    const last = await tx.order.findFirst({ where: { businessId: b.id }, orderBy: { number: "desc" }, select: { number: true } });
    return tx.order.create({
      data: {
        businessId: b.id,
        number: (last?.number ?? 1000) + 1,
        customerName: data.customerName,
        customerPhone: phone,
        address: data.address || null,
        note: data.note || null,
        total: items.reduce((s, i) => s + i.total, 0),
        items: { create: items },
      },
      include: { items: true },
    });
  });
  onOrderPlaced(b, order);
  res.status(201).json({ id: order.id, number: order.number, total: order.total, whatsapp: b.phone });
});

publicRouter.get("/invoices/:publicId", async (req, res) => {
  const inv = await prisma.invoice.findUnique({
    where: { publicId: param(req, "publicId") },
    include: { items: true, business: { select: publicBusiness } },
  });
  if (!inv) throw notFound("Bill");
  const { businessId: _b, customerId: _c, ...rest } = inv;
  res.json(rest);
});

publicRouter.get("/pay/:publicId", async (req, res) => {
  const c = await prisma.customer.findUnique({
    where: { publicId: param(req, "publicId") },
    include: { business: { select: publicBusiness } },
  });
  if (!c) throw notFound("Page");
  res.json({ name: c.name, balance: Math.max(c.balance, 0), business: c.business });
});

publicRouter.get("/invites/:token", async (req, res) => {
  const rawToken = param(req, "token");
  const invite = await prisma.workspaceInvite.findUnique({
    where: { tokenHash: hashInviteToken(rawToken) },
    include: {
      business: { select: { name: true, city: true, category: true, archivedAt: true } },
      invitedBy: { select: { name: true } },
    },
  });
  if (!invite) throw notFound("Invitation");
  if (invite.business.archivedAt) {
    res.json({
      businessName: invite.business.name,
      city: invite.business.city,
      category: invite.business.category,
      role: invite.role,
      inviterName: invite.invitedBy.name || "Workspace Admin",
      maskedEmail: maskInviteEmail(invite.email),
      status: "REVOKED",
      expiresAt: invite.expiresAt,
      valid: false,
      message: "This workspace has been archived.",
    });
    return;
  }
  const check = evaluateInviteEligibility({
    status: invite.status,
    expiresAt: invite.expiresAt,
    inviteEmail: invite.email,
  });
  res.json({
    businessName: invite.business.name,
    city: invite.business.city,
    category: invite.business.category,
    role: invite.role,
    inviterName: invite.invitedBy.name || "Workspace Admin",
    maskedEmail: maskInviteEmail(invite.email),
    status: !check.ok && check.code === "EXPIRED" ? "EXPIRED" : invite.status,
    expiresAt: invite.expiresAt,
    valid: check.ok,
    message: check.ok ? null : check.message,
  });
});
