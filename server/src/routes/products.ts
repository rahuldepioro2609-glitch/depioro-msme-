import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { biz } from "../lib/auth.js";
import { GST_RATES } from "../lib/gst.js";
import { notFound, param } from "../lib/http.js";
import { optional, paise } from "../lib/validate.js";
import { onStockChanged } from "../services/automation.js";

export const productsRouter = Router();

const productSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: optional(z.string().max(500)),
  category: optional(z.string().max(50)),
  unit: z.string().trim().min(1).max(15).default("pcs"),
  price: paise,
  mrp: paise.nullable().optional(),
  hsnCode: optional(z.string().regex(/^\d{4,8}$/, "HSN/SAC code must be 4-8 digits")),
  gstRate: z
    .number()
    .refine((r) => GST_RATES.includes(r), `GST rate must be one of ${GST_RATES.join(", ")}`)
    .default(0),
  stock: z.number().int().nullable().optional(),
  lowStockAt: z.number().int().min(0).nullable().optional(),
  imageUrl: optional(z.string().url().max(500)),
  showInStore: z.boolean().default(true),
  active: z.boolean().default(true),
});

productsRouter.get("/", async (req, res) => {
  const b = biz(req);
  const { q } = z.object({ q: z.string().optional() }).parse(req.query);
  const products = await prisma.product.findMany({
    where: {
      businessId: b.id,
      active: true,
      ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { category: { contains: q, mode: "insensitive" } }] } : {}),
    },
    orderBy: { name: "asc" },
  });
  res.json(products);
});

productsRouter.post("/", async (req, res) => {
  const b = biz(req);
  const data = productSchema.parse(req.body);
  res.status(201).json(await prisma.product.create({ data: { ...data, businessId: b.id } }));
});

async function findProduct(businessId: string, id: string) {
  const p = await prisma.product.findFirst({ where: { id, businessId } });
  if (!p) throw notFound("Product");
  return p;
}

productsRouter.put("/:id", async (req, res) => {
  const b = biz(req);
  const before = await findProduct(b.id, param(req, "id"));
  const data = productSchema.partial().parse(req.body);
  const after = await prisma.product.update({ where: { id: before.id }, data });
  onStockChanged(b, before, after);
  res.json(after);
});

/** Soft delete so old bills keep their product reference. */
productsRouter.delete("/:id", async (req, res) => {
  const b = biz(req);
  const p = await findProduct(b.id, param(req, "id"));
  await prisma.product.update({ where: { id: p.id }, data: { active: false, showInStore: false } });
  res.json({ ok: true });
});
