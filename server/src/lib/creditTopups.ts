import type { Prisma, PrismaClient } from "@prisma/client";
import { publicId } from "./ids.js";
import { formatMinorCurrency, normalizeBillingCurrency, type BillingCurrency } from "./stripeBilling.js";
import { adjustCreditsInTx } from "../services/credits.js";

export const AI_CREDIT_ALERT_RULE_TYPE = "AI_CREDIT_LOW_ALERT_POLICY";

export const AI_CREDIT_TOPUP_PACK_CODES = ["PACK_100", "PACK_300", "PACK_750", "PACK_2000"] as const;
export type CreditTopupPackCode = (typeof AI_CREDIT_TOPUP_PACK_CODES)[number];

export interface CreditTopupPackSpec {
  code: CreditTopupPackCode;
  name: string;
  tagline: string;
  credits: number;
  bonusCredits: number;
  totalCredits: number;
  popular?: boolean;
  pricesMinor: Record<BillingCurrency, number>;
}

export const AI_CREDIT_TOPUP_PACKS: readonly CreditTopupPackSpec[] = [
  {
    code: "PACK_100",
    name: "Starter Boost",
    tagline: "Quick top-up for seasonal posts & replies",
    credits: 100,
    bonusCredits: 0,
    totalCredits: 100,
    pricesMinor: { INR: 29900, USD: 500, EUR: 500 },
  },
  {
    code: "PACK_300",
    name: "Growth Pack",
    tagline: "Best for active local marketing & weekly campaigns",
    credits: 300,
    bonusCredits: 25,
    totalCredits: 325,
    popular: true,
    pricesMinor: { INR: 79900, USD: 1200, EUR: 1100 },
  },
  {
    code: "PACK_750",
    name: "Pro Power Pack",
    tagline: "High-volume AI content, audits & autonomous agents",
    credits: 750,
    bonusCredits: 100,
    totalCredits: 850,
    pricesMinor: { INR: 179900, USD: 2500, EUR: 2300 },
  },
  {
    code: "PACK_2000",
    name: "Agency Bulk Pack",
    tagline: "Multi-branch agencies & heavy autonomous workflows",
    credits: 2000,
    bonusCredits: 400,
    totalCredits: 2400,
    pricesMinor: { INR: 399900, USD: 5500, EUR: 5000 },
  },
];

export function getTopupPackByCode(code: string): CreditTopupPackSpec | null {
  const up = code.trim().toUpperCase();
  return AI_CREDIT_TOPUP_PACKS.find((p) => p.code === up) ?? null;
}

export interface PricedTopupPack extends CreditTopupPackSpec {
  currency: BillingCurrency;
  amountMinor: number;
  formattedPrice: string;
  pricePerCreditMinor: number;
}

export function listTopupPacks(rawCurrency?: string | null): PricedTopupPack[] {
  const currency = normalizeBillingCurrency(rawCurrency);
  return AI_CREDIT_TOPUP_PACKS.map((p) => {
    const amountMinor = p.pricesMinor[currency];
    return {
      ...p,
      currency,
      amountMinor,
      formattedPrice: formatMinorCurrency(amountMinor, currency),
      pricePerCreditMinor: Math.round(amountMinor / Math.max(1, p.totalCredits)),
    };
  });
}

export interface ForecastLedgerEntry {
  delta: number;
  reason: string;
  createdAt: Date | string;
}

export interface CreditConsumerRow {
  reason: string;
  operations: number;
  creditsSpent: number;
  sharePct: number;
}

export interface CreditDailyBurnPoint {
  date: string; // IST YYYY-MM-DD
  spent: number;
  added: number;
}

export interface CreditUsageForecast {
  currentCredits: number;
  monthlyAllowance: number;
  consumed7d: number;
  consumed30d: number;
  added30d: number;
  refunded30d: number;
  dailyBurnRate7d: number;
  dailyBurnRate30d: number;
  blendedDailyBurnRate: number;
  projectedMonthlyBurn: number;
  daysUntilExhaustion: number | null;
  projectedExhaustionDate: string | null;
  daysUntilRenewal: number | null;
  willExhaustBeforeRenewal: boolean;
  projectedShortfallCredits: number;
  recommendedPackCode: CreditTopupPackCode | null;
  topConsumers: CreditConsumerRow[];
  dailySeries: CreditDailyBurnPoint[];
}

function toIstDateKey(d: Date): string {
  const ist = new Date(d.getTime() + 330 * 60_000);
  return ist.toISOString().slice(0, 10);
}

/**
 * Pure AI credit usage forecasting engine over the last 30 days of AiCreditLedger entries.
 */
export function computeCreditUsageForecast(input: {
  currentCredits: number;
  monthlyAllowance: number;
  currentPeriodEnd?: Date | string | null;
  ledger: ForecastLedgerEntry[];
  now?: Date;
}): CreditUsageForecast {
  const now = input.now ?? new Date();
  const ms7d = now.getTime() - 7 * 86400_000;
  const ms30d = now.getTime() - 30 * 86400_000;

  let consumed7d = 0;
  let consumed30d = 0;
  let added30d = 0;
  let refunded30d = 0;

  const byReason = new Map<string, { operations: number; creditsSpent: number }>();

  // Build 14-day IST series buckets
  const dailyMap = new Map<string, { spent: number; added: number }>();
  for (let i = 13; i >= 0; i--) {
    const key = toIstDateKey(new Date(now.getTime() - i * 86400_000));
    dailyMap.set(key, { spent: 0, added: 0 });
  }

  for (const row of input.ledger) {
    const dt = new Date(row.createdAt);
    const ts = dt.getTime();
    if (Number.isNaN(ts) || ts < ms30d || ts > now.getTime() + 60_000) continue;

    const dayKey = toIstDateKey(dt);
    const bucket = dailyMap.get(dayKey);

    if (row.delta < 0) {
      const spent = Math.abs(row.delta);
      consumed30d += spent;
      if (ts >= ms7d) consumed7d += spent;
      if (bucket) bucket.spent += spent;

      const prev = byReason.get(row.reason) ?? { operations: 0, creditsSpent: 0 };
      prev.operations += 1;
      prev.creditsSpent += spent;
      byReason.set(row.reason, prev);
    } else if (row.delta > 0) {
      if (row.reason === "AI_REFUND") {
        refunded30d += row.delta;
      } else {
        added30d += row.delta;
      }
      if (bucket) bucket.added += row.delta;
    }
  }

  const dailyBurnRate7d = Number((consumed7d / 7).toFixed(2));
  const dailyBurnRate30d = Number((consumed30d / 30).toFixed(2));
  const blendedDailyBurnRate = Number((dailyBurnRate7d * 0.6 + dailyBurnRate30d * 0.4).toFixed(2));
  const projectedMonthlyBurn = Math.round(blendedDailyBurnRate * 30);

  const daysUntilExhaustion =
    blendedDailyBurnRate > 0 ? Math.floor(Math.max(0, input.currentCredits) / blendedDailyBurnRate) : null;
  const projectedExhaustionDate =
    daysUntilExhaustion !== null
      ? new Date(now.getTime() + daysUntilExhaustion * 86400_000).toISOString()
      : null;

  let daysUntilRenewal: number | null = null;
  if (input.currentPeriodEnd) {
    const endTs = new Date(input.currentPeriodEnd).getTime();
    if (!Number.isNaN(endTs)) {
      daysUntilRenewal = Math.max(0, Math.ceil((endTs - now.getTime()) / 86400_000));
    }
  }

  const projectedNeedBeforeRenewal =
    daysUntilRenewal !== null ? Math.ceil(blendedDailyBurnRate * daysUntilRenewal) : projectedMonthlyBurn;
  const projectedShortfallCredits = Math.max(0, projectedNeedBeforeRenewal - input.currentCredits);
  const willExhaustBeforeRenewal =
    daysUntilExhaustion !== null && daysUntilRenewal !== null && daysUntilExhaustion < daysUntilRenewal;

  let recommendedPackCode: CreditTopupPackCode | null = null;
  if (projectedShortfallCredits > 0) {
    const match = AI_CREDIT_TOPUP_PACKS.find((p) => p.totalCredits >= projectedShortfallCredits);
    recommendedPackCode = match ? match.code : "PACK_2000";
  }

  const topConsumers: CreditConsumerRow[] = [...byReason.entries()]
    .map(([reason, stats]) => ({
      reason,
      operations: stats.operations,
      creditsSpent: stats.creditsSpent,
      sharePct: consumed30d > 0 ? Math.round((stats.creditsSpent / consumed30d) * 100) : 0,
    }))
    .sort((a, b) => b.creditsSpent - a.creditsSpent)
    .slice(0, 8);

  const dailySeries: CreditDailyBurnPoint[] = [...dailyMap.entries()].map(([date, val]) => ({
    date,
    spent: val.spent,
    added: val.added,
  }));

  return {
    currentCredits: input.currentCredits,
    monthlyAllowance: input.monthlyAllowance,
    consumed7d,
    consumed30d,
    added30d,
    refunded30d,
    dailyBurnRate7d,
    dailyBurnRate30d,
    blendedDailyBurnRate,
    projectedMonthlyBurn,
    daysUntilExhaustion,
    projectedExhaustionDate,
    daysUntilRenewal,
    willExhaustBeforeRenewal,
    projectedShortfallCredits,
    recommendedPackCode,
    topConsumers,
    dailySeries,
  };
}

export interface LowCreditAlertPolicy {
  enabled: boolean;
  lowCreditThreshold: number;
  criticalCreditThreshold: number;
  warnDaysRunway: number;
  cooldownHours: number;
  notifyInApp: boolean;
  lastAlertedAt: string | null;
  lastAlertLevel: "OK" | "LOW" | "CRITICAL" | null;
}

export const DEFAULT_LOW_CREDIT_ALERT_POLICY: LowCreditAlertPolicy = {
  enabled: true,
  lowCreditThreshold: 25,
  criticalCreditThreshold: 10,
  warnDaysRunway: 5,
  cooldownHours: 24,
  notifyInApp: true,
  lastAlertedAt: null,
  lastAlertLevel: null,
};

export function normalizeLowCreditAlertPolicy(raw: unknown): LowCreditAlertPolicy {
  const obj = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const clamp = (v: unknown, def: number, min: number, max: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : def;

  const low = clamp(obj.lowCreditThreshold, DEFAULT_LOW_CREDIT_ALERT_POLICY.lowCreditThreshold, 5, 5000);
  const critical = Math.min(
    low,
    clamp(obj.criticalCreditThreshold, DEFAULT_LOW_CREDIT_ALERT_POLICY.criticalCreditThreshold, 0, 2000),
  );

  const rawLevel = typeof obj.lastAlertLevel === "string" ? obj.lastAlertLevel.toUpperCase() : null;
  const lastAlertLevel =
    rawLevel === "OK" || rawLevel === "LOW" || rawLevel === "CRITICAL" ? rawLevel : null;

  return {
    enabled: typeof obj.enabled === "boolean" ? obj.enabled : DEFAULT_LOW_CREDIT_ALERT_POLICY.enabled,
    lowCreditThreshold: low,
    criticalCreditThreshold: critical,
    warnDaysRunway: clamp(obj.warnDaysRunway, DEFAULT_LOW_CREDIT_ALERT_POLICY.warnDaysRunway, 1, 30),
    cooldownHours: clamp(obj.cooldownHours, DEFAULT_LOW_CREDIT_ALERT_POLICY.cooldownHours, 1, 168),
    notifyInApp: typeof obj.notifyInApp === "boolean" ? obj.notifyInApp : true,
    lastAlertedAt: typeof obj.lastAlertedAt === "string" ? obj.lastAlertedAt : null,
    lastAlertLevel,
  };
}

export interface LowCreditAlertEvaluation {
  severity: "OK" | "LOW" | "CRITICAL";
  shouldNotify: boolean;
  cooldownActive: boolean;
  nextEligibleAt: string | null;
  reasons: string[];
}

export function evaluateLowCreditAlert(
  currentCredits: number,
  forecast: Pick<CreditUsageForecast, "daysUntilExhaustion" | "willExhaustBeforeRenewal" | "blendedDailyBurnRate">,
  policy: LowCreditAlertPolicy,
  now = new Date(),
): LowCreditAlertEvaluation {
  const reasons: string[] = [];
  let severity: "OK" | "LOW" | "CRITICAL" = "OK";

  if (currentCredits <= policy.criticalCreditThreshold) {
    severity = "CRITICAL";
    reasons.push(`Balance (${currentCredits}) is at or below critical threshold (${policy.criticalCreditThreshold}).`);
  } else if (currentCredits <= policy.lowCreditThreshold) {
    severity = "LOW";
    reasons.push(`Balance (${currentCredits}) is at or below low-credit threshold (${policy.lowCreditThreshold}).`);
  }

  if (
    forecast.daysUntilExhaustion !== null &&
    forecast.blendedDailyBurnRate > 0 &&
    forecast.daysUntilExhaustion <= policy.warnDaysRunway
  ) {
    if (severity === "OK") severity = forecast.daysUntilExhaustion <= 1 ? "CRITICAL" : "LOW";
    reasons.push(
      `At ${forecast.blendedDailyBurnRate}/day burn rate, credits will run out in ~${forecast.daysUntilExhaustion} day(s).`,
    );
  }

  let cooldownActive = false;
  let nextEligibleAt: string | null = null;
  if (policy.lastAlertedAt) {
    const lastTs = new Date(policy.lastAlertedAt).getTime();
    if (!Number.isNaN(lastTs)) {
      const eligibleTs = lastTs + policy.cooldownHours * 3600_000;
      if (now.getTime() < eligibleTs) {
        cooldownActive = true;
        nextEligibleAt = new Date(eligibleTs).toISOString();
      }
    }
  }

  // Always escalate if severity upgraded from LOW -> CRITICAL even during cooldown
  const escalatedToCritical = severity === "CRITICAL" && policy.lastAlertLevel !== "CRITICAL";
  const shouldNotify =
    policy.enabled && severity !== "OK" && (!cooldownActive || escalatedToCritical);

  return {
    severity,
    shouldNotify,
    cooldownActive,
    nextEligibleAt,
    reasons,
  };
}

export interface SettleCreditTopupInput {
  businessId: string;
  paymentId: string;
  packCode: CreditTopupPackCode;
  currency: BillingCurrency;
  gatewayPaymentId: string;
  gatewaySignature?: string | null;
  actorId?: string | null;
  source: "TOPUP_VERIFY_API" | "SANDBOX_TOPUP";
  now?: Date;
}

export interface SettleCreditTopupResult {
  alreadySettled: boolean;
  paymentId: string;
  invoiceNumber: string | null;
  packCode: CreditTopupPackCode;
  creditsGranted: number;
  balanceAfter: number | null;
  ledgerId: string | null;
}

/**
 * Atomically settles a CREATED top-up payment into PAID and credits Business.aiCredits + AiCreditLedger
 * inside one Prisma interactive $transaction using a compare-and-swap status guard.
 */
export async function settleCreditTopupAtomic(
  db: Pick<PrismaClient, "$transaction">,
  input: SettleCreditTopupInput,
): Promise<SettleCreditTopupResult> {
  const pack = getTopupPackByCode(input.packCode);
  if (!pack) throw new Error(`Unknown credit top-up pack: ${input.packCode}`);

  const now = input.now ?? new Date();
  const generatedInvoice = `DEP-TOP-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}-${publicId(5).toUpperCase()}`;

  return db.$transaction(async (tx) => {
    const existing = await tx.payment.findUnique({ where: { id: input.paymentId } });
    if (!existing || existing.businessId !== input.businessId) {
      throw new Error("Top-up payment order not found");
    }

    const claimed = await tx.payment.updateMany({
      where: { id: input.paymentId, businessId: input.businessId, status: { not: "PAID" } },
      data: {
        status: "PAID",
        razorpayPaymentId: input.gatewayPaymentId,
        ...(input.gatewaySignature ? { razorpaySignature: input.gatewaySignature } : {}),
        invoiceNumber: existing.invoiceNumber ?? generatedInvoice,
        paidAt: existing.paidAt ?? now,
      },
    });

    if (claimed.count === 0) {
      return {
        alreadySettled: true,
        paymentId: existing.id,
        invoiceNumber: existing.invoiceNumber ?? null,
        packCode: pack.code,
        creditsGranted: 0,
        balanceAfter: null,
        ledgerId: null,
      };
    }

    const invoiceNumber = existing.invoiceNumber ?? generatedInvoice;
    const adj = await adjustCreditsInTx(tx, input.businessId, pack.totalCredits, "TOPUP", {
      paymentId: existing.id,
      invoiceNumber,
      packCode: pack.code,
      baseCredits: pack.credits,
      bonusCredits: pack.bonusCredits,
      currency: input.currency,
      source: input.source,
      atomicTx: true,
    });

    await tx.notification.create({
      data: {
        businessId: input.businessId,
        title: `+${pack.totalCredits} AI credits added`,
        body: `${pack.name} top-up settled (Invoice ${invoiceNumber}). New balance: ${adj.balanceAfter} AI credits.`,
        type: "SUCCESS",
        link: "/billing",
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        businessId: input.businessId,
        action: "AI_CREDIT_TOPUP_SETTLED",
        targetType: "Payment",
        targetId: existing.id,
        meta: {
          packCode: pack.code,
          baseCredits: pack.credits,
          bonusCredits: pack.bonusCredits,
          totalCredits: pack.totalCredits,
          currency: input.currency,
          amountMinor: existing.amount,
          invoiceNumber,
          balanceAfter: adj.balanceAfter,
          ledgerId: adj.ledgerId,
          source: input.source,
          atomicTx: true,
        } as Prisma.InputJsonValue,
      },
    });

    return {
      alreadySettled: false,
      paymentId: existing.id,
      invoiceNumber,
      packCode: pack.code,
      creditsGranted: pack.totalCredits,
      balanceAfter: adj.balanceAfter,
      ledgerId: adj.ledgerId,
    };
  });
}

function csvSafeCell(value: unknown): string {
  const raw = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

/** OWASP formula-safe CSV export of AI credit forecast & top feature consumption. */
export function formatCreditForecastCsv(forecast: CreditUsageForecast): string {
  const header = ["Section", "Key", "Operations / Spent", "Added / Share %", "Notes"].join(",");
  const rows: string[] = [
    [
      csvSafeCell("SUMMARY"),
      csvSafeCell("Current Balance"),
      csvSafeCell(forecast.currentCredits),
      csvSafeCell(`${forecast.blendedDailyBurnRate}/day`),
      csvSafeCell(
        forecast.daysUntilExhaustion !== null
          ? `Est. ${forecast.daysUntilExhaustion} days runway`
          : "No active burn",
      ),
    ].join(","),
    ...forecast.topConsumers.map((c) =>
      [
        csvSafeCell("FEATURE_BURN"),
        csvSafeCell(c.reason),
        csvSafeCell(c.creditsSpent),
        csvSafeCell(`${c.sharePct}%`),
        csvSafeCell(`${c.operations} ops (30d)`),
      ].join(","),
    ),
    ...forecast.dailySeries.map((d) =>
      [
        csvSafeCell("DAILY_SERIES"),
        csvSafeCell(d.date),
        csvSafeCell(d.spent),
        csvSafeCell(d.added),
        csvSafeCell("IST daily ledger"),
      ].join(","),
    ),
  ];

  return [header, ...rows].join("\n");
}
