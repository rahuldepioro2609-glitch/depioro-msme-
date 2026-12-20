import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bot,
  Brain,
  CheckCircle2,
  Download,
  Pin,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Button, Card, Spinner, cx, errorText, useToast } from "./ui";
import { api, del, post, put, downloadFromApi } from "../lib/api";

type RiskLevel = "LOW" | "MEDIUM" | "HIGH";
type AutonomyMode = "MANUAL_APPROVE_ALL" | "AUTO_LOW_RISK" | "AUTO_LOW_AND_MEDIUM";
type MemoryCategory = "GOAL" | "PREFERENCE" | "CONSTRAINT" | "AUDIENCE" | "OFFER";

interface AgentToolSpec {
  key: string;
  name: string;
  category: "ANALYTICS" | "CRM" | "REPUTATION" | "MARKETING";
  riskLevel: RiskLevel;
  description: string;
}

interface AgentMemoryItem {
  id: string;
  category: MemoryCategory;
  key: string;
  value: string;
  pinned: boolean;
  updatedAt: string;
}

interface AgentActionProposal {
  id: string;
  agentName: string;
  toolKey: string;
  toolName: string;
  riskLevel: RiskLevel;
  title: string;
  rationale: string;
  payloadSummary: string;
  status: "PENDING_APPROVAL" | "APPROVED_EXECUTED" | "REJECTED";
  autoApproved: boolean;
  decisionNote?: string;
  createdAt: string;
  decidedAt?: string | null;
}

interface OrchestratorResponse {
  config: {
    enabled: boolean;
    autonomyMode: AutonomyMode;
    maxAutoActionsPerDay: number;
    enabledToolKeys: string[];
    notifyOwnerOnGate: boolean;
  };
  summary: {
    enabledToolsCount: number;
    totalToolsCount: number;
    memoriesCount: number;
    pinnedMemoriesCount: number;
    pendingApprovals: number;
    autoExecutedToday: number;
    totalProposals: number;
    approvalRatePct: number;
  };
  toolRegistry: AgentToolSpec[];
  memoryCategories: MemoryCategory[];
  memories: AgentMemoryItem[];
  compiledMemoryPreview: string;
  proposals: AgentActionProposal[];
}

const AUTONOMY_LABELS: Record<AutonomyMode, { label: string; desc: string }> = {
  MANUAL_APPROVE_ALL: {
    label: "Manual Approve All",
    desc: "Every agent action requires 1-click owner/manager approval before execution.",
  },
  AUTO_LOW_RISK: {
    label: "Auto Low-Risk",
    desc: "Read-only analytics & audits run automatically; CRM/review/campaign actions are gated.",
  },
  AUTO_LOW_AND_MEDIUM: {
    label: "Auto Low + Medium",
    desc: "Analytics, CRM follow-ups & draft replies auto-run up to daily cap; High-risk blasts always stay gated.",
  },
};

function riskBadgeClass(risk: RiskLevel): string {
  if (risk === "HIGH") return "bg-rose-100 text-rose-700";
  if (risk === "MEDIUM") return "bg-amber-100 text-amber-800";
  return "bg-emerald-100 text-emerald-700";
}

function statusBadgeClass(status: AgentActionProposal["status"]): string {
  if (status === "APPROVED_EXECUTED") return "bg-emerald-100 text-emerald-700";
  if (status === "REJECTED") return "bg-rose-100 text-rose-700";
  return "bg-amber-100 text-amber-800";
}

export function AgentOrchestratorCard() {
  const qc = useQueryClient();
  const toast = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ["agent-orchestrator"],
    queryFn: () => api<OrchestratorResponse>("/agents/orchestrator"),
  });

  const [enabled, setEnabled] = useState(true);
  const [autonomyMode, setAutonomyMode] = useState<AutonomyMode>("AUTO_LOW_RISK");
  const [maxAutoActionsPerDay, setMaxAutoActionsPerDay] = useState(10);
  const [notifyOwnerOnGate, setNotifyOwnerOnGate] = useState(true);
  const [enabledToolKeys, setEnabledToolKeys] = useState<string[]>([]);

  const [memCategory, setMemCategory] = useState<MemoryCategory>("GOAL");
  const [memKey, setMemKey] = useState("");
  const [memValue, setMemValue] = useState("");
  const [memPinned, setMemPinned] = useState(true);

  const [simToolKey, setSimToolKey] = useState("draft_review_reply");
  const [simTitle, setSimTitle] = useState("");
  const [simRationale, setSimRationale] = useState("");
  const [simPayload, setSimPayload] = useState("");

  useEffect(() => {
    if (!data) return;
    setEnabled(data.config.enabled);
    setAutonomyMode(data.config.autonomyMode);
    setMaxAutoActionsPerDay(data.config.maxAutoActionsPerDay);
    setNotifyOwnerOnGate(data.config.notifyOwnerOnGate);
    setEnabledToolKeys(data.config.enabledToolKeys);
  }, [data]);

  const savePolicy = useMutation({
    mutationFn: () =>
      put("/agents/orchestrator/policy", {
        enabled,
        autonomyMode,
        maxAutoActionsPerDay,
        notifyOwnerOnGate,
        enabledToolKeys,
      }),
    onSuccess: () => {
      toast("Agent orchestration policy saved.");
      qc.invalidateQueries({ queryKey: ["agent-orchestrator"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const saveMemory = useMutation({
    mutationFn: () =>
      post("/agents/orchestrator/memory", {
        category: memCategory,
        key: memKey.trim(),
        value: memValue.trim(),
        pinned: memPinned,
      }),
    onSuccess: () => {
      setMemKey("");
      setMemValue("");
      toast("Workspace agent memory saved.");
      qc.invalidateQueries({ queryKey: ["agent-orchestrator"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const deleteMemory = useMutation({
    mutationFn: (id: string) => del(`/agents/orchestrator/memory/${id}`),
    onSuccess: () => {
      toast("Memory entry removed.");
      qc.invalidateQueries({ queryKey: ["agent-orchestrator"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const proposeAction = useMutation({
    mutationFn: () =>
      post<{ proposal: AgentActionProposal }>("/agents/orchestrator/propose", {
        agentName: "Growth Copilot",
        toolKey: simToolKey,
        title: simTitle.trim(),
        rationale: simRationale.trim(),
        payloadSummary: simPayload.trim() || undefined,
      }),
    onSuccess: (res) => {
      setSimTitle("");
      setSimRationale("");
      setSimPayload("");
      toast(
        res.proposal.autoApproved
          ? "Action auto-executed within autonomy policy."
          : "Action queued in Approval Gate for review.",
      );
      qc.invalidateQueries({ queryKey: ["agent-orchestrator"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const decideProposal = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: "APPROVE" | "REJECT" }) =>
      post(`/agents/orchestrator/proposals/${id}/decide`, { decision }),
    onSuccess: (_res, vars) => {
      toast(vars.decision === "APPROVE" ? "Proposal approved & executed." : "Proposal rejected.");
      qc.invalidateQueries({ queryKey: ["agent-orchestrator"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const toggleTool = (key: string) => {
    setEnabledToolKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  if (isLoading || !data) {
    return (
      <Card className="flex min-h-[260px] items-center justify-center p-6">
        <Spinner />
      </Card>
    );
  }

  const { summary, toolRegistry, memories, proposals } = data;
  const pendingCount = summary.pendingApprovals;

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Enabled Tools</p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            {summary.enabledToolsCount}/{summary.totalToolsCount}
          </p>
          <p className="text-[11px] text-slate-500">{enabled ? "Orchestrator Active" : "Paused"}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Autonomy Mode</p>
          <p className="mt-1 truncate text-sm font-bold text-brand-700">
            {AUTONOMY_LABELS[data.config.autonomyMode].label}
          </p>
          <p className="text-[11px] text-slate-500">High-risk always gated</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Agent Memory</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{summary.memoriesCount}</p>
          <p className="text-[11px] text-slate-500">{summary.pinnedMemoriesCount} pinned</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Pending Approvals</p>
          <p className={cx("mt-1 text-xl font-bold", pendingCount > 0 ? "text-amber-600" : "text-emerald-600")}>
            {pendingCount}
          </p>
          <p className="text-[11px] text-slate-500">Awaiting 1-tap decision</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Auto-Run Today</p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            {summary.autoExecutedToday}/{data.config.maxAutoActionsPerDay}
          </p>
          <p className="text-[11px] text-slate-500">{summary.approvalRatePct}% approval rate</p>
        </Card>
      </div>

      {/* Policy + Tool Registry */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Bot className="size-4 text-brand-600" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Autonomy Policy &amp; Typed Tool Registry</h3>
              <p className="text-xs text-slate-500">
                Control which MSME tools autonomous agents can invoke and which require explicit approval.
              </p>
            </div>
          </div>
          <Button size="sm" onClick={() => savePolicy.mutate()} loading={savePolicy.isPending}>
            <ShieldCheck className="size-3.5" /> Save Policy
          </Button>
        </div>

        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <div>
            <label className="text-xs font-medium text-slate-700">Autonomy Mode</label>
            <select
              value={autonomyMode}
              onChange={(e) => setAutonomyMode(e.target.value as AutonomyMode)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            >
              {(Object.keys(AUTONOMY_LABELS) as AutonomyMode[]).map((m) => (
                <option key={m} value={m}>
                  {AUTONOMY_LABELS[m].label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-500">{AUTONOMY_LABELS[autonomyMode].desc}</p>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700">Daily Auto-Action Cap (1–50)</label>
            <input
              type="number"
              min={1}
              max={50}
              value={maxAutoActionsPerDay}
              onChange={(e) => setMaxAutoActionsPerDay(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Actions beyond daily budget automatically fall back to manual approval.
            </p>
          </div>

          <div className="flex flex-col justify-center gap-2 rounded-lg bg-slate-50 p-3">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              Enable Agentic Orchestrator
            </label>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={notifyOwnerOnGate}
                onChange={(e) => setNotifyOwnerOnGate(e.target.checked)}
              />
              Notify workspace owner on gated actions
            </label>
          </div>
        </div>

        <div className="mt-4 grid gap-2 md:grid-cols-2">
          {toolRegistry.map((tool) => {
            const checked = enabledToolKeys.includes(tool.key);
            return (
              <label
                key={tool.key}
                className={cx(
                  "flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors",
                  checked ? "border-brand-200 bg-brand-50/40" : "border-slate-200 bg-white",
                )}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleTool(tool.key)}
                  className="mt-0.5"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-900">{tool.name}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                      {tool.category}
                    </span>
                    <span className={cx("rounded px-1.5 py-0.5 text-[10px] font-semibold", riskBadgeClass(tool.riskLevel))}>
                      {tool.riskLevel} RISK
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">{tool.description}</p>
                </div>
              </label>
            );
          })}
        </div>
      </Card>

      {/* Workspace Agent Memory */}
      <Card className="p-4">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <Brain className="size-4 text-brand-600" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Persistent Workspace Agent Memory</h3>
            <p className="text-xs text-slate-500">
              Facts, offers, and constraints automatically injected into every DEPIORO AI agent prompt.
            </p>
          </div>
        </div>

        <div className="mt-3 grid gap-2 md:grid-cols-12">
          <select
            value={memCategory}
            onChange={(e) => setMemCategory(e.target.value as MemoryCategory)}
            className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs md:col-span-2"
          >
            {data.memoryCategories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            value={memKey}
            onChange={(e) => setMemKey(e.target.value)}
            placeholder="Key (e.g. Weekend Discount)"
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs md:col-span-3"
          />
          <input
            value={memValue}
            onChange={(e) => setMemValue(e.target.value)}
            placeholder="Fact (e.g. Never discount above 15% without owner approval)"
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs md:col-span-4"
          />
          <label className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-2 text-xs text-slate-700 md:col-span-1">
            <input type="checkbox" checked={memPinned} onChange={(e) => setMemPinned(e.target.checked)} />
            Pin
          </label>
          <Button
            size="sm"
            className="md:col-span-2"
            disabled={memKey.trim().length < 2 || memValue.trim().length < 2}
            loading={saveMemory.isPending}
            onClick={() => saveMemory.mutate()}
          >
            <Plus className="size-3.5" /> Save Fact
          </Button>
        </div>

        {memories.length === 0 ? (
          <p className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
            No workspace memories saved yet. Add your business goals, tone preferences, or pricing guardrails above.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {memories.map((m) => (
              <div
                key={m.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    {m.pinned && <Pin className="size-3 text-brand-600" />}
                    <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                      {m.category}
                    </span>
                    <span className="text-xs font-semibold text-slate-900">{m.key}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">{m.value}</p>
                </div>
                <button
                  onClick={() => deleteMemory.mutate(m.id)}
                  className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-rose-600"
                  title="Delete memory"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Approval Gate Queue & Simulator */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="size-4 text-amber-600" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Approval Gate Queue &amp; Action Simulator</h3>
              <p className="text-xs text-slate-500">
                Test how the approval policy handles any tool call and approve/reject pending agent proposals.
              </p>
            </div>
          </div>
          <button type="button" onClick={() => void downloadFromApi("/api/agents/orchestrator/export")} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
            <Download className="size-3.5" /> Export CSV
          </button>
        </div>

        <div className="mt-3 grid gap-2 rounded-xl bg-slate-50 p-3 md:grid-cols-12">
          <select
            value={simToolKey}
            onChange={(e) => setSimToolKey(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs md:col-span-3"
          >
            {toolRegistry.map((t) => (
              <option key={t.key} value={t.key}>
                {t.name} ({t.riskLevel})
              </option>
            ))}
          </select>
          <input
            value={simTitle}
            onChange={(e) => setSimTitle(e.target.value)}
            placeholder="Proposal title (e.g. Send weekend offer to VIPs)"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs md:col-span-3"
          />
          <input
            value={simRationale}
            onChange={(e) => setSimRationale(e.target.value)}
            placeholder="Agent rationale (e.g. 42 inactive high-value buyers)"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs md:col-span-4"
          />
          <Button
            size="sm"
            className="md:col-span-2"
            disabled={simTitle.trim().length < 2 || simRationale.trim().length < 2}
            loading={proposeAction.isPending}
            onClick={() => proposeAction.mutate()}
          >
            <Sparkles className="size-3.5" /> Propose Action
          </Button>
          <input
            value={simPayload}
            onChange={(e) => setSimPayload(e.target.value)}
            placeholder="Optional payload summary (e.g. Segment: VIP, Offer: 10% OFF)"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs md:col-span-12"
          />
        </div>

        {proposals.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            No agent action proposals recorded yet. Use the simulator above to test your approval gate policy.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {proposals.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-900">{p.title}</span>
                    <span className={cx("rounded px-1.5 py-0.5 text-[10px] font-semibold", riskBadgeClass(p.riskLevel))}>
                      {p.riskLevel}
                    </span>
                    <span className={cx("rounded px-1.5 py-0.5 text-[10px] font-semibold", statusBadgeClass(p.status))}>
                      {p.status.replace(/_/g, " ")}
                    </span>
                    {p.autoApproved && (
                      <span className="rounded bg-brand-100 px-1.5 py-0.5 text-[10px] font-medium text-brand-700">
                        AUTO
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{p.rationale}</p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {p.agentName} · Tool: {p.toolName}
                    {p.payloadSummary ? ` · ${p.payloadSummary}` : ""}
                    {p.decisionNote ? ` · ${p.decisionNote}` : ""}
                  </p>
                </div>

                {p.status === "PENDING_APPROVAL" && (
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      loading={decideProposal.isPending}
                      onClick={() => decideProposal.mutate({ id: p.id, decision: "APPROVE" })}
                    >
                      <CheckCircle2 className="size-3.5" /> Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={decideProposal.isPending}
                      onClick={() => decideProposal.mutate({ id: p.id, decision: "REJECT" })}
                    >
                      <XCircle className="size-3.5" /> Reject
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
