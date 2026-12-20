import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRightLeft, Download, ShieldCheck, Sparkles, Star, TrendingUp } from "lucide-react";
import { useMemo, useState } from "react";
import { Badge, Button, Card, Spinner, StatCard, cx, errorText, useToast } from "./ui";
import { api, tokenStore, apiFetch } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { rupees } from "../lib/format";

type RiskLevel = "HEALTHY" | "WATCH" | "CRITICAL";

interface ClientCommandRow {
  businessId: string;
  name: string;
  city: string | null;
  clientCode: string;
  groupName: string;
  tier: string;
  status: string;
  planCode: string;
  aiCredits: number;
  gbpConnected: boolean;
  monthlyRetainerPaise: number;
  accountManagerName: string;
  isActiveWorkspace: boolean;
  revenuePaise: number;
  ordersCount: number;
  openLeadsCount: number;
  wonLeadsCount: number;
  unrepliedReviewsCount: number;
  avgRating: number | null;
  reviewsCount: number;
  activeWorkflowsCount: number;
  messagesSentCount: number;
  healthScore: number;
  grade: string;
  riskLevel: RiskLevel;
  alerts: string[];
}

interface CommandDashboardResponse {
  ok: boolean;
  dashboard: {
    agencyName: string;
    mode: string;
    windowDays: 7 | 30 | 90;
    kpis: {
      totalClients: number;
      healthyCount: number;
      watchCount: number;
      criticalCount: number;
      avgHealthScore: number;
      totalRevenuePaise: number;
      totalRetainerPaise: number;
      totalOrders: number;
      totalOpenLeads: number;
      totalWonLeads: number;
      totalUnrepliedReviews: number;
      portfolioAvgRating: number | null;
      totalAiCredits: number;
      totalMessagesSent: number;
    };
    groupScorecards: Array<{
      groupName: string;
      clientsCount: number;
      avgHealthScore: number;
      revenuePaise: number;
      retainerPaise: number;
      openLeads: number;
      unrepliedReviews: number;
    }>;
    attentionQueue: ClientCommandRow[];
    topPerformers: ClientCommandRow[];
    clients: ClientCommandRow[];
  };
}

export function AgencyCommandDashboardCard() {
  const business = useBusiness();
  const { switchBusiness } = useAuth();
  const toast = useToast();
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [riskFilter, setRiskFilter] = useState<"ALL" | RiskLevel>("ALL");
  const [exporting, setExporting] = useState(false);

  const dashQ = useQuery({
    queryKey: ["agency-command-dashboard", business.id, days],
    queryFn: () => api<CommandDashboardResponse>(`/agency/command-dashboard?days=${days}`),
  });

  const rows = dashQ.data?.dashboard.clients ?? [];
  const filteredRows = useMemo(
    () => (riskFilter === "ALL" ? rows : rows.filter((r) => r.riskLevel === riskFilter)),
    [rows, riskFilter],
  );

  async function handleExportCsv() {
    setExporting(true);
    try {
      const token = tokenStore.get();
      const res = await apiFetch(`/api/agency/command-dashboard/export?days=${days}`, {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `depioro-agency-command-${days}d.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast("Agency command dashboard CSV downloaded");
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setExporting(false);
    }
  }

  if (dashQ.isLoading || !dashQ.data) return <Spinner />;
  const d = dashQ.data.dashboard;

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full border border-slate-200 bg-white p-1 shadow-sm">
          {([7, 30, 90] as const).map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setDays(w)}
              className={cx(
                "rounded-full px-3.5 py-1 text-xs font-semibold transition",
                days === w ? "bg-night text-white" : "text-slate-600 hover:text-slate-900",
              )}
            >
              Last {w}d
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(["ALL", "CRITICAL", "WATCH", "HEALTHY"] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRiskFilter(r)}
              className={cx(
                "rounded-full border px-3 py-1 text-xs font-semibold transition",
                riskFilter === r
                  ? "border-brand-500 bg-brand-50 text-brand-700"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
              )}
            >
              {r === "ALL" ? `All (${d.kpis.totalClients})` : r}
            </button>
          ))}
          <Button size="sm" variant="secondary" loading={exporting} onClick={handleExportCsv}>
            <Download className="size-3.5" /> Export CSV
          </Button>
        </div>
      </div>

      {/* Executive KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Portfolio Health Score"
          value={`${d.kpis.avgHealthScore}/100`}
          hint={`${d.kpis.healthyCount} Healthy · ${d.kpis.watchCount} Watch · ${d.kpis.criticalCount} Critical`}
          tone="brand"
          icon={<ShieldCheck className="size-5" />}
        />
        <StatCard
          label={`Client Revenue (${days}d)`}
          value={rupees(d.kpis.totalRevenuePaise, { decimals: false })}
          hint={`Retainers: ${rupees(d.kpis.totalRetainerPaise, { decimals: false })}/mo`}
          icon={<TrendingUp className="size-5" />}
        />
        <StatCard
          label="Pipeline Leads (Open / Won)"
          value={`${d.kpis.totalOpenLeads} / ${d.kpis.totalWonLeads}`}
          hint={`${d.kpis.totalOrders} orders · ${d.kpis.totalMessagesSent} messages`}
          icon={<Sparkles className="size-5" />}
        />
        <StatCard
          label="Portfolio Rating & Reviews"
          value={d.kpis.portfolioAvgRating !== null ? `${d.kpis.portfolioAvgRating.toFixed(2)}★` : "—"}
          hint={`${d.kpis.totalUnrepliedReviews} unreplied across portfolio`}
          icon={<Star className="size-5" />}
        />
      </div>

      {/* Priority Attention Queue */}
      {d.attentionQueue.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/40 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="size-4 text-amber-600" />
            <h3 className="font-bold text-slate-900">Priority Attention Queue ({d.attentionQueue.length})</h3>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {d.attentionQueue.slice(0, 6).map((c) => (
              <div
                key={c.businessId}
                className="flex items-center justify-between gap-3 rounded-xl border border-amber-200/80 bg-white p-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Badge color={c.riskLevel === "CRITICAL" ? "red" : "amber"}>{c.riskLevel}</Badge>
                    <span className="truncate font-bold text-slate-900">{c.name}</span>
                    <span className="font-mono text-[11px] text-slate-400">{c.healthScore}/100</span>
                  </div>
                  <p className="mt-1 truncate text-[11px] text-slate-600">{c.alerts.join(" · ") || "Needs review"}</p>
                </div>
                {!c.isActiveWorkspace && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      await switchBusiness(c.businessId);
                      toast(`Switched to ${c.name}`);
                    }}
                  >
                    <ArrowRightLeft className="size-3" /> Open
                  </Button>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Group Scorecards */}
      {d.groupScorecards.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {d.groupScorecards.map((g) => (
            <Card key={g.groupName} className="p-4 text-xs">
              <div className="flex items-center justify-between">
                <p className="font-bold text-slate-900">{g.groupName}</p>
                <Badge color={g.avgHealthScore >= 75 ? "green" : g.avgHealthScore >= 55 ? "amber" : "red"}>
                  Avg {g.avgHealthScore}/100
                </Badge>
              </div>
              <p className="mt-2 text-slate-600">
                {g.clientsCount} workspace(s) · Revenue <strong>{rupees(g.revenuePaise, { decimals: false })}</strong>
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {g.openLeads} open leads · {g.unrepliedReviews} unreplied reviews
              </p>
            </Card>
          ))}
        </div>
      )}

      {/* Full Multi-Client Performance Matrix */}
      <Card className="p-5">
        <h3 className="mb-3 font-bold text-slate-900">Client Health & Performance Matrix ({filteredRows.length})</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 uppercase text-slate-400">
                <th className="py-2 pr-3">Workspace</th>
                <th className="py-2 pr-3">Health</th>
                <th className="py-2 pr-3">Revenue ({days}d)</th>
                <th className="py-2 pr-3">Leads</th>
                <th className="py-2 pr-3">Reviews</th>
                <th className="py-2 pr-3">Credits</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.map((c) => (
                <tr key={c.businessId} className={cx(c.isActiveWorkspace && "bg-brand-50/40")}>
                  <td className="py-2.5 pr-3">
                    <p className="font-bold text-slate-900">
                      {c.name} <span className="font-mono text-[10px] text-slate-400">{c.clientCode}</span>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {c.groupName} · {c.gbpConnected ? "GBP Live" : "GBP Off"}
                    </p>
                  </td>
                  <td className="py-2.5 pr-3">
                    <div className="flex items-center gap-1.5">
                      <Badge color={c.riskLevel === "HEALTHY" ? "green" : c.riskLevel === "WATCH" ? "amber" : "red"}>
                        {c.healthScore} ({c.grade})
                      </Badge>
                    </div>
                  </td>
                  <td className="py-2.5 pr-3 font-semibold text-slate-900">
                    {rupees(c.revenuePaise, { decimals: false })}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-700">
                    {c.openLeadsCount} open · {c.wonLeadsCount} won
                  </td>
                  <td className="py-2.5 pr-3 text-slate-700">
                    {c.avgRating !== null ? `${c.avgRating.toFixed(1)}★` : "—"}
                    {c.unrepliedReviewsCount > 0 && (
                      <span className="ml-1 font-semibold text-red-600">({c.unrepliedReviewsCount} due)</span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 font-semibold text-slate-800">{c.aiCredits}</td>
                  <td className="py-2.5 text-right">
                    {c.isActiveWorkspace ? (
                      <Badge color="brand">Active</Badge>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          await switchBusiness(c.businessId);
                          toast(`Switched to ${c.name}`);
                        }}
                      >
                        Switch
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
