/**
 * Phase 97 — WhatsApp Commerce & Catalog Links Engine
 *
 * Zero-dependency WhatsApp commerce toolkit for Indian MSMEs:
 * - Click-to-WhatsApp (wa.me) Product Cards with INR pricing & stock badges
 * - Multi-item Quick-Order Cart Message & Link Builder
 * - Standard Indian UPI Payment Deep-Link Generator (`upi://pay?...`)
 * - 0–100 WhatsApp Commerce Readiness Audit
 * - OWASP formula-safe CSV Catalog Export (ready for WhatsApp Business / Meta Commerce)
 *
 * Stored per-workspace in Prisma `AutomationRule` (type: `WHATSAPP_COMMERCE_CONFIG`).
 */

import { normalizePhone, waDigits } from "./phone.js";

export const WHATSAPP_COMMERCE_RULE_TYPE = "WHATSAPP_COMMERCE_CONFIG";

export interface WhatsAppCommerceConfig {
  enabled: boolean;
  whatsappOrderPhone: string | null;
  upiId: string | null;
  upiPayeeName: string | null;
  catalogHeadline: string;
  defaultGreeting: string;
  includePriceInCard: boolean;
  includeUpiInCart: boolean;
  deliveryNote: string;
  sharedCount: number;
  updatedAt: string;
}

export interface CommerceProductInput {
  id: string;
  name: string;
  description?: string | null;
  price: number; // paise
  stock?: number | null;
  category?: string | null;
}

export interface ProductWhatsAppCard {
  productId: string;
  name: string;
  pricePaise: number;
  priceFormatted: string;
  inStock: boolean;
  message: string;
  clickToOrderUrl: string;
  shareUrl: string;
}

export interface QuickCartItemInput {
  product: CommerceProductInput;
  quantity: number;
}

export interface QuickOrderCartPayload {
  items: { productId: string; name: string; quantity: number; unitPricePaise: number; lineTotalPaise: number }[];
  totalPaise: number;
  totalFormatted: string;
  upiLink: string | null;
  message: string;
  clickToOrderUrl: string;
  shareUrl: string;
}

const UPI_VPA_RE = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/;

export function isValidUpiVpa(vpa: string | null | undefined): boolean {
  if (!vpa) return false;
  return UPI_VPA_RE.test(vpa.trim());
}

export function formatRupeesFromPaise(paise: number): string {
  const safe = Number.isFinite(paise) ? Math.max(0, Math.round(paise)) : 0;
  const rupees = safe / 100;
  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: safe % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rupees);
  return `₹${formatted}`;
}

export function buildDefaultCommerceConfig(nowIso = new Date().toISOString()): WhatsAppCommerceConfig {
  return {
    enabled: true,
    whatsappOrderPhone: null,
    upiId: null,
    upiPayeeName: null,
    catalogHeadline: "Order directly on WhatsApp",
    defaultGreeting: "Namaste! I would like to order from {business}:",
    includePriceInCard: true,
    includeUpiInCart: true,
    deliveryNote: "Same-day local delivery & store pickup available.",
    sharedCount: 0,
    updatedAt: nowIso,
  };
}

export function normalizeCommerceConfig(raw: unknown): WhatsAppCommerceConfig {
  const def = buildDefaultCommerceConfig();
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};

  const rawPhone = typeof obj.whatsappOrderPhone === "string" ? obj.whatsappOrderPhone.trim().slice(0, 20) : "";
  const rawUpi = typeof obj.upiId === "string" ? obj.upiId.trim().slice(0, 100) : "";
  const rawPayee = typeof obj.upiPayeeName === "string" ? obj.upiPayeeName.trim().slice(0, 80) : "";
  const rawHeadline = typeof obj.catalogHeadline === "string" && obj.catalogHeadline.trim()
    ? obj.catalogHeadline.trim().slice(0, 120)
    : def.catalogHeadline;
  const rawGreeting = typeof obj.defaultGreeting === "string" && obj.defaultGreeting.trim()
    ? obj.defaultGreeting.trim().slice(0, 300)
    : def.defaultGreeting;
  const rawDelivery = typeof obj.deliveryNote === "string"
    ? obj.deliveryNote.trim().slice(0, 200)
    : def.deliveryNote;
  const sharedCount =
    typeof obj.sharedCount === "number" && Number.isFinite(obj.sharedCount)
      ? Math.max(0, Math.round(obj.sharedCount))
      : 0;

  return {
    enabled: typeof obj.enabled === "boolean" ? obj.enabled : def.enabled,
    whatsappOrderPhone: rawPhone.length >= 8 ? rawPhone : null,
    upiId: isValidUpiVpa(rawUpi) ? rawUpi : null,
    upiPayeeName: rawPayee || null,
    catalogHeadline: rawHeadline,
    defaultGreeting: rawGreeting,
    includePriceInCard: typeof obj.includePriceInCard === "boolean" ? obj.includePriceInCard : def.includePriceInCard,
    includeUpiInCart: typeof obj.includeUpiInCart === "boolean" ? obj.includeUpiInCart : def.includeUpiInCart,
    deliveryNote: rawDelivery,
    sharedCount,
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : def.updatedAt,
  };
}

export function buildUpiDeepLink(args: {
  upiId: string | null | undefined;
  payeeName: string;
  amountPaise: number;
  note?: string;
}): string | null {
  if (!isValidUpiVpa(args.upiId)) return null;
  const pa = args.upiId!.trim();
  const pn = args.payeeName.trim().slice(0, 60) || "Merchant";
  const amountRupees = (Math.max(0, Math.round(args.amountPaise)) / 100).toFixed(2);
  const tn = (args.note || `Order payment to ${pn}`).trim().slice(0, 80);

  const params = new URLSearchParams({
    pa,
    pn,
    cu: "INR",
    tn,
  });
  if (args.amountPaise > 0) {
    params.set("am", amountRupees);
  }
  return `upi://pay?${params.toString()}`;
}

function buildWaUrl(phone: string | null | undefined, text: string): string {
  const normalized = phone ? (normalizePhone(phone) ?? phone) : "";
  const digits = normalized ? waDigits(normalized) : "";
  const encoded = encodeURIComponent(text);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildProductWhatsAppCard(args: {
  product: CommerceProductInput;
  businessName: string;
  businessPhone?: string | null;
  storeUrl?: string | null;
  config: WhatsAppCommerceConfig;
}): ProductWhatsAppCard {
  const { product, businessName, businessPhone, storeUrl, config } = args;
  const priceFormatted = formatRupeesFromPaise(product.price);
  const inStock = product.stock === null || product.stock === undefined || product.stock > 0;
  const targetPhone = config.whatsappOrderPhone || businessPhone || null;

  const lines: string[] = [`*${product.name}* — ${businessName}`];
  if (config.includePriceInCard) {
    lines.push(`Price: ${priceFormatted}${inStock ? " (In Stock)" : " (Currently Out of Stock)"}`);
  }
  if (product.description?.trim()) {
    lines.push(product.description.trim().slice(0, 160));
  }
  if (config.deliveryNote) {
    lines.push(config.deliveryNote);
  }
  if (storeUrl) {
    lines.push(`Shop online: ${storeUrl}`);
  }
  const shareMessage = lines.join("\n");

  const orderInquiry = `Hi ${businessName}, I want to order *${product.name}* (${priceFormatted}). Please confirm availability!`;

  return {
    productId: product.id,
    name: product.name,
    pricePaise: product.price,
    priceFormatted,
    inStock,
    message: shareMessage,
    clickToOrderUrl: buildWaUrl(targetPhone, orderInquiry),
    shareUrl: `https://wa.me/?text=${encodeURIComponent(shareMessage)}`,
  };
}

export function buildQuickOrderCartMessage(args: {
  items: QuickCartItemInput[];
  businessName: string;
  businessPhone?: string | null;
  storeUrl?: string | null;
  customerName?: string | null;
  config: WhatsAppCommerceConfig;
}): QuickOrderCartPayload {
  const { businessName, businessPhone, storeUrl, customerName, config } = args;
  const normalizedItems = args.items
    .filter((i) => i.quantity > 0)
    .slice(0, 25)
    .map((i) => {
      const qty = Math.min(999, Math.max(1, Math.round(i.quantity)));
      const lineTotalPaise = qty * Math.max(0, Math.round(i.product.price));
      return {
        productId: i.product.id,
        name: i.product.name,
        quantity: qty,
        unitPricePaise: i.product.price,
        lineTotalPaise,
      };
    });

  const totalPaise = normalizedItems.reduce((sum, i) => sum + i.lineTotalPaise, 0);
  const totalFormatted = formatRupeesFromPaise(totalPaise);

  const upiLink = config.includeUpiInCart
    ? buildUpiDeepLink({
        upiId: config.upiId,
        payeeName: config.upiPayeeName || businessName,
        amountPaise: totalPaise,
        note: `${businessName} WhatsApp Order`,
      })
    : null;

  const greeting = config.defaultGreeting.replace("{business}", businessName);
  const lines: string[] = [
    customerName?.trim() ? `Namaste ${customerName.trim()} ji! Here is your order summary from *${businessName}*:` : greeting,
    "",
  ];
  for (const item of normalizedItems) {
    lines.push(`• ${item.name} × ${item.quantity} = ${formatRupeesFromPaise(item.lineTotalPaise)}`);
  }
  lines.push("", `*Total: ${totalFormatted}*`);
  if (upiLink) {
    lines.push(`Pay via UPI (${config.upiId}): ${upiLink}`);
  }
  if (config.deliveryNote) {
    lines.push(config.deliveryNote);
  }
  if (storeUrl) {
    lines.push(`Full catalog: ${storeUrl}`);
  }

  const message = lines.join("\n");
  const targetPhone = config.whatsappOrderPhone || businessPhone || null;

  return {
    items: normalizedItems,
    totalPaise,
    totalFormatted,
    upiLink,
    message,
    clickToOrderUrl: buildWaUrl(targetPhone, message),
    shareUrl: `https://wa.me/?text=${encodeURIComponent(message)}`,
  };
}

export function evaluateCatalogCommerceReadiness(args: {
  products: CommerceProductInput[];
  config: WhatsAppCommerceConfig;
  businessPhone?: string | null;
  storeSlug?: string | null;
}) {
  const { products, config, businessPhone, storeSlug } = args;
  const hasOrderPhone = Boolean(config.whatsappOrderPhone || businessPhone);
  const hasUpi = isValidUpiVpa(config.upiId);
  const hasProducts = products.length > 0;
  const hasDescribedProducts = products.some((p) => Boolean(p.description?.trim()));
  const hasStoreLink = Boolean(storeSlug);

  const checks = [
    { key: "order_phone", label: "WhatsApp Order Number Configured", passed: hasOrderPhone, weight: 25 },
    { key: "active_products", label: "Active Catalog Products Available", passed: hasProducts, weight: 25 },
    { key: "upi_vpa", label: "UPI Payment VPA Ready", passed: hasUpi, weight: 20 },
    { key: "store_link", label: "Public Storefront Link Active", passed: hasStoreLink, weight: 15 },
    { key: "descriptions", label: "Product Descriptions Added", passed: hasDescribedProducts, weight: 15 },
  ];

  const score = checks.reduce((sum, c) => sum + (c.passed ? c.weight : 0), 0);

  return {
    score,
    grade: score >= 90 ? "A" : score >= 70 ? "B" : score >= 50 ? "C" : "D",
    checks,
  };
}

function csvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function formatCommerceCatalogCsv(cards: ProductWhatsAppCard[]): string {
  const header = ["Product ID", "Product Name", "Price", "In Stock", "Click-to-WhatsApp Order URL", "Share Message"];
  const lines = [header.map(csvCell).join(",")];
  for (const c of cards) {
    lines.push(
      [c.productId, c.name, c.priceFormatted, c.inStock ? "YES" : "NO", c.clickToOrderUrl, c.message]
        .map(csvCell)
        .join(","),
    );
  }
  return lines.join("\n");
}
