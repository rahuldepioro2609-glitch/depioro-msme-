import crypto from "node:crypto";
import type { BillingCycle, PlanCode, Prisma, PrismaClient, SubscriptionStatus } from "@prisma/client";
import { publicId } from "./ids.js";
import { adjustCreditsInTx } from "../services/credits.js";

export const SUPPORTED_BILLING_CURRENCIES = ["INR", "USD", "EUR"] as const;
export type BillingCurrency = (typeof SUPPORTED_BILLING_CURRENCIES)[number];

export const STRIPE_SUPPORTED_EVENTS = [
  "checkout.session.completed",
  "invoice.paid",
  "invoice.payment_failed",
  "customer.subscription.updated",
  "customer.subscription.deleted",
] as const;

export type StripeBillingEventType = (typeof STRIPE_SUPPORTED_EVENTS)[number];

const STRIPE_EVENT_SET = new Set<string>(STRIPE_SUPPORTED_EVENTS);
const VALID_PLAN_CODES = new Set<PlanCode>(["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"]);

export const CURRENCY_META: Record<
  BillingCurrency,
  { code: BillingCurrency; symbol: string; locale: string; gateway: "RAZORPAY" | "STRIPE"; label: string }
> = {
  INR: { code: "INR", symbol: "₹", locale: "en-IN", gateway: "RAZORPAY", label: "Indian Rupee (INR)" },
  USD: { code: "USD", symbol: "$", locale: "en-US", gateway: "STRIPE", label: "US Dollar (USD)" },
  EUR: { code: "EUR", symbol: "€", locale: "de-DE", gateway: "STRIPE", label: "Euro (EUR)" },
};

/**
 * Canonical international SaaS price table in minor units (cents for USD/EUR, paise for INR).
 * Designed with clean international SaaS price points (~17% annual discount).
 */
export const INTERNATIONAL_PLAN_PRICES: Record<
  "USD" | "EUR",
  Record<PlanCode, { monthly: number; annual: number }>
> = {
  USD: {
    FREE: { monthly: 0, annual: 0 },
    STARTER: { monthly: 1900, annual: 19000 },
    PROFESSIONAL: { monthly: 4900, annual: 49000 },
    BUSINESS: { monthly: 9900, annual: 99000 },
  },
  EUR: {
    FREE: { monthly: 0, annual: 0 },
    STARTER: { monthly: 1700, annual: 17000 },
    PROFESSIONAL: { monthly: 4500, annual: 45000 },
    BUSINESS: { monthly: 8900, annual: 89000 },
  },
};

export function normalizeBillingCurrency(raw: string | null | undefined): BillingCurrency {
  const up = String(raw ?? "INR").trim().toUpperCase();
  if (up === "USD" || up === "EUR" || up === "INR") return up;
  return "INR";
}

export function isStripeBillingEvent(eventType: string): eventType is StripeBillingEventType {
  return STRIPE_EVENT_SET.has(eventType);
}

/** Formats minor units (paise/cents) cleanly without floating-point rounding drift. */
export function formatMinorCurrency(amountMinor: number, currency: BillingCurrency): string {
  const safe = Math.max(0, Math.round(amountMinor));
  const major = safe / 100;
  const meta = CURRENCY_META[currency];
  if (currency === "INR") {
    return `${meta.symbol}${major.toLocaleString("en-IN", { minimumFractionDigits: safe % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
  }
  return `${meta.symbol}${major.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export interface MultiCurrencyPlanInput {
  id: string;
  code: PlanCode;
  name: string;
  tagline: string;
  monthlyPrice: number;
  annualPrice: number;
  monthlyCredits: number;
  maxBusinesses: number;
  features?: unknown;
}

export interface MultiCurrencyPlanQuote {
  planId: string;
  planCode: PlanCode;
  name: string;
  tagline: string;
  currency: BillingCurrency;
  symbol: string;
  gateway: "RAZORPAY" | "STRIPE";
  billingCycle: BillingCycle;
  amountMinor: number;
  formattedAmount: string;
  monthlyCredits: number;
  maxBusinesses: number;
}

export function resolveMultiCurrencyPlanQuote(
  plan: MultiCurrencyPlanInput,
  currency: BillingCurrency,
  billingCycle: BillingCycle,
): MultiCurrencyPlanQuote {
  const meta = CURRENCY_META[currency];
  const amountMinor =
    currency === "INR"
      ? billingCycle === "ANNUAL"
        ? plan.annualPrice
        : plan.monthlyPrice
      : billingCycle === "ANNUAL"
        ? INTERNATIONAL_PLAN_PRICES[currency][plan.code].annual
        : INTERNATIONAL_PLAN_PRICES[currency][plan.code].monthly;

  return {
    planId: plan.id,
    planCode: plan.code,
    name: plan.name,
    tagline: plan.tagline,
    currency,
    symbol: meta.symbol,
    gateway: meta.gateway,
    billingCycle,
    amountMinor,
    formattedAmount: formatMinorCurrency(amountMinor, currency),
    monthlyCredits: plan.monthlyCredits,
    maxBusinesses: plan.maxBusinesses,
  };
}

export function buildMultiCurrencyCatalog(
  plans: MultiCurrencyPlanInput[],
  currency: BillingCurrency,
): {
  currency: BillingCurrency;
  meta: (typeof CURRENCY_META)[BillingCurrency];
  monthly: MultiCurrencyPlanQuote[];
  annual: MultiCurrencyPlanQuote[];
} {
  return {
    currency,
    meta: CURRENCY_META[currency],
    monthly: plans.map((p) => resolveMultiCurrencyPlanQuote(p, currency, "MONTHLY")),
    annual: plans.map((p) => resolveMultiCurrencyPlanQuote(p, currency, "ANNUAL")),
  };
}

/**
 * Constant-time Stripe-Signature (`t=...,v1=...`) verifier with replay-window enforcement (default 300s).
 * Supports multiple `v1=` signatures in the same header for zero-downtime Stripe webhook secret rotation.
 */
export function verifyStripeWebhookSignature(
  rawBody: Buffer | string,
  stripeSignatureHeader: string,
  webhookSecret: string,
  toleranceSec = 300,
  nowSec = Math.floor(Date.now() / 1000),
): { valid: boolean; reason?: string; timestamp?: number } {
  if (!webhookSecret) return { valid: false, reason: "Missing STRIPE_WEBHOOK_SECRET" };
  if (!stripeSignatureHeader) return { valid: false, reason: "Missing Stripe-Signature header" };

  const parts = stripeSignatureHeader.split(",").map((s) => s.trim());
  let timestamp: number | null = null;
  const v1Sigs: string[] = [];

  for (const part of parts) {
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key === "t") {
      const parsed = Number(val);
      if (Number.isInteger(parsed) && parsed > 0) timestamp = parsed;
    } else if (key === "v1" && val.length > 0) {
      v1Sigs.push(val);
    }
  }

  if (timestamp === null || v1Sigs.length === 0) {
    return { valid: false, reason: "Malformed Stripe-Signature header" };
  }

  if (Math.abs(nowSec - timestamp) > toleranceSec) {
    return { valid: false, reason: "Stripe webhook timestamp outside replay tolerance window", timestamp };
  }

  const payloadString = Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : rawBody;
  const expectedHex = crypto
    .createHmac("sha256", webhookSecret)
    .update(`${timestamp}.${payloadString}`)
    .digest("hex");
  const expectedBuf = Buffer.from(expectedHex, "utf8");

  for (const sig of v1Sigs) {
    try {
      const providedBuf = Buffer.from(sig, "utf8");
      if (providedBuf.length === expectedBuf.length && crypto.timingSafeEqual(expectedBuf, providedBuf)) {
        return { valid: true, timestamp };
      }
    } catch {
      // continue checking remaining v1 signatures
    }
  }

  return { valid: false, reason: "Stripe webhook HMAC signature mismatch", timestamp };
}

export interface StripeCheckoutCreateInput {
  secretKey: string;
  businessId: string;
  businessName: string;
  customerEmail?: string | null;
  planCode: PlanCode;
  planName: string;
  billingCycle: BillingCycle;
  currency: "USD" | "EUR";
  amountMinor: number;
  successUrl: string;
  cancelUrl: string;
  idempotencyKey: string;
}

export interface StripeCheckoutSessionResult {
  sandbox: boolean;
  sessionId: string;
  checkoutUrl: string;
  amountMinor: number;
  currency: "USD" | "EUR";
}

/**
 * Zero-dependency Stripe Checkout Session creator using native fetch (with 10s AbortController timeout)
 * and automatic sandbox fallback when STRIPE_SECRET_KEY is not configured.
 */
export async function createStripeCheckoutSession(
  input: StripeCheckoutCreateInput,
): Promise<StripeCheckoutSessionResult> {
  if (!input.secretKey) {
    const sessionId = `cs_sandbox_${publicId(14)}`;
    return {
      sandbox: true,
      sessionId,
      checkoutUrl: `${input.successUrl.split("?")[0]}?stripe_sandbox=${sessionId}`,
      amountMinor: input.amountMinor,
      currency: input.currency,
    };
  }

  const form = new URLSearchParams();
  form.set("mode", "subscription");
  form.set("success_url", input.successUrl);
  form.set("cancel_url", input.cancelUrl);
  if (input.customerEmail) form.set("customer_email", input.customerEmail);
  form.set("client_reference_id", input.businessId);
  form.set("line_items[0][price_data][currency]", input.currency.toLowerCase());
  form.set("line_items[0][price_data][unit_amount]", String(input.amountMinor));
  form.set("line_items[0][price_data][recurring][interval]", input.billingCycle === "ANNUAL" ? "year" : "month");
  form.set("line_items[0][price_data][product_data][name]", `DEPIORO AI — ${input.planName} (${input.billingCycle})`);
  form.set("line_items[0][quantity]", "1");
  form.set("metadata[businessId]", input.businessId);
  form.set("metadata[planCode]", input.planCode);
  form.set("metadata[billingCycle]", input.billingCycle);
  form.set("metadata[currency]", input.currency);
  form.set("subscription_data[metadata][businessId]", input.businessId);
  form.set("subscription_data[metadata][planCode]", input.planCode);
  form.set("subscription_data[metadata][billingCycle]", input.billingCycle);
  form.set("subscription_data[metadata][currency]", input.currency);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "Idempotency-Key": input.idempotencyKey,
      },
      body: form.toString(),
      signal: controller.signal,
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Stripe Checkout API error (${res.status}): ${errText.slice(0, 200)}`);
    }
    const json = (await res.json()) as { id: string; url: string };
    return {
      sandbox: false,
      sessionId: json.id,
      checkoutUrl: json.url,
      amountMinor: input.amountMinor,
      currency: input.currency,
    };
  } finally {
    clearTimeout(timer);
  }
}

export interface ParsedStripeWebhookEvent {
  eventId: string;
  eventType: StripeBillingEventType;
  stripeSessionId: string | null;
  stripeSubId: string | null;
  stripePaymentIntentId: string | null;
  businessId: string | null;
  planCode: PlanCode | null;
  billingCycle: BillingCycle;
  currency: BillingCurrency;
  amountMinor: number;
  periodStart: Date | null;
  periodEnd: Date | null;
  stripeStatus: string | null;
}

function toRec(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function readStr(r: Record<string, unknown>, k: string): string | null {
  const v = r[k];
  return typeof v === "string" && v.trim().length > 0 ? v.trim() : null;
}

function readNum(r: Record<string, unknown>, k: string): number | null {
  const v = r[k];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function epochToDate(v: number | null): Date | null {
  if (v === null || v <= 0) return null;
  const d = new Date(v > 1e12 ? v : v * 1000);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function parseStripeWebhookEvent(body: unknown): ParsedStripeWebhookEvent | null {
  const root = toRec(body);
  const eventType = readStr(root, "type");
  if (!eventType || !isStripeBillingEvent(eventType)) return null;

  const dataObj = toRec(toRec(root.data).object);
  const meta = toRec(dataObj.metadata);
  const subDetailsMeta = toRec(toRec(dataObj.subscription_details).metadata);
  const mergedMeta = { ...subDetailsMeta, ...meta };

  const rawPlan = readStr(mergedMeta, "planCode")?.toUpperCase() ?? null;
  const planCode = rawPlan && VALID_PLAN_CODES.has(rawPlan as PlanCode) ? (rawPlan as PlanCode) : null;

  const rawCycle = readStr(mergedMeta, "billingCycle")?.toUpperCase() ?? null;
  const billingCycle: BillingCycle = rawCycle === "ANNUAL" ? "ANNUAL" : "MONTHLY";

  const currency = normalizeBillingCurrency(readStr(dataObj, "currency") ?? readStr(mergedMeta, "currency") ?? "USD");
  const amountMinor = Math.max(
    0,
    Math.round(readNum(dataObj, "amount_total") ?? readNum(dataObj, "amount_paid") ?? readNum(dataObj, "amount_due") ?? 0),
  );

  const objectId = readStr(dataObj, "id");
  const stripeSessionId = eventType === "checkout.session.completed" ? objectId : null;
  const stripeSubId =
    eventType.startsWith("customer.subscription.")
      ? objectId
      : readStr(dataObj, "subscription");
  const stripePaymentIntentId =
    readStr(dataObj, "payment_intent") ?? (eventType === "invoice.paid" ? objectId : null);

  return {
    eventId: readStr(root, "id") ?? `evt_${eventType}_${objectId ?? Date.now()}`,
    eventType,
    stripeSessionId,
    stripeSubId,
    stripePaymentIntentId,
    businessId: readStr(mergedMeta, "businessId") ?? readStr(dataObj, "client_reference_id"),
    planCode,
    billingCycle,
    currency,
    amountMinor,
    periodStart: epochToDate(readNum(dataObj, "current_period_start") ?? readNum(dataObj, "period_start")),
    periodEnd: epochToDate(readNum(dataObj, "current_period_end") ?? readNum(dataObj, "period_end")),
    stripeStatus: readStr(dataObj, "status"),
  };
}

export interface ProcessStripeWebhookResult {
  handled: boolean;
  alreadyProcessed: boolean;
  reason?: string;
  eventType: StripeBillingEventType;
  businessId: string | null;
  currency: BillingCurrency;
  nextStatus: SubscriptionStatus | null;
  creditsGranted: number;
  balanceAfter: number | null;
  paymentId: string | null;
  invoiceNumber: string | null;
}

/**
 * Atomically processes Stripe multi-currency billing webhooks inside one Prisma $transaction.
 * Deduplicates payments by `stripeSessionId` / `stripePaymentIntentId` so webhook retries never double-credit.
 */
export async function processStripeWebhookEventAtomic(
  db: Pick<PrismaClient, "$transaction">,
  parsed: ParsedStripeWebhookEvent,
  opts?: { actorId?: string | null; sandbox?: boolean; now?: Date },
): Promise<ProcessStripeWebhookResult> {
  const now = opts?.now ?? new Date();
  const provider = opts?.sandbox ? "STRIPE_SANDBOX" : "STRIPE";

  return db.$transaction(async (tx) => {
    let businessId = parsed.businessId;
    let existingSub = parsed.stripeSubId
      ? await tx.subscription.findFirst({
          where: { razorpaySubId: parsed.stripeSubId },
          include: { plan: true },
        })
      : null;

    if (!existingSub && businessId) {
      existingSub = await tx.subscription.findUnique({
        where: { businessId },
        include: { plan: true },
      });
    }
    if (!businessId && existingSub) {
      businessId = existingSub.businessId;
    }

    if (!businessId) {
      return {
        handled: false,
        alreadyProcessed: false,
        reason: "Could not resolve businessId from Stripe webhook metadata or subscription link",
        eventType: parsed.eventType,
        businessId: null,
        currency: parsed.currency,
        nextStatus: null,
        creditsGranted: 0,
        balanceAfter: null,
        paymentId: null,
        invoiceNumber: null,
      };
    }

    // 1. Settlement events (checkout.session.completed | invoice.paid)
    if (parsed.eventType === "checkout.session.completed" || parsed.eventType === "invoice.paid") {
      const dedupeKey = parsed.stripePaymentIntentId ?? parsed.stripeSessionId;
      if (dedupeKey) {
        const alreadyPaid = await tx.payment.findFirst({
          where: {
            businessId,
            status: "PAID",
            OR: [{ razorpayPaymentId: dedupeKey }, { razorpayOrderId: dedupeKey }],
          },
        });
        if (alreadyPaid) {
          return {
            handled: true,
            alreadyProcessed: true,
            reason: "Stripe payment already settled",
            eventType: parsed.eventType,
            businessId,
            currency: parsed.currency,
            nextStatus: existingSub?.status ?? "ACTIVE",
            creditsGranted: 0,
            balanceAfter: null,
            paymentId: alreadyPaid.id,
            invoiceNumber: alreadyPaid.invoiceNumber,
          };
        }
      }

      const targetPlanCode: PlanCode = parsed.planCode ?? existingSub?.plan.code ?? "STARTER";
      const plan = await tx.plan.findUnique({ where: { code: targetPlanCode } });
      if (!plan) throw new Error(`Plan ${targetPlanCode} not found`);

      const periodDays = parsed.billingCycle === "ANNUAL" ? 365 : 30;
      const periodStart = parsed.periodStart ?? now;
      const periodEnd = parsed.periodEnd ?? new Date(periodStart.getTime() + periodDays * 86400_000);
      const invoiceNumber = `DEP-INTL-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}-${publicId(5).toUpperCase()}`;

      const sub = await tx.subscription.upsert({
        where: { businessId },
        update: {
          planId: plan.id,
          billingCycle: parsed.billingCycle,
          status: "ACTIVE",
          ...(parsed.stripeSubId ? { razorpaySubId: parsed.stripeSubId } : {}),
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
          cancelAtPeriodEnd: false,
        },
        create: {
          businessId,
          planId: plan.id,
          billingCycle: parsed.billingCycle,
          status: "ACTIVE",
          razorpaySubId: parsed.stripeSubId,
          currentPeriodStart: periodStart,
          currentPeriodEnd: periodEnd,
        },
        include: { plan: true },
      });

      const orderRef = parsed.stripeSessionId ?? `stripe_${publicId(12)}`;
      const paymentRef = parsed.stripePaymentIntentId ?? `pi_${publicId(12)}`;

      const existingCreatedPayment = parsed.stripeSessionId
        ? await tx.payment.findUnique({ where: { razorpayOrderId: parsed.stripeSessionId } })
        : null;

      const payment = existingCreatedPayment
        ? await tx.payment.update({
            where: { id: existingCreatedPayment.id },
            data: {
              subscriptionId: sub.id,
              provider,
              razorpayPaymentId: paymentRef,
              amount: parsed.amountMinor > 0 ? parsed.amountMinor : existingCreatedPayment.amount,
              currency: parsed.currency,
              status: "PAID",
              invoiceNumber,
              paidAt: now,
            },
          })
        : await tx.payment.create({
            data: {
              businessId,
              subscriptionId: sub.id,
              provider,
              razorpayOrderId: orderRef,
              razorpayPaymentId: paymentRef,
              amount: parsed.amountMinor,
              currency: parsed.currency,
              status: "PAID",
              invoiceNumber,
              notes: `${plan.name} (${parsed.billingCycle}) ${parsed.currency} [${plan.code}:${parsed.billingCycle}]`,
              paidAt: now,
            },
          });

      let creditsGranted = 0;
      let balanceAfter: number | null = null;
      if (plan.monthlyCredits > 0) {
        const adj = await adjustCreditsInTx(tx, businessId, plan.monthlyCredits, "PLAN_GRANT", {
          paymentId: payment.id,
          invoiceNumber,
          currency: parsed.currency,
          stripeSessionId: parsed.stripeSessionId,
          stripePaymentIntentId: paymentRef,
          planCode: plan.code,
          billingCycle: parsed.billingCycle,
          source: "STRIPE_WEBHOOK",
          atomicTx: true,
        });
        creditsGranted = plan.monthlyCredits;
        balanceAfter = adj.balanceAfter;
      }

      await tx.notification.create({
        data: {
          businessId,
          title: `${plan.name} (${parsed.currency}) activated`,
          body: `Stripe payment settled (${formatMinorCurrency(payment.amount, parsed.currency)}). +${creditsGranted} AI credits added atomically.`,
          type: "SUCCESS",
          link: "/billing",
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: opts?.actorId ?? null,
          businessId,
          action: "STRIPE_PAYMENT_SETTLED",
          targetType: "Payment",
          targetId: payment.id,
          meta: {
            eventType: parsed.eventType,
            provider,
            currency: parsed.currency,
            amountMinor: payment.amount,
            planCode: plan.code,
            billingCycle: parsed.billingCycle,
            invoiceNumber,
            creditsGranted,
            balanceAfter,
            atomicTx: true,
          } as Prisma.InputJsonValue,
        },
      });

      return {
        handled: true,
        alreadyProcessed: false,
        eventType: parsed.eventType,
        businessId,
        currency: parsed.currency,
        nextStatus: "ACTIVE",
        creditsGranted,
        balanceAfter,
        paymentId: payment.id,
        invoiceNumber,
      };
    }

    // 2. Lifecycle failure / cancellation events
    if (!existingSub) {
      return {
        handled: false,
        alreadyProcessed: false,
        reason: "No workspace subscription found to transition",
        eventType: parsed.eventType,
        businessId,
        currency: parsed.currency,
        nextStatus: null,
        creditsGranted: 0,
        balanceAfter: null,
        paymentId: null,
        invoiceNumber: null,
      };
    }

    let nextStatus: SubscriptionStatus = existingSub.status;
    let cancelAtPeriodEnd = existingSub.cancelAtPeriodEnd;
    let notifTitle = "Stripe subscription updated";
    let notifType: "INFO" | "WARNING" | "ERROR" = "INFO";

    if (parsed.eventType === "invoice.payment_failed") {
      nextStatus = "PAST_DUE";
      notifTitle = "International payment failed";
      notifType = "ERROR";
    } else if (parsed.eventType === "customer.subscription.deleted") {
      nextStatus = "CANCELLED";
      cancelAtPeriodEnd = true;
      notifTitle = "International subscription cancelled";
      notifType = "INFO";
    } else if (parsed.eventType === "customer.subscription.updated") {
      const st = (parsed.stripeStatus ?? "").toLowerCase();
      if (st === "active") nextStatus = "ACTIVE";
      else if (st === "trialing") nextStatus = "TRIALING";
      else if (st === "past_due" || st === "unpaid") nextStatus = "PAST_DUE";
      else if (st === "canceled" || st === "cancelled") {
        nextStatus = "CANCELLED";
        cancelAtPeriodEnd = true;
      }
    }

    await tx.subscription.update({
      where: { id: existingSub.id },
      data: {
        status: nextStatus,
        cancelAtPeriodEnd,
        ...(parsed.periodStart ? { currentPeriodStart: parsed.periodStart } : {}),
        ...(parsed.periodEnd ? { currentPeriodEnd: parsed.periodEnd } : {}),
      },
    });

    await tx.notification.create({
      data: {
        businessId,
        title: notifTitle,
        body: `Stripe lifecycle event (${parsed.eventType}) updated subscription status to ${nextStatus}.`,
        type: notifType,
        link: "/billing",
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: opts?.actorId ?? null,
        businessId,
        action: "STRIPE_SUBSCRIPTION_LIFECYCLE",
        targetType: "Subscription",
        targetId: existingSub.id,
        meta: {
          eventType: parsed.eventType,
          provider,
          currency: parsed.currency,
          previousStatus: existingSub.status,
          nextStatus,
        } as Prisma.InputJsonValue,
      },
    });

    return {
      handled: true,
      alreadyProcessed: false,
      eventType: parsed.eventType,
      businessId,
      currency: parsed.currency,
      nextStatus,
      creditsGranted: 0,
      balanceAfter: null,
      paymentId: null,
      invoiceNumber: null,
    };
  });
}

function csvSafeCell(value: unknown): string {
  const raw = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export interface InternationalPaymentRow {
  id: string;
  invoiceNumber: string | null;
  provider: string;
  currency: string;
  amount: number;
  status: string;
  notes: string | null;
  paidAt: Date | string | null;
  createdAt: Date | string;
}

/** OWASP formula-safe CSV export of multi-currency international billing payments. */
export function formatInternationalBillingCsv(payments: InternationalPaymentRow[]): string {
  const header = [
    "Payment ID",
    "Invoice Number",
    "Gateway",
    "Currency",
    "Amount",
    "Status",
    "Description",
    "Date",
  ].join(",");

  const lines = payments.map((p) =>
    [
      csvSafeCell(p.id),
      csvSafeCell(p.invoiceNumber ?? ""),
      csvSafeCell(p.provider),
      csvSafeCell(p.currency),
      csvSafeCell((p.amount / 100).toFixed(2)),
      csvSafeCell(p.status),
      csvSafeCell(p.notes ?? ""),
      csvSafeCell(new Date(p.paidAt ?? p.createdAt).toISOString()),
    ].join(","),
  );

  return [header, ...lines].join("\n");
}
