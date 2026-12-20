import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Download,
  IndianRupee,
  Send,
  Sparkles,
  Users,
} from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Spinner, cx, useToast } from "./ui";
import { api, apiFetch } from "../lib/api";
import { errorText } from "./ui";

interface FunnelStage {
  key: string;
  label: string;
  count: number;
  rateFromTopPct: number;
  rateFromPrevPct: number;
}

interface WorkflowPerfRow {
  workflowId: string;
  name: string;
  triggerType: string;
  status: string;
  runs: number;
  completed: number;
  failed: number;
  skipped: number;
  successRatePct: number;
}

interface JourneyKindRow {
  kind: string;
  channel: string;
  total: number;
  delivered: number;
  failed: number;
  deliveryRatePct: number;
}

interface DailyTrendBucket {
  dateIst: string;
  runs: number;
  messagesSent: number;
  failures: number;
}

interface AutomationAnalyticsReport {
  windowDays: number;
  kpis: {
    totalRuns: number;
    completedRuns: number;
    failedRuns: number;
    skippedRuns: number;
    runSuccessRatePct: number;
    automatedMessagesSent: number;
    deliveryRatePct: number;
    uniqueContactsReached: number;
    convertedContacts: number;
    conversionRatePct: number;
    attributedRevenuePaise: number;
  };
  funnel: FunnelStage[];
  workflows: WorkflowPerfRow[];
  journeys: JourneyKindRow[];
  dailyTrend: DailyTrendBucket[];
  insights: string[];
}

export function AutomationAnalyticsCard() {
  const toast = useToast();
  const [days, setDays] = useState<7 | 30 | 90>(30);

  const { data, isLoading } = useQuery({
    queryKey: ["workflows-analytics", days],
    queryFn: () => api<AutomationAnalyticsReport>(`/workflows/analytics?days=${days}`),
  });

  const handleExportCsv = async () => {
    try {
      const token = localStorage.getItem("depioro_token") || localStorage.getItem("token") || "";
      const res = await apiFetch(`/api/workflows/analytics/export?days=${days}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        credentials: "include",
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `depioro-automation-analytics-${days}d.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  if (isLoading || !data) return <Spinner />;

  const maxDaily = Math.max(
    1,
    ...data.dailyTrend.map((b) => Math.max(b.runs, b.messagesSent)),
  );
  const revenueInr = Math.round(data.kpis.attributedRevenuePaise / 100).toLocaleString("en-IN");

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1 text-xs font-semibold dark:bg-slate-800">
          {([7, 30, 90] as const).map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setDays(w)}
              className={cx(
                "rounded-lg px-3 py-1.5 transition",
                days === w
                  ? "bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white"
                  : "text-slate-600 dark:text-slate-300",
              )}
            >
              Last {w}d
            </button>
          ))}
        </div>
        <Button size="sm" variant="secondary" onClick={handleExportCsv}>
          <Download className="size-3.5" /> Export CSV
        </Button>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Workflow Runs</span>
            <Activity className="size-4 text-brand-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {data.kpis.totalRuns}
          </p>
          <p className="text-xs text-slate-500">{data.kpis.runSuccessRatePct}% completed</p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Auto Messages</span>
            <Send className="size-4 text-indigo-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {data.kpis.automatedMessagesSent}
          </p>
          <p className="text-xs text-slate-500">{data.kpis.deliveryRatePct}% delivered</p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Contacts Reached</span>
            <Users className="size-4 text-blue-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {data.kpis.uniqueContactsReached}
          </p>
          <p className="text-xs text-slate-500">Unique phone numbers</p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Conversion Rate</span>
            <CheckCircle2 className="size-4 text-emerald-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {data.kpis.conversionRatePct}%
          </p>
          <p className="text-xs text-slate-500">{data.kpis.convertedContacts} converted</p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Attributed Revenue</span>
            <IndianRupee className="size-4 text-amber-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            ₹{revenueInr}
          </p>
          <p className="text-xs text-slate-500">From reached contacts</p>
        </Card>
      </div>

      {/* Insights */}
      <Card className="p-4">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Sparkles className="size-4 text-brand-600" /> Highlights &amp; Diagnostics
        </h3>
        <ul className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">
          {data.insights.map((line, i) => (
            <li key={i}>• {line}</li>
          ))}
        </ul>
      </Card>

      {/* Conversion Funnel + Daily Trend */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="flex items-center gap-2 text-base font-semibold">
            <BarChart3 className="size-4 text-brand-600" /> Conversion Funnel
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            End-to-end journey from automated trigger to paid customer revenue.
          </p>
          <div className="mt-4 space-y-3">
            {data.funnel.map((stage, idx) => (
              <div key={stage.key}>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {idx + 1}. {stage.label}
                  </span>
                  <span className="text-slate-500">
                    {stage.count} ({stage.rateFromTopPct}%)
                  </span>
                </div>
                <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-brand-600 transition-all"
                    style={{ width: `${Math.max(stage.count > 0 ? 4 : 0, stage.rateFromTopPct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <h3 className="text-base font-semibold">Daily Activity (IST)</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Automated messages sent vs. workflow runs across the last {data.dailyTrend.length} days.
          </p>
          <div className="mt-4 flex h-44 items-end gap-1.5">
            {data.dailyTrend.map((b) => {
              const msgH = Math.round((b.messagesSent / maxDaily) * 100);
              const runH = Math.round((b.runs / maxDaily) * 100);
              return (
                <div
                  key={b.dateIst}
                  className="flex flex-1 flex-col items-center gap-1"
                  title={`${b.dateIst}: ${b.runs} runs, ${b.messagesSent} msgs, ${b.failures} failed`}
                >
                  <div className="flex h-36 w-full items-end justify-center gap-0.5">
                    <div
                      className="w-1/2 rounded-t bg-brand-500"
                      style={{ height: `${Math.max(b.runs > 0 ? 6 : 2, runH)}%` }}
                    />
                    <div
                      className="w-1/2 rounded-t bg-indigo-500"
                      style={{ height: `${Math.max(b.messagesSent > 0 ? 6 : 2, msgH)}%` }}
                    />
                  </div>
                  <span className="text-[10px] text-slate-400">{b.dateIst.slice(5)}</span>
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex gap-4 text-[11px] text-slate-500">
            <span className="flex items-center gap-1">
              <span className="inline-block size-2 rounded-sm bg-brand-500" /> Runs
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block size-2 rounded-sm bg-indigo-500" /> Auto Messages
            </span>
          </div>
        </Card>
      </div>

      {/* Workflow Leaderboard + Journey Kind Breakdown */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="text-base font-semibold">Workflow Performance Leaderboard</h3>
          {data.workflows.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">No workflows created yet.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800">
                    <th className="py-2 pr-2">Workflow</th>
                    <th className="py-2 pr-2">Runs</th>
                    <th className="py-2 pr-2">Done</th>
                    <th className="py-2 pr-2">Fail</th>
                    <th className="py-2">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.workflows.slice(0, 10).map((w) => (
                    <tr key={w.workflowId}>
                      <td className="py-2 pr-2 font-medium text-slate-800 dark:text-slate-100">
                        {w.name}
                      </td>
                      <td className="py-2 pr-2">{w.runs}</td>
                      <td className="py-2 pr-2 text-emerald-600">{w.completed}</td>
                      <td className="py-2 pr-2 text-rose-600">{w.failed}</td>
                      <td className="py-2">
                        <Badge color={w.successRatePct >= 80 ? "green" : "amber"}>
                          {w.successRatePct}%
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="p-5">
          <h3 className="text-base font-semibold">Channel &amp; Journey Breakdown</h3>
          {data.journeys.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">No automated messages in this window.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800">
                    <th className="py-2 pr-2">Journey Kind</th>
                    <th className="py-2 pr-2">Channel</th>
                    <th className="py-2 pr-2">Sent</th>
                    <th className="py-2 pr-2">Failed</th>
                    <th className="py-2">Delivery</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.journeys.map((j) => (
                    <tr key={`${j.kind}-${j.channel}`}>
                      <td className="py-2 pr-2 font-medium text-slate-800 dark:text-slate-100">
                        {j.kind.replace(/_/g, " ")}
                      </td>
                      <td className="py-2 pr-2">{j.channel}</td>
                      <td className="py-2 pr-2">{j.total}</td>
                      <td className="py-2 pr-2 text-rose-600">{j.failed}</td>
                      <td className="py-2">
                        <Badge color={j.deliveryRatePct >= 90 ? "green" : "amber"}>
                          {j.deliveryRatePct}%
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
