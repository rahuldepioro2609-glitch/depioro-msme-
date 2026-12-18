import crypto from "node:crypto";
import type { BillingCycle, PlanCode, Prisma, PrismaClient, SubscriptionStatus } from "@prisma/client";
import { publicId } from "./ids.js";
import { adjustCreditsInTx } from "../services/credits.js";

export const RAZORPAY_SUBSCRIPTION_EVENTS = [
  "subscription.authenticated",
  "subscription.activated",
  "subscription.charged",
  "subscription.pending",
  "subscription.halted",
  "subscription.paused",
  "subscription.resumed",
  "subscription.cancelled",
  "subscription.completed",
] as const;

export type RazorpaySubscriptionEventType = (typeof RAZORPAY_SUBSCRIPTION_EVENTS)[number];

const SUBSCRIPTION_EVENT_SET = new Set<string>(RAZORPAY_SUBSCRIPTION_EVENTS);
const VALID_PLAN_CODES = new Set<PlanCode>(["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"]);

export function isRazorpaySubscriptionEvent(eventType: string): eventType is RazorpaySubscriptionEventType {
  return SUBSCRIPTION_EVENT_SET.has(eventType);
}

/** Constant-time HMAC-SHA256 verification for Razorpay webhook X-Razorpay-Signature header. */
export function verifyRazorpayWebhookSignature(
  rawBody: Buffer | string,
  providedSignature: string,
  webhookSecret: string,
): boolean {
  if (!webhookSecret || !providedSignature) return false;
  try {
    const expected = crypto.createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(providedSignature.trim(), "utf8");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export interface ParsedRazorpaySubscriptionWebhook {
  eventType: RazorpaySubscriptionEventType;
  razorpaySubId: string | null;
  razorpayPaymentId: string | null;
  razorpayOrderId: string | null;
  businessId: string | null;
  planCode: PlanCode | null;
  billingCycle: BillingCycle | null;
  amountPaise: number;
  currency: string;
  periodStart: Date | null;
  periodEnd: Date | null;
  paidCount: number | null;
  remainingCount: number | null;
  razorpayStatus: string | null;
}

function toRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === "object" && !Array.isArray(val) ? (val as Record<string, unknown>) : {};
}

function readStr(obj: Record<string, unknown>, key: string): string | null {
  const v = obj[key];
  return typeof v === "string" && v.trim().length > 0 ? v.trim() : null;
}

function readNum(obj: Record<string, unknown>, key: string): number | null {
  const v = obj[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function epochToDate(epochSec: number | null): Date | null {
  if (epochSec === null || epochSec <= 0) return null;
  // Handle both Unix seconds and milliseconds safely
  const ms = epochSec > 1e12 ? epochSec : epochSec * 1000;
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Extracts normalized subscription + payment fields from a Razorpay webhook JSON payload. */
export function parseRazorpaySubscriptionWebhook(body: unknown): ParsedRazorpaySubscriptionWebhook | null {
  const root = toRecord(body);
  const eventType = readStr(root, "event");
  if (!eventType || !isRazorpaySubscriptionEvent(eventType)) return null;

  const payload = toRecord(root.payload);
  const subEntity = toRecord(toRecord(payload.subscription).entity);
  const payEntity = toRecord(toRecord(payload.payment).entity);
  const subNotes = toRecord(subEntity.notes);
  const payNotes = toRecord(payEntity.notes);

  const rawPlanCode = (readStr(subNotes, "planCode") ?? readStr(payNotes, "planCode"))?.toUpperCase() ?? null;
  const planCode = rawPlanCode && VALID_PLAN_CODES.has(rawPlanCode as PlanCode) ? (rawPlanCode as PlanCode) : null;

  const rawCycle = (readStr(subNotes, "billingCycle") ?? readStr(payNotes, "billingCycle"))?.toUpperCase() ?? null;
  const billingCycle: BillingCycle | null =
    rawCycle === "ANNUAL" || rawCycle === "MONTHLY" ? rawCycle : null;

  const amountPaise = Math.max(0, Math.round(readNum(payEntity, "amount") ?? readNum(subEntity, "amount") ?? 0));
  const currency = (readStr(payEntity, "currency") ?? readStr(subEntity, "currency") ?? "INR").toUpperCase();

  return {
    eventType,
    razorpaySubId: readStr(subEntity, "id") ?? readStr(payEntity, "subscription_id"),
    razorpayPaymentId: readStr(payEntity, "id"),
    razorpayOrderId: readStr(payEntity, "order_id"),
    businessId: readStr(subNotes, "businessId") ?? readStr(payNotes, "businessId"),
    planCode,
    billingCycle,
    amountPaise,
    currency,
    periodStart: epochToDate(readNum(subEntity, "current_start")),
    periodEnd: epochToDate(readNum(subEntity, "current_end")),
    paidCount: readNum(subEntity, "paid_count"),
    remainingCount: readNum(subEntity, "remaining_count"),
    razorpayStatus: readStr(subEntity, "status"),
  };
}

export interface SubscriptionTransitionSpec {
  nextStatus: SubscriptionStatus | null;
  cancelAtPeriodEnd: boolean | null;
  grantsCredits: boolean;
  notificationType: "INFO" | "SUCCESS" | "WARNING" | "ERROR";
  notificationTitle: string;
  auditAction: string;
  summary: string;
}

/** Pure state-machine mapping each Razorpay subscription webhook event to DEPIORO subscription state. */
export function resolveSubscriptionTransition(eventType: RazorpaySubscriptionEventType): SubscriptionTransitionSpec {
  switch (eventType) {
    case "subscription.authenticated":
      return {
        nextStatus: null,
        cancelAtPeriodEnd: false,
        grantsCredits: false,
        notificationType: "INFO",
        notificationTitle: "Autopay mandate authorized",
        auditAction: "SUBSCRIPTION_MANDATE_AUTHENTICATED",
        summary: "Razorpay recurring mandate authorized and linked to workspace.",
      };
    case "subscription.activated":
      return {
        nextStatus: "ACTIVE",
        cancelAtPeriodEnd: false,
        grantsCredits: false,
        notificationType: "SUCCESS",
        notificationTitle: "Recurring subscription activated",
        auditAction: "SUBSCRIPTION_LIFECYCLE_ACTIVATED",
        summary: "Recurring subscription is now active.",
      };
    case "subscription.charged":
      return {
        nextStatus: "ACTIVE",
        cancelAtPeriodEnd: false,
        grantsCredits: true,
        notificationType: "SUCCESS",
        notificationTitle: "Subscription renewed & AI credits added",
        auditAction: "SUBSCRIPTION_RENEWAL_CHARGED",
        summary: "Recurring renewal payment succeeded; subscription extended and AI credits granted atomically.",
      };
    case "subscription.pending":
      return {
        nextStatus: "PAST_DUE",
        cancelAtPeriodEnd: null,
        grantsCredits: false,
        notificationType: "WARNING",
        notificationTitle: "Subscription renewal payment pending",
        auditAction: "SUBSCRIPTION_RENEWAL_PENDING",
        summary: "Renewal charge is pending retry. Paid features may degrade if payment fails.",
      };
    case "subscription.halted":
      return {
        nextStatus: "PAST_DUE",
        cancelAtPeriodEnd: null,
        grantsCredits: false,
        notificationType: "ERROR",
        notificationTitle: "Subscription halted — payment failed",
        auditAction: "SUBSCRIPTION_LIFECYCLE_HALTED",
        summary: "All automatic payment retries failed. Workspace entitlements degraded to Free until payment is updated.",
      };
    case "subscription.paused":
      return {
        nextStatus: "PAST_DUE",
        cancelAtPeriodEnd: null,
        grantsCredits: false,
        notificationType: "WARNING",
        notificationTitle: "Subscription paused",
        auditAction: "SUBSCRIPTION_LIFECYCLE_PAUSED",
        summary: "Recurring billing is paused on Razorpay.",
      };
    case "subscription.resumed":
      return {
        nextStatus: "ACTIVE",
        cancelAtPeriodEnd: false,
        grantsCredits: false,
        notificationType: "SUCCESS",
        notificationTitle: "Subscription resumed",
        auditAction: "SUBSCRIPTION_LIFECYCLE_RESUMED",
        summary: "Recurring subscription resumed and workspace entitlements restored.",
      };
    case "subscription.cancelled":
      return {
        nextStatus: "CANCELLED",
        cancelAtPeriodEnd: true,
        grantsCredits: false,
        notificationType: "INFO",
        notificationTitle: "Subscription cancelled",
        auditAction: "SUBSCRIPTION_LIFECYCLE_CANCELLED",
        summary: "Recurring subscription cancelled on Razorpay. Workspace reverts to Free entitlements.",
      };
    case "subscription.completed":
      return {
        nextStatus: "CANCELLED",
        cancelAtPeriodEnd: true,
        grantsCredits: false,
        notificationType: "INFO",
        notificationTitle: "Subscription billing term completed",
        auditAction: "SUBSCRIPTION_LIFECYCLE_COMPLETED",
        summary: "All scheduled billing cycles completed. Renew to continue paid features.",
      };
  }
}

export interface ProcessSubscriptionLifecycleResult {
  handled: boolean;
  alreadyProcessed: boolean;
  reason?: string;
  eventType: RazorpaySubscriptionEventType;
  businessId: string | null;
  subscriptionId: string | null;
  razorpaySubId: string | null;
  previousStatus: SubscriptionStatus | null;
  nextStatus: SubscriptionStatus | null;
  creditsGranted: number;
  balanceAfter: number | null;
  paymentId: string | null;
  invoiceNumber: string | null;
}

/**
 * Atomically applies a Razorpay recurring subscription lifecycle event inside a single Prisma $transaction.
 * - Matches workspace via `Subscription.razorpaySubId` first, then `notes.businessId`.
 * - For `subscription.charged`, deduplicates by `razorpayPaymentId` so webhook replays never double-grant credits.
 */
export async function processRazorpaySubscriptionLifecycleEvent(
  db: Pick<PrismaClient, "$transaction">,
  parsed: ParsedRazorpaySubscriptionWebhook,
  opts?: { actorId?: string | null; source?: "RAZORPAY_WEBHOOK" | "SANDBOX_SIMULATOR"; now?: Date },
): Promise<ProcessSubscriptionLifecycleResult> {
  const now = opts?.now ?? new Date();
  const source = opts?.source ?? "RAZORPAY_WEBHOOK";
  const transition = resolveSubscriptionTransition(parsed.eventType);

  return db.$transaction(async (tx) => {
    let sub = parsed.razorpaySubId
      ? await tx.subscription.findFirst({
          where: { razorpaySubId: parsed.razorpaySubId },
          include: { plan: true },
        })
      : null;

    if (!sub && parsed.businessId) {
      sub = await tx.subscription.findUnique({
        where: { businessId: parsed.businessId },
        include: { plan: true },
      });
    }

    if (!sub) {
      return {
        handled: false,
        alreadyProcessed: false,
        reason: "No matching workspace subscription found for razorpaySubId or businessId",
        eventType: parsed.eventType,
        businessId: parsed.businessId,
        subscriptionId: null,
        razorpaySubId: parsed.razorpaySubId,
        previousStatus: null,
        nextStatus: null,
        creditsGranted: 0,
        balanceAfter: null,
        paymentId: null,
        invoiceNumber: null,
      };
    }

    const previousStatus = sub.status;
    let targetPlan = sub.plan;
    if (parsed.planCode && parsed.planCode !== sub.plan.code) {
      const foundPlan = await tx.plan.findUnique({ where: { code: parsed.planCode } });
      if (foundPlan) targetPlan = foundPlan;
    }

    const billingCycle = parsed.billingCycle ?? sub.billingCycle;
    const periodDays = billingCycle === "ANNUAL" ? 365 : 30;
    const nextPeriodStart = parsed.periodStart ?? (transition.grantsCredits ? now : sub.currentPeriodStart);
    const nextPeriodEnd =
      parsed.periodEnd ??
      (transition.grantsCredits ? new Date(nextPeriodStart.getTime() + periodDays * 86400_000) : sub.currentPeriodEnd);

    // Idempotency guard for subscription.charged: never double-grant credits for the same razorpayPaymentId
    if (transition.grantsCredits && parsed.razorpayPaymentId) {
      const existingPayment = await tx.payment.findFirst({
        where: {
          businessId: sub.businessId,
          razorpayPaymentId: parsed.razorpayPaymentId,
          status: "PAID",
        },
      });
      if (existingPayment) {
        return {
          handled: true,
          alreadyProcessed: true,
          reason: "Recurring charge already settled for this razorpayPaymentId",
          eventType: parsed.eventType,
          businessId: sub.businessId,
          subscriptionId: sub.id,
          razorpaySubId: parsed.razorpaySubId ?? sub.razorpaySubId,
          previousStatus,
          nextStatus: sub.status,
          creditsGranted: 0,
          balanceAfter: null,
          paymentId: existingPayment.id,
          invoiceNumber: existingPayment.invoiceNumber,
        };
      }
    }

    const nextStatus = transition.nextStatus ?? sub.status;
    const updatedSub = await tx.subscription.update({
      where: { id: sub.id },
      data: {
        planId: targetPlan.id,
        billingCycle,
        status: nextStatus,
        ...(parsed.razorpaySubId ? { razorpaySubId: parsed.razorpaySubId } : {}),
        currentPeriodStart: nextPeriodStart,
        currentPeriodEnd: nextPeriodEnd,
        ...(transition.cancelAtPeriodEnd !== null ? { cancelAtPeriodEnd: transition.cancelAtPeriodEnd } : {}),
      },
      include: { plan: true },
    });

    let paymentId: string | null = null;
    let invoiceNumber: string | null = null;
    let creditsGranted = 0;
    let balanceAfter: number | null = null;

    if (transition.grantsCredits) {
      invoiceNumber = `DEP-REN-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}-${publicId(5).toUpperCase()}`;
      const chargeAmount =
        parsed.amountPaise > 0
          ? parsed.amountPaise
          : billingCycle === "ANNUAL"
            ? targetPlan.annualPrice
            : targetPlan.monthlyPrice;

      const payment = await tx.payment.create({
        data: {
          businessId: sub.businessId,
          subscriptionId: updatedSub.id,
          provider: source === "SANDBOX_SIMULATOR" ? "RAZORPAY_SANDBOX" : "RAZORPAY",
          razorpayOrderId: parsed.razorpayOrderId ?? `sub_ren_${publicId(12)}`,
          razorpayPaymentId: parsed.razorpayPaymentId ?? `pay_ren_${publicId(12)}`,
          amount: chargeAmount,
          currency: parsed.currency || "INR",
          status: "PAID",
          invoiceNumber,
          notes: `${targetPlan.name} (${billingCycle}) Renewal [${targetPlan.code}:${billingCycle}]`,
          paidAt: now,
        },
      });
      paymentId = payment.id;

      if (targetPlan.monthlyCredits > 0) {
        const adj = await adjustCreditsInTx(tx, sub.businessId, targetPlan.monthlyCredits, "PLAN_GRANT", {
          paymentId: payment.id,
          invoiceNumber,
          razorpaySubId: parsed.razorpaySubId ?? updatedSub.razorpaySubId,
          razorpayPaymentId: payment.razorpayPaymentId,
          planCode: targetPlan.code,
          billingCycle,
          source: "RAZORPAY_SUBSCRIPTION_WEBHOOK",
          atomicTx: true,
        });
        creditsGranted = targetPlan.monthlyCredits;
        balanceAfter = adj.balanceAfter;
      }
    }

    const notifBody = transition.grantsCredits
      ? `${targetPlan.name} (${billingCycle.toLowerCase()}) renewed cleanly. +${creditsGranted} AI credits added atomically (Invoice ${invoiceNumber}).`
      : transition.summary;

    await tx.notification.create({
      data: {
        businessId: sub.businessId,
        title: transition.notificationTitle,
        body: notifBody,
        type: transition.notificationType,
        link: "/billing",
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: opts?.actorId ?? null,
        businessId: sub.businessId,
        action: transition.auditAction,
        targetType: "Subscription",
        targetId: updatedSub.id,
        meta: {
          eventType: parsed.eventType,
          razorpaySubId: parsed.razorpaySubId ?? updatedSub.razorpaySubId,
          razorpayPaymentId: parsed.razorpayPaymentId,
          previousStatus,
          nextStatus,
          planCode: targetPlan.code,
          billingCycle,
          paymentId,
          invoiceNumber,
          creditsGranted,
          balanceAfter,
          source,
          atomicTx: true,
        } as Prisma.InputJsonValue,
      },
    });

    return {
      handled: true,
      alreadyProcessed: false,
      eventType: parsed.eventType,
      businessId: sub.businessId,
      subscriptionId: updatedSub.id,
      razorpaySubId: updatedSub.razorpaySubId,
      previousStatus,
      nextStatus,
      creditsGranted,
      balanceAfter,
      paymentId,
      invoiceNumber,
    };
  });
}

export interface SubscriptionWebhookLogRow {
  id: string;
  eventId: string;
  eventType: string;
  provider: string;
  razorpaySubId: string | null;
  razorpayPaymentId: string | null;
  amountPaise: number;
  processedAt: string;
}

export interface SubscriptionWebhookHealthSummary {
  healthStatus: "HEALTHY" | "ATTENTION" | "INACTIVE";
  totalEvents: number;
  chargedCount: number;
  alertCount: number;
  cancelledCount: number;
  lastEventType: string | null;
  lastEventAt: string | null;
}

/** Summarizes workspace recurring subscription webhook telemetry. */
export function summarizeSubscriptionWebhookHealth(
  events: SubscriptionWebhookLogRow[],
  subscriptionStatus: SubscriptionStatus | null,
): SubscriptionWebhookHealthSummary {
  const chargedCount = events.filter((e) => e.eventType === "subscription.charged").length;
  const alertCount = events.filter(
    (e) => e.eventType === "subscription.pending" || e.eventType === "subscription.halted" || e.eventType === "subscription.paused",
  ).length;
  const cancelledCount = events.filter(
    (e) => e.eventType === "subscription.cancelled" || e.eventType === "subscription.completed",
  ).length;

  const sorted = [...events].sort((a, b) => new Date(b.processedAt).getTime() - new Date(a.processedAt).getTime());
  const latest = sorted[0] ?? null;

  let healthStatus: SubscriptionWebhookHealthSummary["healthStatus"] = "INACTIVE";
  if (subscriptionStatus === "PAST_DUE") {
    healthStatus = "ATTENTION";
  } else if (subscriptionStatus === "ACTIVE" && (events.length > 0 || chargedCount > 0)) {
    healthStatus = "HEALTHY";
  } else if (events.length > 0 && latest && (latest.eventType === "subscription.halted" || latest.eventType === "subscription.pending")) {
    healthStatus = "ATTENTION";
  } else if (events.length > 0) {
    healthStatus = "HEALTHY";
  }

  return {
    healthStatus,
    totalEvents: events.length,
    chargedCount,
    alertCount,
    cancelledCount,
    lastEventType: latest?.eventType ?? null,
    lastEventAt: latest?.processedAt ?? null,
  };
}

function csvSafeCell(value: unknown): string {
  const raw = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

/** OWASP formula-safe CSV export of Razorpay recurring subscription lifecycle webhook logs. */
export function formatSubscriptionWebhookLogCsv(events: SubscriptionWebhookLogRow[]): string {
  const header = [
    "Event ID",
    "Event Type",
    "Provider",
    "Razorpay Subscription ID",
    "Razorpay Payment ID",
    "Amount (INR)",
    "Processed At",
  ].join(",");

  const lines = events.map((e) =>
    [
      csvSafeCell(e.eventId),
      csvSafeCell(e.eventType),
      csvSafeCell(e.provider),
      csvSafeCell(e.razorpaySubId ?? ""),
      csvSafeCell(e.razorpayPaymentId ?? ""),
      csvSafeCell((e.amountPaise / 100).toFixed(2)),
      csvSafeCell(e.processedAt),
    ].join(","),
  );

  return [header, ...lines].join("\n");
}
