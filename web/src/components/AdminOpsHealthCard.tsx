import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, CheckCircle2, Download, Plug, RefreshCw, RotateCcw, Trash2, Webhook } from "lucide-react";
import { useState } from "react";
import { api, post, apiFetch } from "../lib/api";
import { dateIN } from "../lib/format";
import { Alert, Badge, Button, Card, EmptyState, Spinner, StatCard, cx, errorText, useToast } from "./ui";

type HealthSeverity = "HEALTHY" | "DEGRADED" | "CRITICAL";
type OpsWindowHours = 24 | 168 | 720;

interface DeadLetterEntry {
  jobName: string;
  failedAt: string;
  attempts: number;
  error: string;
}

interface FailedWebhookDelivery {
  id: string;
  webhookId: string;
  businessId: string;
  event: string;
  statusCode: number | null;
  durationMs: number | null;
  error: string | null;
  createdAt: string;
}

interface OpsHealthResponse {
  windowHours: OpsWindowHours;
  generatedAt: string;
  overallStatus: HealthSeverity;
  queue: {
    backend: string;
    completed: number;
    skippedLocked: number;
    failed: number;
    deadLetterCount: number;
    failureRatePct: number;
    status: HealthSeverity;
    recentDeadLetters: DeadLetterEntry[];
  };
  webhooks: {
    totalDeliveries: number;
    succeeded: number;
    failed: number;
    successRatePct: number;
    avgDurationMs: number;
    paymentEventsCount: number;
    status: HealthSeverity;
  };
  integrations: {
    total: number;
    configured: number;
    fallback: number;
    score: number;
    status: HealthSeverity;
    services: { key: string; name: string; configured: boolean; detail: string; critical?: boolean }[];
  };
  failedJobs: {
    socialPostsFailed: number;
    googlePostsFailed: number;
    messagesFailed: number;
  };
  recentFailedDeliveries: FailedWebhookDelivery[];
}

const WINDOWS: { hours: OpsWindowHours; label: string }[] = [
  { hours: 24, label: "24h" },
  { hours: 168, label: "7d" },
  { hours: 720, label: "30d" },
];

function badgeColor(status: HealthSeverity): "green" | "amber" | "red" {
  if (status === "CRITICAL") return "red";
  if (status === "DEGRADED") return "amber";
  return "green";
}

export function AdminOpsHealthCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const [hours, setHours] = useState<OpsWindowHours>(24);
  const [exporting, setExporting] = useState(false);
  const [replayingId, setReplayingId] = useState<string | null>(null);
  const [dismissingKey, setDismissingKey] = useState<string | null>(null);

  const healthQ = useQuery({
    queryKey: ["admin-ops-health", hours],
    queryFn: () => api<OpsHealthResponse>(`/admin/ops-health?hours=${hours}`),
    refetchInterval: 60_000,
  });

  async function replayWebhook(id: string) {
    setReplayingId(id);
    try {
      await post(`/admin/ops-health/webhooks/${id}/replay`, {});
      toast("Webhook delivery queued for replay");
      await qc.invalidateQueries({ queryKey: ["admin-ops-health"] });
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setReplayingId(null);
    }
  }

  async function dismissDeadLetter(entry: DeadLetterEntry) {
    const key = `${entry.jobName}:${entry.failedAt}`;
    setDismissingKey(key);
    try {
      await post("/admin/ops-health/dead-letters/dismiss", {
        jobName: entry.jobName,
        failedAt: entry.failedAt,
      });
      toast(`Dismissed dead-letter job ${entry.jobName}`);
      await qc.invalidateQueries({ queryKey: ["admin-ops-health"] });
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setDismissingKey(null);
    }
  }

  async function exportCsv() {
    setExporting(true);
    try {
      const res = await apiFetch(`/api/admin/ops-health/export?hours=${hours}`, { credentials: "include" });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `depioro-ops-health-${hours}h.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast("Ops health CSV exported");
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setExporting(false);
    }
  }

  if (healthQ.isLoading) return <Spinner />;
  if (healthQ.error || !healthQ.data) {
    return (
      <Card className="p-5">
        <p className="text-sm text-red-600">{errorText(healthQ.error)}</p>
      </Card>
    );
  }

  const h = healthQ.data;
  const totalFailedJobs = h.failedJobs.socialPostsFailed + h.failedJobs.googlePostsFailed + h.failedJobs.messagesFailed;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-extrabold text-slate-900">Queue, Webhook & Integration Health</h1>
            <Badge color={badgeColor(h.overallStatus)}>{h.overallStatus}</Badge>
          </div>
          <p className="text-xs text-slate-500">
            Queue backend: <strong>{h.queue.backend}</strong> · Updated {dateIN(h.generatedAt, true)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-slate-200 bg-white p-1">
            {WINDOWS.map((w) => (
              <button
                key={w.hours}
                type="button"
                onClick={() => setHours(w.hours)}
                className={cx(
                  "rounded-lg px-2.5 py-1 text-xs font-semibold transition",
                  hours === w.hours ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-100",
                )}
              >
                {w.label}
              </button>
            ))}
          </div>
          <Button size="sm" variant="secondary" onClick={() => healthQ.refetch()}>
            <RefreshCw className="size-3.5" /> Refresh
          </Button>
          <Button size="sm" onClick={exportCsv} loading={exporting}>
            <Download className="size-3.5" /> Export CSV
          </Button>
        </div>
      </div>

      {h.overallStatus !== "HEALTHY" && (
        <Alert
          tone={h.overallStatus === "CRITICAL" ? "danger" : "warning"}
          title={`Platform operations health is ${h.overallStatus}`}
        >
          Review failed webhook deliveries, dead-letter queue entries, or unconfigured integrations below.
        </Alert>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Queue Reliability"
          value={`${(100 - h.queue.failureRatePct).toFixed(1)}%`}
          hint={`${h.queue.completed} done · ${h.queue.failed} fail · ${h.queue.deadLetterCount} DLQ`}
          tone={h.queue.status === "CRITICAL" ? "gave" : h.queue.status === "DEGRADED" ? undefined : "got"}
        />
        <StatCard
          label="Webhook Success"
          value={`${h.webhooks.successRatePct.toFixed(1)}%`}
          hint={`${h.webhooks.totalDeliveries} sent · ${h.webhooks.avgDurationMs}ms avg · ${h.webhooks.paymentEventsCount} pay evt`}
          tone={h.webhooks.status === "CRITICAL" ? "gave" : h.webhooks.status === "DEGRADED" ? undefined : "got"}
        />
        <StatCard
          label="Integration Score"
          value={`${h.integrations.score}/100`}
          hint={`${h.integrations.configured} live · ${h.integrations.fallback} fallback/sandbox`}
          tone="brand"
        />
        <StatCard
          label="Failed Channel Jobs"
          value={String(totalFailedJobs)}
          hint={`Social ${h.failedJobs.socialPostsFailed} · GBP ${h.failedJobs.googlePostsFailed} · Msg ${h.failedJobs.messagesFailed}`}
          tone={totalFailedJobs > 0 ? "gave" : "got"}
        />
      </div>

      {/* Integration Status Grid */}
      <Card className="p-5">
        <h2 className="mb-3 flex items-center gap-2 font-bold text-slate-900">
          <Plug className="size-4 text-brand-600" /> Live Integration Readiness
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {h.integrations.services.map((s) => (
            <div key={s.key} className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-slate-900">{s.name}</p>
                <p className="mt-0.5 text-xs text-slate-500">{s.detail}</p>
              </div>
              <Badge color={s.configured ? "green" : s.critical ? "red" : "amber"}>
                {s.configured ? "Live" : s.critical ? "Missing" : "Fallback"}
              </Badge>
            </div>
          ))}
        </div>
      </Card>

      {/* Failed Webhook Deliveries & Dead-Letter Queue */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-bold text-slate-900">
              <Webhook className="size-4 text-brand-600" /> Failed Webhook Deliveries
            </h2>
            <Badge color={h.recentFailedDeliveries.length > 0 ? "amber" : "green"}>
              {h.recentFailedDeliveries.length}
            </Badge>
          </div>
          {h.recentFailedDeliveries.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="size-6 text-emerald-600" />}
              title="All outbound webhooks healthy"
              text="No failed webhook deliveries waiting for replay."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 uppercase text-slate-400">
                    <th className="py-2 pr-2">Event</th>
                    <th className="py-2 pr-2">Code</th>
                    <th className="py-2 pr-2">Error</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {h.recentFailedDeliveries.map((d) => (
                    <tr key={d.id}>
                      <td className="py-2 pr-2">
                        <p className="font-mono font-semibold text-slate-800">{d.event}</p>
                        <p className="text-[11px] text-slate-400">{dateIN(d.createdAt, true)}</p>
                      </td>
                      <td className="py-2 pr-2 font-semibold text-red-600">{d.statusCode ?? "ERR"}</td>
                      <td className="max-w-36 truncate py-2 pr-2 text-slate-600" title={d.error ?? ""}>
                        {d.error || "Delivery failed"}
                      </td>
                      <td className="py-2 text-right">
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={replayingId === d.id}
                          onClick={() => replayWebhook(d.id)}
                        >
                          <RotateCcw className="size-3" /> Replay
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-bold text-slate-900">
              <Activity className="size-4 text-brand-600" /> Runtime Dead-Letter Queue
            </h2>
            <Badge color={h.queue.recentDeadLetters.length > 0 ? "red" : "green"}>
              {h.queue.deadLetterCount}
            </Badge>
          </div>
          {h.queue.recentDeadLetters.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="size-6 text-emerald-600" />}
              title="Dead-letter queue is empty"
              text="No background jobs have exhausted retry attempts."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 uppercase text-slate-400">
                    <th className="py-2 pr-2">Job</th>
                    <th className="py-2 pr-2">Tries</th>
                    <th className="py-2 pr-2">Error</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {h.queue.recentDeadLetters.map((entry) => {
                    const key = `${entry.jobName}:${entry.failedAt}`;
                    return (
                      <tr key={key}>
                        <td className="py-2 pr-2">
                          <p className="font-mono font-semibold text-slate-800">{entry.jobName}</p>
                          <p className="text-[11px] text-slate-400">{dateIN(entry.failedAt, true)}</p>
                        </td>
                        <td className="py-2 pr-2 font-semibold text-slate-700">{entry.attempts}</td>
                        <td className="max-w-36 truncate py-2 pr-2 text-red-600" title={entry.error}>
                          {entry.error}
                        </td>
                        <td className="py-2 text-right">
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={dismissingKey === key}
                            onClick={() => dismissDeadLetter(entry)}
                          >
                            <Trash2 className="size-3" /> Dismiss
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
