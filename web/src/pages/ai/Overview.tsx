import { FacebookIcon, InstagramIcon } from "../../components/BrandIcons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Crosshair,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Info,
  MapPin,
  MessageCircle,
  MessageSquareReply,
  Navigation,
  Phone,
  Play,
  Printer,
  Send,
  Share2,
  Sparkles,
  Star,
  Users,
  Wand2,
  Zap,
} from "lucide-react";
import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ActivationChecklist } from "../../components/ActivationChecklist";
import { NextPostCard, SocialCalendar } from "../../components/AgentPosts";
import { ColumnChart } from "../../components/ColumnChart";
import { GrowthActionsBar, GrowthActionsModal, useGrowth } from "../../components/GrowthActions";
import { ScoreGauge, zoneOf } from "../../components/ScoreGauge";
import { Badge, Button, Card, Modal, Spinner, Toggle, cx, errorText, useToast } from "../../components/ui";
import { api, post, put } from "../../lib/api";
import { useBusiness } from "../../lib/auth";
import { BUSINESS_TOOLS } from "../../lib/features";
import { dateLocale, tr } from "../../lib/i18n";
import type { AiOverview, CompetitorRowT, CompetitorSnapshotT, GoogleInsightsT, PerformanceT } from "../../lib/types";

export function OverviewTab() {
  const [, setParams] = useSearchParams();
  const go = (tab: string) => setParams({ tab });
  const { data, isLoading } = useQuery({ queryKey: ["ai-overview"], queryFn: () => api<AiOverview>("/ai/overview") });

  if (isLoading || !data) return <Spinner />;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-[#10172D]">{tr("What would you like to do today?")}</h2>
          <p className="text-xs text-slate-500">{tr("Create a festival post, message your customers on WhatsApp, or reply to Google reviews.")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => go("posts")}>
            <Sparkles className="size-4" /> {tr("Create AI Post")}
          </Button>
          <Link to="/marketing">
            <Button variant="secondary" size="sm">
              <MessageCircle className="size-4 text-[#25D366]" /> {tr("WhatsApp Campaign")}
            </Button>
          </Link>
          <Button variant="ghost" size="sm" onClick={() => go("reviews")}>
            <MessageSquareReply className="size-4" /> {tr("Reply to Reviews")}
          </Button>
        </div>
      </div>

      <ActivationChecklist />

      <ActivateBanner onActivate={() => go("settings")} />

      {!data.placesEnabled && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          {tr("Google live data is off, so competitor and keyword results are")} <b>{tr("sample data")}</b>{tr(". Add")} <code>GOOGLE_PLACES_API_KEY</code> {tr("on the server for real results.")}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <ScoreCarousel data={data} go={go} />
        <Performance />
      </div>

      <NextPostCard />

      <div className="grid gap-4 lg:grid-cols-2">
        <SocialCalendar onOpenPending={() => go("posts")} />
        <div className="space-y-4">
          <HowItWorksCard />
          <CompetitorsCard onAnalyse={() => go("competitors")} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <SocialConnect onConnect={() => go("settings")} />
        <WebsiteCard />
      </div>

      <DailyReportCard enabled={data.dailyReport.enabled} hour={data.dailyReport.hour} />

      <GrowthActionsBar />
    </div>
  );
}

// ---------------------------------------------------------------- activate banner

/** Dark banner until Google + Facebook + Instagram are connected (the AI can't post or reply without them). */
function ActivateBanner({ onActivate }: { onActivate: () => void }) {
  const b = useBusiness();
  const steps = [
    { label: "Google", done: Boolean(b.gbpConnected) },
    { label: "Facebook", done: Boolean(b.metaConnected && b.metaPageId) },
    { label: "Instagram", done: Boolean(b.metaConnected && b.metaIgUserId) },
  ];
  const done = steps.filter((x) => x.done).length;
  if (done === steps.length) return null;
  return (
    <div className="bg-night-gradient relative overflow-hidden rounded-3xl p-5 text-white shadow-lg">
      <div className="bg-brand-gradient pointer-events-none absolute -right-10 -top-10 size-40 rounded-full opacity-20 blur-2xl" />
      <div className="relative flex flex-col gap-3 xl:flex-row xl:items-center xl:gap-4">
        <div className="flex min-w-0 flex-1 gap-3">
          <span className="bg-brand-gradient flex size-11 shrink-0 items-center justify-center rounded-2xl text-ink-900">
            <Sparkles className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-lg font-extrabold leading-tight">
              {tr("Activate")} <span className="text-brand-gradient">{tr("AI marketing")}</span>
            </p>
            <p className="mt-0.5 text-sm text-white/70">{tr("Connect once. Depioro AI then posts, replies to reviews and grows your business every day.")}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {steps.map((x) => (
            <span key={x.label} className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", x.done ? "bg-emerald-400/15 text-emerald-300" : "bg-white/10 text-white/80")}>
              {x.done ? <Check className="size-3.5" aria-label={tr("connected")} /> : <span className="size-1.5 rounded-full bg-white/50" aria-label={tr("not connected")} />} {x.label}
            </span>
          ))}
        </div>
        <button onClick={onActivate} className="bg-brand-gradient flex shrink-0 items-center justify-center gap-1.5 rounded-full px-5 py-2.5 text-sm font-bold text-ink-900">
          {tr("Activate now (")}{done}/{steps.length}) <ArrowRight className="size-4" />
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- score carousel

/** Swipeable card: marketing score → reviews → growth this week. */
function ScoreCarousel({ data, go }: { data: AiOverview; go: (tab: string) => void }) {
  const row = useRef<HTMLDivElement>(null);
  const [slide, setSlide] = useState(0);
  const slides = [tr("Marketing score"), tr("Google reviews"), tr("Growth this week")];
  const show = (i: number) => row.current?.scrollTo({ left: i * row.current.clientWidth, behavior: "smooth" });
  return (
    <Card className="flex flex-col overflow-hidden">
      <div
        ref={row}
        onScroll={(e) => setSlide(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
        className="scrollbar-none flex flex-1 snap-x snap-mandatory overflow-x-auto"
        aria-roledescription="carousel"
      >
        <ScoreSlide data={data} go={go} />
        <ReviewsSlide data={data} go={go} />
        <GrowthSlide />
      </div>
      <div className="flex items-center justify-center gap-1.5 pb-4">
        {slides.map((label, i) => (
          <button key={label} onClick={() => show(i)} aria-label={tr("Show {label}", { label })} aria-current={slide === i} className={cx("h-2 rounded-full transition-all", slide === i ? "w-6 bg-ink-900" : "w-2 bg-slate-300 hover:bg-slate-400")} />
        ))}
      </div>
    </Card>
  );
}

const slideCls = "flex w-full shrink-0 snap-center flex-col items-center px-4 pb-3 pt-6 min-[360px]:px-6 text-center";

function ScoreSlide({ data, go }: { data: AiOverview; go: (tab: string) => void }) {
  const b = useBusiness();
  const [why, setWhy] = useState(false);
  const g = data.google;
  const zone = zoneOf(g?.score ?? 0);
  return (
    <section className={slideCls} aria-label={tr("Marketing score")}>
      <h2 className="text-lg font-bold text-slate-700">{tr("Marketing score")}</h2>
      <div className="mt-2 w-full">
        <ScoreGauge score={g?.score ?? 0} size={260} empty={!g} />
      </div>
      {g ? (
        <button onClick={() => setWhy(!why)} className="-mt-1 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-sm font-bold" style={{ background: zone.soft, color: zone.ink }} aria-expanded={why}>
          {zone.label} <Info className="size-3.5" />
        </button>
      ) : (
        <p className="-mt-1 text-sm text-slate-500">{tr("Not checked yet")}</p>
      )}
      {g?.change != null && g.change !== 0 && (
        <p className={cx("mt-1.5 text-xs font-semibold", g.change > 0 ? "text-emerald-700" : "text-red-600")}>
          {g.change > 0 ? "▲" : "▼"} {Math.abs(g.change)} {tr("points since last check")}
        </p>
      )}
      {why && <p className="mt-2 max-w-xs text-xs text-slate-500">{tr("Based on your Google profile: photos, reviews and replies, posts, timings, website and details. 75+ is Good.")}</p>}
      {!b.gbpConnected && (
        <button onClick={() => go("settings")} className="mt-3 flex w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl bg-red-50 px-3.5 py-2.5 text-left text-sm">
          <span className="flex flex-1 items-center gap-2 whitespace-nowrap font-semibold text-red-700">
            <AlertCircle className="size-4 shrink-0 text-red-600" /> {tr("Google not connected")}
          </span>
          <span className="ml-auto flex items-center whitespace-nowrap font-bold text-ink-900">
            {tr("How to fix")} <ChevronRight className="size-4" />
          </span>
        </button>
      )}
      <button
        onClick={() => go("google")}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-full border-2 border-brand-500 px-4 py-2.5 text-sm font-bold text-brand-700 hover:bg-brand-50"
      >
        {g ? tr("Improve marketing score") : tr("Check my score")} <ArrowRight className="size-4" />
      </button>
    </section>
  );
}

function ReviewsSlide({ data, go }: { data: AiOverview; go: (tab: string) => void }) {
  const r = data.reviews;
  const replied = r.total - r.pending;
  const rate = r.total ? Math.round((replied / r.total) * 100) : 0;
  return (
    <section className={slideCls} aria-label={tr("Google reviews")}>
      <h2 className="text-lg font-bold text-slate-700">{tr("Google reviews")}</h2>
      <p className="mt-5 flex items-center gap-2 text-5xl font-extrabold">
        {r.avgRating != null ? r.avgRating.toFixed(1) : "–"} <Star className="size-9 fill-amber-400 text-amber-400" />
      </p>
      <p className="mt-1 text-sm text-slate-500">
        {tr(r.total === 1 ? "Average rating · {n} review" : "Average rating · {n} reviews", { n: r.total })}
      </p>
      <div className="mt-5 w-full text-left">
        <div className="mb-1 flex justify-between text-xs font-semibold text-slate-600">
          <span>{tr("Replied")}</span>
          <span>
            {replied}/{r.total} ({rate}%)
          </span>
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={rate} aria-valuemax={100} aria-label={tr("Reviews replied")}>
          <div className="bg-brand-gradient h-full rounded-full" style={{ width: `${rate}%` }} />
        </div>
      </div>
      <button
        onClick={() => go("reviews")}
        className="mt-auto flex w-full items-center justify-center gap-2 rounded-full border-2 border-brand-500 px-4 py-2.5 text-sm font-bold text-brand-700 hover:bg-brand-50"
      >
        <MessageSquareReply className="size-4" /> {r.pending ? tr(r.pending > 1 ? "Reply to {n} reviews" : "Reply to {n} review", { n: r.pending }) : tr("See all reviews")}
      </button>
    </section>
  );
}

function GrowthSlide() {
  const { data } = useGrowth();
  const [open, setOpen] = useState(false);
  const total = data?.actions.length ?? 0;
  const done = data?.done ?? 0;
  const todo = data?.actions.filter((a) => !a.done).slice(0, 3) ?? [];
  return (
    <section className={slideCls} aria-label={tr("Growth this week")}>
      <h2 className="text-lg font-bold text-slate-700">{tr("Growth this week")}</h2>
      <p className="mt-5 text-5xl font-extrabold">
        {done}
        <span className="text-2xl text-slate-400">/{total}</span>
      </p>
      <p className="mt-1 text-sm text-slate-500">{tr("actions done · resets every Monday")}</p>
      <ul className="mt-4 w-full space-y-1.5 text-left">
        {todo.map((a) => (
          <li key={a.key} className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm">
            <Zap className="size-4 shrink-0 text-brand-600" />
            <span className="min-w-0 flex-1 truncate font-medium">{tr(a.title)}</span>
            <span className="shrink-0 text-xs font-semibold text-slate-500">
              {a.progress}/{a.target}
            </span>
          </li>
        ))}
        {data && todo.length === 0 && <li className="text-center text-sm font-semibold text-emerald-700">{tr("All done this week 🎉")}</li>}
      </ul>
      <button
        onClick={() => setOpen(true)}
        className="mt-auto flex w-full items-center justify-center gap-2 rounded-full border-2 border-brand-500 px-4 py-2.5 text-sm font-bold text-brand-700 hover:bg-brand-50"
      >
        {tr("See all growth actions")} <ArrowRight className="size-4" />
      </button>
      <GrowthActionsModal open={open} onClose={() => setOpen(false)} />
    </section>
  );
}

interface Metric {
  key: string;
  label: string;
  icon: React.ElementType;
  total: number;
  delta?: number | null;
  series: { date: string; value: number }[];
}

const RANGES = [7, 30, 90] as const;

function Performance() {
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const { data: store } = useQuery({ queryKey: ["ai-performance", days], queryFn: () => api<PerformanceT>(`/ai/performance?days=${days}`) });
  const { data: google } = useQuery({ queryKey: ["ai-google-insights", days], queryFn: () => api<GoogleInsightsT>(`/ai/google-insights?days=${days}`) });
  const metrics: Metric[] = [];
  if (google?.connected && google.series && google.totals) {
    const g = google.series;
    metrics.push(
      { key: "gviews", label: tr("Google views"), icon: Eye, total: google.totals.views, delta: google.deltas?.views, series: g.map((d) => ({ date: d.date, value: d.views })) },
      { key: "gcalls", label: tr("Calls"), icon: Phone, total: google.totals.calls, delta: google.deltas?.calls, series: g.map((d) => ({ date: d.date, value: d.calls })) },
      { key: "gdir", label: tr("Directions"), icon: Navigation, total: google.totals.directions, delta: google.deltas?.directions, series: g.map((d) => ({ date: d.date, value: d.directions })) },
      { key: "gweb", label: tr("Website clicks"), icon: ExternalLink, total: google.totals.website, delta: google.deltas?.website, series: g.map((d) => ({ date: d.date, value: d.website })) },
    );
  }
  if (store) {
    metrics.push(
      { key: "views", label: tr("Store views"), icon: Globe, total: store.totals.views, series: store.series.map((d) => ({ date: d.date, value: d.views })) },
      { key: "leads", label: tr("Leads (orders)"), icon: Users, total: store.totals.leads, series: store.series.map((d) => ({ date: d.date, value: d.leads })) },
    );
    // bills are a business-tools number; the marketing app shows website views and leads only
    if (BUSINESS_TOOLS) metrics.push({ key: "bills", label: tr("Bills"), icon: FileText, total: store.totals.bills, series: store.series.map((d) => ({ date: d.date, value: d.bills })) });
  }
  const [picked, setPicked] = useState<string | null>(null);
  const current = metrics.find((m) => m.key === picked) ?? metrics[0];
  const exportCsv = () => {
    if (!current) return;
    const rows = [["Date", current.label], ...current.series.map((d) => [d.date, String(d.value)])];
    const csv = rows.map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `depioro-${current.key}-${days}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <Card className="p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <BarChart3 className="size-5 text-brand-600" /> {tr("Performance")}
          </h2>
          {google?.connected && google.actionRatePct != null && (
            <Badge color="green">{google.actionRatePct}% Action Rate</Badge>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 print:hidden">
          <div className="flex rounded-full bg-slate-100 p-0.5 text-xs font-semibold" role="group" aria-label={tr("Date range")}>
            {RANGES.map((d) => (
              <button key={d} onClick={() => setDays(d)} aria-pressed={days === d} className={cx("rounded-full px-3 py-1 transition", days === d ? "bg-white text-ink-900 shadow-sm" : "text-slate-500 hover:text-slate-700")}>
                {d} {tr("days")}
              </button>
            ))}
          </div>
          {current && (
            <button onClick={exportCsv} className="rounded-full border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-800" title={tr("Export CSV")} aria-label={tr("Export CSV")}>
              <Download className="size-3.5" />
            </button>
          )}
          <button onClick={() => window.print()} className="rounded-full border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-800" title={tr("Print report")} aria-label={tr("Print report")}>
            <Printer className="size-3.5" />
          </button>
        </div>
      </div>
      <div className={cx("mb-4 grid gap-2", metrics.length % 3 === 0 ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-3")}>
        {metrics.map((m) => (
          <button
            key={m.key}
            onClick={() => setPicked(m.key)}
            className={cx("rounded-2xl border p-3 text-left transition", current?.key === m.key ? "border-brand-500 bg-brand-50" : "border-slate-200 hover:bg-slate-50")}
          >
            <span className="flex items-center gap-1.5 text-xs text-slate-500">
              <m.icon className="size-3.5" /> {m.label}
            </span>
            <div className="mt-1 flex items-baseline justify-between gap-1">
              <span className="text-xl font-extrabold">{m.total}</span>
              {m.delta != null && (
                <span className={cx("rounded-full px-1.5 py-0.5 text-[10px] font-bold", m.delta >= 0 ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700")}>
                  {m.delta >= 0 ? `+${m.delta}%` : `${m.delta}%`}
                </span>
              )}
            </div>
          </button>
        ))}
      </div>
      {current && (
        <ColumnChart
          ariaLabel={tr("{label} per day, last {days} days", { label: current.label, days })}
          data={current.series.map((d) => ({ label: new Date(`${d.date}T00:00:00`).toLocaleDateString(dateLocale, { day: "numeric", month: "short" }), value: d.value }))}
          emptyText={tr("No activity in this period")}
        />
      )}
      {google?.connected && google.highlights && google.highlights.length > 0 && (
        <ul className="mt-3 space-y-1 rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
          {google.highlights.map((h, i) => (
            <li key={i} className="flex items-start gap-1.5">
              <Sparkles className="mt-0.5 size-3 shrink-0 text-brand-600" />
              <span>{h}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-[11px] text-slate-400">
        {google?.connected
          ? tr("Google numbers are from your Business Profile ({from} to {to}; Google updates them with a few days' delay). Store views and leads come from your Depioro store.", { from: google.from ?? "", to: google.to ?? "" })
          : tr("Views and leads come from your Depioro online store. Connect Google Business Profile in Settings to also see Google views, calls and directions.")}
      </p>
    </Card>
  );
}

function CompetitorsCard({ onAnalyse }: { onAnalyse: () => void }) {
  const { data } = useQuery({ queryKey: ["ai-competitors"], queryFn: () => api<{ snapshot: CompetitorSnapshotT | null }>("/ai/competitors") });
  const s = data?.snapshot;
  const near = s?.rows.filter((r) => r.distanceKm == null || r.distanceKm <= 5) ?? [];
  const far = s?.rows.filter((r) => r.distanceKm != null && r.distanceKm > 5) ?? [];
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-bold">{tr("Competitor analysis")}</h2>
        {s?.sample && <Badge color="amber">{tr("sample")}</Badge>}
      </div>
      {!s ? (
        <div className="py-6 text-center">
          <p className="text-sm text-slate-500">{tr("See which nearby businesses customers find on Google.")}</p>
          <Button className="mt-3" onClick={onAnalyse}>
            {tr("Analyse competitors")}
          </Button>
        </div>
      ) : (
        <>
          <CompetitorList title={tr("Local competitors · within 5 km")} icon={<Crosshair className="size-4" />} rows={near} />
          {far.length > 0 && <CompetitorList title={tr("Surrounding area · beyond 5 km")} icon={<MapPin className="size-4" />} rows={far} />}
          <button onClick={onAnalyse} className="mt-3 text-sm font-semibold text-brand-700">
            {tr("Full comparison & AI tips →")}
          </button>
        </>
      )}
    </Card>
  );
}

function CompetitorList({ title, icon, rows }: { title: string; icon: React.ReactNode; rows: CompetitorRowT[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="mb-3">
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
        {icon} {title}
      </p>
      <div className="overflow-hidden rounded-2xl border border-slate-200">
        <div className="flex justify-between bg-slate-50 px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-600">
          <span>{tr("Business")}</span>
          <span>{tr("Rating")}</span>
        </div>
        {rows.length === 0 && <p className="px-4 py-3 text-sm text-slate-500">{tr("None found")}</p>}
        {rows.map((r) => (
          <div key={r.placeId} className="border-t border-slate-100">
            <button onClick={() => setOpen(open === r.placeId ? null : r.placeId)} className="flex w-full items-center gap-2 px-4 py-2.5 text-left hover:bg-slate-50">
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{r.name}</span>
              <ChevronDown className={cx("size-4 text-slate-400 transition", open === r.placeId && "rotate-180")} />
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-sm font-bold text-amber-700">★ {r.rating ?? "-"}</span>
            </button>
            {open === r.placeId && (
              <div className="flex flex-wrap gap-x-4 gap-y-1 bg-slate-50/60 px-4 pb-3 text-xs text-slate-600">
                <span>{r.reviewCount} {tr("reviews")}</span>
                <span>{r.photoCount} {tr("photos")}</span>
                {r.distanceKm != null && <span>{r.distanceKm} {tr("km away")}</span>}
                {r.mapsUrl && (
                  <a href={r.mapsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-semibold text-brand-700">
                    Google Maps <ExternalLink className="size-3" />
                  </a>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function SocialConnect({ onConnect }: { onConnect: () => void }) {
  const b = useBusiness();
  const rows = [
    { name: "Facebook", icon: <FacebookIcon className="size-6 text-white" />, bg: "bg-[#1877F2]", connected: Boolean(b.metaConnected && b.metaPageId) },
    { name: "Instagram", icon: <InstagramIcon className="size-6 text-[#E1306C]" />, bg: "bg-pink-50", connected: Boolean(b.metaConnected && b.metaIgUserId) },
  ];
  return (
    <Card className="p-5">
      <h2 className="text-lg font-bold">{tr("Stay active on social media")}</h2>
      <p className="mb-4 text-sm text-slate-500">{tr("Connect your pages to let the AI agent post for you")}</p>
      <div className="space-y-2">
        {rows.map((r) => (
          <button key={r.name} onClick={onConnect} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-slate-200 bg-slate-50/50 p-3 text-left hover:bg-slate-50">
            <span className={cx("flex size-11 shrink-0 items-center justify-center rounded-full", r.bg)}>{r.icon}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{r.name}</span>
              <span className={cx("block text-xs", r.connected ? "text-emerald-700" : "text-slate-500")}>{r.connected ? tr("Connected") : tr("Not connected")}</span>
            </span>
            <span className="ml-auto whitespace-nowrap text-sm font-bold text-brand-700">{r.connected ? tr("Manage") : tr("Connect")} ›</span>
          </button>
        ))}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- how it works

const HOW = [
  { icon: MapPin, title: tr("Checks your Google profile"), text: tr("Gives a marketing score and tells you exactly what to fix: photos, timings, website, replies.") },
  { icon: Wand2, title: tr("Plans a post for every day"), text: tr("Festival, offer and tip posters in your language. You just Accept or Reject.") },
  { icon: MessageSquareReply, title: tr("Replies to reviews"), text: tr("Polite AI replies for every Google review, so customers see you care.") },
  { icon: Crosshair, title: tr("Watches your competitors"), text: tr("Who ranks above you on Google Maps, and how to beat them.") },
  { icon: MessageCircle, title: tr("Reports on WhatsApp"), text: tr("A short morning report: reviews, posts, website visits and upcoming festivals.") },
];

function HowItWorksCard() {
  const [open, setOpen] = useState(false);
  return (
    <Card className="overflow-hidden">
      <button onClick={() => setOpen(true)} className="flex w-full flex-col gap-3 p-4 text-left hover:bg-slate-50/60 min-[360px]:flex-row min-[360px]:items-center min-[360px]:gap-4">
        <span className="bg-night-gradient relative flex h-24 w-full shrink-0 min-[360px]:h-20 min-[360px]:w-28 items-center justify-center overflow-hidden rounded-2xl">
          <span className="bg-brand-gradient absolute -right-4 -top-4 size-16 rounded-full opacity-30 blur-xl" />
          <span className="bg-brand-gradient relative flex size-10 items-center justify-center rounded-full text-ink-900 shadow-lg">
            <Play className="ml-0.5 size-5 fill-current" />
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold">{tr("How Depioro AI helps your business")}</span>
          <span className="mt-0.5 block text-xs text-slate-500">{tr("5 things it does for you every day, in 1 minute")}</span>
          <span className="mt-2 inline-flex items-center gap-1 text-sm font-bold text-brand-700">
            {tr("See how it works")} <ArrowRight className="size-4" />
          </span>
        </span>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={tr("How Depioro AI helps")}>
        <ol className="space-y-3">
          {HOW.map((h, i) => (
            <li key={h.title} className="flex gap-3">
              <span className="relative flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
                <h.icon className="size-5" />
                <span className="absolute -left-1 -top-1 flex size-5 items-center justify-center rounded-full bg-ink-900 text-[10px] font-bold text-white">{i + 1}</span>
              </span>
              <span>
                <span className="block text-sm font-bold">{h.title}</span>
                <span className="block text-sm text-slate-600">{h.text}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-4 rounded-2xl bg-slate-50 p-3 text-xs text-slate-500">{tr("Connect Google and Instagram in Settings to switch everything on. You stay in control: nothing is posted that you reject.")}</p>
      </Modal>
    </Card>
  );
}

// ---------------------------------------------------------------- website

function WebsiteCard() {
  const b = useBusiness();
  const toast = useToast();
  const link = `${location.origin}/s/${b.storeSlug}`;
  const share = () => {
    const text = `${b.name}: products, prices and WhatsApp ordering\n${link}`;
    if (navigator.share) navigator.share({ title: b.name, text, url: link }).catch(() => {});
    else window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noreferrer");
  };
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-bold">{tr("Your website")}</h2>
        <Badge color={b.storeEnabled ? "green" : "gray"}>{b.storeEnabled ? tr("● Live") : tr("Off")}</Badge>
      </div>
      {/* mini browser preview of the store */}
      <a href={link} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-2xl border border-slate-200 transition hover:shadow-md">
        <div className="flex items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-3 py-2">
          <span className="size-2 rounded-full bg-red-300" />
          <span className="size-2 rounded-full bg-amber-300" />
          <span className="size-2 rounded-full bg-emerald-300" />
          <span className="ml-2 min-w-0 flex-1 truncate rounded-full bg-white px-2.5 py-0.5 font-mono text-[11px] text-slate-500">{link.replace(/^https?:\/\//, "")}</span>
        </div>
        <div className="bg-night-gradient px-4 py-5 text-white">
          <p className="truncate text-lg font-extrabold">{b.name}</p>
          <p className="truncate text-xs text-white/70">{b.storeTagline || [b.category, b.city].filter(Boolean).join(" · ") || "Order on WhatsApp"}</p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {[0, 1, 2].map((i) => (
              <span key={i} className="h-10 rounded-lg bg-white/10" />
            ))}
          </div>
        </div>
      </a>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            navigator.clipboard.writeText(link);
            toast(tr("Website link copied"));
          }}
        >
          <Copy className="size-4" /> {tr("Copy")}
        </Button>
        <Button variant="whatsapp" size="sm" onClick={share}>
          <Share2 className="size-4" /> {tr("Share")}
        </Button>
        <a href={link} target="_blank" rel="noreferrer">
          <Button size="sm" className="w-full">
            <ExternalLink className="size-4" /> {tr("Open")}
          </Button>
        </a>
      </div>
      <p className="mt-2 text-[11px] text-slate-400">{tr("Tip: add this link as the website on your Google profile (+7 score points).")}</p>
    </Card>
  );
}

function DailyReportCard({ enabled, hour }: { enabled: boolean; hour: number }) {
  const qc = useQueryClient();
  const toast = useToast();
  const toggle = useMutation({
    mutationFn: (v: boolean) => put("/automations/DAILY_REPORT", { enabled: v }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ai-overview"] }),
    onError: (e) => toast(errorText(e), "error"),
  });
  const send = useMutation({
    mutationFn: () => post("/ai/report/send"),
    onSuccess: () => toast(tr("Daily report sent to your WhatsApp ✅")),
    onError: (e) => toast(errorText(e), "error"),
  });
  return (
    // the controls drop below the text on very narrow screens instead of squeezing it
    <Card className="flex flex-wrap items-center gap-3 p-4">
      <div className="flex min-w-0 flex-[1_1_12rem] items-center gap-3">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[#25D366]/15 text-[#128C7E]">
          <MessageCircle className="size-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{tr("Daily report on WhatsApp")}</p>
          <p className="text-xs text-slate-500">{tr("Every morning at {hour}:00: reviews, posts, website visits and festivals", { hour })}</p>
        </div>
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        <Button size="sm" variant="ghost" onClick={() => send.mutate()} loading={send.isPending} title={tr("Send today's report now")} aria-label={tr("Send today's report now")}>
          <Send className="size-3.5" />
        </Button>
        <Toggle checked={enabled} onChange={(v) => toggle.mutate(v)} />
      </div>
    </Card>
  );
}
