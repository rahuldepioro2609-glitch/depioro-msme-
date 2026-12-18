import type { BillingCycle, PlanCode, Prisma, PrismaClient } from "@prisma/client";
import { publicId } from "./ids.js";
import { adjustCreditsInTx } from "../services/credits.js";

export interface AtomicPaymentSettlementInput {
  businessId: string;
  paymentId: string;
  actorId?: string;
  planCode: PlanCode;
  billingCycle: BillingCycle;
  razorpayOrderId?: string | null;
  razorpayPaymentId: string;
  razorpaySignature?: string | null;
  source: "VERIFY_API" | "RAZORPAY_WEBHOOK" | "RECONCILE_JOB";
  now?: Date;
}

export interface AtomicPaymentSettlementResult {
  alreadyVerified: boolean;
  payment: Record<string, unknown>;
  subscription: Record<string, unknown> | null;
  creditsGranted: number;
  balanceAfter: number | null;
  ledgerId: string | null;
  invoiceNumber: string | null;
}

export interface PaymentNoteMeta {
  planCode: PlanCode | null;
  billingCycle: BillingCycle;
}

export interface LedgerAuditPaymentInput {
  id: string;
  invoiceNumber: string | null;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  amount: number;
  status: string;
  notes: string | null;
  paidAt: Date | string | null;
  createdAt: Date | string;
  subscription?: { plan?: { code: string; name: string; monthlyCredits: number } | null } | null;
}

export interface LedgerAuditEntryInput {
  id: string;
  delta: number;
  balanceAfter: number;
  reason: string;
  meta: unknown;
  createdAt: Date | string;
}

export interface PaymentReconciliationRow {
  paymentId: string;
  invoiceNumber: string;
  razorpayOrderId: string | null;
  amountPaise: number;
  paidAt: string;
  planCode: string;
  expectedCredits: number;
  grantedCredits: number;
  ledgerEntryIds: string[];
  status: "MATCHED" | "UNCREDITED" | "DUPLICATE_GRANT" | "AMOUNT_MISMATCH";
}

export interface BillingIntegrityReport {
  integrityScore: number;
  status: "ATOMIC_SYNCED" | "DRIFT_DETECTED";
  businessCredits: number;
  latestLedgerBalance: number | null;
  balanceDrift: number;
  paidPaymentsCount: number;
  matchedCount: number;
  uncreditedCount: number;
  duplicateGrantCount: number;
  totalExpectedCredits: number;
  totalGrantedCredits: number;
  rows: PaymentReconciliationRow[];
}

const VALID_PLAN_CODES = new Set<PlanCode>(["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"]);

/** Extracts plan code and billing cycle from Payment.notes (e.g. "Professional (ANNUAL) [PROFESSIONAL:ANNUAL]"). */
export function parsePlanMetaFromNotes(notes: string | null | undefined): PaymentNoteMeta {
  if (!notes) return { planCode: null, billingCycle: "MONTHLY" };
  const bracket = notes.match(/\[(FREE|STARTER|PROFESSIONAL|BUSINESS):(MONTHLY|ANNUAL)\]/i);
  if (bracket) {
    const code = bracket[1].toUpperCase() as PlanCode;
    const cycle = bracket[2].toUpperCase() as BillingCycle;
    if (VALID_PLAN_CODES.has(code)) return { planCode: code, billingCycle: cycle };
  }
  const upper = notes.toUpperCase();
  let planCode: PlanCode | null = null;
  if (upper.includes("BUSINESS")) planCode = "BUSINESS";
  else if (upper.includes("PROFESSIONAL")) planCode = "PROFESSIONAL";
  else if (upper.includes("STARTER")) planCode = "STARTER";
  else if (upper.includes("FREE")) planCode = "FREE";
  const billingCycle: BillingCycle = upper.includes("ANNUAL") ? "ANNUAL" : "MONTHLY";
  return { planCode, billingCycle };
}

/** Formats canonical Payment.notes preserving human readability and deterministic webhook parsing. */
export function formatPaymentPlanNote(planName: string, planCode: PlanCode, billingCycle: BillingCycle): string {
  return `${planName} (${billingCycle}) [${planCode}:${billingCycle}]`;
}

/**
 * Atomically settles a CREATED/FAILED payment into PAID, activates/extends the Subscription,
 * grants the plan's AI credits into Business.aiCredits + AiCreditLedger, and writes Notification + AuditLog
 * inside a SINGLE Prisma interactive $transaction.
 *
 * Uses a conditional updateMany (`status: { not: "PAID" }`) so concurrent verify + webhook calls
 * can never double-grant AI credits.
 */
export async function settlePaymentAndGrantCreditsAtomic(
  db: Pick<PrismaClient, "$transaction">,
  input: AtomicPaymentSettlementInput,
): Promise<AtomicPaymentSettlementResult> {
  const now = input.now ?? new Date();
  const periodDays = input.billingCycle === "ANNUAL" ? 365 : 30;
  const periodEnd = new Date(now.getTime() + periodDays * 86400_000);
  const generatedInvoice = `DEP-INV-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}-${publicId(5).toUpperCase()}`;

  return db.$transaction(async (tx) => {
    const existing = await tx.payment.findUnique({ where: { id: input.paymentId } });
    if (!existing || existing.businessId !== input.businessId) {
      throw new Error("Payment order not found");
    }

    // Atomic compare-and-swap: only the first caller transitions status -> PAID
    const claimed = await tx.payment.updateMany({
      where: {
        id: input.paymentId,
        businessId: input.businessId,
        status: { not: "PAID" },
      },
      data: {
        status: "PAID",
        razorpayPaymentId: input.razorpayPaymentId,
        ...(input.razorpaySignature ? { razorpaySignature: input.razorpaySignature } : {}),
        invoiceNumber: existing.invoiceNumber ?? generatedInvoice,
        paidAt: existing.paidAt ?? now,
      },
    });

    if (claimed.count === 0) {
      const freshPayment = await tx.payment.findUniqueOrThrow({ where: { id: input.paymentId } });
      const freshSub = await tx.subscription.findUnique({
        where: { businessId: input.businessId },
        include: { plan: true },
      });
      return {
        alreadyVerified: true,
        payment: freshPayment as unknown as Record<string, unknown>,
        subscription: (freshSub as unknown as Record<string, unknown>) ?? null,
        creditsGranted: 0,
        balanceAfter: null,
        ledgerId: null,
        invoiceNumber: freshPayment.invoiceNumber ?? null,
      };
    }

    const plan = await tx.plan.findUnique({ where: { code: input.planCode } });
    if (!plan) {
      throw new Error(`Plan ${input.planCode} not found`);
    }

    const invoiceNumber = existing.invoiceNumber ?? generatedInvoice;

    const sub = await tx.subscription.upsert({
      where: { businessId: input.businessId },
      update: {
        planId: plan.id,
        billingCycle: input.billingCycle,
        status: "ACTIVE",
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
      },
      create: {
        businessId: input.businessId,
        planId: plan.id,
        billingCycle: input.billingCycle,
        status: "ACTIVE",
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
      },
      include: { plan: true },
    });

    const updatedPayment = await tx.payment.update({
      where: { id: input.paymentId },
      data: {
        subscriptionId: sub.id,
        invoiceNumber,
      },
    });

    const creditRes = await adjustCreditsInTx(tx, input.businessId, plan.monthlyCredits, "PLAN_GRANT", {
      paymentId: updatedPayment.id,
      razorpayOrderId: input.razorpayOrderId ?? updatedPayment.razorpayOrderId,
      razorpayPaymentId: input.razorpayPaymentId,
      planCode: plan.code,
      billingCycle: input.billingCycle,
      invoiceNumber,
      source: input.source,
      atomicTx: true,
    });

    await tx.notification.create({
      data: {
        businessId: input.businessId,
        title: `${plan.name} plan activated`,
        body: `Your ${plan.name} (${input.billingCycle.toLowerCase()}) subscription is active. ${plan.monthlyCredits} AI credits added atomically.`,
        type: "SUCCESS",
        link: "/billing",
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        businessId: input.businessId,
        action: "SUBSCRIPTION_PAYMENT_VERIFIED",
        targetType: "Payment",
        targetId: updatedPayment.id,
        meta: {
          planCode: plan.code,
          billingCycle: input.billingCycle,
          amount: updatedPayment.amount,
          invoiceNumber,
          creditsGranted: plan.monthlyCredits,
          balanceAfter: creditRes.balanceAfter,
          ledgerId: creditRes.ledgerId,
          source: input.source,
          atomicTx: true,
        } as Prisma.InputJsonValue,
      },
    });

    return {
      alreadyVerified: false,
      payment: updatedPayment as unknown as Record<string, unknown>,
      subscription: sub as unknown as Record<string, unknown>,
      creditsGranted: plan.monthlyCredits,
      balanceAfter: creditRes.balanceAfter,
      ledgerId: creditRes.ledgerId,
      invoiceNumber,
    };
  });
}

/**
 * Atomically switches a business to a ₹0/FREE plan and tops up its credit floor in one $transaction.
 */
export async function switchFreePlanAtomic(
  db: Pick<PrismaClient, "$transaction">,
  input: {
    businessId: string;
    actorId?: string;
    planId: string;
    planCode: PlanCode;
    monthlyCredits: number;
    billingCycle: BillingCycle;
    now?: Date;
  },
) {
  const now = input.now ?? new Date();
  const periodEnd = new Date(now.getTime() + (input.billingCycle === "ANNUAL" ? 365 : 30) * 86400_000);

  return db.$transaction(async (tx) => {
    const sub = await tx.subscription.upsert({
      where: { businessId: input.businessId },
      update: {
        planId: input.planId,
        billingCycle: input.billingCycle,
        status: "ACTIVE",
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
      },
      create: {
        businessId: input.businessId,
        planId: input.planId,
        billingCycle: input.billingCycle,
        status: "ACTIVE",
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
      },
      include: { plan: true },
    });

    const freshBiz = await tx.business.findUniqueOrThrow({
      where: { id: input.businessId },
      select: { aiCredits: true },
    });

    let creditsGranted = 0;
    let balanceAfter = freshBiz.aiCredits;
    if (freshBiz.aiCredits < input.monthlyCredits) {
      creditsGranted = input.monthlyCredits - freshBiz.aiCredits;
      const adj = await adjustCreditsInTx(tx, input.businessId, creditsGranted, "PLAN_GRANT", {
        planCode: input.planCode,
        billingCycle: input.billingCycle,
        atomicTx: true,
      });
      balanceAfter = adj.balanceAfter;
    }

    await tx.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        businessId: input.businessId,
        action: "SUBSCRIPTION_SWITCH_FREE",
        targetType: "Subscription",
        targetId: sub.id,
        meta: {
          planCode: input.planCode,
          creditsGranted,
          balanceAfter,
          atomicTx: true,
        } as Prisma.InputJsonValue,
      },
    });

    return { subscription: sub, creditsGranted, balanceAfter };
  });
}

function readMetaString(meta: unknown, key: string): string | null {
  if (!meta || typeof meta !== "object") return null;
  const val = (meta as Record<string, unknown>)[key];
  return typeof val === "string" && val.trim().length > 0 ? val.trim() : null;
}

/**
 * Pure integrity evaluator comparing PAID payments against AiCreditLedger entries and current business credit balance.
 */
export function evaluateBillingIntegrity(input: {
  businessCredits: number;
  payments: LedgerAuditPaymentInput[];
  ledger: LedgerAuditEntryInput[];
  planCreditsByCode: Record<string, number>;
}): BillingIntegrityReport {
  const paidPayments = input.payments.filter((p) => p.status === "PAID");
  const grantEntries = input.ledger.filter((l) => l.reason === "PLAN_GRANT" || l.reason === "TOPUP");

  const rows: PaymentReconciliationRow[] = paidPayments.map((p) => {
    const parsed = parsePlanMetaFromNotes(p.notes);
    const planCode = p.subscription?.plan?.code ?? parsed.planCode ?? "STARTER";
    const expectedCredits =
      p.subscription?.plan?.monthlyCredits ??
      input.planCreditsByCode[planCode] ??
      0;

    const matchedEntries = grantEntries.filter((e) => {
      const mPayId = readMetaString(e.meta, "paymentId");
      const mInv = readMetaString(e.meta, "invoiceNumber");
      const mOrderId = readMetaString(e.meta, "razorpayOrderId");
      if (mPayId && mPayId === p.id) return true;
      if (mInv && p.invoiceNumber && mInv === p.invoiceNumber) return true;
      if (mOrderId && p.razorpayOrderId && mOrderId === p.razorpayOrderId) return true;
      return false;
    });

    const grantedCredits = matchedEntries.reduce((sum, e) => sum + e.delta, 0);
    let status: PaymentReconciliationRow["status"] = "MATCHED";
    if (expectedCredits > 0 && matchedEntries.length === 0) {
      status = "UNCREDITED";
    } else if (matchedEntries.length > 1) {
      status = "DUPLICATE_GRANT";
    } else if (expectedCredits > 0 && grantedCredits !== expectedCredits) {
      status = "AMOUNT_MISMATCH";
    }

    return {
      paymentId: p.id,
      invoiceNumber: p.invoiceNumber ?? p.razorpayOrderId ?? p.id.slice(-8),
      razorpayOrderId: p.razorpayOrderId,
      amountPaise: p.amount,
      paidAt: new Date(p.paidAt ?? p.createdAt).toISOString(),
      planCode,
      expectedCredits,
      grantedCredits,
      ledgerEntryIds: matchedEntries.map((e) => e.id),
      status,
    };
  });

  const sortedLedger = [...input.ledger].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  const latestLedgerBalance = sortedLedger.length > 0 ? sortedLedger[0].balanceAfter : null;
  const balanceDrift = latestLedgerBalance === null ? 0 : input.businessCredits - latestLedgerBalance;

  const matchedCount = rows.filter((r) => r.status === "MATCHED").length;
  const uncreditedCount = rows.filter((r) => r.status === "UNCREDITED").length;
  const duplicateGrantCount = rows.filter((r) => r.status === "DUPLICATE_GRANT").length;
  const mismatchCount = rows.filter((r) => r.status === "AMOUNT_MISMATCH").length;

  let score = 100;
  score -= uncreditedCount * 25;
  score -= duplicateGrantCount * 20;
  score -= mismatchCount * 15;
  if (balanceDrift !== 0) score -= 20;
  score = Math.max(0, Math.min(100, score));

  return {
    integrityScore: score,
    status: uncreditedCount === 0 && duplicateGrantCount === 0 && mismatchCount === 0 && balanceDrift === 0
      ? "ATOMIC_SYNCED"
      : "DRIFT_DETECTED",
    businessCredits: input.businessCredits,
    latestLedgerBalance,
    balanceDrift,
    paidPaymentsCount: paidPayments.length,
    matchedCount,
    uncreditedCount,
    duplicateGrantCount,
    totalExpectedCredits: rows.reduce((s, r) => s + r.expectedCredits, 0),
    totalGrantedCredits: rows.reduce((s, r) => s + r.grantedCredits, 0),
    rows,
  };
}

function csvSafeCell(value: unknown): string {
  const raw = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

/** OWASP formula-safe CSV export of payment-to-credit atomic reconciliation rows. */
export function formatBillingLedgerAuditCsv(report: BillingIntegrityReport): string {
  const header = [
    "Payment ID",
    "Invoice Number",
    "Razorpay Order ID",
    "Plan Code",
    "Amount (INR)",
    "Expected Credits",
    "Granted Credits",
    "Ledger Entries",
    "Status",
    "Paid At",
  ].join(",");

  const lines = report.rows.map((r) =>
    [
      csvSafeCell(r.paymentId),
      csvSafeCell(r.invoiceNumber),
      csvSafeCell(r.razorpayOrderId ?? ""),
      csvSafeCell(r.planCode),
      csvSafeCell((r.amountPaise / 100).toFixed(2)),
      csvSafeCell(r.expectedCredits),
      csvSafeCell(r.grantedCredits),
      csvSafeCell(r.ledgerEntryIds.length),
      csvSafeCell(r.status),
      csvSafeCell(r.paidAt),
    ].join(","),
  );

  return [header, ...lines].join("\n");
}
