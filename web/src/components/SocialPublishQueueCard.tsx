import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Clock, Download, RefreshCw, RotateCcw, Send } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, errorText, useToast } from "./ui";
import { api, post, downloadFromApi } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { tr } from "../lib/i18n";

interface QueueItem {
  id: string;
  headline: string;
  captionPreview: string;
  channels: ("FACEBOOK" | "INSTAGRAM")[];
  status: "DRAFT" | "SCHEDULED" | "PUBLISHED" | "FAILED";
  queueState: "DRAFT" | "SCHEDULED" | "RETRYING" | "PUBLISHED" | "FAILED";
  approval: string;
  hasImage: boolean;
  scheduledAt: string | null;
  publishedAt: string | null;
  retry: {
    retryCount: number;
    maxRetries: number;
    nextRetryAt: string | null;
    lastAttemptAt: string | null;
    lastErrorCode: string | null;
    reconnectRequired: boolean;
    retrying: boolean;
  };
  channelResults: Record<string, { ok: boolean; provider: string; ref?: string; error?: string; skipped?: boolean }>;
  preflight: {
    ok: boolean;
    score: number;
    errors: string[];
    warnings: string[];
  };
}

interface QueueResponse {
  provider: string;
  counts: {
    total: number;
    draft: number;
    scheduled: number;
    retrying: number;
    published: number;
    failed: number;
  };
  successRatePct: number;
  items: QueueItem[];
}

const FILTERS = ["ALL", "SCHEDULED", "RETRYING", "FAILED", "PUBLISHED", "DRAFT"] as const;
type FilterTab = (typeof FILTERS)[number];

export function SocialPublishQueueCard() {
  const business = useBusiness();
  const { can } = useAuth();
  const canManage = can("workspace.marketing.manage");
  const qc = useQueryClient();
  const toast = useToast();
  const [filter, setFilter] = useState<FilterTab>("ALL");

  const queueQ = useQuery({
    queryKey: ["meta-social-queue", business.id],
    queryFn: () => api<QueueResponse>("/meta-social/queue"),
  });

  const retryMut = useMutation({
    mutationFn: ({ postId, mode }: { postId: string; mode: "now" | "requeue" }) =>
      post<{ ok: boolean }>(`/meta-social/queue/${postId}/retry`, { mode }),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ["meta-social-queue"] });
      qc.invalidateQueries({ queryKey: ["ai-posts"] });
      toast(vars.mode === "now" ? tr("Post retry executed") : tr("Post re-queued for retry"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const data = queueQ.data;
  const filtered = (data?.items ?? []).filter((item) => (filter === "ALL" ? true : item.queueState === filter));

  const stateBadge = (state: QueueItem["queueState"]) => {
    switch (state) {
      case "PUBLISHED":
        return <Badge color="green">{tr("Published")}</Badge>;
      case "SCHEDULED":
        return <Badge color="blue">{tr("Scheduled")}</Badge>;
      case "RETRYING":
        return <Badge color="amber">{tr("Retrying")}</Badge>;
      case "FAILED":
        return <Badge color="red">{tr("Failed")}</Badge>;
      default:
        return <Badge>{tr("Draft")}</Badge>;
    }
  };

  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold">{tr("Social Publishing Queue & Retry Engine")}</h2>
          <p className="text-xs text-slate-500">
            {tr("Pre-flight channel checks, partial-success idempotency & 15m/60m/240m automatic backoff retries")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" loading={queueQ.isFetching} onClick={() => queueQ.refetch()}>
            <RefreshCw className="size-3.5" /> {tr("Refresh")}
          </Button>
          <button type="button" onClick={() => void downloadFromApi("/api/meta-social/queue/export")} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
            <Download className="size-3.5" /> CSV
          </button>
        </div>
      </div>

      {data && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/40">
            <div className="text-[11px] text-slate-500">{tr("Scheduled")}</div>
            <div className="mt-0.5 text-lg font-bold text-blue-600">{data.counts.scheduled}</div>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/40">
            <div className="text-[11px] text-slate-500">{tr("Auto-Retrying")}</div>
            <div className="mt-0.5 text-lg font-bold text-amber-600">{data.counts.retrying}</div>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/40">
            <div className="text-[11px] text-slate-500">{tr("Published")}</div>
            <div className="mt-0.5 text-lg font-bold text-emerald-600">{data.counts.published}</div>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/40">
            <div className="text-[11px] text-slate-500">{tr("Failed")}</div>
            <div className="mt-0.5 text-lg font-bold text-red-600">{data.counts.failed}</div>
          </div>
          <div className="col-span-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3 sm:col-span-1 dark:border-slate-800 dark:bg-slate-900/40">
            <div className="text-[11px] text-slate-500">{tr("Delivery Rate")}</div>
            <div className="mt-0.5 text-lg font-bold">{data.successRatePct}%</div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition ${
              filter === f
                ? "bg-brand-600 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-slate-800">
          {tr("No posts in this queue state yet.")}
        </p>
      ) : (
        <div className="space-y-2.5">
          {filtered.slice(0, 12).map((item) => (
            <div
              key={item.id}
              className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900/50"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate font-medium text-sm">{item.headline}</span>
                  {stateBadge(item.queueState)}
                  <Badge color={item.preflight.ok ? "green" : "red"}>
                    {tr("Pre-flight")} {item.preflight.score}/100
                  </Badge>
                  {item.retry.retryCount > 0 && (
                    <Badge color="amber">
                      {tr("Retry")} {item.retry.retryCount}/{item.retry.maxRetries}
                    </Badge>
                  )}
                </div>
                <p className="truncate text-xs text-slate-500">{item.captionPreview}</p>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                  {item.channels.map((ch) => {
                    const r = item.channelResults[ch];
                    return (
                      <span
                        key={ch}
                        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium ${
                          r?.ok
                            ? "bg-emerald-50 text-emerald-700"
                            : r && !r.ok
                              ? "bg-red-50 text-red-700"
                              : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {r?.ok ? <CheckCircle2 className="size-3" /> : r && !r.ok ? <AlertTriangle className="size-3" /> : <Clock className="size-3" />}
                        {ch}
                        {r?.error ? `: ${r.error.slice(0, 36)}` : ""}
                      </span>
                    );
                  })}
                  {item.scheduledAt && item.status === "SCHEDULED" && (
                    <span>
                      {item.retry.retrying ? tr("Next retry") : tr("Scheduled")}:{" "}
                      {new Date(item.scheduledAt).toLocaleString()}
                    </span>
                  )}
                </div>
                {!item.preflight.ok && (
                  <p className="text-[11px] text-red-600">{item.preflight.errors[0]}</p>
                )}
              </div>

              {(item.queueState === "FAILED" || item.queueState === "RETRYING") && item.channels.length > 0 && (
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    size="sm"
                    disabled={!canManage}
                    loading={retryMut.isPending}
                    onClick={() => retryMut.mutate({ postId: item.id, mode: "now" })}
                  >
                    <Send className="size-3.5" /> {tr("Retry Now")}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!canManage}
                    loading={retryMut.isPending}
                    onClick={() => retryMut.mutate({ postId: item.id, mode: "requeue" })}
                  >
                    <RotateCcw className="size-3.5" /> {tr("Re-queue")}
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
