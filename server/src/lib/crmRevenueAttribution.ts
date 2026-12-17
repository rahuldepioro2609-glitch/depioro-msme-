/**
 * Phase 109 — CRM Revenue Attribution & Channel ROI Engine
 *
 * Zero-dependency attribution engine unifying:
 * - CRM Deal Pipeline (Won deal revenue, open pipeline value, sales cycle velocity, win rate)
 * - Downstream Customer Realized Revenue (Paid Invoices & Completed Store Orders linked via customerId or phone)
 * - Per-Channel Marketing Spend -> Live ROAS & CAC (Cost per Won Deal)
 * - 6-month IST revenue trend & stage funnel conversion analysis
 * - OWASP formula-safe RFC-4180 CSV export
 */

import { CRM_LEAD_SOURCES, normalizeCrmPhone, type CrmLeadSource } from "./crmFoundation.js";

export const CRM_ATTRIBUTION_RULE_TYPE = "CRM_REVENUE_ATTRIBUTION";
export const CRM_ATTRIBUTION_WINDOWS = ["30", "90", "365", "all"] as const;
export type CrmAttributionWindow = (typeof CRM_ATTRIBUTION_WINDOWS)[number];

export interface ChannelSpendConfig {
  spendBySourcePaise: Record<CrmLeadSource, number>;
  updatedAt: string | null;
}

export interface AttributionLeadInput {
  id: string;
  name: string;
  phone: string | null;
  company: string | null;
  customerId: string | null;
  source: string;
  status: string; // OPEN | WON | LOST
  stageId: string;
  estimatedValuePaise: number;
  createdAt: Date | string;
  wonAt: Date | string | null;
  updatedAt: Date | string;
}

export interface AttributionStageInput {
  id: string;
  name: string;
  color: string;
  position: number;
  isWon: boolean;
  isLost: boolean;
}

export interface AttributionInvoiceInput {
  id: string;
  customerId: string | null;
  customerPhone: string | null;
  total: number; // paise
  paidAmount: number; // paise
  status: string;
  date: Date | string;
}

export interface AttributionOrderInput {
  id: string;
  customerPhone: string | null;
  total: number; // paise
  status: string;
  createdAt: Date | string;
}

export interface ChannelAttributionRow {
  source: CrmLeadSource;
  leadsCount: number;
  openCount: number;
  wonCount: number;
  lostCount: number;
  winRatePct: number;
  openPipelinePaise: number;
  wonDealRevenuePaise: number;
  linkedCustomerRevenuePaise: number;
  totalAttributedRevenuePaise: number;
  revenueSharePct: number;
  avgDealSizePaise: number;
  avgCycleDays: number | null;
  spendPaise: number;
  roas: number | null;
  cacPaise: number | null;
}

export interface MonthlyRevenuePoint {
  monthKey: string; // YYYY-MM (IST)
  label: string; // e.g. "Dec 2026"
  wonDealRevenuePaise: number;
  linkedCustomerRevenuePaise: number;
  totalRevenuePaise: number;
  wonDealsCount: number;
}

export interface FunnelStageMetric {
  stageId: string;
  name: string;
  color: string;
  position: number;
  isWon: boolean;
  isLost: boolean;
  dealsCount: number;
  totalValuePaise: number;
  shareOfLeadsPct: number;
}

export interface TopAttributedDeal {
  leadId: string;
  name: string;
  company: string | null;
  source: CrmLeadSource;
  status: string;
  wonDealRevenuePaise: number;
  linkedCustomerRevenuePaise: number;
  totalAttributedRevenuePaise: number;
  cycleDays: number | null;
}

export interface RevenueAttributionReport {
  window: CrmAttributionWindow;
  generatedAt: string;
  kpis: {
    totalLeads: number;
    wonDeals: number;
    openDeals: number;
    lostDeals: number;
    winRatePct: number;
    wonDealRevenuePaise: number;
    linkedCustomerRevenuePaise: number;
    totalAttributedRevenuePaise: number;
    openPipelinePaise: number;
    avgDealSizePaise: number;
    avgCycleDays: number | null;
    totalSpendPaise: number;
    blendedRoas: number | null;
    blendedCacPaise: number | null;
    topChannel: CrmLeadSource | null;
  };
  channels: ChannelAttributionRow[];
  monthlyTrend: MonthlyRevenuePoint[];
  funnel: FunnelStageMetric[];
  topDeals: TopAttributedDeal[];
  insights: string[];
  spendConfig: ChannelSpendConfig;
}

export function getDefaultChannelSpendConfig(): ChannelSpendConfig {
  const spendBySourcePaise = {} as Record<CrmLeadSource, number>;
  for (const s of CRM_LEAD_SOURCES) {
    spendBySourcePaise[s] = 0;
  }
  return { spendBySourcePaise, updatedAt: null };
}

export function normalizeChannelSpendConfig(raw: unknown): ChannelSpendConfig {
  const base = getDefaultChannelSpendConfig();
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;
  const map = (obj.spendBySourcePaise && typeof obj.spendBySourcePaise === "object"
    ? obj.spendBySourcePaise
    : {}) as Record<string, unknown>;

  for (const s of CRM_LEAD_SOURCES) {
    const val = Number(map[s]);
    if (Number.isFinite(val) && val >= 0) {
      base.spendBySourcePaise[s] = Math.min(10_000_000_000, Math.round(val));
    }
  }
  if (typeof obj.updatedAt === "string") {
    base.updatedAt = obj.updatedAt;
  }
  return base;
}

function toSource(raw: string): CrmLeadSource {
  const upper = (raw || "").trim().toUpperCase();
  return (CRM_LEAD_SOURCES as readonly string[]).includes(upper)
    ? (upper as CrmLeadSource)
    : "MANUAL";
}

function toMs(d: Date | string | null | undefined): number | null {
  if (!d) return null;
  const ms = typeof d === "string" ? Date.parse(d) : d.getTime();
  return Number.isFinite(ms) ? ms : null;
}

function istMonthKey(ms: number): string {
  const ist = new Date(ms + 5.5 * 3_600_000);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function monthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-");
  const idx = Number(m) - 1;
  return `${MONTH_SHORT[idx] ?? m} ${y}`;
}

function buildLast6MonthKeys(nowMs: number): string[] {
  const ist = new Date(nowMs + 5.5 * 3_600_000);
  const y = ist.getUTCFullYear();
  const m = ist.getUTCMonth(); // 0..11
  const keys: string[] = [];
  for (let offset = 5; offset >= 0; offset -= 1) {
    const d = new Date(Date.UTC(y, m - offset, 1));
    keys.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return keys;
}

function csvSafeCell(value: string | number | null | undefined): string {
  const str = value == null ? "" : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

/**
 * Computes multi-channel CRM revenue attribution uniting closed-won deals with
 * downstream customer Invoices & Store Orders (first-touch source attribution per customer/phone).
 */
export function buildRevenueAttributionReport(params: {
  window: CrmAttributionWindow;
  leads: AttributionLeadInput[];
  stages: AttributionStageInput[];
  invoices: AttributionInvoiceInput[];
  orders: AttributionOrderInput[];
  spendConfig?: ChannelSpendConfig;
  now?: Date;
}): RevenueAttributionReport {
  const nowMs = (params.now ?? new Date()).getTime();
  const spendConfig = params.spendConfig ?? getDefaultChannelSpendConfig();
  const windowDays = params.window === "all" ? null : Number(params.window);
  const cutoffMs = windowDays ? nowMs - windowDays * 86_400_000 : null;

  // Filter leads in window by creation or won timestamp
  const leadsInWindow = params.leads.filter((l) => {
    if (cutoffMs === null) return true;
    const created = toMs(l.createdAt) ?? 0;
    const won = toMs(l.wonAt) ?? 0;
    return created >= cutoffMs || won >= cutoffMs;
  });

  // First-touch attribution map: customerId / normalized phone -> earliest lead in workspace
  const sortedAllLeads = [...params.leads].sort((a, b) => (toMs(a.createdAt) ?? 0) - (toMs(b.createdAt) ?? 0));
  const firstTouchByCustomerId = new Map<string, AttributionLeadInput>();
  const firstTouchByPhone = new Map<string, AttributionLeadInput>();
  for (const l of sortedAllLeads) {
    if (l.customerId && !firstTouchByCustomerId.has(l.customerId)) {
      firstTouchByCustomerId.set(l.customerId, l);
    }
    const p = normalizeCrmPhone(l.phone);
    if (p && !firstTouchByPhone.has(p)) {
      firstTouchByPhone.set(p, l);
    }
  }

  // Attribute downstream paid invoices & non-cancelled store orders to first-touch lead/source
  const linkedRevByLeadId = new Map<string, number>();
  const linkedRevBySource = new Map<CrmLeadSource, number>();
  const monthlyMap = new Map<string, MonthlyRevenuePoint>();
  const monthKeys = buildLast6MonthKeys(nowMs);
  for (const mk of monthKeys) {
    monthlyMap.set(mk, {
      monthKey: mk,
      label: monthLabel(mk),
      wonDealRevenuePaise: 0,
      linkedCustomerRevenuePaise: 0,
      totalRevenuePaise: 0,
      wonDealsCount: 0,
    });
  }

  const creditLinkedRevenue = (lead: AttributionLeadInput, amountPaise: number, eventMs: number | null) => {
    if (amountPaise <= 0) return;
    const src = toSource(lead.source);
    linkedRevByLeadId.set(lead.id, (linkedRevByLeadId.get(lead.id) ?? 0) + amountPaise);
    linkedRevBySource.set(src, (linkedRevBySource.get(src) ?? 0) + amountPaise);
    if (eventMs !== null) {
      const mk = istMonthKey(eventMs);
      const pt = monthlyMap.get(mk);
      if (pt) {
        pt.linkedCustomerRevenuePaise += amountPaise;
        pt.totalRevenuePaise += amountPaise;
      }
    }
  };

  for (const inv of params.invoices) {
    if (inv.status === "CANCELLED" || inv.status === "DRAFT") continue;
    const invMs = toMs(inv.date);
    if (cutoffMs !== null && invMs !== null && invMs < cutoffMs) continue;
    const realized = inv.paidAmount > 0 ? inv.paidAmount : inv.status === "PAID" ? inv.total : 0;
    if (realized <= 0) continue;

    const p = normalizeCrmPhone(inv.customerPhone);
    const matchedLead =
      (inv.customerId ? firstTouchByCustomerId.get(inv.customerId) : undefined) ??
      (p ? firstTouchByPhone.get(p) : undefined);
    if (matchedLead) {
      creditLinkedRevenue(matchedLead, realized, invMs);
    }
  }

  for (const ord of params.orders) {
    if (ord.status === "CANCELLED") continue;
    const ordMs = toMs(ord.createdAt);
    if (cutoffMs !== null && ordMs !== null && ordMs < cutoffMs) continue;
    if (ord.total <= 0) continue;

    const p = normalizeCrmPhone(ord.customerPhone);
    const matchedLead = p ? firstTouchByPhone.get(p) : undefined;
    if (matchedLead) {
      creditLinkedRevenue(matchedLead, ord.total, ordMs);
    }
  }

  // Per-source accumulator
  const sourceStats = new Map<
    CrmLeadSource,
    {
      leadsCount: number;
      openCount: number;
      wonCount: number;
      lostCount: number;
      openPipelinePaise: number;
      wonDealRevenuePaise: number;
      cycleDaysSum: number;
      cycleDaysCount: number;
    }
  >();

  for (const s of CRM_LEAD_SOURCES) {
    sourceStats.set(s, {
      leadsCount: 0,
      openCount: 0,
      wonCount: 0,
      lostCount: 0,
      openPipelinePaise: 0,
      wonDealRevenuePaise: 0,
      cycleDaysSum: 0,
      cycleDaysCount: 0,
    });
  }

  let totalWonDealRevenuePaise = 0;
  let totalOpenPipelinePaise = 0;
  let totalWonDeals = 0;
  let totalOpenDeals = 0;
  let totalLostDeals = 0;
  let globalCycleSum = 0;
  let globalCycleCount = 0;

  const dealRankList: TopAttributedDeal[] = [];

  for (const lead of leadsInWindow) {
    const src = toSource(lead.source);
    const acc = sourceStats.get(src)!;
    acc.leadsCount += 1;

    let cycleDays: number | null = null;
    const wonRev = lead.status === "WON" ? Math.max(0, lead.estimatedValuePaise || 0) : 0;
    const linkedRev = linkedRevByLeadId.get(lead.id) ?? 0;

    if (lead.status === "WON") {
      acc.wonCount += 1;
      acc.wonDealRevenuePaise += wonRev;
      totalWonDeals += 1;
      totalWonDealRevenuePaise += wonRev;

      const createdMs = toMs(lead.createdAt);
      const wonMs = toMs(lead.wonAt) ?? toMs(lead.updatedAt);
      if (createdMs !== null && wonMs !== null && wonMs >= createdMs) {
        cycleDays = Math.max(0, Math.round(((wonMs - createdMs) / 86_400_000) * 10) / 10);
        acc.cycleDaysSum += cycleDays;
        acc.cycleDaysCount += 1;
        globalCycleSum += cycleDays;
        globalCycleCount += 1;
      }

      if (wonMs !== null) {
        const mk = istMonthKey(wonMs);
        const pt = monthlyMap.get(mk);
        if (pt) {
          pt.wonDealRevenuePaise += wonRev;
          pt.totalRevenuePaise += wonRev;
          pt.wonDealsCount += 1;
        }
      }
    } else if (lead.status === "LOST") {
      acc.lostCount += 1;
      totalLostDeals += 1;
    } else {
      acc.openCount += 1;
      acc.openPipelinePaise += Math.max(0, lead.estimatedValuePaise || 0);
      totalOpenDeals += 1;
      totalOpenPipelinePaise += Math.max(0, lead.estimatedValuePaise || 0);
    }

    const totalForLead = wonRev + linkedRev;
    if (totalForLead > 0) {
      dealRankList.push({
        leadId: lead.id,
        name: lead.name,
        company: lead.company,
        source: src,
        status: lead.status,
        wonDealRevenuePaise: wonRev,
        linkedCustomerRevenuePaise: linkedRev,
        totalAttributedRevenuePaise: totalForLead,
        cycleDays,
      });
    }
  }

  const totalLinkedCustomerRevenuePaise = Array.from(linkedRevBySource.values()).reduce((a, b) => a + b, 0);
  const totalAttributedRevenuePaise = totalWonDealRevenuePaise + totalLinkedCustomerRevenuePaise;
  const totalSpendPaise = CRM_LEAD_SOURCES.reduce(
    (sum, s) => sum + Math.max(0, spendConfig.spendBySourcePaise[s] ?? 0),
    0,
  );

  const channels: ChannelAttributionRow[] = CRM_LEAD_SOURCES.map((source) => {
    const acc = sourceStats.get(source)!;
    const linkedRev = linkedRevBySource.get(source) ?? 0;
    const totalRev = acc.wonDealRevenuePaise + linkedRev;
    const closed = acc.wonCount + acc.lostCount;
    const winRatePct = closed > 0 ? Math.round((acc.wonCount / closed) * 1000) / 10 : 0;
    const revenueSharePct =
      totalAttributedRevenuePaise > 0
        ? Math.round((totalRev / totalAttributedRevenuePaise) * 1000) / 10
        : 0;
    const avgDealSizePaise = acc.wonCount > 0 ? Math.round(acc.wonDealRevenuePaise / acc.wonCount) : 0;
    const avgCycleDays =
      acc.cycleDaysCount > 0 ? Math.round((acc.cycleDaysSum / acc.cycleDaysCount) * 10) / 10 : null;
    const spendPaise = Math.max(0, spendConfig.spendBySourcePaise[source] ?? 0);
    const roas = spendPaise > 0 ? Math.round((totalRev / spendPaise) * 100) / 100 : null;
    const cacPaise = spendPaise > 0 && acc.wonCount > 0 ? Math.round(spendPaise / acc.wonCount) : null;

    return {
      source,
      leadsCount: acc.leadsCount,
      openCount: acc.openCount,
      wonCount: acc.wonCount,
      lostCount: acc.lostCount,
      winRatePct,
      openPipelinePaise: acc.openPipelinePaise,
      wonDealRevenuePaise: acc.wonDealRevenuePaise,
      linkedCustomerRevenuePaise: linkedRev,
      totalAttributedRevenuePaise: totalRev,
      revenueSharePct,
      avgDealSizePaise,
      avgCycleDays,
      spendPaise,
      roas,
      cacPaise,
    };
  })
    .filter((c) => c.leadsCount > 0 || c.totalAttributedRevenuePaise > 0 || c.spendPaise > 0)
    .sort((a, b) => b.totalAttributedRevenuePaise - a.totalAttributedRevenuePaise || b.leadsCount - a.leadsCount);

  const closedGlobal = totalWonDeals + totalLostDeals;
  const winRatePct = closedGlobal > 0 ? Math.round((totalWonDeals / closedGlobal) * 1000) / 10 : 0;
  const avgDealSizePaise = totalWonDeals > 0 ? Math.round(totalWonDealRevenuePaise / totalWonDeals) : 0;
  const avgCycleDays = globalCycleCount > 0 ? Math.round((globalCycleSum / globalCycleCount) * 10) / 10 : null;
  const blendedRoas =
    totalSpendPaise > 0 ? Math.round((totalAttributedRevenuePaise / totalSpendPaise) * 100) / 100 : null;
  const blendedCacPaise =
    totalSpendPaise > 0 && totalWonDeals > 0 ? Math.round(totalSpendPaise / totalWonDeals) : null;
  const topChannel = channels.find((c) => c.totalAttributedRevenuePaise > 0)?.source ?? null;

  // Stage funnel distribution
  const sortedStages = [...params.stages].sort((a, b) => a.position - b.position);
  const funnel: FunnelStageMetric[] = sortedStages.map((st) => {
    const stageLeads = leadsInWindow.filter((l) => l.stageId === st.id);
    const totalValuePaise = stageLeads.reduce((s, l) => s + Math.max(0, l.estimatedValuePaise || 0), 0);
    return {
      stageId: st.id,
      name: st.name,
      color: st.color,
      position: st.position,
      isWon: st.isWon,
      isLost: st.isLost,
      dealsCount: stageLeads.length,
      totalValuePaise,
      shareOfLeadsPct:
        leadsInWindow.length > 0 ? Math.round((stageLeads.length / leadsInWindow.length) * 1000) / 10 : 0,
    };
  });

  const topDeals = dealRankList
    .sort((a, b) => b.totalAttributedRevenuePaise - a.totalAttributedRevenuePaise)
    .slice(0, 10);

  // Actionable insights
  const insights: string[] = [];
  if (topChannel) {
    const topRow = channels.find((c) => c.source === topChannel)!;
    insights.push(
      `${topChannel} is your #1 revenue driver at ${topRow.revenueSharePct}% share (₹${Math.round(
        topRow.totalAttributedRevenuePaise / 100,
      ).toLocaleString("en-IN")}).`,
    );
  }
  const bestRoasRow = channels
    .filter((c) => c.roas !== null && c.spendPaise > 0)
    .sort((a, b) => (b.roas ?? 0) - (a.roas ?? 0))[0];
  if (bestRoasRow && bestRoasRow.roas !== null) {
    insights.push(
      `${bestRoasRow.source} delivers the strongest marketing ROI at ${bestRoasRow.roas}x ROAS.`,
    );
  }
  const fastestRow = channels
    .filter((c) => c.avgCycleDays !== null && c.wonCount > 0)
    .sort((a, b) => (a.avgCycleDays ?? 999) - (b.avgCycleDays ?? 999))[0];
  if (fastestRow && fastestRow.avgCycleDays !== null) {
    insights.push(
      `${fastestRow.source} leads close fastest — averaging ${fastestRow.avgCycleDays} days from capture to won.`,
    );
  }
  if (totalLinkedCustomerRevenuePaise > 0) {
    insights.push(
      `₹${Math.round(totalLinkedCustomerRevenuePaise / 100).toLocaleString(
        "en-IN",
      )} in downstream paid invoices & storefront orders was attributed back to first-touch CRM lead sources.`,
    );
  }
  if (insights.length === 0) {
    insights.push("Move deals to Won or link customers with paid invoices to unlock channel ROI & velocity insights.");
  }

  return {
    window: params.window,
    generatedAt: new Date(nowMs).toISOString(),
    kpis: {
      totalLeads: leadsInWindow.length,
      wonDeals: totalWonDeals,
      openDeals: totalOpenDeals,
      lostDeals: totalLostDeals,
      winRatePct,
      wonDealRevenuePaise: totalWonDealRevenuePaise,
      linkedCustomerRevenuePaise: totalLinkedCustomerRevenuePaise,
      totalAttributedRevenuePaise,
      openPipelinePaise: totalOpenPipelinePaise,
      avgDealSizePaise,
      avgCycleDays,
      totalSpendPaise,
      blendedRoas,
      blendedCacPaise,
      topChannel,
    },
    channels,
    monthlyTrend: monthKeys.map((k) => monthlyMap.get(k)!),
    funnel,
    topDeals,
    insights,
    spendConfig,
  };
}

export function formatRevenueAttributionCsv(report: RevenueAttributionReport): string {
  const header = [
    "Channel",
    "Total Leads",
    "Open Deals",
    "Won Deals",
    "Lost Deals",
    "Win Rate (%)",
    "Won Deal Revenue (INR)",
    "Linked Invoice/Order LTV (INR)",
    "Total Attributed Revenue (INR)",
    "Revenue Share (%)",
    "Avg Deal Size (INR)",
    "Avg Cycle (Days)",
    "Channel Spend (INR)",
    "ROAS (x)",
    "CAC (INR)",
  ];
  const lines = [header.join(",")];

  for (const c of report.channels) {
    lines.push(
      [
        csvSafeCell(c.source),
        c.leadsCount,
        c.openCount,
        c.wonCount,
        c.lostCount,
        c.winRatePct,
        (c.wonDealRevenuePaise / 100).toFixed(2),
        (c.linkedCustomerRevenuePaise / 100).toFixed(2),
        (c.totalAttributedRevenuePaise / 100).toFixed(2),
        c.revenueSharePct,
        (c.avgDealSizePaise / 100).toFixed(2),
        c.avgCycleDays ?? "",
        (c.spendPaise / 100).toFixed(2),
        c.roas ?? "",
        c.cacPaise !== null ? (c.cacPaise / 100).toFixed(2) : "",
      ].join(","),
    );
  }
  return lines.join("\n");
}
