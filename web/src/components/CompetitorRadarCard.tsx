import { useQuery } from "@tanstack/react-query";
import { Download, Radar, ShieldAlert, Target, Trophy } from "lucide-react";
import { Badge, Button, Card, cx, errorText, useToast } from "./ui";
import { api, tokenStore, apiFetch } from "../lib/api";
import { tr } from "../lib/i18n";

interface CompetitorBenchmarkRow {
  id: string;
  name: string;
  isYou: boolean;
  rating: number | null;
  reviewCount: number;
  photoCount: number;
  distanceKm: number | null;
  mapsUrl: string | null;
  authorityScore: number;
  sovPct: number;
  sovAppearances: number;
  threatLevel: "HIGH" | "MEDIUM" | "LOW" | null;
}

interface ShareOfVoiceEntry {
  name: string;
  isYou: boolean;
  appearances: number;
  sharePct: number;
}

interface CompetitorRadarResponse {
  hasSnapshot: boolean;
  snapshotDate: string | null;
  sample: boolean;
  radar: {
    you: {
      name: string;
      authorityScore: number;
      marketRank: number;
      totalEntities: number;
      sovPct: number;
      rating: number | null;
      reviewCount: number;
      photoCount: number;
    };
    benchmarks: {
      marketAvgRating: number | null;
      marketAvgReviews: number;
      marketAvgPhotos: number;
      leaderName: string | null;
      leaderAuthority: number;
      reviewsNeededToBeatAvg: number;
      reviewsNeededToLead: number;
      ratingGapToLeader: number | null;
      photosGapToAvg: number;
    };
    entities: CompetitorBenchmarkRow[];
    shareOfVoice: ShareOfVoiceEntry[];
    totalSovSlots: number;
    playbook: { title: string; detail: string; priority: "HIGH" | "MEDIUM" }[];
  };
}

const THREAT_BADGE = {
  HIGH: { color: "red" as const, label: "High threat" },
  MEDIUM: { color: "amber" as const, label: "Watch" },
  LOW: { color: "green" as const, label: "Behind you" },
};

export function CompetitorRadarCard() {
  const toast = useToast();
  const { data } = useQuery({
    queryKey: ["ai-competitor-radar"],
    queryFn: () => api<CompetitorRadarResponse>("/ai/competitors/radar"),
  });

  if (!data || (!data.hasSnapshot && data.radar.totalSovSlots === 0)) return null;
  const { radar } = data;
  const maxSov = Math.max(1, ...radar.shareOfVoice.map((s) => s.sharePct));

  const downloadCsv = async () => {
    try {
      const token = tokenStore.get();
      const res = await apiFetch("/api/ai/competitors/export", {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Could not export competitor radar");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-competitor-radar.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  return (
    <Card className="p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-violet-50 text-violet-700">
            <Radar className="size-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">{tr("Competitor Intelligence Radar & Share of Voice")}</h3>
            <p className="text-xs text-slate-500">
              {tr("Composite 0–100 local authority benchmark across ratings, reviews, photos, and Top-3 visibility.")}
            </p>
          </div>
        </div>
        <Button size="sm" variant="secondary" onClick={downloadCsv}>
          <Download className="size-3.5" /> {tr("Export CSV")}
        </Button>
      </div>

      {/* KPI Benchmark Strip */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-brand-100 bg-brand-50/40 px-3 py-2.5">
          <p className="text-[11px] font-medium text-brand-700">{tr("Your Authority Score")}</p>
          <p className="text-lg font-extrabold text-brand-900">
            {radar.you.authorityScore}
            <span className="text-xs font-semibold text-brand-600">/100</span>
          </p>
        </div>
        <div className="rounded-xl border border-slate-100 bg-white px-3 py-2.5">
          <p className="text-[11px] text-slate-500">{tr("Local Market Rank")}</p>
          <p className="text-lg font-extrabold text-slate-900">
            #{radar.you.marketRank}
            <span className="text-xs font-medium text-slate-400"> / {radar.you.totalEntities}</span>
          </p>
        </div>
        <div className="rounded-xl border border-slate-100 bg-white px-3 py-2.5">
          <p className="text-[11px] text-slate-500">{tr("Your Share of Voice")}</p>
          <p className="text-lg font-extrabold text-slate-900">{radar.you.sovPct}%</p>
        </div>
        <div className="rounded-xl border border-slate-100 bg-white px-3 py-2.5">
          <p className="text-[11px] text-slate-500">{tr("Reviews to Lead")}</p>
          <p className="text-lg font-extrabold text-slate-900">
            {radar.benchmarks.reviewsNeededToLead === 0 ? (
              <span className="text-emerald-700">{tr("Leading")}</span>
            ) : (
              `+${radar.benchmarks.reviewsNeededToLead}`
            )}
          </p>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-5">
        {/* Authority & Threat Matrix */}
        <div className="overflow-x-auto rounded-xl border border-slate-100 lg:col-span-3">
          <table className="w-full text-xs">
            <thead className="bg-slate-50/80 text-left text-[11px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">{tr("Business")}</th>
                <th className="px-3 py-2 font-medium">{tr("Authority")}</th>
                <th className="px-3 py-2 text-right font-medium">{tr("SoV")}</th>
                <th className="px-3 py-2 text-right font-medium">{tr("Threat")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {radar.entities.slice(0, 8).map((e, idx) => (
                <tr key={e.id} className={e.isYou ? "bg-brand-50/50" : undefined}>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-slate-400">#{idx + 1}</span>
                      <span className="truncate font-semibold text-slate-800">{e.name}</span>
                      {e.isYou && <Badge color="brand">{tr("You")}</Badge>}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {e.rating ?? "-"}★ · {e.reviewCount} {tr("reviews")} · {e.photoCount} {tr("photos")}
                    </p>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={cx(
                            "h-full rounded-full",
                            e.isYou ? "bg-brand-600" : e.authorityScore >= 75 ? "bg-rose-500" : "bg-slate-400",
                          )}
                          style={{ width: `${e.authorityScore}%` }}
                        />
                      </div>
                      <span className="font-bold text-slate-800">{e.authorityScore}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right font-semibold text-slate-700">{e.sovPct}%</td>
                  <td className="px-3 py-2 text-right">
                    {e.isYou ? (
                      <Badge color="brand">{tr("Your shop")}</Badge>
                    ) : e.threatLevel ? (
                      <Badge color={THREAT_BADGE[e.threatLevel].color}>{tr(THREAT_BADGE[e.threatLevel].label)}</Badge>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Share of Voice Leaderboard */}
        <div className="rounded-xl border border-slate-100 p-3 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h4 className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <Trophy className="size-3.5 text-amber-500" /> {tr("Top-3 Share of Voice")}
            </h4>
            <span className="text-[11px] text-slate-400">
              {radar.totalSovSlots} {tr("slots")}
            </span>
          </div>
          {radar.shareOfVoice.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">
              {tr("Run Keyword Rank checks or a Geo-Grid scan to populate live Share-of-Voice rankings.")}
            </p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {radar.shareOfVoice.slice(0, 6).map((s) => (
                <div key={s.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className={cx("truncate pr-2", s.isYou ? "font-bold text-brand-700" : "font-medium text-slate-700")}>
                      {s.name} {s.isYou && `(${tr("You")})`}
                    </span>
                    <span className="shrink-0 font-bold text-slate-800">{s.sharePct}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={cx("h-full rounded-full", s.isYou ? "bg-brand-600" : "bg-violet-400")}
                      style={{ width: `${Math.max(4, Math.round((s.sharePct / maxSov) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Quantified Win Playbook */}
      {radar.playbook.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <Target className="size-3.5" /> {tr("Quantified Gap Playbook")}
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {radar.playbook.map((p, idx) => (
              <div key={idx} className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs">
                <ShieldAlert
                  className={cx("mt-0.5 size-4 shrink-0", p.priority === "HIGH" ? "text-rose-600" : "text-amber-600")}
                />
                <div>
                  <p className="font-semibold text-slate-900">{p.title}</p>
                  <p className="mt-0.5 text-[11px] text-slate-600">{p.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
