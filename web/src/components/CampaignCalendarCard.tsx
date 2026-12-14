import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, CheckSquare, Download, Plus, Sparkles, Square, Trash2 } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Field, Input, Select, cx, errorText, useToast } from "./ui";
import { api, del, post } from "../lib/api";
import { tr } from "../lib/i18n";

type CalendarCadence = "LIGHT" | "STANDARD" | "GROWTH";
type CalendarChannel = "INSTAGRAM_FACEBOOK" | "GBP_UPDATE" | "WHATSAPP_BROADCAST";

interface LocalCampaignEvent {
  id: string;
  date: string;
  name: string;
  idea: string;
  theme: "festive" | "royal" | "fresh" | "night";
}

interface PlannedCampaignItem {
  id: string;
  date: string;
  dayOfWeek: string;
  pillar: string;
  title: string;
  occasion: string;
  recommendedChannel: CalendarChannel;
  posterTheme: "festive" | "royal" | "fresh" | "night";
  headline: string;
  captionBrief: string;
  cta: string;
  hashtags: string[];
  isFestival: boolean;
  isCustomEvent: boolean;
}

interface PlanResponse {
  plan: {
    startDate: string;
    endDate: string;
    days: number;
    cadence: CalendarCadence;
    items: PlannedCampaignItem[];
    summary: {
      totalItems: number;
      festivalCount: number;
      customEventCount: number;
      coverageScore: number;
    };
  };
  csv: string;
  markdown: string;
}

const CHANNEL_LABEL: Record<CalendarChannel, string> = {
  INSTAGRAM_FACEBOOK: "IG / FB",
  GBP_UPDATE: "GBP",
  WHATSAPP_BROADCAST: "WhatsApp",
};

const PILLAR_COLOR: Record<string, "brand" | "amber" | "green" | "blue" | "gray"> = {
  FESTIVAL: "amber",
  LOCAL_EVENT: "brand",
  OFFER: "green",
  PRODUCT_SPOTLIGHT: "blue",
  LOCAL_TRUST: "green",
  EDUCATIONAL_TIP: "gray",
};

export function CampaignCalendarCard() {
  const toast = useToast();
  const qc = useQueryClient();
  const { data: eventsData } = useQuery({
    queryKey: ["ai-campaign-calendar-events"],
    queryFn: () => api<{ customEvents: LocalCampaignEvent[] }>("/ai/campaign-calendar/events"),
    staleTime: 60_000,
  });

  const [open, setOpen] = useState(false);
  const [days, setDays] = useState(30);
  const [cadence, setCadence] = useState<CalendarCadence>("STANDARD");
  const [eventDate, setEventDate] = useState("");
  const [eventName, setEventName] = useState("");
  const [eventIdea, setEventIdea] = useState("");
  const [result, setResult] = useState<PlanResponse | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const addEvent = useMutation({
    mutationFn: () => post<{ customEvents: LocalCampaignEvent[] }>("/ai/campaign-calendar/events", { date: eventDate, name: eventName, idea: eventIdea || undefined }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ai-campaign-calendar-events"] });
      setEventDate("");
      setEventName("");
      setEventIdea("");
      toast(tr("Local event added to campaign calendar"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const removeEvent = useMutation({
    mutationFn: (id: string) => del(`/ai/campaign-calendar/events/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ai-campaign-calendar-events"] });
      toast(tr("Local event removed"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const generatePlan = useMutation({
    mutationFn: () => post<PlanResponse>("/ai/campaign-calendar/plan", { days, cadence }),
    onSuccess: (res) => {
      setResult(res);
      setSelectedIds(res.plan.items.slice(0, 10).map((i) => i.id));
      toast(tr("Planned {n} campaign slots across {d} days", { n: res.plan.items.length, d: res.plan.days }));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const queueBatch = useMutation({
    mutationFn: () => {
      const chosen = (result?.plan.items ?? []).filter((i) => selectedIds.includes(i.id)).slice(0, 15);
      return post<{ totalQueued: number; counts: { socialPosts: number; googlePosts: number; whatsappCampaigns: number } }>(
        "/ai/campaign-calendar/queue-batch",
        { items: chosen },
      );
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["ai-posts"] });
      toast(
        tr("Queued {n} drafts ({s} Social, {g} GBP, {w} WhatsApp)", {
          n: res.totalQueued,
          s: res.counts.socialPosts,
          g: res.counts.googlePosts,
          w: res.counts.whatsappCampaigns,
        }),
      );
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleId = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(0, 15)));
  };

  const customEvents = eventsData?.customEvents ?? [];

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <CalendarDays className="size-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold text-ink-900">{tr("Festival & 30-Day Campaign Calendar")}</h2>
              <Badge color="green">{tr("Auto-Planner · Batch Queue")}</Badge>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {tr("Merge Indian festivals, your custom local events, and catalog products into a ready-to-queue 30-day content schedule.")}
            </p>
          </div>
        </div>
        <Button type="button" size="sm" variant={open ? "secondary" : "primary"} onClick={() => setOpen((v) => !v)}>
          <CalendarDays className="size-3.5" /> {open ? tr("Hide Planner") : tr("Open 30-Day Planner")}
        </Button>
      </div>

      {open && (
        <div className="mt-5 space-y-5 border-t border-slate-100 pt-5">
          {/* Controls */}
          <div className="grid gap-3 md:grid-cols-4">
            <Field label={tr("Planning window")}>
              <Select value={String(days)} onChange={(e) => setDays(Number(e.target.value))}>
                <option value="14">{tr("Next 14 days")}</option>
                <option value="30">{tr("Next 30 days")}</option>
                <option value="45">{tr("Next 45 days")}</option>
                <option value="60">{tr("Next 60 days")}</option>
              </Select>
            </Field>
            <Field label={tr("Posting cadence")}>
              <Select value={cadence} onChange={(e) => setCadence(e.target.value as CalendarCadence)}>
                <option value="LIGHT">{tr("Light (2 posts/week)")}</option>
                <option value="STANDARD">{tr("Standard (3 posts/week)")}</option>
                <option value="GROWTH">{tr("Growth (5 posts/week)")}</option>
              </Select>
            </Field>
            <div className="flex items-end md:col-span-2">
              <Button type="button" className="w-full" onClick={() => generatePlan.mutate()} loading={generatePlan.isPending}>
                <Sparkles className="size-4" /> {tr("Auto-Plan {d}-Day Content Pack", { d: days })}
              </Button>
            </div>
          </div>

          {/* Custom Local Events */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <p className="mb-2 text-xs font-semibold text-slate-700">
              {tr("Custom local events (anniversaries, city fairs, seasonal launches)")}
            </p>
            <div className="grid gap-2 sm:grid-cols-4">
              <Input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} aria-label={tr("Event date")} />
              <Input value={eventName} onChange={(e) => setEventName(e.target.value)} placeholder={tr("Event title (e.g. Store Anniversary)")} />
              <Input value={eventIdea} onChange={(e) => setEventIdea(e.target.value)} placeholder={tr("Offer or angle (optional)")} />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={!eventDate || eventName.trim().length < 2}
                loading={addEvent.isPending}
                onClick={() => addEvent.mutate()}
              >
                <Plus className="size-3.5" /> {tr("Add Event")}
              </Button>
            </div>
            {customEvents.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {customEvents.map((ev) => (
                  <span key={ev.id} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700">
                    <span className="font-mono text-[11px] text-slate-500">{ev.date}</span>
                    <span className="font-medium">{ev.name}</span>
                    <button
                      type="button"
                      onClick={() => removeEvent.mutate(ev.id)}
                      className="text-slate-400 hover:text-red-600"
                      title={tr("Remove event")}
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Generated Schedule */}
          {result && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge color="green">{tr("Coverage {s}/100", { s: result.plan.summary.coverageScore })}</Badge>
                  <span className="text-slate-600">
                    {tr("{n} items · {f} festival slots · {c} custom events", {
                      n: result.plan.summary.totalItems,
                      f: result.plan.summary.festivalCount,
                      c: result.plan.summary.customEventCount,
                    })}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => downloadFile(result.csv, `depioro-campaign-calendar-${days}d.csv`, "text/csv;charset=utf-8")}
                  >
                    <Download className="size-3.5" /> CSV
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => downloadFile(result.markdown, `depioro-campaign-calendar-${days}d.md`, "text/markdown;charset=utf-8")}
                  >
                    <Download className="size-3.5" /> Markdown
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={selectedIds.length === 0}
                    loading={queueBatch.isPending}
                    onClick={() => queueBatch.mutate()}
                  >
                    <Sparkles className="size-3.5" /> {tr("Queue {n} Selected Drafts", { n: selectedIds.length })}
                  </Button>
                </div>
              </div>

              <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
                {result.plan.items.map((item) => {
                  const checked = selectedIds.includes(item.id);
                  return (
                    <div
                      key={item.id}
                      onClick={() => toggleId(item.id)}
                      className={cx(
                        "flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition",
                        checked ? "border-brand-500 bg-brand-50/40" : "border-slate-200 bg-white hover:border-slate-300",
                      )}
                    >
                      <div className="mt-0.5 text-brand-600">
                        {checked ? <CheckSquare className="size-4" /> : <Square className="size-4 text-slate-400" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-xs font-semibold text-slate-700">
                            {item.date} ({item.dayOfWeek})
                          </span>
                          <Badge color={PILLAR_COLOR[item.pillar] ?? "gray"}>{item.pillar.replace(/_/g, " ")}</Badge>
                          <Badge color="gray">{CHANNEL_LABEL[item.recommendedChannel]}</Badge>
                        </div>
                        <p className="mt-1 text-sm font-semibold text-ink-900">{item.title}</p>
                        <p className="mt-0.5 text-xs text-slate-600">{item.captionBrief}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
