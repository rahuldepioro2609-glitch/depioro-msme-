import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Download,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, Spinner, cx } from "./ui";
import { api, downloadFromApi } from "../lib/api";

interface BiPillarScore {
  key: string;
  label: string;
  score: number;
  status: "EXCELLENT" | "HEALTHY" | "WATCH" | "AT_RISK";
  headlineMetric: string;
  detail: string;
}

interface BiDailyPoint {
  date: string;
  revenuePaise: number;
  ordersCount: number;
  leadsCount: number;
}

interface BiPriorityAlert {
  severity: "CRITICAL" | "HIGH" | "MEDIUM";
  pillar: string;
  title: string;
  detail: string;
  actionRoute: string;
}

interface ExecutiveBiResponse {
  businessName: string;
  city: string;
  windowDays: 7 | 30 | 90;
  generatedAt: string;
  overallScore: number;
  grade: string;
  kpis: {
    revenuePaise: number;
    revenueDeltaPct: number | null;
    avgOrderValuePaise: number;
    ordersCount: number;
    ordersDeltaPct: number | null;
    khataDuePaise: number;
    customersTotal: number;
    weightedPipelinePaise: number;
    crmWinRatePct: number;
    avgRating: number;
    replyRatePct: number;
    top3KeywordsPct: number;
    automationSuccessPct: number;
    aiCreditsBalance: number;
    aiCreditsBurned: number;
  };
  pillars: BiPillarScore[];
  dailySeries: BiDailyPoint[];
  highlights: string[];
  alerts: BiPriorityAlert[];
}

function formatInr(paise: number): string {
  return `₹${Math.round((paise || 0) / 100).toLocaleString("en-IN")}`;
}

function statusPill(status: BiPillarScore["status"]): string {
  if (status === "EXCELLENT") return "bg-emerald-100 text-emerald-700";
  if (status === "HEALTHY") return "bg-sky-100 text-sky-700";
  if (status === "WATCH") return "bg-amber-100 text-amber-800";
  return "bg-rose-100 text-rose-700";
}

function barColor(score: number): string {
  if (score >= 85) return "bg-emerald-500";
  if (score >= 70) return "bg-brand-600";
  if (score >= 50) return "bg-amber-500";
  return "bg-rose-500";
}

export function ExecutiveBiDashboardCard() {
  const navigate = useNavigate();
  const [days, setDays] = useState<7 | 30 | 90>(30);

  const { data, isLoading } = useQuery({
    queryKey: ["agent-bi-dashboard", days],
    queryFn: () => api<ExecutiveBiResponse>(`/agents/bi/dashboard?days=${days}`),
  });

  if (isLoading || !data) {
    return (
      <Card className="flex min-h-[280px] items-center justify-center p-6">
        <Spinner />
      </Card>
    );
  }

  const { kpis, pillars, dailySeries, highlights, alerts } = data;
  const maxDailyRev = Math.max(1, ...dailySeries.map((d) => d.revenuePaise));

  return (
    <div className="space-y-4">
      {/* Header Controls */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex size-10 items-center justify-center rounded-xl bg-brand-600 text-sm font-bold text-white">
              {data.grade}
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Executive BI Health Score: {data.overallScore}/100
              </h3>
              <p className="text-xs text-slate-500">
                Unified telemetry across Revenue, Khata, CRM, Reviews, Local SEO, Automation &amp; AI Agents ({days}-day window)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {([7, 30, 90] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setDays(w)}
                  className={cx(
                    "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                    days === w ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-white",
                  )}
                >
                  {w}d
                </button>
              ))}
            </div>
            <button type="button" onClick={() => void downloadFromApi(`/api/agents/bi/export?days=${days}`)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
              <Download className="size-3.5" /> Export CSV
            </button>
          </div>
        </div>
      </Card>

      {/* 5-Card Executive KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Revenue ({days}d)</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{formatInr(kpis.revenuePaise)}</p>
          <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
            {kpis.revenueDeltaPct !== null ? (
              <span className={kpis.revenueDeltaPct >= 0 ? "text-emerald-600 font-medium" : "text-rose-600 font-medium"}>
                {kpis.revenueDeltaPct >= 0 ? <TrendingUp className="inline size-3" /> : <TrendingDown className="inline size-3" />}{" "}
                {kpis.revenueDeltaPct >= 0 ? "+" : ""}
                {kpis.revenueDeltaPct}%
              </span>
            ) : (
              <span>AOV {formatInr(kpis.avgOrderValuePaise)}</span>
            )}
          </p>
        </Card>

        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Weighted Pipeline</p>
          <p className="mt-1 text-xl font-bold text-brand-700">{formatInr(kpis.weightedPipelinePaise)}</p>
          <p className="text-[11px] text-slate-500">CRM Win Rate: {kpis.crmWinRatePct}%</p>
        </Card>

        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Khata Receivables</p>
          <p className={cx("mt-1 text-xl font-bold", kpis.khataDuePaise > 0 ? "text-amber-600" : "text-emerald-600")}>
            {formatInr(kpis.khataDuePaise)}
          </p>
          <p className="text-[11px] text-slate-500">{kpis.customersTotal} total customers</p>
        </Card>

        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Trust &amp; SEO</p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            {kpis.avgRating > 0 ? `${kpis.avgRating.toFixed(1)}★` : "—"} · {kpis.top3KeywordsPct}%
          </p>
          <p className="text-[11px] text-slate-500">Reply rate {kpis.replyRatePct}% · Top-3 kw</p>
        </Card>

        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">AI Credits Runway</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{kpis.aiCreditsBalance}</p>
          <p className="text-[11px] text-slate-500">{kpis.aiCreditsBurned} burned in {days}d</p>
        </Card>
      </div>

      {/* 6-Pillar Executive Scorecard */}
      <Card className="p-4">
        <div className="mb-3 flex items-center gap-2">
          <BarChart3 className="size-4 text-brand-600" />
          <h4 className="text-sm font-semibold text-slate-900">6-Pillar Business Health Scorecard</h4>
        </div>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {pillars.map((p) => (
            <div key={p.key} className="rounded-xl border border-slate-200 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900">{p.label}</span>
                <span className={cx("rounded px-1.5 py-0.5 text-[10px] font-semibold", statusPill(p.status))}>
                  {p.score}/100
                </span>
              </div>
              <p className="mt-1 text-sm font-bold text-slate-900">{p.headlineMetric}</p>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div className={cx("h-full rounded-full", barColor(p.score))} style={{ width: `${p.score}%` }} />
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">{p.detail}</p>
            </div>
          ))}
        </div>
      </Card>

      {/* Daily Revenue Trend + Highlights & Alerts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h4 className="text-sm font-semibold text-slate-900">Daily IST Revenue Trend (Last {dailySeries.length}d)</h4>
          <p className="text-xs text-slate-500">Combined paid invoices and store orders per day</p>
          {dailySeries.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">No daily revenue activity recorded in this window yet.</p>
          ) : (
            <div className="mt-4 flex h-36 items-end gap-1">
              {dailySeries.slice(-14).map((pt) => {
                const hPct = Math.max(4, Math.round((pt.revenuePaise / maxDailyRev) * 100));
                return (
                  <div
                    key={pt.date}
                    className="group relative flex flex-1 flex-col items-center justify-end"
                    title={`${pt.date}: ${formatInr(pt.revenuePaise)} · ${pt.ordersCount} orders · ${pt.leadsCount} leads`}
                  >
                    <div
                      className="w-full rounded-t bg-brand-600 transition-opacity group-hover:opacity-80"
                      style={{ height: `${hPct}%` }}
                    />
                    <span className="mt-1 text-[9px] text-slate-400">{pt.date.slice(5)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="space-y-3 p-4">
          <div>
            <h4 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <CheckCircle2 className="size-4 text-emerald-600" /> Executive Highlights
            </h4>
            <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
              {highlights.map((h, i) => (
                <li key={i} className="rounded-lg bg-emerald-50/70 px-2.5 py-1.5">
                  {h}
                </li>
              ))}
            </ul>
          </div>

          {alerts.length > 0 && (
            <div>
              <h4 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <AlertTriangle className="size-4 text-amber-600" /> Priority Bottlenecks
              </h4>
              <div className="mt-2 space-y-1.5">
                {alerts.map((al, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => navigate(al.actionRoute)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 px-2.5 py-2 text-left text-xs hover:bg-slate-50"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">{al.title}</p>
                      <p className="text-[11px] text-slate-500">{al.detail}</p>
                    </div>
                    <ArrowUpRight className="size-3.5 shrink-0 text-slate-400" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
