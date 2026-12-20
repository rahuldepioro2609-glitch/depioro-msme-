import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Calendar, ChevronLeft, ChevronRight, Download, Layers, Save } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Field, Input, Select, errorText, useToast } from "./ui";
import { api, patch, post, downloadFromApi } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { tr } from "../lib/i18n";

interface CalendarItem {
  id: string;
  source: "SOCIAL" | "GBP";
  title: string;
  channels: ("FACEBOOK" | "INSTAGRAM" | "GBP")[];
  status: string;
  dateIst: string;
  timeIst: string;
  isoAt: string;
  hasImage: boolean;
  canReschedule: boolean;
}

interface CalendarDayBucket {
  dateIst: string;
  dayOfMonth: number;
  dayOfWeek: number;
  density: "EMPTY" | "LIGHT" | "OPTIMAL" | "CROWDED";
  hasCollision: boolean;
  items: CalendarItem[];
}

interface CalendarResponse {
  calendar: {
    month: string;
    daysInMonth: number;
    firstDayOfWeek: number;
    days: CalendarDayBucket[];
    collisions: { dateIst: string; channel: string; postIds: string[]; reason: string }[];
    stats: {
      totalItems: number;
      scheduledCount: number;
      publishedCount: number;
      failedCount: number;
      activeDays: number;
      coveragePct: number;
      collisionCount: number;
      longestGapDays: number;
      byChannel: { FACEBOOK: number; INSTAGRAM: number; GBP: number };
    };
  };
  unscheduledDrafts: {
    id: string;
    headline: string;
    captionPreview: string;
    channels: string[];
    hasImage: boolean;
    createdAt: string;
  }[];
}

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function currentIstMonth(): string {
  const ist = new Date(Date.now() + 330 * 60_000);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}`;
}

function tomorrowIstDate(): string {
  const ist = new Date(Date.now() + (330 + 24 * 60) * 60_000);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(ist.getUTCDate()).padStart(2, "0")}`;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function SocialCalendarCard() {
  const business = useBusiness();
  const { can } = useAuth();
  const canManage = can("workspace.marketing.manage");
  const qc = useQueryClient();
  const toast = useToast();

  const [month, setMonth] = useState(currentIstMonth);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [rescheduleDraft, setRescheduleDraft] = useState<Record<string, string>>({});
  const [showBulk, setShowBulk] = useState(false);
  const [selectedDraftIds, setSelectedDraftIds] = useState<string[]>([]);
  const [bulkStart, setBulkStart] = useState(tomorrowIstDate);
  const [bulkHour, setBulkHour] = useState(11);
  const [bulkCadence, setBulkCadence] = useState<"DAILY" | "ALTERNATE_DAYS" | "WEEKDAYS_ONLY">("ALTERNATE_DAYS");
  const [bulkChannels, setBulkChannels] = useState<("FACEBOOK" | "INSTAGRAM")[]>(["FACEBOOK"]);

  const calQ = useQuery({
    queryKey: ["meta-social-calendar", business.id, month],
    queryFn: () => api<CalendarResponse>(`/meta-social/calendar?month=${encodeURIComponent(month)}`),
  });

  const rescheduleMut = useMutation({
    mutationFn: ({ postId, scheduledAt }: { postId: string; scheduledAt: string }) =>
      patch(`/meta-social/calendar/${postId}/reschedule`, { scheduledAt }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["meta-social-calendar"] });
      qc.invalidateQueries({ queryKey: ["meta-social-queue"] });
      toast(tr("Post rescheduled"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const bulkMut = useMutation({
    mutationFn: () =>
      post<{ scheduledCount: number; skippedCount: number }>("/meta-social/calendar/bulk-schedule", {
        postIds: selectedDraftIds,
        startDateIst: bulkStart,
        hourIst: bulkHour,
        cadence: bulkCadence,
        channels: bulkChannels,
        skipOccupiedDays: true,
      }),
    onSuccess: (res) => {
      setSelectedDraftIds([]);
      setShowBulk(false);
      qc.invalidateQueries({ queryKey: ["meta-social-calendar"] });
      qc.invalidateQueries({ queryKey: ["meta-social-queue"] });
      toast(
        res.skippedCount > 0
          ? tr(`Scheduled ${res.scheduledCount} post(s); ${res.skippedCount} skipped pre-flight`)
          : tr(`Scheduled ${res.scheduledCount} post(s) into conflict-free IST slots`),
      );
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const cal = calQ.data?.calendar;
  const drafts = calQ.data?.unscheduledDrafts ?? [];
  const selectedDay = cal?.days.find((d) => d.dateIst === selectedDate) ?? null;

  const channelDot = (ch: "FACEBOOK" | "INSTAGRAM" | "GBP") => {
    if (ch === "FACEBOOK") return "bg-blue-100 text-blue-700";
    if (ch === "INSTAGRAM") return "bg-pink-100 text-pink-700";
    return "bg-emerald-100 text-emerald-700";
  };

  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-semibold">
            <Calendar className="size-4 text-brand-600" />
            {tr("Visual Social Publishing Calendar (IST)")}
          </h2>
          <p className="text-xs text-slate-500">
            {tr("Unified Facebook, Instagram & Google Business Profile schedule with collision detection & bulk IST planner")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setMonth((m) => shiftMonth(m, -1))}
              className="p-1.5 text-slate-600 hover:bg-slate-50 dark:text-slate-300"
              aria-label="Previous month"
            >
              <ChevronLeft className="size-4" />
            </button>
            <span className="px-2.5 text-xs font-semibold tabular-nums">{month}</span>
            <button
              type="button"
              onClick={() => setMonth((m) => shiftMonth(m, 1))}
              className="p-1.5 text-slate-600 hover:bg-slate-50 dark:text-slate-300"
              aria-label="Next month"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
          <Button
            size="sm"
            variant="secondary"
            disabled={!canManage || drafts.length === 0}
            onClick={() => {
              setShowBulk((v) => !v);
              if (!selectedDraftIds.length && drafts.length) {
                setSelectedDraftIds(drafts.slice(0, 5).map((d) => d.id));
              }
            }}
          >
            <Layers className="size-3.5" /> {tr("Bulk Schedule")} ({drafts.length})
          </Button>
          <button type="button" onClick={() => void downloadFromApi(`/api/meta-social/calendar/export?month=${encodeURIComponent(month)}&format=ics`)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
            <Download className="size-3.5" /> .ICS
          </button>
          <button type="button" onClick={() => void downloadFromApi(`/api/meta-social/calendar/export?month=${encodeURIComponent(month)}&format=csv`)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
            <Download className="size-3.5" /> CSV
          </button>
        </div>
      </div>

      {cal && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/40">
            <div className="text-[11px] text-slate-500">{tr("Monthly Posts")}</div>
            <div className="mt-0.5 text-lg font-bold">{cal.stats.totalItems}</div>
            <div className="text-[10px] text-slate-400">
              FB {cal.stats.byChannel.FACEBOOK} · IG {cal.stats.byChannel.INSTAGRAM} · GBP {cal.stats.byChannel.GBP}
            </div>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/40">
            <div className="text-[11px] text-slate-500">{tr("Active Days")}</div>
            <div className="mt-0.5 text-lg font-bold text-emerald-600">
              {cal.stats.activeDays}/{cal.daysInMonth} ({cal.stats.coveragePct}%)
            </div>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/40">
            <div className="text-[11px] text-slate-500">{tr("Channel Collisions")}</div>
            <div className={`mt-0.5 text-lg font-bold ${cal.stats.collisionCount > 0 ? "text-amber-600" : "text-slate-700"}`}>
              {cal.stats.collisionCount}
            </div>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/40">
            <div className="text-[11px] text-slate-500">{tr("Longest Quiet Gap")}</div>
            <div className="mt-0.5 text-lg font-bold">{cal.stats.longestGapDays}d</div>
          </div>
        </div>
      )}

      {showBulk && (
        <div className="space-y-3 rounded-xl border border-brand-200 bg-brand-50/40 p-4 dark:border-brand-900/50 dark:bg-brand-950/20">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">{tr("Bulk Auto-Schedule Drafts (Conflict-Free IST Slots)")}</h3>
            <span className="text-xs text-slate-500">{selectedDraftIds.length} selected</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label={tr("Start Date (IST)")}>
              <Input type="date" value={bulkStart} onChange={(e) => setBulkStart(e.target.value)} />
            </Field>
            <Field label={tr("Post Time (IST)")}>
              <Select value={bulkHour} onChange={(e) => setBulkHour(Number(e.target.value))}>
                {[9, 10, 11, 12, 14, 17, 18, 19, 20].map((h) => (
                  <option key={h} value={h}>
                    {h > 12 ? `${h - 12}:00 PM IST` : h === 12 ? "12:00 PM IST" : `${h}:00 AM IST`}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={tr("Cadence")}>
              <Select value={bulkCadence} onChange={(e) => setBulkCadence(e.target.value as typeof bulkCadence)}>
                <option value="DAILY">{tr("Every day")}</option>
                <option value="ALTERNATE_DAYS">{tr("Alternate days")}</option>
                <option value="WEEKDAYS_ONLY">{tr("Weekdays only (Mon–Fri)")}</option>
              </Select>
            </Field>
            <Field label={tr("Channels")}>
              <div className="flex gap-3 pt-2 text-xs">
                {(["FACEBOOK", "INSTAGRAM"] as const).map((c) => (
                  <label key={c} className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={bulkChannels.includes(c)}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...bulkChannels, c]
                          : bulkChannels.filter((x) => x !== c);
                        if (next.length) setBulkChannels(next);
                      }}
                    />
                    {c === "FACEBOOK" ? "FB" : "IG"}
                  </label>
                ))}
              </div>
            </Field>
          </div>
          <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900">
            {drafts.map((d) => (
              <label key={d.id} className="flex items-center justify-between gap-2 rounded px-2 py-1 text-xs hover:bg-slate-50">
                <span className="flex items-center gap-2 truncate">
                  <input
                    type="checkbox"
                    checked={selectedDraftIds.includes(d.id)}
                    onChange={(e) =>
                      setSelectedDraftIds((prev) =>
                        e.target.checked ? [...prev, d.id] : prev.filter((id) => id !== d.id),
                      )
                    }
                  />
                  <span className="truncate font-medium">{d.headline}</span>
                </span>
                <Badge color={d.hasImage ? "green" : "amber"}>{d.hasImage ? "Poster ready" : "No poster"}</Badge>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setShowBulk(false)}>
              {tr("Cancel")}
            </Button>
            <Button
              size="sm"
              variant="brand"
              disabled={!canManage || selectedDraftIds.length === 0}
              loading={bulkMut.isPending}
              onClick={() => bulkMut.mutate()}
            >
              {tr("Schedule Selected")} ({selectedDraftIds.length})
            </Button>
          </div>
        </div>
      )}

      {cal && (
        <div className="overflow-x-auto">
          <div className="min-w-[640px]">
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-slate-500">
              {WEEKDAYS.map((w) => (
                <div key={w} className="py-1">
                  {w}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: cal.firstDayOfWeek }).map((_, i) => (
                <div key={`pad-${i}`} className="h-20 rounded-lg bg-slate-50/40 dark:bg-slate-900/20" />
              ))}
              {cal.days.map((day) => {
                const isSelected = selectedDate === day.dateIst;
                return (
                  <button
                    key={day.dateIst}
                    type="button"
                    onClick={() => setSelectedDate(isSelected ? null : day.dateIst)}
                    className={`flex h-20 flex-col items-start justify-between rounded-lg border p-1.5 text-left transition ${
                      isSelected
                        ? "border-brand-500 bg-brand-50/50 ring-1 ring-brand-500 dark:bg-brand-950/30"
                        : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/50"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="text-xs font-semibold tabular-nums">{day.dayOfMonth}</span>
                      {day.hasCollision && <AlertTriangle className="size-3 text-amber-500" />}
                    </div>
                    <div className="flex w-full flex-wrap gap-0.5 overflow-hidden">
                      {day.items.slice(0, 3).map((item) => (
                        <span
                          key={item.id}
                          className={`truncate rounded px-1 py-0.5 text-[9px] font-semibold ${channelDot(item.channels[0] ?? "FACEBOOK")}`}
                        >
                          {item.channels.map((c) => (c === "FACEBOOK" ? "FB" : c === "INSTAGRAM" ? "IG" : "GBP")).join("+")}
                        </span>
                      ))}
                      {day.items.length > 3 && (
                        <span className="text-[9px] text-slate-400">+{day.items.length - 3}</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {selectedDay && (
        <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/40">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold">
              {selectedDay.dateIst} · {selectedDay.items.length} {tr("item(s)")}
            </h3>
            {selectedDay.hasCollision && (
              <Badge color="amber">{tr("Same-channel collision within 3h")}</Badge>
            )}
          </div>
          {selectedDay.items.length === 0 ? (
            <p className="text-xs text-slate-500">{tr("No posts scheduled for this date.")}</p>
          ) : (
            <div className="space-y-2">
              {selectedDay.items.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-2.5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-700 dark:bg-slate-900"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-xs font-semibold">{item.title}</span>
                      <Badge color={item.status === "PUBLISHED" || item.status === "POSTED" ? "green" : item.status === "FAILED" ? "red" : "blue"}>
                        {item.status}
                      </Badge>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {item.timeIst} IST · {item.channels.join(" + ")}
                    </div>
                  </div>
                  {item.canReschedule && canManage && (
                    <div className="flex items-center gap-1.5">
                      <Input
                        type="datetime-local"
                        className="h-8 text-xs"
                        value={rescheduleDraft[item.id] ?? `${item.dateIst}T11:00`}
                        onChange={(e) => setRescheduleDraft((prev) => ({ ...prev, [item.id]: e.target.value }))}
                      />
                      <Button
                        size="sm"
                        loading={rescheduleMut.isPending}
                        onClick={() => {
                          const val = rescheduleDraft[item.id] ?? `${item.dateIst}T11:00`;
                          rescheduleMut.mutate({ postId: item.id, scheduledAt: `${val}:00+05:30` });
                        }}
                      >
                        <Save className="size-3.5" /> {tr("Move")}
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
