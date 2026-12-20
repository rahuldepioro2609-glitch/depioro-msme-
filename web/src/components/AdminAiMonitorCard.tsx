import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Cpu, Download, RefreshCw, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { api, put, apiFetch } from "../lib/api";
import { rupees } from "../lib/format";
import { Alert, Badge, Button, Card, Field, Input, Modal, Spinner, StatCard, cx, errorText, useToast } from "./ui";

interface BudgetConfig {
  monthlyBudgetPaise: number;
  alertThresholdPct: number;
  usdToInr: number;
}

interface AiMonitorReport {
  windowDays: 7 | 30 | 90;
  generatedAt: string;
  activeProvider: string;
  activeModel: string;
  budget: BudgetConfig;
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
  byProvider: {
    provider: string;
    calls: number;
    credits: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostPaise: number;
    sharePct: number;
  }[];
  byModule: {
    reason: string;
    calls: number;
    credits: number;
    avgTokensPerCall: number;
    inputTokens: number;
    outputTokens: number;
    estimatedCostPaise: number;
    sharePct: number;
  }[];
  topTenants: {
    businessId: string;
    businessName: string;
    calls: number;
    credits: number;
    totalTokens: number;
    estimatedCostPaise: number;
  }[];
  dailyTrend: {
    date: string;
    calls: number;
    credits: number;
    totalTokens: number;
    estimatedCostPaise: number;
  }[];
}

const WINDOWS: (7 | 30 | 90)[] = [7, 30, 90];

export function AdminAiMonitorCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const [windowDays, setWindowDays] = useState<7 | 30 | 90>(30);
  const [editingBudget, setEditingBudget] = useState(false);
  const [formBudget, setFormBudget] = useState<BudgetConfig | null>(null);
  const [savingBudget, setSavingBudget] = useState(false);
  const [exporting, setExporting] = useState(false);

  const reportQ = useQuery({
    queryKey: ["admin-ai-monitor", windowDays],
    queryFn: () => api<AiMonitorReport>(`/admin/ai-monitor?window=${windowDays}`),
  });

  function openBudgetModal() {
    if (!reportQ.data) return;
    setFormBudget({ ...reportQ.data.budget });
    setEditingBudget(true);
  }

  async function saveBudget(e: React.FormEvent) {
    e.preventDefault();
    if (!formBudget) return;
    setSavingBudget(true);
    try {
      await put("/admin/ai-monitor/budget", {
        monthlyBudgetPaise: Math.max(10_000, Math.round(Number(formBudget.monthlyBudgetPaise) || 10_000)),
        alertThresholdPct: Math.min(100, Math.max(10, Math.round(Number(formBudget.alertThresholdPct) || 80))),
        usdToInr: Math.min(150, Math.max(50, Math.round(Number(formBudget.usdToInr) || 84))),
      });
      toast("AI budget thresholds updated");
      setEditingBudget(false);
      await qc.invalidateQueries({ queryKey: ["admin-ai-monitor"] });
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setSavingBudget(false);
    }
  }

  async function exportCsv() {
    setExporting(true);
    try {
      const res = await apiFetch(`/api/admin/ai-monitor/export?window=${windowDays}`, { credentials: "include" });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `depioro-ai-monitor-${windowDays}d.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast("AI monitor CSV exported");
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setExporting(false);
    }
  }

  if (reportQ.isLoading) return <Spinner />;
  if (reportQ.error || !reportQ.data) {
    return (
      <Card className="p-5">
        <p className="text-sm text-red-600">{errorText(reportQ.error)}</p>
      </Card>
    );
  }

  const r = reportQ.data;
  const { kpis } = r;
  const maxTrendCost = Math.max(1, ...r.dailyTrend.map((d) => d.estimatedCostPaise || d.totalTokens));
  const useTokensForBar = r.dailyTrend.every((d) => d.estimatedCostPaise === 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">AI Provider Cost & Token Monitor</h1>
          <p className="text-xs text-slate-500">
            Active: <strong>{r.activeProvider}</strong> ({r.activeModel}) · Window: {windowDays}d · FX: ₹{r.budget.usdToInr}/USD
          </p>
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
          <Button size="sm" variant="secondary" onClick={() => reportQ.refetch()}>
            <RefreshCw className="size-3.5" /> Refresh
          </Button>
          <Button size="sm" variant="secondary" onClick={openBudgetModal}>
            <SlidersHorizontal className="size-3.5" /> Budget
          </Button>
          <Button size="sm" onClick={exportCsv} loading={exporting}>
            <Download className="size-3.5" /> Export CSV
          </Button>
        </div>
      </div>

      {kpis.budgetStatus !== "HEALTHY" && (
        <Alert
          tone={kpis.budgetStatus === "CRITICAL" ? "danger" : "warning"}
          title={`Projected monthly AI spend is ${kpis.budgetStatus} (${kpis.budgetUtilizationPct}% of budget)`}
        >
          <span className="inline-flex items-center gap-1 text-xs">
            <AlertTriangle className="size-3.5" />
            Projected {rupees(kpis.projectedMonthlyCostPaise, { decimals: false })} / mo vs. budget {rupees(r.budget.monthlyBudgetPaise, { decimals: false })}.
          </span>
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Estimated AI Cost"
          value={rupees(kpis.estimatedCostPaise)}
          hint={`Projected: ${rupees(kpis.projectedMonthlyCostPaise, { decimals: false })}/mo`}
          tone="brand"
        />
        <StatCard
          label="Total Tokens"
          value={kpis.totalTokens.toLocaleString("en-IN")}
          hint={`${kpis.inputTokens.toLocaleString("en-IN")} in · ${kpis.outputTokens.toLocaleString("en-IN")} out`}
        />
        <StatCard
          label="AI Calls & Credits"
          value={`${kpis.totalCalls} / ${kpis.totalCredits} cr`}
          hint={kpis.hasEstimatedTelemetry ? "Includes profile token estimates" : "100% live meta telemetry"}
        />
        <StatCard
          label="Error / Refund Rate"
          value={`${kpis.errorRefundRatePct.toFixed(1)}%`}
          hint={`${kpis.refundedCalls} refunded calls (${kpis.refundedCredits} cr)`}
          tone={kpis.errorRefundRatePct > 10 ? "gave" : "got"}
        />
      </div>

      {/* Budget Progress Bar */}
      <Card className="p-5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-slate-800">Monthly Budget Utilization</span>
          <div className="flex items-center gap-2">
            <Badge color={kpis.budgetStatus === "CRITICAL" ? "red" : kpis.budgetStatus === "WARNING" ? "amber" : "green"}>
              {kpis.budgetStatus}
            </Badge>
            <span className="font-semibold text-slate-700">
              {rupees(kpis.projectedMonthlyCostPaise, { decimals: false })} / {rupees(r.budget.monthlyBudgetPaise, { decimals: false })} ({kpis.budgetUtilizationPct}%)
            </span>
          </div>
        </div>
        <div className="mt-2.5 h-3 overflow-hidden rounded-full bg-slate-100">
          <div
            className={cx(
              "h-full rounded-full transition-all",
              kpis.budgetStatus === "CRITICAL" ? "bg-red-500" : kpis.budgetStatus === "WARNING" ? "bg-amber-500" : "bg-emerald-500",
            )}
            style={{ width: `${Math.min(100, kpis.budgetUtilizationPct)}%` }}
          />
        </div>
        <p className="mt-1.5 text-[11px] text-slate-500">Alert threshold set at {r.budget.alertThresholdPct}% of monthly budget.</p>
      </Card>

      {/* Daily Trend */}
      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-bold text-slate-900">Daily AI Burn Trend (Last {r.dailyTrend.length} Days)</h2>
          <span className="text-xs text-slate-400">{useTokensForBar ? "Scaled by tokens" : "Scaled by cost"}</span>
        </div>
        <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${r.dailyTrend.length}, minmax(0, 1fr))` }}>
          {r.dailyTrend.map((d) => {
            const metric = useTokensForBar ? d.totalTokens : d.estimatedCostPaise;
            const h = metric > 0 ? Math.max(8, Math.round((metric / maxTrendCost) * 100)) : 2;
            return (
              <div key={d.date} className="flex flex-col items-center gap-1.5">
                <div className="flex h-24 w-full items-end justify-center rounded-lg bg-slate-50 p-1">
                  <div
                    className="w-full max-w-6 rounded-t bg-brand-600 transition-all"
                    style={{ height: `${h}%` }}
                    title={`${d.date}: ${d.calls} calls · ${d.totalTokens.toLocaleString("en-IN")} tokens · ${rupees(d.estimatedCostPaise)}`}
                  />
                </div>
                <span className="text-[10px] font-medium text-slate-500">{d.date.slice(5)}</span>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Provider Split & Top Tenants */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-3 flex items-center gap-2 font-bold text-slate-900">
            <Cpu className="size-4 text-brand-600" /> Cost by Provider & Module
          </h2>
          {r.byProvider.length === 0 ? (
            <p className="text-sm text-slate-500">No AI usage recorded in this window.</p>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {r.byProvider.map((p) => (
                  <div key={p.provider} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                    <p className="font-bold uppercase text-slate-800">{p.provider}</p>
                    <p className="text-slate-600">
                      {p.calls} calls · {p.totalTokens.toLocaleString("en-IN")} tok ({p.sharePct}%)
                    </p>
                    <p className="font-semibold text-brand-700">{rupees(p.estimatedCostPaise)}</p>
                  </div>
                ))}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 uppercase text-slate-400">
                      <th className="py-2 pr-2">Module</th>
                      <th className="py-2 pr-2 text-right">Calls</th>
                      <th className="py-2 pr-2 text-right">Avg Tok</th>
                      <th className="py-2 text-right">Est. Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {r.byModule.slice(0, 8).map((m) => (
                      <tr key={m.reason}>
                        <td className="py-2 pr-2 font-semibold text-slate-800">{m.reason}</td>
                        <td className="py-2 pr-2 text-right text-slate-600">{m.calls}</td>
                        <td className="py-2 pr-2 text-right text-slate-600">{m.avgTokensPerCall.toLocaleString("en-IN")}</td>
                        <td className="py-2 text-right font-semibold text-slate-900">{rupees(m.estimatedCostPaise)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="mb-3 font-bold text-slate-900">Top Tenants by AI Consumption ({windowDays}d)</h2>
          {r.topTenants.length === 0 ? (
            <p className="text-sm text-slate-500">No tenant AI usage recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 uppercase text-slate-400">
                    <th className="py-2 pr-2">Business</th>
                    <th className="py-2 pr-2 text-right">Calls</th>
                    <th className="py-2 pr-2 text-right">Credits</th>
                    <th className="py-2 text-right">Est. Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {r.topTenants.map((t) => (
                    <tr key={t.businessId}>
                      <td className="py-2 pr-2 font-semibold text-slate-800">{t.businessName}</td>
                      <td className="py-2 pr-2 text-right text-slate-600">{t.calls}</td>
                      <td className="py-2 pr-2 text-right font-semibold">{t.credits}</td>
                      <td className="py-2 text-right text-slate-900">{rupees(t.estimatedCostPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {/* Budget Modal */}
      <Modal open={editingBudget} onClose={() => setEditingBudget(false)} title="AI Provider Budget & FX Settings">
        {formBudget && (
          <form onSubmit={saveBudget} className="space-y-3">
            <Field label="Monthly AI Budget (paise, e.g. 1500000 = ₹15,000)">
              <Input
                type="number"
                min={10000}
                max={1000000000}
                value={formBudget.monthlyBudgetPaise}
                onChange={(e) => setFormBudget({ ...formBudget, monthlyBudgetPaise: Number(e.target.value) })}
                required
              />
            </Field>
            <Field label="Alert Threshold (%)">
              <Input
                type="number"
                min={10}
                max={100}
                value={formBudget.alertThresholdPct}
                onChange={(e) => setFormBudget({ ...formBudget, alertThresholdPct: Number(e.target.value) })}
                required
              />
            </Field>
            <Field label="USD to INR Conversion Rate">
              <Input
                type="number"
                min={50}
                max={150}
                value={formBudget.usdToInr}
                onChange={(e) => setFormBudget({ ...formBudget, usdToInr: Number(e.target.value) })}
                required
              />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setEditingBudget(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={savingBudget}>
                Save Budget
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
