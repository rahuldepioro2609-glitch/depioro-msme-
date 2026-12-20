// Zero-dependency SaaS Revenue Metrics & AI Margin domain engine (P152).
// All currency values are integer paise (₹1 = 100) to avoid floating-point drift.

export const REVENUE_UNIT_ECONOMICS_KEY = "admin_revenue_unit_economics";
export const REVENUE_WINDOWS = [30, 90, 180, 365] as const;
export type RevenueWindowDays = (typeof REVENUE_WINDOWS)[number];

export const DEFAULT_AI_COST_PER_CREDIT_PAISE = 120; // ₹1.20 / credit default COGS
export const DEFAULT_PAYMENT_GATEWAY_FEE_BPS = 200; // 2.00% blended fee
export const DEFAULT_MONTHLY_INFRA_OVERHEAD_PAISE = 0;

export interface RevenueUnitEconomics {
  aiCostPerCreditPaise: number;
  paymentGatewayFeeBps: number;
  monthlyInfraOverheadPaise: number;
}

export interface RevenueSubscriptionInput {
  id: string;
  businessId: string;
  status: string; // ACTIVE | TRIALING | PAST_DUE | CANCELLED
  billingCycle: string; // MONTHLY | ANNUAL
  planCode: string; // FREE | STARTER | PROFESSIONAL | BUSINESS
  planName: string;
  monthlyPricePaise: number;
  annualPricePaise: number;
  updatedAt: Date;
  createdAt: Date;
}

export interface RevenuePaymentInput {
  id: string;
  amountPaise: number;
  currency: string;
  status: string; // CREATED | PAID | FAILED | REFUNDED
  paidAt: Date | null;
  createdAt: Date;
}

export interface RevenueCreditInput {
  delta: number;
  reason: string;
  createdAt: Date;
}

export interface PlanRevenueRow {
  planCode: string;
  planName: string;
  activeCount: number;
  trialingCount: number;
  mrrPaise: number;
  sharePct: number;
  arpuPaise: number;
}

export interface BillingCycleRow {
  cycle: "MONTHLY" | "ANNUAL";
  count: number;
  mrrPaise: number;
  sharePct: number;
}

export interface MonthlyRevenuePoint {
  month: string; // YYYY-MM
  collectedPaise: number;
  refundedPaise: number;
  creditsConsumed: number;
  estimatedAiCostPaise: number;
  grossProfitPaise: number;
}

export interface AiMarginModuleRow {
  reason: string;
  calls: number;
  credits: number;
  estimatedCostPaise: number;
  sharePct: number;
}

export interface SaasRevenueMetricsSnapshot {
  windowDays: RevenueWindowDays;
  generatedAt: string;
  unitEconomics: RevenueUnitEconomics;
  kpis: {
    mrrPaise: number;
    arrPaise: number;
    atRiskMrrPaise: number;
    activePaidSubscriptions: number;
    trialingPaidSubscriptions: number;
    pastDueSubscriptions: number;
    cancelledInWindow: number;
    totalBusinesses: number;
    arpuPaise: number;
    conversionRatePct: number;
    churnRatePct: number;
    estimatedLtvPaise: number;
    collectedInWindowPaise: number;
    collectedPrevWindowPaise: number;
    revenueGrowthPct: number | null;
    refundedInWindowPaise: number;
    netRevenuePaise: number;
    failedPaymentCount: number;
    failedPaymentAmountPaise: number;
  };
  aiMargin: {
    creditsConsumed: number;
    creditsRefunded: number;
    aiCostPaise: number;
    gatewayFeesPaise: number;
    infraOverheadPaise: number;
    totalCogsPaise: number;
    grossProfitPaise: number;
    grossMarginPct: number | null;
    aiCostRatioPct: number | null;
    modules: AiMarginModuleRow[];
  };
  planBreakdown: PlanRevenueRow[];
  billingCycleBreakdown: BillingCycleRow[];
  monthlyTrend: MonthlyRevenuePoint[];
}

const DAY_MS = 86_400_000;

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.max(min, Math.min(max, n));
}

function pct(part: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.round((part / total) * 1000) / 10;
}

export function normalizeRevenueWindow(raw: unknown): RevenueWindowDays {
  const n = Number(raw);
  if (n === 90 || n === 180 || n === 365) return n;
  return 30;
}

export function normalizeRevenueUnitEconomics(raw: unknown): RevenueUnitEconomics {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    aiCostPerCreditPaise: clampInt(obj.aiCostPerCreditPaise, DEFAULT_AI_COST_PER_CREDIT_PAISE, 0, 10_000),
    paymentGatewayFeeBps: clampInt(obj.paymentGatewayFeeBps, DEFAULT_PAYMENT_GATEWAY_FEE_BPS, 0, 1_000),
    monthlyInfraOverheadPaise: clampInt(obj.monthlyInfraOverheadPaise, DEFAULT_MONTHLY_INFRA_OVERHEAD_PAISE, 0, 1_000_000_000),
  };
}

export function normalizeMrrPaise(input: {
  planCode: string;
  billingCycle: string;
  monthlyPricePaise: number;
  annualPricePaise: number;
}): number {
  if (input.planCode.toUpperCase() === "FREE") return 0;
  if (input.billingCycle.toUpperCase() === "ANNUAL") {
    return Math.round(Math.max(0, input.annualPricePaise) / 12);
  }
  return Math.max(0, input.monthlyPricePaise);
}

function monthKeyUtc(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function lastSixMonthKeys(now: Date): string[] {
  const keys: string[] = [];
  const baseYear = now.getUTCFullYear();
  const baseMonth = now.getUTCMonth();
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(baseYear, baseMonth - i, 1));
    keys.push(monthKeyUtc(d));
  }
  return keys;
}

export function computeSaasRevenueMetrics(params: {
  subscriptions: RevenueSubscriptionInput[];
  payments: RevenuePaymentInput[];
  creditLedger: RevenueCreditInput[];
  totalBusinesses: number;
  unitEconomics?: RevenueUnitEconomics;
  windowDays?: number;
  now?: Date;
}): SaasRevenueMetricsSnapshot {
  const now = params.now ?? new Date();
  const windowDays = normalizeRevenueWindow(params.windowDays);
  const unitEconomics = normalizeRevenueUnitEconomics(params.unitEconomics);

  const windowStart = now.getTime() - windowDays * DAY_MS;
  const prevWindowStart = windowStart - windowDays * DAY_MS;

  // Subscriptions & MRR/ARR
  let mrrPaise = 0;
  let atRiskMrrPaise = 0;
  let activePaidSubscriptions = 0;
  let trialingPaidSubscriptions = 0;
  let pastDueSubscriptions = 0;
  let cancelledInWindow = 0;

  const planMap = new Map<string, PlanRevenueRow>();
  const cycleMap: Record<"MONTHLY" | "ANNUAL", { count: number; mrrPaise: number }> = {
    MONTHLY: { count: 0, mrrPaise: 0 },
    ANNUAL: { count: 0, mrrPaise: 0 },
  };

  for (const s of params.subscriptions) {
    const code = s.planCode.toUpperCase();
    const isPaidPlan = code !== "FREE";
    const subMrr = normalizeMrrPaise(s);

    if (!planMap.has(code)) {
      planMap.set(code, {
        planCode: code,
        planName: s.planName,
        activeCount: 0,
        trialingCount: 0,
        mrrPaise: 0,
        sharePct: 0,
        arpuPaise: 0,
      });
    }
    const planRow = planMap.get(code)!;

    if (s.status === "ACTIVE") {
      planRow.activeCount += 1;
      if (isPaidPlan) {
        activePaidSubscriptions += 1;
        mrrPaise += subMrr;
        planRow.mrrPaise += subMrr;
        const cycle = s.billingCycle.toUpperCase() === "ANNUAL" ? "ANNUAL" : "MONTHLY";
        cycleMap[cycle].count += 1;
        cycleMap[cycle].mrrPaise += subMrr;
      }
    } else if (s.status === "TRIALING") {
      planRow.trialingCount += 1;
      if (isPaidPlan) {
        trialingPaidSubscriptions += 1;
        mrrPaise += subMrr;
        planRow.mrrPaise += subMrr;
      }
    } else if (s.status === "PAST_DUE") {
      if (isPaidPlan) {
        pastDueSubscriptions += 1;
        atRiskMrrPaise += subMrr;
      }
    } else if (s.status === "CANCELLED") {
      if (isPaidPlan && s.updatedAt.getTime() >= windowStart) {
        cancelledInWindow += 1;
      }
    }
  }

  const paidBase = activePaidSubscriptions + trialingPaidSubscriptions;
  const arrPaise = mrrPaise * 12;
  const arpuPaise = paidBase > 0 ? Math.round(mrrPaise / paidBase) : 0;
  const conversionRatePct = pct(paidBase, Math.max(params.totalBusinesses, paidBase));
  const churnDenominator = paidBase + cancelledInWindow;
  const churnRatePct = churnDenominator > 0 ? pct(cancelledInWindow, churnDenominator) : 0;

  // Normalize window churn to a monthly estimate for LTV.
  const monthlyChurnFraction = Math.min(1, (churnRatePct / 100) * (30 / windowDays));
  const estimatedLtvPaise = monthlyChurnFraction > 0 ? Math.round(arpuPaise / monthlyChurnFraction) : arpuPaise * 24;

  // Payments
  let collectedInWindowPaise = 0;
  let collectedPrevWindowPaise = 0;
  let refundedInWindowPaise = 0;
  let failedPaymentCount = 0;
  let failedPaymentAmountPaise = 0;

  const monthKeys = lastSixMonthKeys(now);
  const monthBuckets = new Map<string, MonthlyRevenuePoint>();
  for (const key of monthKeys) {
    monthBuckets.set(key, {
      month: key,
      collectedPaise: 0,
      refundedPaise: 0,
      creditsConsumed: 0,
      estimatedAiCostPaise: 0,
      grossProfitPaise: 0,
    });
  }

  for (const p of params.payments) {
    const tsDate = p.paidAt ?? p.createdAt;
    const ts = tsDate.getTime();
    const mKey = monthKeyUtc(tsDate);
    const bucket = monthBuckets.get(mKey);

    if (p.status === "PAID") {
      if (ts >= windowStart && ts <= now.getTime()) {
        collectedInWindowPaise += p.amountPaise;
      } else if (ts >= prevWindowStart && ts < windowStart) {
        collectedPrevWindowPaise += p.amountPaise;
      }
      if (bucket) bucket.collectedPaise += p.amountPaise;
    } else if (p.status === "REFUNDED") {
      if (ts >= windowStart && ts <= now.getTime()) {
        refundedInWindowPaise += p.amountPaise;
      }
      if (bucket) bucket.refundedPaise += p.amountPaise;
    } else if (p.status === "FAILED") {
      if (ts >= windowStart && ts <= now.getTime()) {
        failedPaymentCount += 1;
        failedPaymentAmountPaise += p.amountPaise;
      }
    }
  }

  const netRevenuePaise = Math.max(0, collectedInWindowPaise - refundedInWindowPaise);
  const revenueGrowthPct =
    collectedPrevWindowPaise > 0
      ? Math.round(((collectedInWindowPaise - collectedPrevWindowPaise) / collectedPrevWindowPaise) * 1000) / 10
      : null;

  // AI credit usage & margin
  let creditsConsumed = 0;
  let creditsRefunded = 0;
  const moduleMap = new Map<string, { calls: number; credits: number }>();

  for (const row of params.creditLedger) {
    const ts = row.createdAt.getTime();
    const mKey = monthKeyUtc(row.createdAt);
    const bucket = monthBuckets.get(mKey);

    if (row.delta < 0) {
      const spent = Math.abs(row.delta);
      if (bucket) {
        bucket.creditsConsumed += spent;
        bucket.estimatedAiCostPaise += spent * unitEconomics.aiCostPerCreditPaise;
      }
      if (ts >= windowStart && ts <= now.getTime()) {
        creditsConsumed += spent;
        const cur = moduleMap.get(row.reason) ?? { calls: 0, credits: 0 };
        cur.calls += 1;
        cur.credits += spent;
        moduleMap.set(row.reason, cur);
      }
    } else if (row.reason === "AI_REFUND" && ts >= windowStart && ts <= now.getTime()) {
      creditsRefunded += row.delta;
    }
  }

  const effectiveCreditsConsumed = Math.max(0, creditsConsumed - creditsRefunded);
  const aiCostPaise = effectiveCreditsConsumed * unitEconomics.aiCostPerCreditPaise;
  const gatewayFeesPaise = Math.round((collectedInWindowPaise * unitEconomics.paymentGatewayFeeBps) / 10_000);
  const infraOverheadPaise = Math.round((unitEconomics.monthlyInfraOverheadPaise * windowDays) / 30);
  const totalCogsPaise = aiCostPaise + gatewayFeesPaise + infraOverheadPaise;
  const grossProfitPaise = netRevenuePaise - totalCogsPaise;
  const grossMarginPct = netRevenuePaise > 0 ? Math.max(-999, Math.min(100, Math.round((grossProfitPaise / netRevenuePaise) * 1000) / 10)) : null;
  const aiCostRatioPct = netRevenuePaise > 0 ? Math.round((aiCostPaise / netRevenuePaise) * 1000) / 10 : null;

  const modules: AiMarginModuleRow[] = Array.from(moduleMap.entries())
    .map(([reason, v]) => ({
      reason,
      calls: v.calls,
      credits: v.credits,
      estimatedCostPaise: v.credits * unitEconomics.aiCostPerCreditPaise,
      sharePct: pct(v.credits, creditsConsumed),
    }))
    .sort((a, b) => b.credits - a.credits);

  const orderRank: Record<string, number> = { FREE: 0, STARTER: 1, PROFESSIONAL: 2, BUSINESS: 3 };
  const planBreakdown = Array.from(planMap.values())
    .map((p) => {
      const denom = p.activeCount + p.trialingCount;
      return {
        ...p,
        sharePct: pct(p.mrrPaise, mrrPaise),
        arpuPaise: denom > 0 ? Math.round(p.mrrPaise / denom) : 0,
      };
    })
    .sort((a, b) => (orderRank[a.planCode] ?? 99) - (orderRank[b.planCode] ?? 99));

  const billingCycleBreakdown: BillingCycleRow[] = (["MONTHLY", "ANNUAL"] as const).map((cycle) => ({
    cycle,
    count: cycleMap[cycle].count,
    mrrPaise: cycleMap[cycle].mrrPaise,
    sharePct: pct(cycleMap[cycle].mrrPaise, mrrPaise),
  }));

  const monthlyTrend = monthKeys.map((key) => {
    const b = monthBuckets.get(key)!;
    const net = Math.max(0, b.collectedPaise - b.refundedPaise);
    const fees = Math.round((b.collectedPaise * unitEconomics.paymentGatewayFeeBps) / 10_000);
    return {
      ...b,
      grossProfitPaise: net - b.estimatedAiCostPaise - fees - unitEconomics.monthlyInfraOverheadPaise,
    };
  });

  return {
    windowDays,
    generatedAt: now.toISOString(),
    unitEconomics,
    kpis: {
      mrrPaise,
      arrPaise,
      atRiskMrrPaise,
      activePaidSubscriptions,
      trialingPaidSubscriptions,
      pastDueSubscriptions,
      cancelledInWindow,
      totalBusinesses: params.totalBusinesses,
      arpuPaise,
      conversionRatePct,
      churnRatePct,
      estimatedLtvPaise,
      collectedInWindowPaise,
      collectedPrevWindowPaise,
      revenueGrowthPct,
      refundedInWindowPaise,
      netRevenuePaise,
      failedPaymentCount,
      failedPaymentAmountPaise,
    },
    aiMargin: {
      creditsConsumed,
      creditsRefunded,
      aiCostPaise,
      gatewayFeesPaise,
      infraOverheadPaise,
      totalCogsPaise,
      grossProfitPaise,
      grossMarginPct,
      aiCostRatioPct,
      modules,
    },
    planBreakdown,
    billingCycleBreakdown,
    monthlyTrend,
  };
}

function escapeCsvCell(value: unknown): string {
  let str = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatRevenueMetricsCsv(snapshot: SaasRevenueMetricsSnapshot): string {
  const lines: string[] = [];
  const pushRow = (cells: unknown[]) => lines.push(cells.map(escapeCsvCell).join(","));

  pushRow(["Section", "Metric / Label", "Value", "Extra"]);
  pushRow(["KPI", "Window Days", snapshot.windowDays, snapshot.generatedAt]);
  pushRow(["KPI", "MRR (INR)", (snapshot.kpis.mrrPaise / 100).toFixed(2), ""]);
  pushRow(["KPI", "ARR (INR)", (snapshot.kpis.arrPaise / 100).toFixed(2), ""]);
  pushRow(["KPI", "At-Risk MRR (INR)", (snapshot.kpis.atRiskMrrPaise / 100).toFixed(2), `${snapshot.kpis.pastDueSubscriptions} past due`]);
  pushRow(["KPI", "ARPU (INR)", (snapshot.kpis.arpuPaise / 100).toFixed(2), `${snapshot.kpis.activePaidSubscriptions} active paid`]);
  pushRow(["KPI", "Churn Rate (%)", snapshot.kpis.churnRatePct.toFixed(1), `${snapshot.kpis.cancelledInWindow} cancelled`]);
  pushRow(["KPI", "Estimated LTV (INR)", (snapshot.kpis.estimatedLtvPaise / 100).toFixed(2), ""]);
  pushRow(["KPI", "Net Revenue (INR)", (snapshot.kpis.netRevenuePaise / 100).toFixed(2), `Refunds: ${(snapshot.kpis.refundedInWindowPaise / 100).toFixed(2)}`]);
  pushRow(["AI_MARGIN", "Credits Consumed", snapshot.aiMargin.creditsConsumed, `Refunded: ${snapshot.aiMargin.creditsRefunded}`]);
  pushRow(["AI_MARGIN", "Estimated AI Cost (INR)", (snapshot.aiMargin.aiCostPaise / 100).toFixed(2), `${snapshot.unitEconomics.aiCostPerCreditPaise} paise/cr`]);
  pushRow(["AI_MARGIN", "Gateway Fees (INR)", (snapshot.aiMargin.gatewayFeesPaise / 100).toFixed(2), `${snapshot.unitEconomics.paymentGatewayFeeBps} bps`]);
  pushRow(["AI_MARGIN", "Gross Profit (INR)", (snapshot.aiMargin.grossProfitPaise / 100).toFixed(2), snapshot.aiMargin.grossMarginPct !== null ? `${snapshot.aiMargin.grossMarginPct}%` : "N/A"]);

  for (const p of snapshot.planBreakdown) {
    pushRow(["PLAN", p.planCode, (p.mrrPaise / 100).toFixed(2), `Active: ${p.activeCount}, Share: ${p.sharePct}%`]);
  }
  for (const m of snapshot.monthlyTrend) {
    pushRow(["MONTH", m.month, (m.collectedPaise / 100).toFixed(2), `AI Cost: ${(m.estimatedAiCostPaise / 100).toFixed(2)}, Profit: ${(m.grossProfitPaise / 100).toFixed(2)}`]);
  }
  for (const mod of snapshot.aiMargin.modules) {
    pushRow(["AI_MODULE", mod.reason, mod.credits, `Calls: ${mod.calls}, Cost: ${(mod.estimatedCostPaise / 100).toFixed(2)}`]);
  }

  return `${lines.join("\n")}\n`;
}
