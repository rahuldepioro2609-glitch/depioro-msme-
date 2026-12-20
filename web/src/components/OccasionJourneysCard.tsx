import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Cake,
  CalendarHeart,
  CheckCircle2,
  Download,
  Gift,
  PartyPopper,
  Play,
  Save,
  Sparkles,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { api, post, put, downloadFromApi } from "../lib/api";
import { timeAgo } from "../lib/format";
import { Badge, Button, Card, Field, Input, Select, Spinner, Toggle, cx, errorText, useToast } from "./ui";

type OccasionType = "BIRTHDAY" | "ANNIVERSARY" | "FESTIVAL";
type OccasionLanguage = "HINGLISH" | "ENGLISH" | "HINDI";

interface OccasionJourneySetting {
  enabled: boolean;
  leadDays: number;
  discountPct: number;
  couponPrefix: string;
  validDays: number;
  language: OccasionLanguage;
  template: string;
}

interface UpcomingOccasionItem {
  id: string;
  type: OccasionType;
  occasionName: string;
  isoDate: string;
  daysAway: number;
  isDueForDispatch: boolean;
  eligibleRecipients: number;
  discountPct: number;
  enabled: boolean;
}

interface IndianFestival {
  key: string;
  name: string;
  month: number;
  day: number;
  defaultDiscountPct: number;
  emoji: string;
}

interface CustomerDateRow {
  id: string;
  name: string;
  phone: string | null;
  birthday: string | null;
  anniversary: string | null;
}

interface OccasionLogEntry {
  id: string;
  type: OccasionType;
  occasionName: string;
  customerName: string;
  phone: string;
  couponCode: string;
  message: string;
  status: "SENT" | "FAILED" | "DRY_RUN";
  sentAt: string;
}

interface OccasionsResponse {
  config: {
    respectQuietHours: boolean;
    enabledFestivalKeys: string[];
    journeys: Record<OccasionType, OccasionJourneySetting>;
  };
  summary: {
    activeJourneys: number;
    customersWithDates: number;
    upcomingCount30d: number;
    dueTodayCount: number;
    totalOffersSent: number;
  };
  upcoming: UpcomingOccasionItem[];
  festivals: IndianFestival[];
  defaultTemplates: Record<OccasionType, Record<OccasionLanguage, string>>;
  customers: CustomerDateRow[];
  recentLogs: OccasionLogEntry[];
}

export function OccasionJourneysCard() {
  const qc = useQueryClient();
  const toast = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ["workflow-occasions"],
    queryFn: () => api<OccasionsResponse>("/workflows/occasions"),
  });

  const [journeys, setJourneys] = useState<Record<OccasionType, OccasionJourneySetting> | null>(null);
  const [enabledFestivals, setEnabledFestivals] = useState<string[]>([]);
  const [respectQuietHours, setRespectQuietHours] = useState(true);

  // Customer special date editor
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [birthdayInput, setBirthdayInput] = useState("");
  const [anniversaryInput, setAnniversaryInput] = useState("");

  // Dry-run preview results
  const [previewDispatches, setPreviewDispatches] = useState<OccasionLogEntry[] | null>(null);

  useEffect(() => {
    if (!data) return;
    setJourneys(data.config.journeys);
    setEnabledFestivals(data.config.enabledFestivalKeys);
    setRespectQuietHours(data.config.respectQuietHours);
    if (!selectedCustomerId && data.customers.length > 0) {
      setSelectedCustomerId(data.customers[0].id);
      setBirthdayInput(data.customers[0].birthday ?? "");
      setAnniversaryInput(data.customers[0].anniversary ?? "");
    }
  }, [data, selectedCustomerId]);

  const saveConfigMut = useMutation({
    mutationFn: () =>
      put("/workflows/occasions/config", {
        respectQuietHours,
        enabledFestivalKeys: enabledFestivals,
        journeys,
      }),
    onSuccess: () => {
      toast("Occasion auto-offer settings saved");
      qc.invalidateQueries({ queryKey: ["workflow-occasions"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const saveDateMut = useMutation({
    mutationFn: () =>
      put("/workflows/occasions/customer-dates", {
        customerId: selectedCustomerId,
        birthday: birthdayInput.trim() || null,
        anniversary: anniversaryInput.trim() || null,
      }),
    onSuccess: () => {
      toast("Customer special dates saved");
      qc.invalidateQueries({ queryKey: ["workflow-occasions"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const runMut = useMutation({
    mutationFn: (dryRun: boolean) =>
      post<{
        dryRun: boolean;
        dispatchedCount: number;
        skippedAlreadySent: number;
        dispatches: OccasionLogEntry[];
      }>("/workflows/occasions/run", { dryRun }),
    onSuccess: (res) => {
      if (res.dryRun) {
        setPreviewDispatches(res.dispatches);
        toast(`Dry-run preview: ${res.dispatchedCount} offer(s) due (${res.skippedAlreadySent} already sent)`);
      } else {
        setPreviewDispatches(null);
        toast(`Dispatched ${res.dispatchedCount} occasion offer(s)`);
        qc.invalidateQueries({ queryKey: ["workflow-occasions"] });
        qc.invalidateQueries({ queryKey: ["messages"] });
      }
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (isLoading || !data || !journeys) return <Spinner />;

  function updateJourney(type: OccasionType, patch: Partial<OccasionJourneySetting>) {
    setJourneys((prev) => (prev ? { ...prev, [type]: { ...prev[type], ...patch } } : prev));
  }

  function toggleFestival(key: string) {
    setEnabledFestivals((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  }

  function handleSelectCustomer(id: string) {
    setSelectedCustomerId(id);
    const found = data?.customers.find((c) => c.id === id);
    setBirthdayInput(found?.birthday ?? "");
    setAnniversaryInput(found?.anniversary ?? "");
  }

  const JOURNEY_META: Array<{
    type: OccasionType;
    title: string;
    subtitle: string;
    icon: typeof Cake;
    accent: string;
  }> = [
    {
      type: "BIRTHDAY",
      title: "Birthday Auto-Offer",
      subtitle: "Send personalized birthday wishes with a unique coupon code.",
      icon: Cake,
      accent: "bg-pink-100 text-pink-700",
    },
    {
      type: "ANNIVERSARY",
      title: "Anniversary Auto-Offer",
      subtitle: "Celebrate customer anniversaries with a warm loyalty discount.",
      icon: CalendarHeart,
      accent: "bg-violet-100 text-violet-700",
    },
    {
      type: "FESTIVAL",
      title: "Indian Festival Auto-Offer",
      subtitle: "Auto-greet customers before Diwali, Holi, Eid, Rakhi & more.",
      icon: PartyPopper,
      accent: "bg-amber-100 text-amber-700",
    },
  ];

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Active Journeys</p>
          <p className="mt-1 text-2xl font-bold text-brand-600">{data.summary.activeJourneys} / 3</p>
          <p className="mt-0.5 text-[11px] text-slate-400">Birthday · Anniv · Festival</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Tracked Dates</p>
          <p className="mt-1 text-2xl font-bold text-indigo-600">{data.summary.customersWithDates}</p>
          <p className="mt-0.5 text-[11px] text-slate-400">Customers with Bday/Anniv</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Upcoming (30d)</p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{data.summary.upcomingCount30d}</p>
          <p className="mt-0.5 text-[11px] text-slate-400">Scheduled occasions</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Due Today</p>
          <p className="mt-1 text-2xl font-bold text-emerald-600">{data.summary.dueTodayCount}</p>
          <p className="mt-0.5 text-[11px] text-slate-400">Ready to dispatch</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Offers Sent</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{data.summary.totalOffersSent}</p>
          <p className="mt-0.5 text-[11px] text-slate-400">Deduplicated per year</p>
        </Card>
      </div>

      {/* Header Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            Birthday, Anniversary & Festival Auto-Offers
          </h2>
          <p className="text-xs text-slate-500">
            Delight customers automatically on their special days with personalized coupon codes and zero yearly double-sends.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void downloadFromApi("/api/workflows/occasions/export")} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <Download className="size-3.5" /> Export Offers CSV
          </button>
          <Button size="sm" variant="secondary" onClick={() => runMut.mutate(true)} loading={runMut.isPending}>
            <Sparkles className="size-3.5" /> Preview Due Offers
          </Button>
          <Button size="sm" onClick={() => runMut.mutate(false)} loading={runMut.isPending}>
            <Play className="size-3.5" /> Dispatch Due Offers
          </Button>
        </div>
      </div>

      {/* Dry-run preview banner */}
      {previewDispatches && (
        <Card className="border-brand-200 bg-brand-50/50 p-4 dark:border-brand-800 dark:bg-brand-950/20">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-brand-800 dark:text-brand-200">
              Dry-Run Preview ({previewDispatches.length} offer(s) ready to send)
            </h3>
            <button
              type="button"
              onClick={() => setPreviewDispatches(null)}
              className="text-xs font-medium text-slate-500 hover:underline"
            >
              Dismiss
            </button>
          </div>
          {previewDispatches.length === 0 ? (
            <p className="mt-1 text-xs text-slate-600">
              No offers are due right now. Add a customer birthday/anniversary matching today or adjust festival lead days.
            </p>
          ) : (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {previewDispatches.slice(0, 6).map((d) => (
                <div key={d.id} className="rounded-xl border border-brand-200/80 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-900">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800 dark:text-white">{d.customerName}</span>
                    <Badge color="brand">{d.couponCode}</Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">{d.message}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* 3 Journey Configuration Cards */}
      <div className="grid gap-4 lg:grid-cols-3">
        {JOURNEY_META.map(({ type, title, subtitle, icon: Icon, accent }) => {
          const j = journeys[type];
          return (
            <Card key={type} className="p-4 flex flex-col justify-between space-y-3">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className={cx("rounded-xl p-2", accent)}>
                      <Icon className="size-4" />
                    </span>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h3>
                      <p className="text-[11px] text-slate-500">{subtitle}</p>
                    </div>
                  </div>
                  <Toggle checked={j.enabled} onChange={(enabled) => updateJourney(type, { enabled })} />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <Field label="Discount (%)">
                    <Input
                      inputMode="numeric"
                      value={String(j.discountPct)}
                      onChange={(e) =>
                        updateJourney(type, { discountPct: Math.min(80, Number(e.target.value.replace(/\D/g, "")) || 0) })
                      }
                    />
                  </Field>
                  <Field label="Send Days Before">
                    <Input
                      inputMode="numeric"
                      value={String(j.leadDays)}
                      onChange={(e) =>
                        updateJourney(type, { leadDays: Math.min(7, Number(e.target.value.replace(/\D/g, "")) || 0) })
                      }
                    />
                  </Field>
                  <Field label="Coupon Prefix">
                    <Input
                      value={j.couponPrefix}
                      onChange={(e) => updateJourney(type, { couponPrefix: e.target.value.toUpperCase().slice(0, 8) })}
                    />
                  </Field>
                  <Field label="Language">
                    <Select
                      value={j.language}
                      onChange={(e) => {
                        const lang = e.target.value as OccasionLanguage;
                        updateJourney(type, {
                          language: lang,
                          template: data.defaultTemplates[type][lang],
                        });
                      }}
                    >
                      <option value="HINGLISH">Hinglish</option>
                      <option value="ENGLISH">English</option>
                      <option value="HINDI">Hindi</option>
                    </Select>
                  </Field>
                </div>

                <Field label="WhatsApp Offer Template">
                  <textarea
                    rows={3}
                    value={j.template}
                    onChange={(e) => updateJourney(type, { template: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-brand-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </Field>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Indian Festival Selector + Save Settings Bar */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Enabled Indian Festivals</h3>
            <p className="text-xs text-slate-500">Select which festivals trigger automatic WhatsApp offers.</p>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              className="size-4 accent-brand-600"
              checked={respectQuietHours}
              onChange={(e) => setRespectQuietHours(e.target.checked)}
            />
            Respect IST Quiet Hours (9 PM–9 AM)
          </label>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {data.festivals.map((fest) => {
            const active = enabledFestivals.includes(fest.key);
            return (
              <button
                key={fest.key}
                type="button"
                onClick={() => toggleFestival(fest.key)}
                className={cx(
                  "rounded-full border px-3 py-1 text-xs font-medium transition",
                  active
                    ? "border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300"
                    : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800",
                )}
              >
                {fest.emoji} {fest.name} ({String(fest.day).padStart(2, "0")}/{String(fest.month).padStart(2, "0")})
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex justify-end">
          <Button size="sm" onClick={() => saveConfigMut.mutate()} loading={saveConfigMut.isPending}>
            <Save className="size-3.5" /> Save Occasion Settings
          </Button>
        </div>
      </Card>

      {/* Two-Column Bottom: Upcoming Calendar + Customer Special Dates */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Upcoming 30-Day Calendar */}
        <Card className="p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Gift className="size-4 text-brand-500" /> Upcoming 30-Day Occasions
          </h3>
          {data.upcoming.length === 0 ? (
            <p className="mt-4 text-center text-xs text-slate-500">
              No upcoming occasions in the next 30 days. Add customer birthdays or enable festivals above.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {data.upcoming.slice(0, 12).map((u) => (
                <li key={u.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <Badge color={u.type === "BIRTHDAY" ? "brand" : u.type === "ANNIVERSARY" ? "blue" : "amber"}>
                        {u.type}
                      </Badge>
                      <span className="font-semibold text-slate-800 dark:text-white">{u.occasionName}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {u.isoDate} · {u.eligibleRecipients} recipient(s) · {u.discountPct}% OFF
                    </p>
                  </div>
                  <Badge color={u.isDueForDispatch ? "green" : "slate"}>
                    {u.daysAway === 0 ? "Today" : `In ${u.daysAway}d`}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Customer Special Dates Manager */}
        <Card className="p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <Users className="size-4 text-brand-500" /> Customer Birthdays & Anniversaries
          </h3>
          {data.customers.length === 0 ? (
            <p className="mt-4 text-center text-xs text-slate-500">
              Add customers in your CRM/Khata first to assign birthdays and anniversaries.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              <Field label="Select Customer">
                <Select value={selectedCustomerId} onChange={(e) => handleSelectCustomer(e.target.value)}>
                  {data.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.phone ? `(${c.phone})` : "(No phone)"} {c.birthday ? "🎂" : ""} {c.anniversary ? "💐" : ""}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Birthday (YYYY-MM-DD or MM-DD)">
                  <Input
                    value={birthdayInput}
                    onChange={(e) => setBirthdayInput(e.target.value)}
                    placeholder="e.g. 1995-12-25"
                  />
                </Field>
                <Field label="Anniversary (YYYY-MM-DD or MM-DD)">
                  <Input
                    value={anniversaryInput}
                    onChange={(e) => setAnniversaryInput(e.target.value)}
                    placeholder="e.g. 2020-02-14"
                  />
                </Field>
              </div>
              <Button
                size="sm"
                onClick={() => saveDateMut.mutate()}
                loading={saveDateMut.isPending}
                disabled={!selectedCustomerId}
              >
                <CheckCircle2 className="size-3.5" /> Save Customer Dates
              </Button>
            </div>
          )}

          {data.recentLogs.length > 0 && (
            <div className="mt-5 border-t border-slate-100 pt-3 dark:border-slate-800">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">Recent Dispatches</p>
              <ul className="mt-2 max-h-40 space-y-1.5 overflow-y-auto text-[11px]">
                {data.recentLogs.slice(0, 8).map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-400">
                    <span className="truncate">
                      <strong className="text-slate-800 dark:text-slate-200">{l.customerName}</strong> · {l.occasionName} ({l.couponCode})
                    </span>
                    <span className="shrink-0 text-slate-400">{timeAgo(l.sentAt)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
