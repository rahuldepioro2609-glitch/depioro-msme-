import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, ChevronDown, Copy, Crosshair, ExternalLink, Eye, Facebook, FileText, Globe, Instagram, MapPin, MessageCircle, Navigation, Phone, Send, Users } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { NextPostCard, SocialCalendar } from "../../components/AgentPosts";
import { ColumnChart } from "../../components/ColumnChart";
import { GrowthActionsBar } from "../../components/GrowthActions";
import { ScoreGauge } from "../../components/ScoreGauge";
import { Badge, Button, Card, Spinner, Toggle, cx, errorText, useToast } from "../../components/ui";
import { api, post, put } from "../../lib/api";
import { useBusiness } from "../../lib/auth";
import type { AiOverview, CompetitorRowT, CompetitorSnapshotT, GoogleInsightsT, PerformanceT } from "../../lib/types";

export function OverviewTab() {
  const [, setParams] = useSearchParams();
  const go = (tab: string) => setParams({ tab });
  const { data, isLoading } = useQuery({ queryKey: ["ai-overview"], queryFn: () => api<AiOverview>("/ai/overview") });

  if (isLoading || !data) return <Spinner />;
  const g = data.google;

  return (
    <div className="space-y-4">
      {!data.placesEnabled && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          Google live data is off, so competitor and keyword results are <b>sample data</b>. Add <code>GOOGLE_PLACES_API_KEY</code> on the server for real results.
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="flex flex-col items-center p-6 text-center">
          <h2 className="text-lg font-bold text-slate-700">Marketing score</h2>
          <div className="mt-2">
            <ScoreGauge score={g?.score ?? 0} size={250} />
          </div>
          {g ? (
            <Badge color={g.label === "Good" ? "green" : g.label === "Average" ? "amber" : "red"} className="-mt-1 px-3 py-1">
              {g.label}
            </Badge>
          ) : (
            <p className="-mt-1 text-sm text-slate-500">Not checked yet</p>
          )}
          <button
            onClick={() => go("google")}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-full border-2 border-brand-500 px-4 py-2.5 text-sm font-bold text-brand-700 hover:bg-brand-50"
          >
            {g ? "Improve marketing score" : "Check my score"} <ArrowRight className="size-4" />
          </button>
        </Card>
        <Performance />
      </div>

      <NextPostCard />

      <div className="grid gap-4 lg:grid-cols-2">
        <SocialCalendar onOpenPending={() => go("posts")} />
        <CompetitorsCard onAnalyse={() => go("competitors")} />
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

interface Metric {
  key: string;
  label: string;
  icon: React.ElementType;
  total: number;
  series: { date: string; value: number }[];
}

function Performance() {
  const { data: store } = useQuery({ queryKey: ["ai-performance"], queryFn: () => api<PerformanceT>("/ai/performance?days=30") });
  const { data: google } = useQuery({ queryKey: ["ai-google-insights"], queryFn: () => api<GoogleInsightsT>("/ai/google-insights?days=30") });
  const metrics: Metric[] = [];
  if (google?.connected && google.series && google.totals) {
    const g = google.series;
    metrics.push(
      { key: "gviews", label: "Google views", icon: Eye, total: google.totals.views, series: g.map((d) => ({ date: d.date, value: d.views })) },
      { key: "gcalls", label: "Calls", icon: Phone, total: google.totals.calls, series: g.map((d) => ({ date: d.date, value: d.calls })) },
      { key: "gdir", label: "Directions", icon: Navigation, total: google.totals.directions, series: g.map((d) => ({ date: d.date, value: d.directions })) },
    );
  }
  if (store) {
    metrics.push(
      { key: "views", label: "Store views", icon: Globe, total: store.totals.views, series: store.series.map((d) => ({ date: d.date, value: d.views })) },
      { key: "leads", label: "Leads (orders)", icon: Users, total: store.totals.leads, series: store.series.map((d) => ({ date: d.date, value: d.leads })) },
      { key: "bills", label: "Bills", icon: FileText, total: store.totals.bills, series: store.series.map((d) => ({ date: d.date, value: d.bills })) },
    );
  }
  const [picked, setPicked] = useState<string | null>(null);
  const current = metrics.find((m) => m.key === picked) ?? metrics[0];
  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-bold">Performance</h2>
        <span className="text-xs font-medium text-slate-500">Last 30 days</span>
      </div>
      <div className="mb-4 grid grid-cols-3 gap-2">
        {metrics.map((m) => (
          <button
            key={m.key}
            onClick={() => setPicked(m.key)}
            className={cx("rounded-2xl border p-3 text-left transition", current?.key === m.key ? "border-brand-500 bg-brand-50" : "border-slate-200 hover:bg-slate-50")}
          >
            <span className="flex items-center gap-1.5 text-xs text-slate-500">
              <m.icon className="size-3.5" /> {m.label}
            </span>
            <span className="mt-1 block text-xl font-extrabold">{m.total}</span>
          </button>
        ))}
      </div>
      {current && (
        <ColumnChart
          ariaLabel={`${current.label} per day, last 30 days`}
          data={current.series.map((d) => ({ label: new Date(`${d.date}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" }), value: d.value }))}
          emptyText="No activity in this period"
        />
      )}
      <p className="mt-2 text-[11px] text-slate-400">
        {google?.connected
          ? `Google numbers are from your Business Profile (${google.from} to ${google.to}; Google updates them with a few days' delay). Store views and leads come from your Depioro store.`
          : "Views and leads come from your Depioro online store. Connect Google Business Profile in Settings to also see Google views, calls and directions."}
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
        <h2 className="text-lg font-bold">Competitor analysis</h2>
        {s?.sample && <Badge color="amber">sample</Badge>}
      </div>
      {!s ? (
        <div className="py-6 text-center">
          <p className="text-sm text-slate-500">See which nearby businesses customers find on Google.</p>
          <Button className="mt-3" onClick={onAnalyse}>
            Analyse competitors
          </Button>
        </div>
      ) : (
        <>
          <CompetitorList title="Local competitors · within 5 km" icon={<Crosshair className="size-4" />} rows={near} />
          {far.length > 0 && <CompetitorList title="Surrounding area · beyond 5 km" icon={<MapPin className="size-4" />} rows={far} />}
          <button onClick={onAnalyse} className="mt-3 text-sm font-semibold text-brand-700">
            Full comparison & AI tips →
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
          <span>Business</span>
          <span>Rating</span>
        </div>
        {rows.length === 0 && <p className="px-4 py-3 text-sm text-slate-500">None found</p>}
        {rows.map((r) => (
          <div key={r.placeId} className="border-t border-slate-100">
            <button onClick={() => setOpen(open === r.placeId ? null : r.placeId)} className="flex w-full items-center gap-2 px-4 py-2.5 text-left hover:bg-slate-50">
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{r.name}</span>
              <ChevronDown className={cx("size-4 text-slate-400 transition", open === r.placeId && "rotate-180")} />
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-sm font-bold text-amber-700">★ {r.rating ?? "-"}</span>
            </button>
            {open === r.placeId && (
              <div className="flex flex-wrap gap-x-4 gap-y-1 bg-slate-50/60 px-4 pb-3 text-xs text-slate-600">
                <span>{r.reviewCount} reviews</span>
                <span>{r.photoCount} photos</span>
                {r.distanceKm != null && <span>{r.distanceKm} km away</span>}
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
    { name: "Facebook", icon: <Facebook className="size-6 text-white" />, bg: "bg-[#1877F2]", connected: Boolean(b.metaConnected && b.metaPageId) },
    { name: "Instagram", icon: <Instagram className="size-6 text-[#E1306C]" />, bg: "bg-pink-50", connected: Boolean(b.metaConnected && b.metaIgUserId) },
  ];
  return (
    <Card className="p-5">
      <h2 className="text-lg font-bold">Stay active on social media</h2>
      <p className="mb-4 text-sm text-slate-500">Connect your pages to let the AI agent post for you</p>
      <div className="space-y-2">
        {rows.map((r) => (
          <button key={r.name} onClick={onConnect} className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50/50 p-3 text-left hover:bg-slate-50">
            <span className={cx("flex size-11 items-center justify-center rounded-full", r.bg)}>{r.icon}</span>
            <span className="flex-1">
              <span className="block font-semibold">{r.name}</span>
              <span className={cx("block text-xs", r.connected ? "text-emerald-700" : "text-slate-500")}>{r.connected ? "Connected" : "Not connected"}</span>
            </span>
            <span className="text-sm font-bold text-brand-700">{r.connected ? "Manage" : "Connect"} ›</span>
          </button>
        ))}
      </div>
    </Card>
  );
}

function WebsiteCard() {
  const b = useBusiness();
  const toast = useToast();
  const link = `${location.origin}/s/${b.storeSlug}`;
  return (
    <Card className="p-5">
      <h2 className="text-lg font-bold">Your website</h2>
      <p className="mb-4 text-sm text-slate-500">Your Depioro store works as your website: products, prices and WhatsApp ordering</p>
      <div className="flex items-center gap-3 rounded-2xl border border-brand-200 bg-brand-50/60 p-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white text-brand-700 shadow-sm">
          <Globe className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-semibold text-emerald-700">● Live</span>
          <span className="block truncate font-mono text-sm">{link.replace(/^https?:\/\//, "")}</span>
        </span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button
          variant="secondary"
          onClick={() => {
            navigator.clipboard.writeText(link);
            toast("Website link copied");
          }}
        >
          <Copy className="size-4" /> Copy link
        </Button>
        <a href={link} target="_blank" rel="noreferrer">
          <Button className="w-full">
            <ExternalLink className="size-4" /> Open
          </Button>
        </a>
      </div>
      <p className="mt-2 text-[11px] text-slate-400">Tip: add this link as the website on your Google profile (+7 score points).</p>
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
    onSuccess: () => toast("Daily report sent to your WhatsApp ✅"),
    onError: (e) => toast(errorText(e), "error"),
  });
  return (
    <Card className="flex items-center gap-4 p-4">
      <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[#25D366]/15 text-[#128C7E]">
        <MessageCircle className="size-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">Daily report on WhatsApp</p>
        <p className="text-xs text-slate-500">Every morning at {hour}:00: reviews, posts, website visits and festivals</p>
      </div>
      <Button size="sm" variant="ghost" onClick={() => send.mutate()} loading={send.isPending} title="Send today's report now">
        <Send className="size-3.5" />
      </Button>
      <Toggle checked={enabled} onChange={(v) => toggle.mutate(v)} />
    </Card>
  );
}
