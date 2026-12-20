// Zero-dependency AI Provider Cost & Token Usage Monitor domain engine (P154).
// Uses real meta token counts when logged on AiCreditLedger, with transparent profile estimates otherwise.

export const AI_PROVIDER_BUDGET_KEY = "admin_ai_provider_budget";
export const AI_MONITOR_WINDOWS = [7, 30, 90] as const;
export type AiMonitorWindowDays = (typeof AI_MONITOR_WINDOWS)[number];

export const DEFAULT_MONTHLY_BUDGET_PAISE = 1_500_000; // ₹15,000 / month
export const DEFAULT_ALERT_THRESHOLD_PCT = 80;
export const DEFAULT_USD_TO_INR = 84;

export interface AiProviderBudgetConfig {
  monthlyBudgetPaise: number;
  alertThresholdPct: number; // 10..100
  usdToInr: number; // 50..150
}

export interface TokenCostProfile {
  avgInputTokens: number;
  avgOutputTokens: number;
  defaultCostPaisePerCall?: number;
}

// Conservative per-call token baselines when AiCreditLedger.meta lacks explicit token telemetry.
export const DEFAULT_TOKEN_PROFILES: Record<string, TokenCostProfile> = {
  AI_POST: { avgInputTokens: 650, avgOutputTokens: 480 },
  AI_COPY: { avgInputTokens: 700, avgOutputTokens: 520 },
  AI_AUDIT: { avgInputTokens: 1_200, avgOutputTokens: 900 },
  AI_REPLY: { avgInputTokens: 420, avgOutputTokens: 180 },
  AI_CHAT: { avgInputTokens: 950, avgOutputTokens: 420 },
  AI_IMAGE: { avgInputTokens: 250, avgOutputTokens: 0, defaultCostPaisePerCall: 320 },
  AI_REPURPOSE: { avgInputTokens: 1_100, avgOutputTokens: 850 },
  AI_STORYBOARD: { avgInputTokens: 900, avgOutputTokens: 760 },
};

// Blended USD per 1M tokens for cost estimation.
export const PROVIDER_PRICING_USD_PER_1M: Record<string, { input: number; output: number }> = {
  gemini: { input: 0.15, output: 0.6 },
  claude: { input: 3.0, output: 15.0 },
  mock: { input: 0, output: 0 },
};

export interface AiLedgerMonitorRow {
  businessId: string;
  businessName: string;
  delta: number;
  reason: string;
  meta: unknown;
  createdAt: Date;
}

export interface AiProviderSummaryRow {
  provider: string;
  calls: number;
  credits: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostPaise: number;
  sharePct: number;
}

export interface AiModuleMonitorRow {
  reason: string;
  calls: number;
  credits: number;
  avgTokensPerCall: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostPaise: number;
  sharePct: number;
}

export interface AiTenantMonitorRow {
  businessId: string;
  businessName: string;
  calls: number;
  credits: number;
  totalTokens: number;
  estimatedCostPaise: number;
}

export interface AiDailyTrendPoint {
  date: string; // YYYY-MM-DD (UTC)
  calls: number;
  credits: number;
  totalTokens: number;
  estimatedCostPaise: number;
}

export interface AiProviderUsageReport {
  windowDays: AiMonitorWindowDays;
  generatedAt: string;
  activeProvider: string;
  activeModel: string;
  budget: AiProviderBudgetConfig;
  kpis: {
    totalCalls: number;
    totalCredits: number;
    refundedCalls: number;
    refundedCredits: number;
    errorRefundRatePct: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostPaise: number;
    projectedMonthlyCostPaise: number;
    budgetUtilizationPct: number;
    budgetStatus: "HEALTHY" | "WARNING" | "CRITICAL";
    hasEstimatedTelemetry: boolean;
  };
  byProvider: AiProviderSummaryRow[];
  byModule: AiModuleMonitorRow[];
  topTenants: AiTenantMonitorRow[];
  dailyTrend: AiDailyTrendPoint[];
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.max(min, Math.min(max, n));
}

function pct(part: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.round((part / total) * 1000) / 10;
}

export function normalizeAiMonitorWindow(raw: unknown): AiMonitorWindowDays {
  const n = Number(raw);
  if (n === 7 || n === 90) return n;
  return 30;
}

export function normalizeAiProviderBudget(raw: unknown): AiProviderBudgetConfig {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    monthlyBudgetPaise: clampInt(obj.monthlyBudgetPaise, DEFAULT_MONTHLY_BUDGET_PAISE, 10_000, 1_000_000_000),
    alertThresholdPct: clampInt(obj.alertThresholdPct, DEFAULT_ALERT_THRESHOLD_PCT, 10, 100),
    usdToInr: clampInt(obj.usdToInr, DEFAULT_USD_TO_INR, 50, 150),
  };
}

function dateKeyUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function recentDateKeys(now: Date, days: number): string[] {
  const keys: string[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
    keys.push(dateKeyUtc(d));
  }
  return keys;
}

function resolveRowTelemetry(row: AiLedgerMonitorRow, fallbackProvider: string, usdToInr: number) {
  const meta = row.meta && typeof row.meta === "object" ? (row.meta as Record<string, unknown>) : {};
  const rawProvider = typeof meta.provider === "string" ? meta.provider.trim().toLowerCase() : "";
  const provider =
    rawProvider === "gemini" || rawProvider === "claude" || rawProvider === "mock"
      ? rawProvider
      : fallbackProvider.toLowerCase().includes("claude")
        ? "claude"
        : fallbackProvider.toLowerCase().includes("gemini")
          ? "gemini"
          : "mock";

  const profile = DEFAULT_TOKEN_PROFILES[row.reason] ?? { avgInputTokens: 600, avgOutputTokens: 350 };
  const hasExplicitIn = typeof meta.inputTokens === "number" && Number.isFinite(meta.inputTokens) && meta.inputTokens >= 0;
  const hasExplicitOut = typeof meta.outputTokens === "number" && Number.isFinite(meta.outputTokens) && meta.outputTokens >= 0;
  const inputTokens = hasExplicitIn ? Math.round(meta.inputTokens as number) : profile.avgInputTokens;
  const outputTokens = hasExplicitOut ? Math.round(meta.outputTokens as number) : profile.avgOutputTokens;
  const estimated = !(hasExplicitIn && hasExplicitOut);

  let costPaise = 0;
  if (typeof meta.costPaise === "number" && Number.isFinite(meta.costPaise) && meta.costPaise >= 0) {
    costPaise = Math.round(meta.costPaise);
  } else if (profile.defaultCostPaisePerCall && provider !== "mock") {
    costPaise = profile.defaultCostPaisePerCall;
  } else {
    const pricing = PROVIDER_PRICING_USD_PER_1M[provider] ?? PROVIDER_PRICING_USD_PER_1M.gemini;
    const usd = (inputTokens * pricing.input + outputTokens * pricing.output) / 1_000_000;
    costPaise = Math.round(usd * usdToInr * 100);
  }

  return { provider, inputTokens, outputTokens, costPaise, estimated };
}

export function computeAiProviderUsageReport(params: {
  ledgerRows: AiLedgerMonitorRow[];
  activeProvider: string;
  activeModel: string;
  budget?: Partial<AiProviderBudgetConfig>;
  windowDays?: number;
  now?: Date;
}): AiProviderUsageReport {
  const now = params.now ?? new Date();
  const windowDays = normalizeAiMonitorWindow(params.windowDays);
  const budget = normalizeAiProviderBudget(params.budget);
  const windowStart = now.getTime() - windowDays * 86_400_000;

  let totalCalls = 0;
  let totalCredits = 0;
  let refundedCalls = 0;
  let refundedCredits = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let estimatedCostPaise = 0;
  let hasEstimatedTelemetry = false;

  const providerMap = new Map<string, Omit<AiProviderSummaryRow, "sharePct">>();
  const moduleMap = new Map<string, Omit<AiModuleMonitorRow, "sharePct" | "avgTokensPerCall">>();
  const tenantMap = new Map<string, AiTenantMonitorRow>();

  const trendDays = Math.min(windowDays, 14);
  const trendKeys = recentDateKeys(now, trendDays);
  const trendMap = new Map<string, AiDailyTrendPoint>();
  for (const k of trendKeys) {
    trendMap.set(k, { date: k, calls: 0, credits: 0, totalTokens: 0, estimatedCostPaise: 0 });
  }

  for (const row of params.ledgerRows) {
    const ts = row.createdAt.getTime();
    if (ts < windowStart || ts > now.getTime()) continue;

    if (row.reason === "AI_REFUND" && row.delta > 0) {
      refundedCalls += 1;
      refundedCredits += row.delta;
      continue;
    }
    if (row.delta >= 0) continue;

    const credits = Math.abs(row.delta);
    const t = resolveRowTelemetry(row, params.activeProvider, budget.usdToInr);
    if (t.estimated) hasEstimatedTelemetry = true;

    totalCalls += 1;
    totalCredits += credits;
    inputTokens += t.inputTokens;
    outputTokens += t.outputTokens;
    estimatedCostPaise += t.costPaise;

    const pCur = providerMap.get(t.provider) ?? {
      provider: t.provider,
      calls: 0,
      credits: 0,
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      estimatedCostPaise: 0,
    };
    pCur.calls += 1;
    pCur.credits += credits;
    pCur.inputTokens += t.inputTokens;
    pCur.outputTokens += t.outputTokens;
    pCur.totalTokens += t.inputTokens + t.outputTokens;
    pCur.estimatedCostPaise += t.costPaise;
    providerMap.set(t.provider, pCur);

    const mCur = moduleMap.get(row.reason) ?? {
      reason: row.reason,
      calls: 0,
      credits: 0,
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostPaise: 0,
    };
    mCur.calls += 1;
    mCur.credits += credits;
    mCur.inputTokens += t.inputTokens;
    mCur.outputTokens += t.outputTokens;
    mCur.estimatedCostPaise += t.costPaise;
    moduleMap.set(row.reason, mCur);

    const tenCur = tenantMap.get(row.businessId) ?? {
      businessId: row.businessId,
      businessName: row.businessName,
      calls: 0,
      credits: 0,
      totalTokens: 0,
      estimatedCostPaise: 0,
    };
    tenCur.calls += 1;
    tenCur.credits += credits;
    tenCur.totalTokens += t.inputTokens + t.outputTokens;
    tenCur.estimatedCostPaise += t.costPaise;
    tenantMap.set(row.businessId, tenCur);

    const dKey = dateKeyUtc(row.createdAt);
    const dCur = trendMap.get(dKey);
    if (dCur) {
      dCur.calls += 1;
      dCur.credits += credits;
      dCur.totalTokens += t.inputTokens + t.outputTokens;
      dCur.estimatedCostPaise += t.costPaise;
    }
  }

  const totalTokens = inputTokens + outputTokens;
  const projectedMonthlyCostPaise = Math.round((estimatedCostPaise / windowDays) * 30);
  const budgetUtilizationPct = pct(projectedMonthlyCostPaise, budget.monthlyBudgetPaise);
  const budgetStatus: "HEALTHY" | "WARNING" | "CRITICAL" =
    budgetUtilizationPct >= 100
      ? "CRITICAL"
      : budgetUtilizationPct >= budget.alertThresholdPct
        ? "WARNING"
        : "HEALTHY";
  const errorRefundRatePct = pct(refundedCalls, totalCalls + refundedCalls);

  const byProvider = Array.from(providerMap.values())
    .map((p) => ({ ...p, sharePct: pct(p.totalTokens, totalTokens) }))
    .sort((a, b) => b.estimatedCostPaise - a.estimatedCostPaise || b.totalTokens - a.totalTokens);

  const byModule = Array.from(moduleMap.values())
    .map((m) => ({
      ...m,
      avgTokensPerCall: m.calls > 0 ? Math.round((m.inputTokens + m.outputTokens) / m.calls) : 0,
      sharePct: pct(m.credits, totalCredits),
    }))
    .sort((a, b) => b.estimatedCostPaise - a.estimatedCostPaise || b.credits - a.credits);

  const topTenants = Array.from(tenantMap.values())
    .sort((a, b) => b.credits - a.credits || b.totalTokens - a.totalTokens)
    .slice(0, 10);

  return {
    windowDays,
    generatedAt: now.toISOString(),
    activeProvider: params.activeProvider,
    activeModel: params.activeModel,
    budget,
    kpis: {
      totalCalls,
      totalCredits,
      refundedCalls,
      refundedCredits,
      errorRefundRatePct,
      inputTokens,
      outputTokens,
      totalTokens,
      estimatedCostPaise,
      projectedMonthlyCostPaise,
      budgetUtilizationPct,
      budgetStatus,
      hasEstimatedTelemetry,
    },
    byProvider,
    byModule,
    topTenants,
    dailyTrend: trendKeys.map((k) => trendMap.get(k)!),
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

export function formatAiMonitorCsv(report: AiProviderUsageReport): string {
  const lines: string[] = [];
  const pushRow = (cells: unknown[]) => lines.push(cells.map(escapeCsvCell).join(","));

  pushRow(["Section", "Name", "Calls", "Credits", "Tokens", "Est Cost (INR)", "Extra"]);
  pushRow([
    "KPI",
    `${report.activeProvider} (${report.activeModel})`,
    report.kpis.totalCalls,
    report.kpis.totalCredits,
    report.kpis.totalTokens,
    (report.kpis.estimatedCostPaise / 100).toFixed(2),
    `Budget ${report.kpis.budgetStatus} (${report.kpis.budgetUtilizationPct}%)`,
  ]);
  for (const p of report.byProvider) {
    pushRow(["PROVIDER", p.provider, p.calls, p.credits, p.totalTokens, (p.estimatedCostPaise / 100).toFixed(2), `${p.sharePct}% tokens`]);
  }
  for (const m of report.byModule) {
    pushRow(["MODULE", m.reason, m.calls, m.credits, m.inputTokens + m.outputTokens, (m.estimatedCostPaise / 100).toFixed(2), `${m.avgTokensPerCall} avg tok`]);
  }
  for (const t of report.topTenants) {
    pushRow(["TENANT", t.businessName, t.calls, t.credits, t.totalTokens, (t.estimatedCostPaise / 100).toFixed(2), t.businessId]);
  }
  return `${lines.join("\n")}\n`;
}
