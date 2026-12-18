import type { BillingCycle, PlanCode } from "@prisma/client";
import type { CouponsReferralsState } from "./couponsAndReferrals.js";
import { validateAndPriceCoupon } from "./couponsAndReferrals.js";
import type { SubscriptionLifecycleState } from "./subscriptionLifecycleOps.js";

export interface PortalPaymentLite {
  id: string;
  invoiceNumber: string | null;
  amount: number;
  currency: string;
  status: string;
  notes: string | null;
  createdAt: Date | string;
}

export interface BillingPortalSnapshot {
  healthScore: number; // 0-100
  statusLabel: "HEALTHY" | "ATTENTION" | "ACTION_REQUIRED";
  attentionReasons: string[];
  currentPlanCode: PlanCode;
  currentPlanName: string;
  billingCycle: BillingCycle;
  subscriptionStatus: string;
  aiCredits: number;
  monthlyCredits: number;
  creditUtilizationPct: number;
  paidInvoicesCount: number;
  totalSpentPaise: number;
  trialActive: boolean;
  dunningStage: string;
  referralCode: string;
  referralCreditsEarned: number;
  recentPayments: Array<{
    id: string;
    invoiceNumber: string | null;
    amount: number;
    currency: string;
    status: string;
    notes: string | null;
    createdAt: string;
  }>;
  mobileParity: {
    checkoutEnabled: boolean;
    promoRedeemEnabled: boolean;
    topupEnabled: boolean;
    invoiceViewerEnabled: boolean;
  };
}

export interface CheckoutParityPreview {
  planCode: PlanCode;
  planName: string;
  billingCycle: BillingCycle;
  currency: "INR" | "USD" | "EUR";
  baseAmountMinor: number;
  promoCode: string | null;
  promoValid: boolean;
  promoReason: string | null;
  discountMinor: number;
  bonusCredits: number;
  taxableAmountMinor: number;
  gstAmountMinor: number;
  netPayableMinor: number;
  includedMonthlyCredits: number;
  totalCreditsOnActivation: number;
  sandboxMode: boolean;
}

function csvSafeCell(value: unknown): string {
  const raw = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function buildBillingPortalSnapshot(input: {
  planCode: PlanCode;
  planName: string;
  billingCycle: BillingCycle;
  subscriptionStatus: string;
  aiCredits: number;
  monthlyCredits: number;
  payments: PortalPaymentLite[];
  lifecycle: SubscriptionLifecycleState;
  promos: CouponsReferralsState;
  now?: Date;
}): BillingPortalSnapshot {
  const now = input.now ?? new Date();
  const attentionReasons: string[] = [];
  let healthScore = 100;

  if (input.lifecycle.dunningStage !== "HEALTHY") {
    healthScore -= input.lifecycle.dunningStage === "DAY_7_PAUSE_DOWNGRADE" ? 45 : 25;
    attentionReasons.push(`Renewal dunning active (${input.lifecycle.dunningStage.replace(/_/g, " ")}).`);
  }
  if (input.subscriptionStatus === "PAST_DUE" || input.subscriptionStatus === "HALTED") {
    healthScore -= 25;
    attentionReasons.push(`Subscription status is ${input.subscriptionStatus}.`);
  }
  if (input.aiCredits <= 15) {
    healthScore -= 20;
    attentionReasons.push(`Low AI credit balance (${input.aiCredits} remaining).`);
  } else if (input.aiCredits <= 40) {
    healthScore -= 10;
    attentionReasons.push(`AI credit balance getting low (${input.aiCredits} remaining).`);
  }
  if (input.lifecycle.scheduledDowngradePlanCode) {
    healthScore -= 5;
    attentionReasons.push(`Scheduled downgrade to ${input.lifecycle.scheduledDowngradePlanCode} at period end.`);
  }

  healthScore = Math.max(0, Math.min(100, healthScore));
  const statusLabel: BillingPortalSnapshot["statusLabel"] =
    healthScore >= 85 ? "HEALTHY" : healthScore >= 60 ? "ATTENTION" : "ACTION_REQUIRED";

  const paid = input.payments.filter((p) => p.status === "PAID");
  const totalSpentPaise = paid
    .filter((p) => p.currency === "INR")
    .reduce((acc, p) => acc + Math.max(0, p.amount), 0);

  const trialEndsMs = input.lifecycle.trialEndsAt ? new Date(input.lifecycle.trialEndsAt).getTime() : 0;
  const trialActive = trialEndsMs > now.getTime() && input.planCode !== "FREE";

  const monthlyAllowance = Math.max(1, input.monthlyCredits);
  const creditUtilizationPct = Math.max(
    0,
    Math.min(100, Math.round(((monthlyAllowance - Math.min(monthlyAllowance, input.aiCredits)) / monthlyAllowance) * 100)),
  );

  return {
    healthScore,
    statusLabel,
    attentionReasons,
    currentPlanCode: input.planCode,
    currentPlanName: input.planName,
    billingCycle: input.billingCycle,
    subscriptionStatus: input.subscriptionStatus,
    aiCredits: input.aiCredits,
    monthlyCredits: input.monthlyCredits,
    creditUtilizationPct,
    paidInvoicesCount: paid.length,
    totalSpentPaise,
    trialActive,
    dunningStage: input.lifecycle.dunningStage,
    referralCode: input.promos.ownReferralCode,
    referralCreditsEarned: input.promos.referralCreditsEarned,
    recentPayments: input.payments.slice(0, 10).map((p) => ({
      id: p.id,
      invoiceNumber: p.invoiceNumber,
      amount: p.amount,
      currency: p.currency,
      status: p.status,
      notes: p.notes,
      createdAt: new Date(p.createdAt).toISOString(),
    })),
    mobileParity: {
      checkoutEnabled: true,
      promoRedeemEnabled: true,
      topupEnabled: true,
      invoiceViewerEnabled: true,
    },
  };
}

export function buildCheckoutParityPayload(input: {
  planCode: PlanCode;
  planName: string;
  billingCycle: BillingCycle;
  currency: "INR" | "USD" | "EUR";
  baseAmountMinor: number;
  includedMonthlyCredits: number;
  promoCode?: string | null;
  promosState: CouponsReferralsState;
  sandboxMode: boolean;
  now?: Date;
}): CheckoutParityPreview {
  const base = Math.max(0, Math.round(input.baseAmountMinor));
  let promoValid = false;
  let promoReason: string | null = null;
  let discountMinor = 0;
  let bonusCredits = 0;
  let normalizedPromo: string | null = null;

  if (input.promoCode && input.promoCode.trim().length > 0) {
    const check = validateAndPriceCoupon({
      code: input.promoCode,
      planCode: input.planCode,
      billingCycle: input.billingCycle,
      amountPaise: base,
      state: input.promosState,
      now: input.now,
    });
    normalizedPromo = check.code;
    promoValid = check.valid;
    promoReason = check.valid ? null : check.reason;
    if (check.valid) {
      discountMinor = check.discountPaise;
      bonusCredits = check.bonusCredits;
    }
  }

  const netPayableMinor = Math.max(0, base - discountMinor);
  // Prices are GST-inclusive in INR (18% GST extracted cleanly: taxable = round(net * 100 / 118))
  const taxableAmountMinor =
    input.currency === "INR" && netPayableMinor > 0 ? Math.round((netPayableMinor * 100) / 118) : netPayableMinor;
  const gstAmountMinor = input.currency === "INR" ? Math.max(0, netPayableMinor - taxableAmountMinor) : 0;

  return {
    planCode: input.planCode,
    planName: input.planName,
    billingCycle: input.billingCycle,
    currency: input.currency,
    baseAmountMinor: base,
    promoCode: normalizedPromo,
    promoValid,
    promoReason,
    discountMinor,
    bonusCredits,
    taxableAmountMinor,
    gstAmountMinor,
    netPayableMinor,
    includedMonthlyCredits: input.includedMonthlyCredits,
    totalCreditsOnActivation: input.includedMonthlyCredits + bonusCredits,
    sandboxMode: input.sandboxMode,
  };
}

export function formatBillingPortalSummaryCsv(snapshot: BillingPortalSnapshot): string {
  const header = ["Invoice", "Currency", "Amount", "Status", "Description", "Date"].join(",");
  const rows = snapshot.recentPayments.map((p) =>
    [
      csvSafeCell(p.invoiceNumber ?? p.id),
      csvSafeCell(p.currency),
      csvSafeCell((p.amount / 100).toFixed(2)),
      csvSafeCell(p.status),
      csvSafeCell(p.notes ?? "Subscription"),
      csvSafeCell(p.createdAt),
    ].join(","),
  );
  return [header, ...rows].join("\n");
}
