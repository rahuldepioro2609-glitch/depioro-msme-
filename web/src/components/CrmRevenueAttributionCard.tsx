import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  Clock,
  Download,
  IndianRupee,
  Sliders,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import { useState } from "react";
import { api, put, apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth";
import { tr } from "../lib/i18n";
import { Badge, Button, Card, EmptyState, Input, errorText, useToast } from "./ui";

interface ChannelAttributionRow {
  source: string;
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

interface MonthlyRevenuePoint {
  monthKey: string;
  label: string;
  wonDealRevenuePaise: number;
  linkedCustomerRevenuePaise: number;
  totalRevenuePaise: number;
  wonDealsCount: number;
}

interface FunnelStageMetric {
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

interface TopAttributedDeal {
  leadId: string;
  name: string;
  company: string | null;
  source: string;
  status: string;
  wonDealRevenuePaise: number;
  linkedCustomerRevenuePaise: number;
  totalAttributedRevenuePaise: number;
  cycleDays: number | null;
}

interface RevenueAttributionReport {
  window: "30" | "90" | "365" | "all";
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
    topChannel: string | null;
  };
  channels: ChannelAttributionRow[];
  monthlyTrend: MonthlyRevenuePoint[];
  funnel: FunnelStageMetric[];
  topDeals: TopAttributedDeal[];
  insights: string[];
  spendConfig: {
    spendBySourcePaise: Record<string, number>;
    updatedAt: string | null;
  };
}

const ALL_SOURCES = ["WHATSAPP", "GBP", "WEB_STORE", "SOCIAL", "REFERRAL", "WALK_IN", "IMPORT", "MANUAL"];

function formatInr(paise: number): string {
  return `₹${Math.round((paise || 0) / 100).toLocaleString("en-IN")}`;
}

export function CrmRevenueAttributionCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const { can } = useAuth();
  const canWrite = can("workspace.operations.write");

  const [windowDays, setWindowDays] = useState<"30" | "90" | "365" | "all">("90");
  const [editingSpend, setEditingSpend] = useState(false);
  const [spendDraftInr, setSpendDraftInr] = useState<Record<string, string>>({});

  const { data: report, isLoading } = useQuery({
    queryKey: ["crm-attribution", windowDays],
    queryFn: () => api<RevenueAttributionReport>(`/crm/attribution?days=${windowDays}`),
  });

  const saveSpend = useMutation({
    mutationFn: () => {
      const spendBySourcePaise: Record<string, number> = {};
      for (const s of ALL_SOURCES) {
        const val = Number(spendDraftInr[s] ?? 0);
        spendBySourcePaise[s] = Number.isFinite(val) && val > 0 ? Math.round(val * 100) : 0;
      }
      return put("/crm/attribution/spend", { spendBySourcePaise });
    },
    onSuccess: () => {
      setEditingSpend(false);
      qc.invalidateQueries({ queryKey: ["crm-attribution"] });
      toast(tr("Channel marketing spend updated — ROAS & CAC recalculated"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const openSpendEditor = () => {
    const next: Record<string, string> = {};
    for (const s of ALL_SOURCES) {
      const paise = report?.spendConfig.spendBySourcePaise[s] ?? 0;
      next[s] = paise > 0 ? String(Math.round(paise / 100)) : "";
    }
    setSpendDraftInr(next);
    setEditingSpend(true);
  };

  const exportCsv = async () => {
    try {
      const res = await apiFetch(`/api/crm/attribution/export?days=${windowDays}`, { credentials: "include" });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `depioro-crm-revenue-attribution-${windowDays}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  const maxMonthlyRev = Math.max(1, ...(report?.monthlyTrend ?? []).map((m) => m.totalRevenuePaise));
  const maxFunnelCount = Math.max(1, ...(report?.funnel ?? []).map((f) => f.dealsCount));

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
          {(
            [
              ["30", tr("30 Days")],
              ["90", tr("90 Days")],
              ["365", tr("1 Year")],
              ["all", tr("All Time")],
            ] as Array<["30" | "90" | "365" | "all", string]>
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setWindowDays(val)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                windowDays === val ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canWrite && (
            <Button variant="secondary" size="sm" onClick={() => (editingSpend ? setEditingSpend(false) : openSpendEditor())}>
              <Sliders className="size-3.5" /> {editingSpend ? tr("Close Spend Editor") : tr("Channel Spend & ROAS")}
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={exportCsv}>
            <Download className="size-3.5" /> {tr("Export CSV")}
          </Button>
        </div>
      </div>

      {/* Optional Channel Spend Editor */}
      {editingSpend && canWrite && (
        <Card className="border-brand-200 bg-brand-50/40 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold text-slate-900">{tr("Configure Channel Marketing Spend (₹)")}</h4>
              <p className="text-[11px] text-slate-500">
                {tr("Enter ad or campaign spend per acquisition channel to compute real ROAS and Cost per Won Deal (CAC).")}
              </p>
            </div>
            <Button size="sm" loading={saveSpend.isPending} onClick={() => saveSpend.mutate()}>
              {tr("Save Spend")}
            </Button>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-4">
            {ALL_SOURCES.map((src) => (
              <div key={src}>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">{src}</label>
                <Input
                  type="number"
                  min="0"
                  placeholder="0"
                  value={spendDraftInr[src] ?? ""}
                  onChange={(e) => setSpendDraftInr((prev) => ({ ...prev, [src]: e.target.value }))}
                  className="h-8 text-xs"
                />
              </div>
            ))}
          </div>
        </Card>
      )}

      {isLoading || !report ? (
        <Card className="p-8 text-center text-sm text-slate-500">{tr("Calculating multi-channel revenue attribution...")}</Card>
      ) : (
        <>
          {/* Executive KPI Strip */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Card className="p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>{tr("Attributed Revenue")}</span>
                <IndianRupee className="size-4 text-emerald-600" />
              </div>
              <p className="mt-1 text-2xl font-bold text-emerald-700">
                {formatInr(report.kpis.totalAttributedRevenuePaise)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {tr("Deals")}: {formatInr(report.kpis.wonDealRevenuePaise)} · {tr("LTV")}:{" "}
                {formatInr(report.kpis.linkedCustomerRevenuePaise)}
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>{tr("Win Rate & Deals")}</span>
                <Target className="size-4 text-brand-600" />
              </div>
              <p className="mt-1 text-2xl font-bold text-slate-900">{report.kpis.winRatePct}%</p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {report.kpis.wonDeals} {tr("won")} · {report.kpis.openDeals} {tr("open")} · {report.kpis.lostDeals}{" "}
                {tr("lost")}
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>{tr("Avg Deal & Cycle")}</span>
                <Clock className="size-4 text-indigo-600" />
              </div>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {formatInr(report.kpis.avgDealSizePaise)}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {report.kpis.avgCycleDays !== null
                  ? tr("Avg {d} days to close", { d: report.kpis.avgCycleDays })
                  : tr("No closed deals yet")}
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>{tr("Blended ROAS")}</span>
                <TrendingUp className="size-4 text-amber-600" />
              </div>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {report.kpis.blendedRoas !== null ? `${report.kpis.blendedRoas}x` : "—"}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {tr("Spend")}: {formatInr(report.kpis.totalSpendPaise)}
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>{tr("Blended CAC")}</span>
                <BarChart3 className="size-4 text-rose-500" />
              </div>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {report.kpis.blendedCacPaise !== null ? formatInr(report.kpis.blendedCacPaise) : "—"}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {report.kpis.topChannel
                  ? `${tr("Top")}: ${report.kpis.topChannel}`
                  : tr("Add spend to track CAC")}
              </p>
            </Card>
          </div>

          {/* Actionable Insights Strip */}
          {report.insights.length > 0 && (
            <Card className="border-indigo-100 bg-indigo-50/40 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-900">
                <Sparkles className="size-3.5 text-indigo-600" /> {tr("Attribution Intelligence")}
              </div>
              <ul className="mt-1.5 space-y-1 text-xs text-slate-700">
                {report.insights.map((ins, i) => (
                  <li key={i}>• {ins}</li>
                ))}
              </ul>
            </Card>
          )}

          {/* Channel Attribution & ROI Table */}
          <Card className="overflow-hidden">
            <div className="border-b border-slate-100 px-4 py-3">
              <h3 className="text-sm font-bold text-slate-900">{tr("Channel Revenue Attribution & ROI")}</h3>
              <p className="text-xs text-slate-500">
                {tr("First-touch attribution combining closed-won CRM deals with linked customer paid invoices & storefront orders.")}
              </p>
            </div>
            {report.channels.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<BarChart3 className="size-6" />}
                  title={tr("No attribution data in this period")}
                  text={tr("Add leads or switch to a wider time window to analyze channel performance.")}
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">{tr("Channel")}</th>
                      <th className="px-3 py-2.5">{tr("Leads / Won")}</th>
                      <th className="px-3 py-2.5">{tr("Win Rate")}</th>
                      <th className="px-3 py-2.5">{tr("Won Deals")}</th>
                      <th className="px-3 py-2.5">{tr("Linked LTV")}</th>
                      <th className="px-3 py-2.5">{tr("Total Revenue & Share")}</th>
                      <th className="px-3 py-2.5">{tr("Cycle")}</th>
                      <th className="px-3 py-2.5">{tr("ROAS / CAC")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.channels.map((ch) => (
                      <tr key={ch.source} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <Badge color={ch.source === report.kpis.topChannel ? "green" : "brand"}>
                              {ch.source}
                            </Badge>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-slate-700">
                          <span className="font-semibold text-slate-900">{ch.leadsCount}</span> /{" "}
                          <span className="font-semibold text-emerald-700">{ch.wonCount}</span>
                        </td>
                        <td className="px-3 py-3 font-medium text-slate-800">{ch.winRatePct}%</td>
                        <td className="px-3 py-3 text-slate-700">{formatInr(ch.wonDealRevenuePaise)}</td>
                        <td className="px-3 py-3 text-slate-700">{formatInr(ch.linkedCustomerRevenuePaise)}</td>
                        <td className="px-3 py-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900">
                              {formatInr(ch.totalAttributedRevenuePaise)}
                            </span>
                            <span className="text-[11px] text-slate-500">{ch.revenueSharePct}%</span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-emerald-500"
                              style={{ width: `${Math.min(100, ch.revenueSharePct)}%` }}
                            />
                          </div>
                        </td>
                        <td className="px-3 py-3 text-slate-600">
                          {ch.avgCycleDays !== null ? `${ch.avgCycleDays}d` : "—"}
                        </td>
                        <td className="px-3 py-3">
                          {ch.roas !== null ? (
                            <div>
                              <Badge color={ch.roas >= 3 ? "green" : ch.roas >= 1 ? "amber" : "red"}>
                                {ch.roas}x ROAS
                              </Badge>
                              {ch.cacPaise !== null && (
                                <p className="mt-0.5 text-[10px] text-slate-500">
                                  CAC {formatInr(ch.cacPaise)}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Bottom 2-Column Grid: 6-Month Revenue Trend + Stage Funnel */}
          <div className="grid gap-4 lg:grid-cols-2">
            {/* 6-Month Revenue Trend */}
            <Card className="p-4">
              <h3 className="text-sm font-bold text-slate-900">{tr("6-Month Attributed Revenue Trend (IST)")}</h3>
              <p className="text-xs text-slate-500">
                {tr("Won CRM deals (emerald) + linked customer invoices & orders (indigo)")}
              </p>
              <div className="mt-4 grid grid-cols-6 items-end gap-2 h-40">
                {report.monthlyTrend.map((m) => {
                  const totalPct = Math.round((m.totalRevenuePaise / maxMonthlyRev) * 100);
                  const wonPct =
                    m.totalRevenuePaise > 0
                      ? Math.round((m.wonDealRevenuePaise / m.totalRevenuePaise) * 100)
                      : 0;
                  return (
                    <div key={m.monthKey} className="flex h-full flex-col items-center justify-end gap-1">
                      <span className="text-[10px] font-semibold text-slate-700">
                        {m.totalRevenuePaise > 0 ? formatInr(m.totalRevenuePaise) : "₹0"}
                      </span>
                      <div className="flex w-full max-w-[36px] flex-1 items-end">
                        <div
                          className="flex w-full flex-col justify-end overflow-hidden rounded-t-lg bg-slate-100"
                          style={{ height: `${Math.max(4, totalPct)}%` }}
                          title={`${m.label}: ${formatInr(m.totalRevenuePaise)} (${m.wonDealsCount} won deals)`}
                        >
                          <div
                            className="w-full bg-indigo-500"
                            style={{ height: `${Math.max(0, 100 - wonPct)}%` }}
                          />
                          <div className="w-full bg-emerald-500" style={{ height: `${wonPct}%` }} />
                        </div>
                      </div>
                      <span className="text-[10px] text-slate-500">{m.label.split(" ")[0]}</span>
                    </div>
                  );
                })}
              </div>
            </Card>

            {/* Pipeline Stage Funnel */}
            <Card className="p-4">
              <h3 className="text-sm font-bold text-slate-900">{tr("Pipeline Stage Distribution")}</h3>
              <p className="text-xs text-slate-500">{tr("Deal count and value across active pipeline stages")}</p>
              <div className="mt-3 space-y-2.5">
                {report.funnel.map((st) => (
                  <div key={st.stageId} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800">{st.name}</span>
                      <span className="text-slate-600">
                        {st.dealsCount} ({st.shareOfLeadsPct}%) · <strong>{formatInr(st.totalValuePaise)}</strong>
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.round((st.dealsCount / maxFunnelCount) * 100)}%`,
                          backgroundColor: st.color,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* Top Attributed Deals */}
          {report.topDeals.length > 0 && (
            <Card className="p-4">
              <h3 className="text-sm font-bold text-slate-900">{tr("Top Attributed Accounts & Deals")}</h3>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {report.topDeals.slice(0, 6).map((d) => (
                  <div key={d.leadId} className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold text-slate-900">{d.name}</span>
                      <Badge color="brand">{d.source}</Badge>
                    </div>
                    {d.company && <p className="truncate text-[11px] text-slate-500">{d.company}</p>}
                    <p className="mt-1.5 text-sm font-bold text-emerald-700">
                      {formatInr(d.totalAttributedRevenuePaise)}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {tr("Deal")}: {formatInr(d.wonDealRevenuePaise)} · {tr("LTV")}:{" "}
                      {formatInr(d.linkedCustomerRevenuePaise)}
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
