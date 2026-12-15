/**
 * Phase 95 — WhatsApp Transactional Automation Triggers Engine
 *
 * Zero-dependency domain engine for automated Indian MSME transactional WhatsApp alerts:
 * - Order Confirmed
 * - Order Status Update (Accepted / Ready / Delivered)
 * - Invoice Issued (GST / Bill link)
 * - Payment Receipt
 * - Khata Due Reminder (with minimum balance & cooldown guardrails)
 * - Low-Stock Owner Alert
 *
 * Stored per-workspace in Prisma `AutomationRule` (type: `WHATSAPP_TRANSACTIONAL_TRIGGERS`)
 * to avoid schema migrations while staying multi-tenant and auditable.
 */

export const WHATSAPP_TRANSACTIONAL_RULE_TYPE = "WHATSAPP_TRANSACTIONAL_TRIGGERS";

export const TRANSACTIONAL_TRIGGER_KEYS = [
  "ORDER_CONFIRMED",
  "ORDER_STATUS_UPDATE",
  "INVOICE_ISSUED",
  "PAYMENT_RECEIPT",
  "KHATA_DUE_REMINDER",
  "LOW_STOCK_OWNER_ALERT",
] as const;

export type TransactionalTriggerKey = (typeof TRANSACTIONAL_TRIGGER_KEYS)[number];

export type TriggerAudience = "CUSTOMER" | "OWNER";

export interface TransactionalTriggerRule {
  key: TransactionalTriggerKey;
  title: string;
  description: string;
  audience: TriggerAudience;
  enabled: boolean;
  template: string;
  availableTokens: string[];
  respectQuietHours: boolean;
  respectOptOut: boolean;
  cooldownHours: number;
  minAmountPaise: number;
  ownerPhone: string | null;
  sentCount: number;
  lastTriggeredAt: string | null;
  updatedAt: string;
}

export interface WhatsAppTransactionalStore {
  triggers: Record<TransactionalTriggerKey, TransactionalTriggerRule>;
}

export interface TransactionalRenderTokens {
  name?: string;
  business?: string;
  amount?: string | number;
  amountPaise?: number;
  order_no?: string;
  invoice_no?: string;
  status?: string;
  link?: string;
  product?: string;
  stock?: number | string;
  threshold?: number | string;
}

export interface TriggerDispatchDecision {
  allowed: boolean;
  reason:
    | "OK"
    | "TRIGGER_DISABLED"
    | "OPTED_OUT"
    | "QUIET_HOURS_IST"
    | "COOLDOWN_ACTIVE"
    | "BELOW_MIN_AMOUNT";
  detail: string;
}

export function formatInrFromPaise(paise: number): string {
  const safe = Number.isFinite(paise) ? Math.max(0, Math.round(paise)) : 0;
  const rupees = safe / 100;
  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: safe % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rupees);
  return `₹${formatted}`;
}

export function buildDefaultTransactionalTriggers(nowIso = new Date().toISOString()): Record<TransactionalTriggerKey, TransactionalTriggerRule> {
  return {
    ORDER_CONFIRMED: {
      key: "ORDER_CONFIRMED",
      title: "Order Confirmed Alert",
      description: "Instantly confirm new storefront or WhatsApp orders with order number and total.",
      audience: "CUSTOMER",
      enabled: true,
      template:
        "Namaste {name} ji! Your order #{order_no} of {amount} at {business} is confirmed. Track or shop again: {link}",
      availableTokens: ["{name}", "{order_no}", "{amount}", "{business}", "{link}"],
      respectQuietHours: false,
      respectOptOut: true,
      cooldownHours: 0,
      minAmountPaise: 0,
      ownerPhone: null,
      sentCount: 0,
      lastTriggeredAt: null,
      updatedAt: nowIso,
    },
    ORDER_STATUS_UPDATE: {
      key: "ORDER_STATUS_UPDATE",
      title: "Order Status Update",
      description: "Notify customers when their order moves to Accepted, Ready for Pickup, or Delivered.",
      audience: "CUSTOMER",
      enabled: true,
      template:
        "Hi {name} ji, update on your order #{order_no} from {business}: current status is *{status}*. Thank you!",
      availableTokens: ["{name}", "{order_no}", "{status}", "{business}", "{link}"],
      respectQuietHours: false,
      respectOptOut: true,
      cooldownHours: 0,
      minAmountPaise: 0,
      ownerPhone: null,
      sentCount: 0,
      lastTriggeredAt: null,
      updatedAt: nowIso,
    },
    INVOICE_ISSUED: {
      key: "INVOICE_ISSUED",
      title: "GST Bill & Invoice Link",
      description: "Send a digital bill/invoice WhatsApp receipt as soon as an invoice is generated.",
      audience: "CUSTOMER",
      enabled: true,
      template:
        "Namaste {name} ji! Your bill #{invoice_no} for {amount} from {business} is ready. View/Download: {link}",
      availableTokens: ["{name}", "{invoice_no}", "{amount}", "{business}", "{link}"],
      respectQuietHours: false,
      respectOptOut: true,
      cooldownHours: 0,
      minAmountPaise: 0,
      ownerPhone: null,
      sentCount: 0,
      lastTriggeredAt: null,
      updatedAt: nowIso,
    },
    PAYMENT_RECEIPT: {
      key: "PAYMENT_RECEIPT",
      title: "Payment Received Receipt",
      description: "Send an instant payment thank-you receipt when a bill or Khata payment is recorded.",
      audience: "CUSTOMER",
      enabled: true,
      template:
        "Thank you {name} ji! We received {amount} for #{invoice_no} at {business}. Have a great day!",
      availableTokens: ["{name}", "{amount}", "{invoice_no}", "{business}"],
      respectQuietHours: false,
      respectOptOut: true,
      cooldownHours: 0,
      minAmountPaise: 0,
      ownerPhone: null,
      sentCount: 0,
      lastTriggeredAt: null,
      updatedAt: nowIso,
    },
    KHATA_DUE_REMINDER: {
      key: "KHATA_DUE_REMINDER",
      title: "Khata Udhaar Due Reminder",
      description: "Automated polite payment reminder for customers with pending Khata balance above threshold.",
      audience: "CUSTOMER",
      enabled: false,
      template:
        "Namaste {name} ji, gentle reminder from {business} regarding your pending Khata balance of {amount}. View ledger: {link}",
      availableTokens: ["{name}", "{amount}", "{business}", "{link}"],
      respectQuietHours: true,
      respectOptOut: true,
      cooldownHours: 72,
      minAmountPaise: 20_000, // ₹200 default threshold
      ownerPhone: null,
      sentCount: 0,
      lastTriggeredAt: null,
      updatedAt: nowIso,
    },
    LOW_STOCK_OWNER_ALERT: {
      key: "LOW_STOCK_OWNER_ALERT",
      title: "Low-Stock Owner Alert",
      description: "Alert the shop owner on WhatsApp when active product stock drops to or below its reorder level.",
      audience: "OWNER",
      enabled: false,
      template:
        "Low Stock Alert ({business}): *{product}* has only {stock} unit(s) left (reorder level: {threshold}). Please restock soon.",
      availableTokens: ["{business}", "{product}", "{stock}", "{threshold}"],
      respectQuietHours: false,
      respectOptOut: false,
      cooldownHours: 24,
      minAmountPaise: 0,
      ownerPhone: null,
      sentCount: 0,
      lastTriggeredAt: null,
      updatedAt: nowIso,
    },
  };
}

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const n = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function normalizeTransactionalStore(raw: unknown): WhatsAppTransactionalStore {
  const defaults = buildDefaultTransactionalTriggers();
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const rawTriggers =
    obj.triggers && typeof obj.triggers === "object"
      ? (obj.triggers as Record<string, Record<string, unknown>>)
      : {};

  const triggers = {} as Record<TransactionalTriggerKey, TransactionalTriggerRule>;

  for (const key of TRANSACTIONAL_TRIGGER_KEYS) {
    const def = defaults[key];
    const src = rawTriggers[key] && typeof rawTriggers[key] === "object" ? rawTriggers[key] : {};
    const template =
      typeof src.template === "string" && src.template.trim().length >= 5
        ? src.template.trim().slice(0, 1200)
        : def.template;
    const ownerPhone =
      typeof src.ownerPhone === "string" && src.ownerPhone.trim().length >= 8
        ? src.ownerPhone.trim().slice(0, 20)
        : null;

    triggers[key] = {
      ...def,
      enabled: typeof src.enabled === "boolean" ? src.enabled : def.enabled,
      template,
      respectQuietHours:
        typeof src.respectQuietHours === "boolean" ? src.respectQuietHours : def.respectQuietHours,
      respectOptOut:
        def.audience === "OWNER"
          ? false
          : typeof src.respectOptOut === "boolean"
            ? src.respectOptOut
            : def.respectOptOut,
      cooldownHours: clampInt(src.cooldownHours, def.cooldownHours, 0, 720),
      minAmountPaise: clampInt(src.minAmountPaise, def.minAmountPaise, 0, 100_000_000),
      ownerPhone: def.audience === "OWNER" ? ownerPhone : null,
      sentCount: clampInt(src.sentCount, 0, 0, 10_000_000),
      lastTriggeredAt: typeof src.lastTriggeredAt === "string" ? src.lastTriggeredAt : null,
      updatedAt: typeof src.updatedAt === "string" ? src.updatedAt : def.updatedAt,
    };
  }

  return { triggers };
}

export function renderTransactionalMessage(
  template: string,
  tokens: TransactionalRenderTokens,
): string {
  const formattedAmount =
    typeof tokens.amount === "string"
      ? tokens.amount
      : typeof tokens.amount === "number"
        ? formatInrFromPaise(tokens.amount)
        : typeof tokens.amountPaise === "number"
          ? formatInrFromPaise(tokens.amountPaise)
          : "₹0";

  const replacements: Record<string, string> = {
    "{name}": tokens.name?.trim() || "Customer",
    "{business}": tokens.business?.trim() || "Our Shop",
    "{amount}": formattedAmount,
    "{order_no}": tokens.order_no?.trim() || "ORD-1001",
    "{invoice_no}": tokens.invoice_no?.trim() || "INV-1001",
    "{status}": tokens.status?.trim() || "READY",
    "{link}": tokens.link?.trim() || "/s/store",
    "{product}": tokens.product?.trim() || "Product",
    "{stock}": tokens.stock !== undefined ? String(tokens.stock) : "0",
    "{threshold}": tokens.threshold !== undefined ? String(tokens.threshold) : "5",
  };

  let out = template;
  for (const [k, v] of Object.entries(replacements)) {
    out = out.split(k).join(v);
  }
  return out.replace(/\s+\n/g, "\n").trim();
}

export function evaluateTriggerDispatch(args: {
  trigger: TransactionalTriggerRule;
  isOptedOut: boolean;
  inQuietHours: boolean;
  amountPaise?: number;
  lastSentAt?: Date | string | null;
  now?: Date;
}): TriggerDispatchDecision {
  const { trigger, isOptedOut, inQuietHours, amountPaise, lastSentAt } = args;
  const now = args.now ?? new Date();

  if (!trigger.enabled) {
    return { allowed: false, reason: "TRIGGER_DISABLED", detail: `${trigger.title} is currently paused.` };
  }
  if (trigger.audience === "CUSTOMER" && trigger.respectOptOut && isOptedOut) {
    return { allowed: false, reason: "OPTED_OUT", detail: "Recipient opted out via STOP command." };
  }
  if (trigger.respectQuietHours && inQuietHours) {
    return { allowed: false, reason: "QUIET_HOURS_IST", detail: "Paused during IST quiet hours." };
  }
  if (
    trigger.minAmountPaise > 0 &&
    typeof amountPaise === "number" &&
    amountPaise < trigger.minAmountPaise
  ) {
    return {
      allowed: false,
      reason: "BELOW_MIN_AMOUNT",
      detail: `Amount ${formatInrFromPaise(amountPaise)} is below minimum threshold ${formatInrFromPaise(trigger.minAmountPaise)}.`,
    };
  }
  if (trigger.cooldownHours > 0 && lastSentAt) {
    const lastMs = typeof lastSentAt === "string" ? Date.parse(lastSentAt) : lastSentAt.getTime();
    if (Number.isFinite(lastMs)) {
      const elapsedHours = (now.getTime() - lastMs) / 3_600_000;
      if (elapsedHours < trigger.cooldownHours) {
        const remaining = Math.max(1, Math.ceil(trigger.cooldownHours - elapsedHours));
        return {
          allowed: false,
          reason: "COOLDOWN_ACTIVE",
          detail: `Cooldown active (${remaining}h remaining).`,
        };
      }
    }
  }

  return { allowed: true, reason: "OK", detail: "Ready to dispatch." };
}

export function summarizeTransactionalStore(store: WhatsAppTransactionalStore) {
  const list = TRANSACTIONAL_TRIGGER_KEYS.map((k) => store.triggers[k]);
  const enabledCount = list.filter((t) => t.enabled).length;
  const totalSentCount = list.reduce((sum, t) => sum + t.sentCount, 0);
  const customerTriggersEnabled = list.filter((t) => t.audience === "CUSTOMER" && t.enabled).length;
  const ownerTriggersEnabled = list.filter((t) => t.audience === "OWNER" && t.enabled).length;
  return {
    totalTriggers: list.length,
    enabledCount,
    totalSentCount,
    customerTriggersEnabled,
    ownerTriggersEnabled,
  };
}

function csvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export interface TransactionalLogCsvRow {
  createdAt: Date | string;
  kind: string;
  to: string;
  status: string;
  provider: string;
  body: string;
  error?: string | null;
}

export function formatTransactionalLogsCsv(rows: TransactionalLogCsvRow[]): string {
  const header = ["Timestamp", "Trigger Kind", "Recipient", "Status", "Provider", "Message", "Error"];
  const lines = [header.map(csvCell).join(",")];
  for (const r of rows) {
    const ts = r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt);
    lines.push(
      [ts, r.kind, r.to, r.status, r.provider, r.body, r.error ?? ""].map(csvCell).join(","),
    );
  }
  return lines.join("\n");
}
