import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Bell, CalendarClock, CheckCircle2, History, Minus } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, Card, cx, errorText, useToast } from "./ui";
import { api, put } from "../lib/api";
import { timeAgo } from "../lib/format";
import { tr } from "../lib/i18n";

interface RankScheduleConfig {
  cadence: "DAILY" | "WEEKLY";
  hour: number;
  dropThreshold: number;
  notifyInApp: boolean;
}

interface RankScheduleResponse {
  enabled: boolean;
  config: RankScheduleConfig;
  lastRunAt: string | null;
}

interface RankSnapshot {
  id: string;
  keyword: string;
  rank: number | null;
  previousRank: number | null;
  delta: number | null;
  sample: boolean;
  checkedAt: string;
}

interface RankAlert {
  keyword: string;
  kind: "TOP3_EXIT" | "RANK_DROP" | "TOP3_ENTRY" | "RANK_GAIN";
  severity: "HIGH" | "MEDIUM" | "POSITIVE";
  previousRank: number | null;
  currentRank: number | null;
  delta: number | null;
  title: string;
  body: string;
}

interface RankHistoryResponse {
  snapshots: RankSnapshot[];
  summary: {
    totalChecks: number;
    improvedCount: number;
    droppedCount: number;
    unchangedCount: number;
    top3Exits: number;
    top3Entries: number;
    biggestDrop: { keyword: string; delta: number; previousRank: number | null; rank: number | null } | null;
    biggestGain: { keyword: string; delta: number; previousRank: number | null; rank: number | null } | null;
  };
  alerts: RankAlert[];
  dropThreshold: number;
}

const HOURS = [
  { value: 7, label: "7:00 AM IST" },
  { value: 8, label: "8:00 AM IST" },
  { value: 9, label: "9:00 AM IST" },
  { value: 10, label: "10:00 AM IST" },
  { value: 12, label: "12:00 PM IST" },
  { value: 18, label: "6:00 PM IST" },
];

export function RankScheduleCard() {
  const qc = useQueryClient();
  const toast = useToast();

  const { data: schedule } = useQuery({
    queryKey: ["ai-keyword-schedule"],
    queryFn: () => api<RankScheduleResponse>("/ai/keywords/schedule"),
  });

  const { data: history } = useQuery({
    queryKey: ["ai-keyword-history"],
    queryFn: () => api<RankHistoryResponse>("/ai/keywords/history?limit=25"),
  });

  const [enabled, setEnabled] = useState(false);
  const [cadence, setCadence] = useState<"DAILY" | "WEEKLY">("WEEKLY");
  const [hour, setHour] = useState(8);
  const [dropThreshold, setDropThreshold] = useState(3);
  const [notifyInApp, setNotifyInApp] = useState(true);

  useEffect(() => {
    if (!schedule) return;
    setEnabled(schedule.enabled);
    setCadence(schedule.config.cadence);
    setHour(schedule.config.hour);
    setDropThreshold(schedule.config.dropThreshold);
    setNotifyInApp(schedule.config.notifyInApp);
  }, [schedule]);

  const save = useMutation({
    mutationFn: () =>
      put<RankScheduleResponse>("/ai/keywords/schedule", {
        enabled,
        cadence,
        hour,
        dropThreshold,
        notifyInApp,
      }),
    onSuccess: () => {
      toast(tr("Rank tracking schedule saved"), "success");
      qc.invalidateQueries({ queryKey: ["ai-keyword-schedule"] });
      qc.invalidateQueries({ queryKey: ["ai-keyword-history"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const summary = history?.summary;
  const alerts = history?.alerts ?? [];
  const snapshots = history?.snapshots ?? [];

  return (
    <Card className="p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
            <CalendarClock className="size-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">{tr("Automated Rank Tracking & Drop Alerts")}</h3>
              <Badge color={enabled ? "green" : "gray"}>{enabled ? tr("Active") : tr("Paused")}</Badge>
            </div>
            <p className="text-xs text-slate-500">
              {tr("Schedule automatic rank snapshots and get alerted if a keyword drops or exits Google's Top 3.")}
              {schedule?.lastRunAt && (
                <span className="ml-1.5 text-slate-400">
                  · {tr("Last auto-run")} {timeAgo(schedule.lastRunAt)}
                </span>
              )}
            </p>
          </div>
        </div>
        <Button size="sm" onClick={() => save.mutate()} loading={save.isPending}>
          {tr("Save schedule")}
        </Button>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-xs">
          <span>{tr("Auto-track ranks")}</span>
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="size-4 accent-brand-600"
          />
        </label>

        <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-500">
          {tr("Cadence")}
          <select
            value={cadence}
            onChange={(e) => setCadence(e.target.value as "DAILY" | "WEEKLY")}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
          >
            <option value="DAILY">{tr("Daily")}</option>
            <option value="WEEKLY">{tr("Weekly (recommended)")}</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-500">
          {tr("Check time (IST)")}
          <select
            value={hour}
            onChange={(e) => setHour(Number(e.target.value))}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
          >
            {HOURS.map((h) => (
              <option key={h.value} value={h.value}>
                {h.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-500">
          {tr("Drop alert threshold")}
          <select
            value={dropThreshold}
            onChange={(e) => setDropThreshold(Number(e.target.value))}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
          >
            <option value={2}>{tr("2+ positions")}</option>
            <option value={3}>{tr("3+ positions")}</option>
            <option value={5}>{tr("5+ positions")}</option>
          </select>
        </label>

        <label className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-xs">
          <span className="flex items-center gap-1.5">
            <Bell className="size-3.5 text-slate-400" />
            {tr("In-app alerts")}
          </span>
          <input
            type="checkbox"
            checked={notifyInApp}
            onChange={(e) => setNotifyInApp(e.target.checked)}
            className="size-4 accent-brand-600"
          />
        </label>
      </div>

      {summary && summary.totalChecks > 0 && (
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-100 bg-white px-3 py-2">
            <p className="text-[11px] text-slate-500">{tr("Snapshots recorded")}</p>
            <p className="text-base font-extrabold text-slate-900">{summary.totalChecks}</p>
          </div>
          <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 px-3 py-2">
            <p className="text-[11px] text-emerald-700">{tr("Improved")}</p>
            <p className="text-base font-extrabold text-emerald-800">+{summary.improvedCount}</p>
          </div>
          <div className="rounded-xl border border-rose-100 bg-rose-50/40 px-3 py-2">
            <p className="text-[11px] text-rose-700">{tr("Dropped")}</p>
            <p className="text-base font-extrabold text-rose-800">{summary.droppedCount}</p>
          </div>
          <div className="rounded-xl border border-amber-100 bg-amber-50/40 px-3 py-2">
            <p className="text-[11px] text-amber-800">{tr("Top-3 Exits / Entries")}</p>
            <p className="text-base font-extrabold text-amber-900">
              {summary.top3Exits} / {summary.top3Entries}
            </p>
          </div>
        </div>
      )}

      {alerts.length > 0 && (
        <div className="mt-4 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{tr("Recent Movement Alerts")}</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {alerts.slice(0, 4).map((a, idx) => {
              const isDrop = a.kind === "TOP3_EXIT" || a.kind === "RANK_DROP";
              return (
                <div
                  key={`${a.keyword}-${idx}`}
                  className={cx(
                    "flex items-start gap-2.5 rounded-xl border p-2.5 text-xs",
                    isDrop ? "border-rose-200 bg-rose-50/60 text-rose-900" : "border-emerald-200 bg-emerald-50/60 text-emerald-900",
                  )}
                >
                  {isDrop ? (
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-rose-600" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold">{a.title}</p>
                    <p className="mt-0.5 text-[11px] opacity-85">{a.body}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="mt-4">
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
          <History className="size-3.5" />
          <span>{tr("Recent Rank History")}</span>
        </div>
        {snapshots.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-500">
            {tr("No rank snapshots recorded yet. Tap 'Check my ranks' above to capture your first baseline.")}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-100">
            {snapshots.slice(0, 8).map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-800">{s.keyword}</p>
                  <p className="text-[11px] text-slate-400">{timeAgo(s.checkedAt)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-[11px] text-slate-400">
                    {s.previousRank == null ? "—" : `#${s.previousRank}`} →{" "}
                    <strong className="text-slate-800">{s.rank == null ? tr("Out") : `#${s.rank}`}</strong>
                  </span>
                  {s.delta == null || s.delta === 0 ? (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                      <Minus className="size-3" /> 0
                    </span>
                  ) : s.delta > 0 ? (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                      <ArrowUpRight className="size-3" /> +{s.delta}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                      <ArrowDownRight className="size-3" /> {s.delta}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}
