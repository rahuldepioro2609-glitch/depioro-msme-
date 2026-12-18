import type { Prisma } from "@prisma/client";
import { prisma } from "../db.js";
import { HttpError } from "../lib/http.js";

export type CreditReason =
  | "PLAN_GRANT"
  | "MONTHLY_RESET"
  | "AI_POST"
  | "AI_REWRITE"
  | "AI_REPLY"
  | "AI_AUDIT"
  | "AI_CHAT"
  | "AI_IMAGE"
  | "AI_COMPETITOR"
  | "AI_KEYWORDS"
  | "AI_GOOGLE_POST"
  | "AI_REFUND"
  | "ADMIN_ADJUST"
  | "TOPUP";

export const DEFAULT_CREDIT_COSTS: Record<string, number> = {
  AI_POST: 2,
  AI_REWRITE: 1,
  AI_REPLY: 1,
  AI_AUDIT: 3,
  AI_CHAT: 1,
  AI_IMAGE: 2,
  AI_COMPETITOR: 2,
  AI_KEYWORDS: 1,
  AI_GOOGLE_POST: 1,
};

export async function getCreditCosts(): Promise<Record<string, number>> {
  const row = await prisma.systemSetting.findUnique({ where: { key: "ai_credit_costs" } });
  const custom = (row?.value as Record<string, unknown> | null) ?? {};
  const merged = { ...DEFAULT_CREDIT_COSTS };
  for (const [k, v] of Object.entries(custom)) {
    if (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100) {
      merged[k] = Math.round(v);
    }
  }
  return merged;
}

/**
 * Ensures monthly credit reset if the business's billing period has elapsed.
 * - Free plan auto-renews monthly and resets credits to the plan's allowance.
 * - Paid active plans reset credits on renewal if period ended and not set to cancel.
 */
export async function ensureMonthlyReset(businessId: string): Promise<void> {
  const sub = await prisma.subscription.findUnique({
    where: { businessId },
    include: { plan: true },
  });
  if (!sub || sub.status !== "ACTIVE") return;
  const now = new Date();
  if (sub.currentPeriodEnd > now) return;

  if (sub.plan.code === "FREE" || !sub.cancelAtPeriodEnd) {
    const nextEnd = new Date(now.getTime() + (sub.billingCycle === "ANNUAL" ? 365 : 30) * 86400_000);
    await prisma.$transaction(async (tx) => {
      await tx.subscription.update({
        where: { id: sub.id },
        data: { currentPeriodStart: now, currentPeriodEnd: nextEnd },
      });
      const updated = await tx.business.update({
        where: { id: businessId },
        data: { aiCredits: sub.plan.monthlyCredits },
        select: { aiCredits: true },
      });
      await tx.aiCreditLedger.create({
        data: {
          businessId,
          delta: sub.plan.monthlyCredits,
          balanceAfter: updated.aiCredits,
          reason: "MONTHLY_RESET",
          meta: { planCode: sub.plan.code } as Prisma.InputJsonValue,
        },
      });
    });
  }
}

/**
 * Atomically deducts AI credits server-side.
 * Uses a conditional UPDATE (`aiCredits >= cost`) inside a transaction to prevent negative balances and concurrent overspending.
 */
export async function consumeCredits(
  businessId: string,
  reason: CreditReason,
  opts?: { costOverride?: number; meta?: Record<string, unknown> },
): Promise<{ cost: number; balanceAfter: number }> {
  await ensureMonthlyReset(businessId);
  const costs = await getCreditCosts();
  const cost = opts?.costOverride ?? costs[reason] ?? 1;
  if (cost <= 0) {
    const b = await prisma.business.findUniqueOrThrow({ where: { id: businessId }, select: { aiCredits: true } });
    return { cost: 0, balanceAfter: b.aiCredits };
  }

  return prisma.$transaction(async (tx) => {
    const res = await tx.business.updateMany({
      where: { id: businessId, aiCredits: { gte: cost } },
      data: { aiCredits: { decrement: cost } },
    });
    if (res.count === 0) {
      throw new HttpError(402, `Insufficient AI credits (needs ${cost}). Upgrade your plan in Billing & Plans to continue.`);
    }
    const b = await tx.business.findUniqueOrThrow({ where: { id: businessId }, select: { aiCredits: true } });
    await tx.aiCreditLedger.create({
      data: {
        businessId,
        delta: -cost,
        balanceAfter: b.aiCredits,
        reason,
        meta: (opts?.meta ?? {}) as Prisma.InputJsonValue,
      },
    });
    return { cost, balanceAfter: b.aiCredits };
  });
}

/**
 * Atomically adjusts AI credits inside an existing Prisma interactive transaction.
 * Guarantees payment settlement, subscription activation, and credit ledger writes commit or roll back together.
 */
export async function adjustCreditsInTx(
  tx: Prisma.TransactionClient,
  businessId: string,
  delta: number,
  reason: CreditReason,
  meta?: Record<string, unknown>,
): Promise<{ balanceAfter: number; ledgerId: string | null }> {
  if (!Number.isInteger(delta) || delta === 0) {
    const b = await tx.business.findUniqueOrThrow({ where: { id: businessId }, select: { aiCredits: true } });
    return { balanceAfter: b.aiCredits, ledgerId: null };
  }
  if (delta < 0) {
    const abs = Math.abs(delta);
    const res = await tx.business.updateMany({
      where: { id: businessId, aiCredits: { gte: abs } },
      data: { aiCredits: { decrement: abs } },
    });
    if (res.count === 0) throw new HttpError(400, "Cannot deduct more credits than the current balance.");
  } else {
    await tx.business.update({
      where: { id: businessId },
      data: { aiCredits: { increment: delta } },
    });
  }
  const b = await tx.business.findUniqueOrThrow({ where: { id: businessId }, select: { aiCredits: true } });
  const ledger = await tx.aiCreditLedger.create({
    data: {
      businessId,
      delta,
      balanceAfter: b.aiCredits,
      reason,
      meta: (meta ?? {}) as Prisma.InputJsonValue,
    },
    select: { id: true },
  });
  return { balanceAfter: b.aiCredits, ledgerId: ledger.id };
}

/**
 * Atomically adds (or deducts, for admin adjustments) AI credits and records an immutable ledger entry.
 */
export async function adjustCredits(
  businessId: string,
  delta: number,
  reason: CreditReason,
  meta?: Record<string, unknown>,
): Promise<{ balanceAfter: number }> {
  if (!Number.isInteger(delta) || delta === 0) {
    const b = await prisma.business.findUniqueOrThrow({ where: { id: businessId }, select: { aiCredits: true } });
    return { balanceAfter: b.aiCredits };
  }
  return prisma.$transaction(async (tx) => {
    const { balanceAfter } = await adjustCreditsInTx(tx, businessId, delta, reason, meta);
    return { balanceAfter };
  });
}

/** Runs an AI operation with atomic credit deduction and automatic refund if the operation fails with a server/provider error. */
export async function withAiCredits<T>(
  businessId: string,
  reason: CreditReason,
  fn: () => Promise<T>,
  opts?: { costOverride?: number; meta?: Record<string, unknown> },
): Promise<T> {
  const { cost } = await consumeCredits(businessId, reason, opts);
  try {
    return await fn();
  } catch (err) {
    if (cost > 0) {
      await adjustCredits(businessId, cost, "AI_REFUND", {
        refundedReason: reason,
        error: err instanceof Error ? err.message : "AI operation failed",
      }).catch(() => {});
    }
    throw err;
  }
}
