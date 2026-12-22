import { tr } from "../../lib/i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Frown, RefreshCw, Search, Smile, Swords } from "lucide-react";
import { useState } from "react";
import { CompetitorRadarCard } from "../../components/CompetitorRadarCard";
import { Badge, Button, Card, EmptyState, Input, Spinner, cx, errorText, useToast } from "../../components/ui";
import { api, post } from "../../lib/api";
import { dateIN } from "../../lib/format";
import type { CompetitorSnapshotT } from "../../lib/types";

interface CompetitorData {
  snapshot: CompetitorSnapshotT | null;
  placesEnabled: boolean;
  defaultQuery: string;
}

export function CompetitorsTab() {
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ["ai-competitors"], queryFn: () => api<CompetitorData>("/ai/competitors") });
  const [section, setSection] = useState<"comparison" | "radar">("comparison");
  const [query, setQuery] = useState<string | null>(null);
  const analyze = useMutation({
    mutationFn: () => post<CompetitorSnapshotT>("/ai/competitors/analyze", { query: (query ?? data?.defaultQuery ?? "").trim() || undefined }),
    onSuccess: () => {
      ["ai-competitors", "ai-competitor-radar", "ai-overview"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      toast(tr("Competitor analysis ready"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (isLoading || !data) return <Spinner />;
  const s = data.snapshot;
  const q = query ?? data.defaultQuery;

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <p className="mb-2 text-sm font-semibold">{tr("Who do customers see instead of you?")}</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            analyze.mutate();
          }}
          className="flex flex-col gap-2 sm:flex-row"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input value={q} onChange={(e) => setQuery(e.target.value)} className="pl-9" placeholder="e.g. kirana store Jaipur" />
          </div>
          <Button type="submit" loading={analyze.isPending}>
            {s ? <RefreshCw className="size-4" /> : <Swords className="size-4" />} {s ? tr("Analyse again") : tr("Analyse competitors")}
          </Button>
        </form>
        {!data.placesEnabled && <p className="mt-2 text-xs text-amber-700">{tr("Google live data is off: results are sample competitors to show how this works.")}</p>}
      </Card>

      {!s ? (
        <Card>
          <EmptyState icon={<Swords className="size-6" />} title={tr("Know your competitors")} text={tr("See nearby businesses on Google Maps: their rating, reviews and photos compared with yours, plus AI tips to beat them.")} />
        </Card>
      ) : (
        <>
          {s.sample && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800">{tr("Sample data: these are not real businesses.")}</p>}
          <div className="flex gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm">
            {(
              [
                ["comparison", tr("Comparison & Action Plan")],
                ["radar", tr("Competitor Radar")],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                className={cx(
                  "flex-1 rounded-xl px-3.5 py-2 text-xs font-semibold transition sm:text-sm",
                  section === id ? "bg-[#7657F6] text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {section === "radar" ? (
            <CompetitorRadarCard />
          ) : (
            <>
              <div className="grid gap-4 lg:grid-cols-5">
                <Card className="overflow-hidden lg:col-span-3">
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                    <h2 className="font-semibold">{tr("Competitor analysis")}</h2>
                    <span className="text-xs text-slate-500">
                      "{s.query}" · {dateIN(s.createdAt)}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                        <tr className="border-b border-slate-100">
                          <th className="px-4 py-2.5 font-medium">{tr("Business")}</th>
                          <th className="px-3 py-2.5 text-right font-medium">{tr("Rating")}</th>
                          <th className="px-3 py-2.5 text-right font-medium">{tr("Reviews")}</th>
                          <th className="px-3 py-2.5 text-right font-medium">{tr("Photos")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        <tr className="bg-brand-50/60">
                          <td className="px-4 py-2.5">
                            <span className="font-semibold">{s.you.name}</span> <Badge color="brand">{tr("You")}</Badge>
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold">{s.you.rating ?? "-"} ★</td>
                          <td className="px-3 py-2.5 text-right font-semibold">{s.you.reviewCount}</td>
                          <td className="px-3 py-2.5 text-right font-semibold">{s.you.photoCount}</td>
                        </tr>
                        {s.rows.map((r) => (
                          <tr key={r.placeId}>
                            <td className="px-4 py-2.5">
                              <p className="font-medium">
                                {r.mapsUrl ? (
                                  <a href={r.mapsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-brand-700">
                                    {r.name} <ExternalLink className="size-3" />
                                  </a>
                                ) : (
                                  r.name
                                )}
                              </p>
                              {r.distanceKm != null && <p className="text-xs text-slate-500">{r.distanceKm} {tr("km away")}</p>}
                            </td>
                            <Compare value={r.rating ?? 0} you={s.you.rating ?? 0} text={`${r.rating ?? "-"} ★`} />
                            <Compare value={r.reviewCount} you={s.you.reviewCount} text={String(r.reviewCount)} />
                            <Compare value={r.photoCount} you={s.you.photoCount} text={String(r.photoCount)} />
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="px-4 py-2 text-[11px] text-slate-400">{tr("Red = competitor is ahead of you, green = you are ahead.")}</p>
                </Card>

                <div className="space-y-3 lg:col-span-2">
                  <Card className="p-4">
                    <p className="text-sm text-slate-600">{s.insights.summary}</p>
                  </Card>
                  <Card className="border-emerald-200 bg-emerald-50/50 p-4">
                    <h3 className="flex items-center gap-2 font-semibold text-emerald-800">
                      <Smile className="size-4" /> {tr("Strengths")}
                    </h3>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
                      {s.insights.strengths.map((x, i) => (
                        <li key={i}>{x}</li>
                      ))}
                    </ul>
                  </Card>
                  <Card className="border-red-200 bg-red-50/50 p-4">
                    <h3 className="flex items-center gap-2 font-semibold text-red-700">
                      <Frown className="size-4" /> {tr("Weaknesses")}
                    </h3>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
                      {s.insights.weaknesses.map((x, i) => (
                        <li key={i}>{x}</li>
                      ))}
                    </ul>
                  </Card>
                </div>
              </div>
              <Card className="p-4">
                <h3 className="font-semibold">{tr("How to beat them")}</h3>
                <ol className="mt-3 grid gap-3 md:grid-cols-2">
                  {s.insights.actions.map((a, i) => (
                    <li key={i} className="flex gap-3 rounded-xl bg-slate-50 p-3">
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-ink-900 text-xs font-bold text-white">{i + 1}</span>
                      <div>
                        <p className="text-sm font-semibold">{a.title}</p>
                        <p className="text-xs text-slate-600">{a.how}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </Card>
            </>
          )}
        </>
      )}
    </div>
  );
}

function Compare({ value, you, text }: { value: number; you: number; text: string }) {
  return <td className={cx("px-3 py-2.5 text-right", value > you ? "font-semibold text-red-600" : value < you ? "text-emerald-700" : "text-slate-700")}>{text}</td>;
}
