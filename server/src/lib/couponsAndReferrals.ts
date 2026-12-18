import crypto from "node:crypto";
import type { BillingCycle, PlanCode } from "@prisma/client";

export const COUPONS_REFERRALS_RULE_TYPE = "BILLING_COUPONS_AND_REFERRALS";
export const REFERRER_REWARD_CREDITS = 200;
export const REFEREE_REWARD_CREDITS = 100;
export const MAX_REFERRALS_PER_WORKSPACE = 25;

export type CouponDiscountKind = "PERCENT" | "FLAT_PAISE" | "BONUS_CREDITS";

export interface CouponDefinition {
  code: string;
  label: string;
  kind: CouponDiscountKind;
  value: number; // % (1-100), paise, or bonus AI credits
  maxDiscountPaise: number | null;
  minAmountPaise: number;
  applicablePlans: PlanCode[];
  applicableCycles: BillingCycle[];
  expiresAt: string | null;
  maxRedemptions: number;
  redemptionsCount: number;
  active: boolean;
  system: boolean;
}

export interface CouponRedemptionRow {
  id: string;
  code: string;
  label: string;
  planCode: PlanCode;
  billingCycle: BillingCycle;
  originalAmountPaise: number;
  discountPaise: number;
  finalAmountPaise: number;
  bonusCreditsGranted: number;
  redeemedAt: string;
}

export interface ReferralRewardRow {
  id: string;
  referralCode: string;
  direction: "SENT" | "RECEIVED";
  counterpartyLabel: string;
  creditsAwarded: number;
  status: "CREDITED";
  createdAt: string;
}

export interface CouponsReferralsState {
  ownReferralCode: string;
  referredByCode: string | null;
  referralCreditsEarned: number;
  successfulReferrals: number;
  coupons: CouponDefinition[];
  redeemedCodes: string[];
  redemptions: CouponRedemptionRow[];
  referrals: ReferralRewardRow[];
}

export interface CouponValidationResult {
  valid: boolean;
  code: string;
  reason: string;
  coupon: CouponDefinition | null;
  originalAmountPaise: number;
  discountPaise: number;
  finalAmountPaise: number;
  bonusCredits: number;
  summary: string;
}

export const STARTER_COUPONS: CouponDefinition[] = [
  {
    code: "WELCOME20",
    label: "20% off first upgrade (up to ₹1,000)",
    kind: "PERCENT",
    value: 20,
    maxDiscountPaise: 100_000,
    minAmountPaise: 49_900,
    applicablePlans: ["STARTER", "PROFESSIONAL", "BUSINESS"],
    applicableCycles: ["MONTHLY", "ANNUAL"],
    expiresAt: null,
    maxRedemptions: 5000,
    redemptionsCount: 0,
    active: true,
    system: true,
  },
  {
    code: "ANNUALSAVE15",
    label: "15% off Annual plans (up to ₹3,000)",
    kind: "PERCENT",
    value: 15,
    maxDiscountPaise: 300_000,
    minAmountPaise: 100_000,
    applicablePlans: ["STARTER", "PROFESSIONAL", "BUSINESS"],
    applicableCycles: ["ANNUAL"],
    expiresAt: null,
    maxRedemptions: 5000,
    redemptionsCount: 0,
    active: true,
    system: true,
  },
  {
    code: "GROWTH500",
    label: "₹500 flat off Professional / Business",
    kind: "FLAT_PAISE",
    value: 50_000,
    maxDiscountPaise: 50_000,
    minAmountPaise: 149_900,
    applicablePlans: ["PROFESSIONAL", "BUSINESS"],
    applicableCycles: ["MONTHLY", "ANNUAL"],
    expiresAt: null,
    maxRedemptions: 2000,
    redemptionsCount: 0,
    active: true,
    system: true,
  },
  {
    code: "BONUS150",
    label: "+150 Bonus AI Credits",
    kind: "BONUS_CREDITS",
    value: 150,
    maxDiscountPaise: 0,
    minAmountPaise: 0,
    applicablePlans: ["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"],
    applicableCycles: ["MONTHLY", "ANNUAL"],
    expiresAt: null,
    maxRedemptions: 5000,
    redemptionsCount: 0,
    active: true,
    system: true,
  },
];

function csvSafeCell(value: unknown): string {
  const raw = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function normalizeCode(raw: string): string {
  return String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "");
}

export function generateBusinessReferralCode(businessId: string, businessName: string): string {
  const prefix = businessName
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 3)
    .padEnd(3, "X");
  const digest = crypto.createHash("sha256").update(businessId).digest("hex").toUpperCase().slice(0, 5);
  return `DEP-${prefix}${digest}`;
}

export function normalizeCouponsReferralsState(
  raw: unknown,
  businessId: string,
  businessName: string,
): CouponsReferralsState {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const defaultRef = generateBusinessReferralCode(businessId, businessName);

  const rawCoupons = Array.isArray(obj.coupons) ? obj.coupons : [];
  const customCoupons: CouponDefinition[] = rawCoupons
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === "object"))
    .map((c) => {
      const code = normalizeCode(String(c.code ?? ""));
      const kind: CouponDiscountKind =
        c.kind === "PERCENT" || c.kind === "FLAT_PAISE" || c.kind === "BONUS_CREDITS" ? c.kind : "PERCENT";
      const validPlans = new Set<PlanCode>(["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"]);
      const applicablePlans: PlanCode[] = Array.isArray(c.applicablePlans)
        ? (c.applicablePlans.filter((p) => validPlans.has(p as PlanCode)) as PlanCode[])
        : ["STARTER", "PROFESSIONAL", "BUSINESS"];
      const applicableCycles: BillingCycle[] = Array.isArray(c.applicableCycles)
        ? (c.applicableCycles.filter((cy) => cy === "MONTHLY" || cy === "ANNUAL") as BillingCycle[])
        : ["MONTHLY", "ANNUAL"];
      return {
        code,
        label: String(c.label ?? code).slice(0, 120),
        kind,
        value: Math.max(0, Math.round(Number(c.value ?? 0) || 0)),
        maxDiscountPaise:
          c.maxDiscountPaise === null || c.maxDiscountPaise === undefined
            ? null
            : Math.max(0, Math.round(Number(c.maxDiscountPaise) || 0)),
        minAmountPaise: Math.max(0, Math.round(Number(c.minAmountPaise ?? 0) || 0)),
        applicablePlans: applicablePlans.length
          ? applicablePlans
          : (["STARTER", "PROFESSIONAL", "BUSINESS"] as PlanCode[]),
        applicableCycles: applicableCycles.length
          ? applicableCycles
          : (["MONTHLY", "ANNUAL"] as BillingCycle[]),
        expiresAt: typeof c.expiresAt === "string" ? c.expiresAt : null,
        maxRedemptions: Math.max(1, Math.round(Number(c.maxRedemptions ?? 100) || 100)),
        redemptionsCount: Math.max(0, Math.round(Number(c.redemptionsCount ?? 0) || 0)),
        active: c.active !== false,
        system: Boolean(c.system),
      };
    })
    .filter((c) => c.code.length >= 3);

  const byCode = new Map<string, CouponDefinition>();
  for (const sc of STARTER_COUPONS) byCode.set(sc.code, { ...sc });
  for (const cc of customCoupons) byCode.set(cc.code, cc);

  const redeemedCodes = Array.isArray(obj.redeemedCodes)
    ? Array.from(new Set(obj.redeemedCodes.map((x) => normalizeCode(String(x))).filter(Boolean)))
    : [];

  const redemptions: CouponRedemptionRow[] = Array.isArray(obj.redemptions)
    ? obj.redemptions
        .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object"))
        .slice(0, 50)
        .map((r) => ({
          id: String(r.id ?? ""),
          code: normalizeCode(String(r.code ?? "")),
          label: String(r.label ?? ""),
          planCode: (String(r.planCode ?? "FREE") as PlanCode),
          billingCycle: r.billingCycle === "ANNUAL" ? "ANNUAL" : "MONTHLY",
          originalAmountPaise: Math.max(0, Math.round(Number(r.originalAmountPaise ?? 0) || 0)),
          discountPaise: Math.max(0, Math.round(Number(r.discountPaise ?? 0) || 0)),
          finalAmountPaise: Math.max(0, Math.round(Number(r.finalAmountPaise ?? 0) || 0)),
          bonusCreditsGranted: Math.max(0, Math.round(Number(r.bonusCreditsGranted ?? 0) || 0)),
          redeemedAt: String(r.redeemedAt ?? new Date().toISOString()),
        }))
    : [];

  const referrals: ReferralRewardRow[] = Array.isArray(obj.referrals)
    ? obj.referrals
        .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object"))
        .slice(0, 50)
        .map((r) => ({
          id: String(r.id ?? ""),
          referralCode: normalizeCode(String(r.referralCode ?? "")),
          direction: r.direction === "RECEIVED" ? "RECEIVED" : "SENT",
          counterpartyLabel: String(r.counterpartyLabel ?? "Partner workspace").slice(0, 100),
          creditsAwarded: Math.max(0, Math.round(Number(r.creditsAwarded ?? 0) || 0)),
          status: "CREDITED",
          createdAt: String(r.createdAt ?? new Date().toISOString()),
        }))
    : [];

  return {
    ownReferralCode:
      typeof obj.ownReferralCode === "string" && obj.ownReferralCode.length >= 6
        ? normalizeCode(obj.ownReferralCode)
        : defaultRef,
    referredByCode: typeof obj.referredByCode === "string" ? normalizeCode(obj.referredByCode) : null,
    referralCreditsEarned: Math.max(0, Math.round(Number(obj.referralCreditsEarned ?? 0) || 0)),
    successfulReferrals: Math.max(0, Math.round(Number(obj.successfulReferrals ?? 0) || 0)),
    coupons: Array.from(byCode.values()),
    redeemedCodes,
    redemptions,
    referrals,
  };
}

/**
 * Pure integer minor-unit coupon validator & price calculator.
 */
export function validateAndPriceCoupon(input: {
  code: string;
  planCode: PlanCode;
  billingCycle: BillingCycle;
  amountPaise: number;
  state: CouponsReferralsState;
  now?: Date;
}): CouponValidationResult {
  const now = input.now ?? new Date();
  const code = normalizeCode(input.code);
  const originalAmountPaise = Math.max(0, Math.round(input.amountPaise));
  const fail = (reason: string, coupon: CouponDefinition | null = null): CouponValidationResult => ({
    valid: false,
    code,
    reason,
    coupon,
    originalAmountPaise,
    discountPaise: 0,
    finalAmountPaise: originalAmountPaise,
    bonusCredits: 0,
    summary: reason,
  });

  if (!code || code.length < 3) return fail("Enter a valid promo code (minimum 3 characters).");

  const coupon = input.state.coupons.find((c) => c.code === code) ?? null;
  if (!coupon) return fail(`Promo code "${code}" was not found.`);
  if (!coupon.active) return fail(`Promo code "${code}" is inactive.`, coupon);
  if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() < now.getTime()) {
    return fail(`Promo code "${code}" has expired.`, coupon);
  }
  if (coupon.redemptionsCount >= coupon.maxRedemptions) {
    return fail(`Promo code "${code}" has reached its redemption limit.`, coupon);
  }
  if (input.state.redeemedCodes.includes(code)) {
    return fail(`Promo code "${code}" has already been redeemed by this workspace.`, coupon);
  }
  if (!coupon.applicablePlans.includes(input.planCode)) {
    return fail(`"${code}" is not valid on the ${input.planCode} plan.`, coupon);
  }
  if (!coupon.applicableCycles.includes(input.billingCycle)) {
    return fail(`"${code}" is only valid for ${coupon.applicableCycles.join("/")} billing.`, coupon);
  }
  if (originalAmountPaise < coupon.minAmountPaise) {
    return fail(
      `Minimum order amount for "${code}" is ₹${(coupon.minAmountPaise / 100).toFixed(2)}.`,
      coupon,
    );
  }

  let discountPaise = 0;
  let bonusCredits = 0;
  if (coupon.kind === "PERCENT") {
    const pct = Math.min(100, Math.max(0, coupon.value));
    discountPaise = Math.round((originalAmountPaise * pct) / 100);
    if (coupon.maxDiscountPaise !== null) {
      discountPaise = Math.min(discountPaise, coupon.maxDiscountPaise);
    }
    discountPaise = Math.min(discountPaise, originalAmountPaise);
  } else if (coupon.kind === "FLAT_PAISE") {
    discountPaise = Math.min(coupon.value, originalAmountPaise);
  } else if (coupon.kind === "BONUS_CREDITS") {
    bonusCredits = Math.max(0, coupon.value);
  }

  const finalAmountPaise = Math.max(0, originalAmountPaise - discountPaise);
  const summary =
    bonusCredits > 0
      ? `${code} applied: +${bonusCredits} bonus AI credits granted immediately.`
      : `${code} applied: save ₹${(discountPaise / 100).toFixed(2)} (pay ₹${(finalAmountPaise / 100).toFixed(2)}).`;

  return {
    valid: true,
    code,
    reason: "Eligible",
    coupon,
    originalAmountPaise,
    discountPaise,
    finalAmountPaise,
    bonusCredits,
    summary,
  };
}

export function formatCouponsReferralsCsv(
  redemptions: CouponRedemptionRow[],
  referrals: ReferralRewardRow[],
): string {
  const header = ["Type", "Code", "Plan/Direction", "Original (INR)", "Discount (INR)", "Final (INR)", "Credits", "Date", "Note"].join(",");
  const rows: string[] = [];
  for (const r of redemptions) {
    rows.push(
      [
        csvSafeCell("COUPON"),
        csvSafeCell(r.code),
        csvSafeCell(`${r.planCode}/${r.billingCycle}`),
        csvSafeCell((r.originalAmountPaise / 100).toFixed(2)),
        csvSafeCell((r.discountPaise / 100).toFixed(2)),
        csvSafeCell((r.finalAmountPaise / 100).toFixed(2)),
        csvSafeCell(r.bonusCreditsGranted),
        csvSafeCell(r.redeemedAt),
        csvSafeCell(r.label),
      ].join(","),
    );
  }
  for (const ref of referrals) {
    rows.push(
      [
        csvSafeCell("REFERRAL"),
        csvSafeCell(ref.referralCode),
        csvSafeCell(ref.direction),
        csvSafeCell("0.00"),
        csvSafeCell("0.00"),
        csvSafeCell("0.00"),
        csvSafeCell(ref.creditsAwarded),
        csvSafeCell(ref.createdAt),
        csvSafeCell(ref.counterpartyLabel),
      ].join(","),
    );
  }
  return [header, ...rows].join("\n");
}
