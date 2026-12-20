import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, RefreshCw, SlidersHorizontal, TrendingDown, TrendingUp } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Field, Input, Modal, Spinner, StatCard, cx, errorText, useToast } from "./ui";
import { api, put, apiFetch } from "../lib/api";
import { rupees } from "../lib/format";

interface UnitEconomics {
  aiCostPerCreditPaise: number;
  paymentGatewayFeeBps: number;
  monthlyInfraOverheadPaise: number;
}

interface RevenueSnapshot {
  windowDays: 30 | 90 | 180 | 365;
  generatedAt: string;
  unitEconomics: UnitEconomics;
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
    modules: { reason: string; calls: number; credits: number; estimatedCostPaise: number; sharePct: number }[];
  };
  planBreakdown: {
    planCode: string;
    planName: string;
    activeCount: number;
    trialingCount: number;
    mrrPaise: number;
    sharePct: number;
    arpuPaise: number;
  }[];
  billingCycleBreakdown: { cycle: "MONTHLY" | "ANNUAL"; count: number; mrrPaise: number; sharePct: number }[];
  monthlyTrend: {
    month: string;
    collectedPaise: number;
    refundedPaise: number;
    creditsConsumed: number;
    estimatedAiCostPaise: number;
    grossProfitPaise: number;
  }[];
}

const WINDOWS: (30 | 90 | 180 | 365)[] = [30, 90, 180, 365];

export function AdminRevenueMetricsCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const [windowDays, setWindowDays] = useState<30 | 90 | 180 | 365>(30);
  const [editingEcon, setEditingEcon] = useState(false);
  const [formEcon, setFormEcon] = useState<UnitEconomics | null>(null);
  const [savingEcon, setSavingEcon] = useState(false);
  const [exporting, setExporting] = useState(false);

  const metricsQ = useQuery({
    queryKey: ["admin-revenue-metrics", windowDays],
    queryFn: () => api<RevenueSnapshot>(`/admin/revenue-metrics?window=${windowDays}`),
  });

  function openEconomicsModal() {
    if (!metricsQ.data) return;
    setFormEcon({ ...metricsQ.data.unitEconomics });
    setEditingEcon(true);
  }

  async function saveUnitEconomics(e: React.FormEvent) {
    e.preventDefault();
    if (!formEcon) return;
    setSavingEcon(true);
    try {
      await put("/admin/revenue-metrics/unit-economics", {
        aiCostPerCreditPaise: Math.max(0, Math.round(Number(formEcon.aiCostPerCreditPaise) || 0)),
        paymentGatewayFeeBps: Math.max(0, Math.round(Number(formEcon.paymentGatewayFeeBps) || 0)),
        monthlyInfraOverheadPaise: Math.max(0, Math.round(Number(formEcon.monthlyInfraOverheadPaise) || 0)),
      });
      toast("Unit economics updated");
      setEditingEcon(false);
      await qc.invalidateQueries({ queryKey: ["admin-revenue-metrics"] });
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setSavingEcon(false);
    }
  }

  async function exportCsv() {
    setExporting(true);
    try {
      const res = await apiFetch(`/api/admin/revenue-metrics/export?window=${windowDays}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `depioro-revenue-metrics-${windowDays}d.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast("Revenue CSV exported");
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setExporting(false);
    }
  }

  if (metricsQ.isLoading) return <Spinner />;
  if (metricsQ.error || !metricsQ.data) {
    return (
      <Card className="p-5">
        <p className="text-sm text-red-600">{errorText(metricsQ.error)}</p>
      </Card>
    );
  }

  const data = metricsQ.data;
  const { kpis, aiMargin } = data;
  const maxTrendVal = Math.max(1, ...data.monthlyTrend.map((m) => Math.max(m.collectedPaise, m.estimatedAiCostPaise)));
  const growthPositive = (kpis.revenueGrowthPct ?? 0) >= 0;

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">SaaS Revenue & AI Margin</h1>
          <p className="text-xs text-slate-500">Live MRR, ARR, churn, ARPU, LTV, and gross AI margin over the last {windowDays} days</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-slate-200 bg-white p-1">
            {WINDOWS.map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setWindowDays(w)}
                className={cx(
                  "rounded-lg px-2.5 py-1 text-xs font-semibold transition",
                  windowDays === w ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-100",
                )}
              >
                {w}d
              </button>
            ))}
          </div>
          <Button size="sm" variant="secondary" onClick={() => metricsQ.refetch()}>
            <RefreshCw className="size-3.5" /> Refresh
          </Button>
          <Button size="sm" variant="secondary" onClick={openEconomicsModal}>
            <SlidersHorizontal className="size-3.5" /> Unit Costs
          </Button>
          <Button size="sm" onClick={exportCsv} loading={exporting}>
            <Download className="size-3.5" /> Export CSV
          </Button>
        </div>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Monthly Recurring Revenue"
          value={rupees(kpis.mrrPaise, { decimals: false })}
          hint={`${kpis.activePaidSubscriptions} active · ${kpis.trialingPaidSubscriptions} trialing`}
          tone="brand"
        />
        <StatCard
          label="Annual Run Rate (ARR)"
          value={rupees(kpis.arrPaise, { decimals: false })}
          hint={`At-risk MRR: ${rupees(kpis.atRiskMrrPaise, { decimals: false })}`}
        />
        <StatCard
          label="ARPU / Est. LTV"
          value={rupees(kpis.arpuPaise, { decimals: false })}
          hint={`LTV: ${rupees(kpis.estimatedLtvPaise, { decimals: false })} · Conv: ${kpis.conversionRatePct}%`}
          tone="got"
        />
        <StatCard
          label={`Churn Rate (${windowDays}d)`}
          value={`${kpis.churnRatePct.toFixed(1)}%`}
          hint={`${kpis.cancelledInWindow} cancelled · ${kpis.pastDueSubscriptions} past due`}
        />
      </div>

      {/* Net Revenue & AI Margin Strip */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-500">Net Collected ({windowDays}d)</span>
            {kpis.revenueGrowthPct !== null && (
              <Badge color={growthPositive ? "green" : "red"}>
                {growthPositive ? <TrendingUp className="mr-1 inline size-3" /> : <TrendingDown className="mr-1 inline size-3" />}
                {growthPositive ? "+" : ""}
                {kpis.revenueGrowthPct}%
              </Badge>
            )}
          </div>
          <p className="mt-2 text-2xl font-extrabold text-slate-900">{rupees(kpis.netRevenuePaise, { decimals: false })}</p>
          <p className="mt-1 text-xs text-slate-500">
            Gross {rupees(kpis.collectedInWindowPaise, { decimals: false })} · Refunds {rupees(kpis.refundedInWindowPaise, { decimals: false })}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Prev {windowDays}d: {rupees(kpis.collectedPrevWindowPaise, { decimals: false })} · Failed: {kpis.failedPaymentCount} ({rupees(kpis.failedPaymentAmountPaise, { decimals: false })})
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-500">Gross Profit & Margin</span>
            <Badge color={aiMargin.grossMarginPct === null ? "gray" : aiMargin.grossMarginPct >= 70 ? "green" : aiMargin.grossMarginPct >= 40 ? "amber" : "red"}>
              {aiMargin.grossMarginPct !== null ? `${aiMargin.grossMarginPct}% margin` : "No revenue"}
            </Badge>
          </div>
          <p className={cx("mt-2 text-2xl font-extrabold", aiMargin.grossProfitPaise >= 0 ? "text-emerald-700" : "text-red-600")}>
            {rupees(aiMargin.grossProfitPaise, { decimals: false })}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Total COGS: {rupees(aiMargin.totalCogsPaise, { decimals: false })}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            AI: {rupees(aiMargin.aiCostPaise, { decimals: false })} · Fees: {rupees(aiMargin.gatewayFeesPaise, { decimals: false })} · Infra: {rupees(aiMargin.infraOverheadPaise, { decimals: false })}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-500">AI Cost Efficiency</span>
            <Badge color="brand">{data.unitEconomics.aiCostPerCreditPaise}p / cr</Badge>
          </div>
          <p className="mt-2 text-2xl font-extrabold text-slate-900">{aiMargin.creditsConsumed.toLocaleString("en-IN")} cr</p>
          <p className="mt-1 text-xs text-slate-500">
            Refunded credits: {aiMargin.creditsRefunded.toLocaleString("en-IN")} cr
          </p>
          <p className="mt-1 text-xs text-slate-500">
            AI Cost / Revenue: {aiMargin.aiCostRatioPct !== null ? `${aiMargin.aiCostRatioPct}%` : "N/A"} · Gateway Fee: {(data.unitEconomics.paymentGatewayFeeBps / 100).toFixed(2)}%
          </p>
        </Card>
      </div>

      {/* 6-Month Revenue vs AI Cost Trend */}
      <Card className="p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-bold text-slate-900">6-Month Collected Revenue vs. AI COGS</h2>
          <div className="flex items-center gap-3 text-xs text-slate-500">
            <span className="flex items-center gap-1.5">
              <span className="inline-block size-2.5 rounded-sm bg-brand-600" /> Collected
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block size-2.5 rounded-sm bg-amber-500" /> Est. AI Cost
            </span>
          </div>
        </div>
        <div className="grid grid-cols-6 gap-3">
          {data.monthlyTrend.map((m) => {
            const revH = Math.max(4, Math.round((m.collectedPaise / maxTrendVal) * 100));
            const aiH = Math.max(m.estimatedAiCostPaise > 0 ? 4 : 0, Math.round((m.estimatedAiCostPaise / maxTrendVal) * 100));
            return (
              <div key={m.month} className="flex flex-col items-center gap-2">
                <div className="flex h-28 w-full items-end justify-center gap-1 rounded-xl bg-slate-50 p-2">
                  <div className="w-4 rounded-t bg-brand-600 transition-all" style={{ height: `${revH}%` }} title={`Collected: ${rupees(m.collectedPaise)}`} />
                  <div className="w-4 rounded-t bg-amber-500 transition-all" style={{ height: `${aiH}%` }} title={`AI Cost: ${rupees(m.estimatedAiCostPaise)}`} />
                </div>
                <span className="text-[11px] font-semibold text-slate-600">{m.month}</span>
                <span className="text-[10px] text-slate-400">{rupees(m.grossProfitPaise, { decimals: false })}</span>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Plan Breakdown & Billing Cycle + AI Module COGS */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-3 font-bold text-slate-900">MRR by Plan & Billing Cycle</h2>
          {data.planBreakdown.length === 0 ? (
            <p className="text-sm text-slate-500">No subscription records yet.</p>
          ) : (
            <div className="space-y-2.5">
              {data.planBreakdown.map((p) => (
                <div key={p.planCode} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">
                      {p.planName} ({p.activeCount} active{p.trialingCount ? `, ${p.trialingCount} trial` : ""})
                    </span>
                    <span className="font-bold text-slate-900">
                      {rupees(p.mrrPaise, { decimals: false })} ({p.sharePct}%)
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.min(100, p.sharePct)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
            {data.billingCycleBreakdown.map((c) => (
              <div key={c.cycle} className="rounded-xl bg-slate-50 p-3">
                <p className="text-[11px] font-semibold uppercase text-slate-500">{c.cycle}</p>
                <p className="mt-0.5 text-sm font-bold text-slate-900">{rupees(c.mrrPaise, { decimals: false })}</p>
                <p className="text-[11px] text-slate-500">
                  {c.count} subs · {c.sharePct}% MRR
                </p>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="mb-3 font-bold text-slate-900">AI COGS by Module ({windowDays}d)</h2>
          {aiMargin.modules.length === 0 ? (
            <p className="text-sm text-slate-500">No AI credit consumption in this window.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 uppercase text-slate-400">
                    <th className="py-2 pr-2">Module</th>
                    <th className="py-2 pr-2 text-right">Calls</th>
                    <th className="py-2 pr-2 text-right">Credits</th>
                    <th className="py-2 text-right">Est. Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {aiMargin.modules.slice(0, 8).map((m) => (
                    <tr key={m.reason}>
                      <td className="py-2 pr-2 font-semibold text-slate-800">{m.reason}</td>
                      <td className="py-2 pr-2 text-right text-slate-600">{m.calls}</td>
                      <td className="py-2 pr-2 text-right font-semibold">{m.credits}</td>
                      <td className="py-2 text-right text-slate-900">{rupees(m.estimatedCostPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {/* Unit Economics Modal */}
      <Modal open={editingEcon} onClose={() => setEditingEcon(false)} title="Configure Revenue Unit Economics">
        {formEcon && (
          <form onSubmit={saveUnitEconomics} className="space-y-3">
            <Field label="AI Cost per Credit (paise)">
              <Input
                type="number"
                min={0}
                max={10000}
                value={formEcon.aiCostPerCreditPaise}
                onChange={(e) => setFormEcon({ ...formEcon, aiCostPerCreditPaise: Number(e.target.value) })}
                required
              />
            </Field>
            <Field label="Payment Gateway Fee (basis points, 200 = 2.00%)">
              <Input
                type="number"
                min={0}
                max={1000}
                value={formEcon.paymentGatewayFeeBps}
                onChange={(e) => setFormEcon({ ...formEcon, paymentGatewayFeeBps: Number(e.target.value) })}
                required
              />
            </Field>
            <Field label="Monthly Infra Overhead (paise)">
              <Input
                type="number"
                min={0}
                max={1000000000}
                value={formEcon.monthlyInfraOverheadPaise}
                onChange={(e) => setFormEcon({ ...formEcon, monthlyInfraOverheadPaise: Number(e.target.value) })}
                required
              />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setEditingEcon(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={savingEcon}>
                Save Assumptions
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
