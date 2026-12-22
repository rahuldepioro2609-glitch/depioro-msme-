import { tr } from "../../lib/i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, RefreshCw, Search, Sparkles, Trash2, TrendingUp } from "lucide-react";
import { useState } from "react";
import { GeoGridCard } from "../../components/GeoGridCard";
import { KeywordClustersCard } from "../../components/KeywordClustersCard";
import { RankScheduleCard } from "../../components/RankScheduleCard";
import { Badge, Button, Card, EmptyState, Input, Spinner, cx, errorText, useToast } from "../../components/ui";
import { api, del, post } from "../../lib/api";
import { timeAgo } from "../../lib/format";
import type { KeywordItem } from "../../lib/types";

interface KeywordData {
  keywords: KeywordItem[];
  placesEnabled: boolean;
  googleConnected: boolean;
}

const POP = { HIGH: ["green", tr("High")], MEDIUM: ["amber", tr("Medium")], LOW: ["gray", tr("Low")] } as const;

export function KeywordsTab() {
  const qc = useQueryClient();
  const toast = useToast();
  const [section, setSection] = useState<"ranks" | "geogrid" | "clusters">("ranks");
  const [kw, setKw] = useState("");
  const { data, isLoading } = useQuery({ queryKey: ["ai-keywords"], queryFn: () => api<KeywordData>("/ai/keywords") });
  const refresh = () => ["ai-keywords", "ai-keyword-clusters", "ai-keyword-history", "ai-keyword-schedule", "ai-overview"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const suggest = useMutation({
    mutationFn: () => post<{ added: number }>("/ai/keywords/suggest"),
    onSuccess: (r) => {
      toast(tr("AI suggested {n} keywords", { n: r.added }));
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  const add = useMutation({
    mutationFn: () => post("/ai/keywords", { keyword: kw }),
    onSuccess: () => {
      setKw("");
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  const check = useMutation({
    mutationFn: () => post<{ checked: number; sample: boolean }>("/ai/keywords/check"),
    onSuccess: (r) => {
      toast(`${tr("Checked {n} keywords", { n: r.checked })}${r.sample ? tr(" (sample data)") : ""}`);
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  const remove = useMutation({ mutationFn: (id: string) => del(`/ai/keywords/${id}`), onSuccess: refresh });

  if (isLoading || !data) return <Spinner />;
  const list = data.keywords;
  const top3 = list.filter((k) => k.rank != null && k.rank <= 3).length;
  const sample = list.some((k) => k.sample);

  return (
    <div className="space-y-4">
      <div className="flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm">
        {(
          [
            ["ranks", tr("Rank Tracker")],
            ["geogrid", tr("Geo-Grid Map")],
            ["clusters", tr("Clusters & Schedule")],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={cx(
              "shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition sm:flex-1 sm:text-sm",
              section === id ? "bg-[#7657F6] text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {section === "ranks" && (
        <>
          <Card className="p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                <div className="flex size-11 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
                  <TrendingUp className="size-5" />
                </div>
                <div>
                  <p className="text-lg font-extrabold">
                    {top3}/{list.length} {tr("keywords in Google's top 3")}
                  </p>
                  <p className="text-xs text-slate-500">{tr("Rank higher for the searches your customers type on Google Maps")}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 sm:ml-auto">
                <Button size="sm" variant="secondary" onClick={() => suggest.mutate()} loading={suggest.isPending}>
                  <Sparkles className="size-3.5" /> {tr("AI suggest keywords")}
                </Button>
                <Button size="sm" onClick={() => check.mutate()} loading={check.isPending} disabled={!list.length}>
                  <RefreshCw className="size-3.5" /> {tr("Check my ranks")}
                </Button>
              </div>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (kw.trim().length >= 3) add.mutate();
              }}
              className="mt-3 flex gap-2"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <Input value={kw} onChange={(e) => setKw(e.target.value)} className="pl-9" placeholder={tr("Add your own, e.g. atta chakki near me")} maxLength={80} />
              </div>
              <Button type="submit" variant="secondary" loading={add.isPending} disabled={kw.trim().length < 3}>
                <Plus className="size-4" /> {tr("Add")}
              </Button>
            </form>
            {!data.placesEnabled ? (
              <p className="mt-2 text-xs text-amber-700">{tr("Google live data is off: ranks shown are sample numbers. Popularity is an AI estimate.")}</p>
            ) : !data.googleConnected ? (
              <p className="mt-2 text-xs text-amber-700">{tr("Find your business in the Google Score tab first, so we know which listing is yours.")}</p>
            ) : (
              <p className="mt-2 text-xs text-slate-500">{tr("Each check searches Google Maps near your shop (up to 10 keywords at a time). Popularity is an AI estimate.")}</p>
            )}
          </Card>

          {list.length === 0 ? (
            <Card>
              <EmptyState icon={<Search className="size-6" />} title={tr("No keywords yet")} text={tr("Tap 'AI suggest keywords' to find the searches customers use to find shops like yours.")} />
            </Card>
          ) : (
            <Card className="overflow-hidden">
              {sample && <p className="border-b border-amber-100 bg-amber-50 px-4 py-2 text-xs text-amber-800">{tr("Sample ranks: not real Google results.")}</p>}
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr className="border-b border-slate-100">
                    <th className="px-4 py-2.5 font-medium">{tr("Your rank")}</th>
                    <th className="px-3 py-2.5 font-medium">{tr("Keyword")}</th>
                    <th className="hidden px-3 py-2.5 font-medium sm:table-cell">{tr("Popularity")}</th>
                    <th className="hidden px-3 py-2.5 font-medium md:table-cell">{tr("Top on Google")}</th>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {list.map((k) => (
                    <tr key={k.id} className="group">
                      <td className="px-4 py-3">
                        {!k.checkedAt ? (
                          <span className="text-xs text-slate-400">{tr("Not checked")}</span>
                        ) : k.rank == null ? (
                          <Badge color="red">{tr("Not in top 20")}</Badge>
                        ) : (
                          <span className={cx("inline-flex min-w-10 justify-center rounded-full px-2.5 py-1 text-sm font-extrabold", k.rank <= 3 ? "bg-emerald-100 text-emerald-800" : k.rank <= 10 ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-700")}>
                            #{k.rank}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-medium">{k.keyword}</p>
                        {k.checkedAt && <p className="text-[11px] text-slate-400">{tr("checked")} {timeAgo(k.checkedAt)}</p>}
                      </td>
                      <td className="hidden px-3 py-3 sm:table-cell">
                        <Badge color={POP[k.popularity][0]}>{POP[k.popularity][1]}</Badge>
                      </td>
                      <td className="hidden px-3 py-3 text-xs text-slate-500 md:table-cell">{k.topResults?.join(" · ") ?? "-"}</td>
                      <td className="pr-3 text-right">
                        <button onClick={() => remove.mutate(k.id)} className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-100 hover:text-red-600 sm:opacity-0 sm:group-hover:opacity-100" title={tr("Remove keyword")}>
                          <Trash2 className="size-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </>
      )}

      {section === "geogrid" && <GeoGridCard suggestedKeywords={list.map((k) => k.keyword)} />}

      {section === "clusters" && (
        <div className="space-y-4">
          <KeywordClustersCard />
          <RankScheduleCard />
        </div>
      )}
    </div>
  );
}
