import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Download,
  Megaphone,
  Play,
  ShieldCheck,
  XCircle,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Button, Card, Spinner, cx, errorText, useToast } from "./ui";
import { api, post, put, downloadFromApi } from "../lib/api";

type CampaignAgentWeekday = "MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN";
type CampaignAgentLanguage = "HINGLISH" | "ENGLISH" | "HINDI";

interface WeeklyCampaignProposal {
  id: string;
  weekKey: string;
  goal: string;
  channel: "WHATSAPP" | "GBP_POST" | "MULTI_CHANNEL";
  audience: "ALL" | "DUE";
  title: string;
  headline: string;
  messageCopy: string;
  rationale: string;
  estimatedReach: number;
  expectedRoiNote: string;
  discountPct: number;
  status: "PROPOSED" | "APPROVED_DRAFTED" | "REJECTED";
  createdCampaignId?: string;
  createdPostId?: string;
  createdAt: string;
}

interface CampaignAgentResponse {
  config: {
    enabled: boolean;
    weeklyDay: CampaignAgentWeekday;
    language: CampaignAgentLanguage;
    maxDiscountPct: number;
    autoNotifyOwner: boolean;
    lastGeneratedAt: string | null;
  };
  summary: {
    pendingProposals: number;
    approvedCount: number;
    rejectedCount: number;
    approvalRatePct: number;
    totalEstimatedReach: number;
    maxDiscountPct: number;
    totalRuns: number;
  };
  proposals: WeeklyCampaignProposal[];
}

function statusBadge(s: WeeklyCampaignProposal["status"]): string {
  if (s === "APPROVED_DRAFTED") return "bg-emerald-100 text-emerald-700";
  if (s === "REJECTED") return "bg-rose-100 text-rose-700";
  return "bg-amber-100 text-amber-800";
}

export function AutonomousCampaignAgentCard() {
  const qc = useQueryClient();
  const toast = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ["agent-campaigns"],
    queryFn: () => api<CampaignAgentResponse>("/agents/campaigns"),
  });

  const [enabled, setEnabled] = useState(true);
  const [weeklyDay, setWeeklyDay] = useState<CampaignAgentWeekday>("MON");
  const [language, setLanguage] = useState<CampaignAgentLanguage>("HINGLISH");
  const [maxDiscountPct, setMaxDiscountPct] = useState(15);
  const [autoNotifyOwner, setAutoNotifyOwner] = useState(true);

  useEffect(() => {
    if (!data) return;
    setEnabled(data.config.enabled);
    setWeeklyDay(data.config.weeklyDay);
    setLanguage(data.config.language);
    setMaxDiscountPct(data.config.maxDiscountPct);
    setAutoNotifyOwner(data.config.autoNotifyOwner);
  }, [data]);

  const saveConfig = useMutation({
    mutationFn: () =>
      put("/agents/campaigns/config", {
        enabled,
        weeklyDay,
        language,
        maxDiscountPct,
        autoNotifyOwner,
      }),
    onSuccess: () => {
      toast("Autonomous Campaign Agent policy saved.");
      qc.invalidateQueries({ queryKey: ["agent-campaigns"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const generateWeekly = useMutation({
    mutationFn: () => post<{ createdCount: number; weekKey: string }>("/agents/campaigns/generate", {}),
    onSuccess: (res) => {
      toast(
        res.createdCount > 0
          ? `Generated ${res.createdCount} weekly proposal(s) for ${res.weekKey}.`
          : `All weekly proposals for ${res.weekKey} are already generated.`,
      );
      qc.invalidateQueries({ queryKey: ["agent-campaigns"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const approveProposal = useMutation({
    mutationFn: (proposalId: string) =>
      post<{ createdCampaignId?: string; createdPostId?: string }>(
        `/agents/campaigns/proposals/${proposalId}/approve`,
        {},
      ),
    onSuccess: (res) => {
      const created = [
        res.createdCampaignId ? "WhatsApp Campaign draft" : null,
        res.createdPostId ? "GBP Post scheduled" : null,
      ]
        .filter(Boolean)
        .join(" & ");
      toast(`1-Tap Approved! Created ${created || "campaign draft"}.`);
      qc.invalidateQueries({ queryKey: ["agent-campaigns"] });
      qc.invalidateQueries({ queryKey: ["agent-orchestrator"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const rejectProposal = useMutation({
    mutationFn: (proposalId: string) =>
      post(`/agents/campaigns/proposals/${proposalId}/reject`, {}),
    onSuccess: () => {
      toast("Proposal rejected.");
      qc.invalidateQueries({ queryKey: ["agent-campaigns"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (isLoading || !data) {
    return (
      <Card className="flex min-h-[260px] items-center justify-center p-6">
        <Spinner />
      </Card>
    );
  }

  const { summary, proposals } = data;

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Pending Proposals</p>
          <p className={cx("mt-1 text-xl font-bold", summary.pendingProposals > 0 ? "text-amber-600" : "text-slate-900")}>
            {summary.pendingProposals}
          </p>
          <p className="text-[11px] text-slate-500">Ready for 1-tap approval</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Approved &amp; Drafted</p>
          <p className="mt-1 text-xl font-bold text-emerald-600">{summary.approvedCount}</p>
          <p className="text-[11px] text-slate-500">Native WhatsApp / GBP drafts</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Approval Rate</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{summary.approvalRatePct}%</p>
          <p className="text-[11px] text-slate-500">{summary.rejectedCount} rejected</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Est. Audience Reach</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{summary.totalEstimatedReach.toLocaleString("en-IN")}</p>
          <p className="text-[11px] text-slate-500">Across proposed campaigns</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Max Discount Cap</p>
          <p className="mt-1 text-xl font-bold text-brand-700">{summary.maxDiscountPct}%</p>
          <p className="text-[11px] text-slate-500">Margin protection guardrail</p>
        </Card>
      </div>

      {/* Policy Card */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Megaphone className="size-4 text-brand-600" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Autonomous Campaign Agent Policy</h3>
              <p className="text-xs text-slate-500">
                Drafts weekly high-ROI WhatsApp &amp; GBP campaign proposals from live sales, Khata dues &amp; CRM pipeline.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => saveConfig.mutate()} loading={saveConfig.isPending}>
              <ShieldCheck className="size-3.5" /> Save Policy
            </Button>
            <Button size="sm" onClick={() => generateWeekly.mutate()} loading={generateWeekly.isPending}>
              <Play className="size-3.5" /> Generate Weekly Proposals
            </Button>
          </div>
        </div>

        <div className="mt-3 grid gap-3 md:grid-cols-4">
          <div>
            <label className="text-xs font-medium text-slate-700">Weekly Proposal Day</label>
            <select
              value={weeklyDay}
              onChange={(e) => setWeeklyDay(e.target.value as CampaignAgentWeekday)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            >
              {["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700">Campaign Copy Language</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as CampaignAgentLanguage)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            >
              <option value="HINGLISH">Hinglish</option>
              <option value="ENGLISH">English</option>
              <option value="HINDI">Hindi</option>
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700">Max Discount Guardrail (%)</label>
            <input
              type="number"
              min={0}
              max={50}
              value={maxDiscountPct}
              onChange={(e) => setMaxDiscountPct(Math.max(0, Math.min(50, Number(e.target.value) || 0)))}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
          </div>

          <div className="flex flex-col justify-center gap-2 rounded-lg bg-slate-50 p-2.5">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              Agent Enabled
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={autoNotifyOwner}
                onChange={(e) => setAutoNotifyOwner(e.target.checked)}
              />
              Notify owner when ready
            </label>
          </div>
        </div>
      </Card>

      {/* Proposals Queue */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Weekly Campaign Proposals (1-Tap Approval)</h3>
            <p className="text-xs text-slate-500">
              Approving a proposal immediately creates native WhatsApp Campaign and/or GBP Post drafts in your workspace.
            </p>
          </div>
          <button type="button" onClick={() => void downloadFromApi("/api/agents/campaigns/export")} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
            <Download className="size-3.5" /> Export CSV
          </button>
        </div>

        {proposals.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            No weekly campaign proposals generated yet. Click &quot;Generate Weekly Proposals&quot; above.
          </p>
        ) : (
          <div className="mt-3 space-y-2.5">
            {proposals.map((p) => (
              <div key={p.id} className="rounded-xl border border-slate-200 p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-semibold text-slate-900">{p.title}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        {p.weekKey}
                      </span>
                      <span className="rounded bg-brand-100 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700">
                        {p.channel.replace(/_/g, " ")}
                      </span>
                      <span className={cx("rounded px-1.5 py-0.5 text-[10px] font-semibold", statusBadge(p.status))}>
                        {p.status.replace(/_/g, " ")}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{p.rationale}</p>
                    <div className="mt-2 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-800">
                      <p className="font-semibold text-slate-900">{p.headline}</p>
                      <p className="mt-1 whitespace-pre-line text-slate-700">{p.messageCopy}</p>
                    </div>
                    <p className="mt-1.5 text-[11px] text-emerald-700">
                      Est. Reach: {p.estimatedReach} · {p.expectedRoiNote}
                      {p.discountPct > 0 ? ` · Discount: ${p.discountPct}%` : ""}
                    </p>
                  </div>

                  {p.status === "PROPOSED" ? (
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        loading={approveProposal.isPending}
                        onClick={() => approveProposal.mutate(p.id)}
                      >
                        <Zap className="size-3.5" /> 1-Tap Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={rejectProposal.isPending}
                        onClick={() => rejectProposal.mutate(p.id)}
                      >
                        <XCircle className="size-3.5" /> Reject
                      </Button>
                    </div>
                  ) : p.status === "APPROVED_DRAFTED" ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                      <CheckCircle2 className="size-3.5" /> Draft Created
                    </span>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
