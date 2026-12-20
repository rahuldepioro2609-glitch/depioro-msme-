import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Layers, Plus, Sparkles } from "lucide-react";
import { Badge, Button, Card, Spinner, cx, errorText, useToast } from "./ui";
import { api, post, downloadFromApi } from "../lib/api";
import { useAuth } from "../lib/auth";

type KeywordIntent = "TRANSACTIONAL" | "COMMERCIAL" | "NAVIGATIONAL" | "INFORMATIONAL";

interface KeywordClusterGroup {
  intent: KeywordIntent;
  label: string;
  description: string;
  count: number;
  top3Count: number;
  avgRank: number | null;
  opportunityGap: number;
}

interface KeywordDiscoveryIdea {
  keyword: string;
  intent: KeywordIntent;
  popularity: "HIGH" | "MEDIUM" | "LOW";
  opportunityScore: number;
  reason: string;
}

interface KeywordClustersResponse {
  clusters: KeywordClusterGroup[];
  summary: {
    totalTracked: number;
    dominantIntent: KeywordIntent | null;
    missingIntents: KeywordIntent[];
    recommendedAction: string;
  };
  discoveryIdeas: KeywordDiscoveryIdea[];
  maxKeywords: number;
}

const INTENT_BADGE: Record<KeywordIntent, { color: "green" | "brand" | "amber" | "gray"; short: string }> = {
  TRANSACTIONAL: { color: "green", short: "Transactional" },
  COMMERCIAL: { color: "brand", short: "Commercial" },
  NAVIGATIONAL: { color: "amber", short: "Navigational" },
  INFORMATIONAL: { color: "gray", short: "Informational" },
};

export function KeywordClustersCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const { can } = useAuth();
  const canManage = can("workspace.marketing.manage");

  const { data, isLoading } = useQuery({
    queryKey: ["ai-keyword-clusters"],
    queryFn: () => api<KeywordClustersResponse>("/ai/keywords/clusters"),
  });

  const bulkAdd = useMutation({
    mutationFn: (keywords: string[]) => post<{ added: number; total: number }>("/ai/keywords/bulk-add", { keywords }),
    onSuccess: (r) => {
      ["ai-keywords", "ai-keyword-clusters", "ai-overview"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      toast(r.added > 0 ? `Added ${r.added} keyword${r.added === 1 ? "" : "s"} to tracker` : "Already tracked", "success");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (isLoading || !data) {
    return (
      <Card className="p-5">
        <Spinner />
      </Card>
    );
  }

  const remaining = Math.max(0, data.maxKeywords - data.summary.totalTracked);
  const top5Ideas = data.discoveryIdeas.slice(0, Math.min(5, remaining));

  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
            <Layers className="size-5" />
          </span>
          <div>
            <h3 className="font-semibold text-slate-900">Search-Intent Clusters &amp; Local Keyword Discovery</h3>
            <p className="text-xs text-slate-500">{data.summary.recommendedAction}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => void downloadFromApi("/api/ai/keywords/export")} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
            <Download className="size-3.5" /> Export CSV
          </button>
        </div>
      </div>

      {/* 4 Intent Cluster Summary Cards */}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {data.clusters.map((c) => {
          const meta = INTENT_BADGE[c.intent];
          return (
            <div key={c.intent} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <Badge color={meta.color}>{meta.short}</Badge>
                <span className="text-xs font-bold text-slate-700">{c.count} tracked</span>
              </div>
              <p className="mt-2 text-xs text-slate-600">{c.description}</p>
              <div className="mt-2.5 flex items-center justify-between border-t border-slate-200/70 pt-2 text-[11px] text-slate-500">
                <span>Top 3: {c.top3Count}</span>
                <span>Avg rank: {c.avgRank != null ? `#${c.avgRank}` : "—"}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Grounded Local Keyword Discovery */}
      {data.discoveryIdeas.length > 0 && (
        <div className="space-y-2.5 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <Sparkles className="size-3.5 text-brand-600" />
              Instant Local Keyword Opportunities ({data.discoveryIdeas.length})
            </div>
            {canManage && top5Ideas.length > 0 && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => bulkAdd.mutate(top5Ideas.map((i) => i.keyword))}
                loading={bulkAdd.isPending}
              >
                <Plus className="size-3.5" /> Track Top {top5Ideas.length}
              </Button>
            )}
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            {data.discoveryIdeas.slice(0, 8).map((idea) => {
              const meta = INTENT_BADGE[idea.intent];
              return (
                <div
                  key={idea.keyword}
                  className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 p-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-slate-900">{idea.keyword}</span>
                      <Badge color={meta.color}>{meta.short}</Badge>
                      <span
                        className={cx(
                          "rounded px-1.5 py-0.5 text-[10px] font-semibold",
                          idea.opportunityScore >= 85
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-slate-100 text-slate-600",
                        )}
                      >
                        {idea.opportunityScore} opp
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">{idea.reason}</p>
                  </div>
                  {canManage && remaining > 0 && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => bulkAdd.mutate([idea.keyword])}
                      disabled={bulkAdd.isPending}
                    >
                      <Plus className="size-3.5" /> Track
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Card>
  );
}
