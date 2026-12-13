import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Check, Clock, Copy, Plus, Save, Sparkles, Tag, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, Card, Input, cx, errorText, useToast } from "./ui";
import { api, put } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import type { Business } from "../lib/types";

type DayKey = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

interface DayHours {
  open: string;
  close: string;
  closed: boolean;
}

type BusinessHours = Record<DayKey, DayHours>;

interface HolidayHourEntry {
  date: string;
  label: string;
  closed: boolean;
  open?: string;
  close?: string;
}

interface GbpOptimizationResponse {
  connected: boolean;
  categorySuggestions: {
    matchedVertical: string;
    currentPrimary: string | null;
    suggestedPrimary: string;
    secondarySuggestions: Array<{ category: string; reason: string }>;
  };
  businessHours: BusinessHours;
  specialHours: HolidayHourEntry[];
  upcomingIndianHolidays: Array<{ date: string; label: string }>;
}

const DAYS: Array<{ key: DayKey; label: string }> = [
  { key: "mon", label: "Monday" },
  { key: "tue", label: "Tuesday" },
  { key: "wed", label: "Wednesday" },
  { key: "thu", label: "Thursday" },
  { key: "fri", label: "Friday" },
  { key: "sat", label: "Saturday" },
  { key: "sun", label: "Sunday" },
];

export function GbpOptimizationCard() {
  const business = useBusiness();
  const { setBusiness, can } = useAuth();
  const canEdit = can("workspace.edit");
  const qc = useQueryClient();
  const toast = useToast();

  const query = useQuery({
    queryKey: ["google-optimization", business.id],
    queryFn: () => api<GbpOptimizationResponse>("/google/optimization"),
  });

  const [hours, setHours] = useState<BusinessHours | null>(null);
  const [holidays, setHolidays] = useState<HolidayHourEntry[]>([]);
  const [newDate, setNewDate] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [newClosed, setNewClosed] = useState(true);
  const [newOpen, setNewOpen] = useState("10:00");
  const [newClose, setNewClose] = useState("18:00");
  const [copiedCat, setCopiedCat] = useState<string | null>(null);

  useEffect(() => {
    if (!query.data) return;
    setHours(query.data.businessHours);
    setHolidays(query.data.specialHours);
  }, [query.data]);

  const saveHours = useMutation({
    mutationFn: () =>
      put<{
        ok: boolean;
        businessHours: BusinessHours;
        specialHours: HolidayHourEntry[];
        googleSync: { ok: boolean; provider: string; error?: string } | null;
        business: Business;
      }>("/google/hours", {
        businessHours: hours,
        specialHours: holidays,
        syncToGoogle: true,
      }),
    onSuccess: (res) => {
      setBusiness(res.business);
      qc.invalidateQueries({ queryKey: ["google-optimization", business.id] });
      qc.invalidateQueries({ queryKey: ["google-profile-sync", business.id] });
      if (res.googleSync?.provider === "google" && res.googleSync.ok) {
        toast("Business & holiday hours saved and synced to Google Maps", "success");
      } else if (res.googleSync?.provider === "google" && !res.googleSync.ok) {
        toast(`Saved locally, but Google sync failed: ${res.googleSync.error ?? "unknown error"}`, "error");
      } else {
        toast("Business & holiday hours saved (will push automatically once Google is connected)", "success");
      }
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (query.isLoading || !query.data || !hours) return null;

  const { categorySuggestions, upcomingIndianHolidays, connected } = query.data;

  const copyCategory = (cat: string) => {
    navigator.clipboard?.writeText(cat).catch(() => {});
    setCopiedCat(cat);
    toast(`Copied "${cat}" for your GBP categories`);
    setTimeout(() => setCopiedCat((c) => (c === cat ? null : c)), 1800);
  };

  const addPresetHoliday = (date: string, label: string) => {
    if (holidays.some((h) => h.date === date)) {
      toast(`${label} (${date}) is already in your holiday schedule`);
      return;
    }
    setHolidays((prev) => [...prev, { date, label, closed: true }].sort((a, b) => a.date.localeCompare(b.date)));
  };

  const addCustomHoliday = () => {
    if (!newDate) {
      toast("Pick a date for the holiday or special hours", "error");
      return;
    }
    const label = newLabel.trim() || "Special Hours";
    const entry: HolidayHourEntry = newClosed
      ? { date: newDate, label, closed: true }
      : { date: newDate, label, closed: false, open: newOpen, close: newClose };
    setHolidays((prev) =>
      [...prev.filter((h) => h.date !== newDate), entry].sort((a, b) => a.date.localeCompare(b.date)),
    );
    setNewDate("");
    setNewLabel("");
    setNewClosed(true);
  };

  const removeHoliday = (date: string) => {
    setHolidays((prev) => prev.filter((h) => h.date !== date));
  };

  return (
    <Card className="space-y-6 p-5 lg:col-span-2">
      {/* Category Optimizer */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Tag className="size-4 text-brand-600" />
              <h2 className="font-semibold text-slate-900">GBP Category Optimizer</h2>
              <Badge color="blue">{categorySuggestions.matchedVertical}</Badge>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Primary + secondary Google Business categories drive up to 40% of local map pack rankings. Copy these into your GBP listing.
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 px-3 py-1.5 text-xs ring-1 ring-slate-200/80">
            <span className="text-slate-500">Suggested Primary: </span>
            <span className="font-semibold text-slate-900">{categorySuggestions.suggestedPrimary}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {categorySuggestions.secondarySuggestions.map((item) => (
            <div
              key={item.category}
              className="flex items-start justify-between gap-3 rounded-xl border border-slate-200/80 bg-white p-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="size-3.5 shrink-0 text-amber-500" />
                  <p className="truncate text-sm font-semibold text-slate-900">{item.category}</p>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">{item.reason}</p>
              </div>
              <button
                type="button"
                onClick={() => copyCategory(item.category)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:border-brand-400 hover:text-brand-700"
              >
                {copiedCat === item.category ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                {copiedCat === item.category ? "Copied" : "Copy"}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Business Hours & Holiday Hours Manager */}
      <div className="space-y-4 border-t border-slate-100 pt-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Clock className="size-4 text-brand-600" />
              <h2 className="font-semibold text-slate-900">Business Hours Sync & Holiday Hours Manager</h2>
              <Badge color={connected ? "green" : "amber"}>
                {connected ? "Direct Google Push" : "Local Schedule"}
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Keep weekly timings and festive holiday overrides accurate so Google Maps never shows "Hours might differ".
            </p>
          </div>
          {canEdit && (
            <Button size="sm" onClick={() => saveHours.mutate()} loading={saveHours.isPending}>
              <Save className="size-3.5" />
              {connected ? "Save & Sync to Google" : "Save Hours"}
            </Button>
          )}
        </div>

        {/* Regular Weekly Hours */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {DAYS.map(({ key, label }) => {
            const d = hours[key];
            return (
              <div
                key={key}
                className={cx(
                  "rounded-xl border p-2.5 text-xs transition",
                  d.closed ? "border-slate-200 bg-slate-50/70" : "border-slate-200 bg-white",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">{label}</span>
                  <label className="flex items-center gap-1 text-[11px] text-slate-500">
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={d.closed}
                      onChange={(e) =>
                        setHours((prev) =>
                          prev ? { ...prev, [key]: { ...prev[key], closed: e.target.checked } } : prev,
                        )
                      }
                      className="rounded border-slate-300"
                    />
                    Closed
                  </label>
                </div>
                {!d.closed && (
                  <div className="mt-2 flex items-center gap-1.5">
                    <input
                      type="time"
                      disabled={!canEdit}
                      value={d.open}
                      onChange={(e) =>
                        setHours((prev) =>
                          prev ? { ...prev, [key]: { ...prev[key], open: e.target.value } } : prev,
                        )
                      }
                      className="w-full rounded-lg border border-slate-200 px-1.5 py-1 text-[11px] text-slate-700"
                    />
                    <span className="text-slate-400">–</span>
                    <input
                      type="time"
                      disabled={!canEdit}
                      value={d.close}
                      onChange={(e) =>
                        setHours((prev) =>
                          prev ? { ...prev, [key]: { ...prev[key], close: e.target.value } } : prev,
                        )
                      }
                      className="w-full rounded-lg border border-slate-200 px-1.5 py-1 text-[11px] text-slate-700"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Holiday & Special Hours */}
        <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <CalendarDays className="size-3.5 text-brand-600" />
              Holiday & Special Hours ({holidays.length}/25)
            </div>
            {canEdit && upcomingIndianHolidays.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-500">Quick add:</span>
                {upcomingIndianHolidays.slice(0, 4).map((h) => (
                  <button
                    key={h.date}
                    type="button"
                    onClick={() => addPresetHoliday(h.date, h.label)}
                    className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-700 transition hover:border-brand-400 hover:bg-brand-50 hover:text-brand-700"
                  >
                    + {h.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {canEdit && (
            <div className="flex flex-wrap items-end gap-2">
              <div className="w-36">
                <label className="mb-1 block text-[11px] font-medium text-slate-600">Date</label>
                <Input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} />
              </div>
              <div className="min-w-[160px] flex-1">
                <label className="mb-1 block text-[11px] font-medium text-slate-600">Holiday / Occasion</label>
                <Input
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="e.g. Diwali, Holi, Annual Maintenance"
                />
              </div>
              <label className="flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={newClosed}
                  onChange={(e) => setNewClosed(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Closed all day
              </label>
              {!newClosed && (
                <div className="flex items-center gap-1.5">
                  <Input type="time" value={newOpen} onChange={(e) => setNewOpen(e.target.value)} className="w-28" />
                  <span className="text-xs text-slate-400">–</span>
                  <Input type="time" value={newClose} onChange={(e) => setNewClose(e.target.value)} className="w-28" />
                </div>
              )}
              <Button size="sm" variant="secondary" type="button" onClick={addCustomHoliday}>
                <Plus className="size-3.5" /> Add
              </Button>
            </div>
          )}

          {holidays.length === 0 ? (
            <p className="text-xs text-slate-500">
              No holiday overrides configured yet. Use quick-add presets or pick a date above.
            </p>
          ) : (
            <div className="divide-y divide-slate-200/70 rounded-xl border border-slate-200 bg-white">
              {holidays.map((h) => (
                <div key={h.date} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-slate-700">{h.date}</span>
                    <span className="font-medium text-slate-900">{h.label}</span>
                    <Badge color={h.closed ? "red" : "green"}>
                      {h.closed ? "Closed" : `${h.open} – ${h.close}`}
                    </Badge>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => removeHoliday(h.date)}
                      className="rounded-lg p-1 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                      aria-label={`Remove ${h.label}`}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
