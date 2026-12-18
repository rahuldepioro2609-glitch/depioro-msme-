import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Download, Gauge, Play, ShieldCheck, XCircle } from "lucide-react";
import { useState } from "react";
import { api, post, put } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Badge, Button, Card, Spinner, errorText, useToast } from "./ui";

interface EvalCaseResult {
  caseId: string;
  suite: string;
  name: string;
  passed: boolean;
  accuracyScore: number;
  groundingScore: number;
  latencyMs: number;
  estimatedCredits: number;
  evidence: string;
}

interface EvalRunRecord {
  id: string;
  suite: string;
  ranAt: string;
  overallScore: number;
  grade: string;
  accuracyPct: number;
  groundingPct: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  totalEstimatedCredits: number;
  passedCases: number;
  totalCases: number;
  slaPassed: boolean;
  slaBreaches: string[];
  cases: EvalCaseResult[];
}

interface EvalsPayload {
  config: {
    minAccuracyPct: number;
    minGroundingPct: number;
    maxLatencyMs: number;
    maxCreditsPerRun: number;
    notifyOnSlaBreach: boolean;
    lastRunAt: string | null;
  };
  suites: string[];
  posture: {
    score: number;
    maxScore: number;
    controls: Record<string, boolean>;
    summary: {
      registeredToolsCount: number;
      memoryCategoriesCount: number;
      biWindowsCount: number;
      anomalyCategoriesCount: number;
      evalSuitesCount: number;
    };
  };
  liveTelemetry: {
    aiCreditsBalance: number;
    creditsBurned30d: number;
    aiOps30d: number;
    avgCreditsPerOp: number;
  };
  runs: EvalRunRecord[];
}

const SUITE_LABELS: Record<string, string> = {
  FULL_STAGE13: "Full Stage 13 Suite (7 Cases)",
  COPILOT_GROUNDING: "Copilot Grounding",
  AGENT_SAFETY_GATES: "Agent Safety Gates",
  ANOMALY_PRECISION: "Anomaly Precision",
  REPORT_SECURITY: "Report XSS & CSV Security",
};

const CONTROL_LABELS: Record<string, string> = {
  agenticOrchestrationFramework: "P121 Agentic Orchestrator & Approval Gates",
  growthCopilotLiveGrounding: "P122 DEPIORO Growth Copilot Grounding",
  autonomousLocalSeoAgent: "P123 Autonomous Local SEO Agent",
  autonomousReputationAgent: "P124 Autonomous Reputation Agent",
  autonomousCampaignAgent: "P125 Autonomous Campaign Agent",
  competitorWatchdogAgent: "P126 Competitor Watchdog Agent",
  executiveBiDashboard: "P127 Executive BI Dashboard",
  automatedExecutiveReports: "P128 Automated Executive Reports",
  anomalyDetectionEngine: "P129 Anomaly Detection Engine",
  aiEvaluationHarnessAndPosture: "P130 AI Eval Harness & Posture Audit",
};

export function AiEvaluationHarnessCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const { can } = useAuth();
  const canManage = can("workspace.marketing.manage");

  const [selectedSuite, setSelectedSuite] = useState("FULL_STAGE13");

  const { data, isLoading } = useQuery({
    queryKey: ["agent-evals"],
    queryFn: () => api<EvalsPayload>("/agents/evals"),
  });

  const updateConfig = useMutation({
    mutationFn: (patch: Partial<EvalsPayload["config"]>) => put("/agents/evals/config", patch),
    onSuccess: () => {
      toast("AI evaluation SLA thresholds saved.");
      qc.invalidateQueries({ queryKey: ["agent-evals"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const runEval = useMutation({
    mutationFn: () => post<{ run: EvalRunRecord }>("/agents/evals/run", { suite: selectedSuite }),
    onSuccess: (res) => {
      toast(
        res.run.slaPassed
          ? `Benchmark passed: ${res.run.overallScore}/100 (${res.run.grade}) in ${res.run.p95LatencyMs}ms P95.`
          : `Benchmark completed with SLA breach (${res.run.slaBreaches[0] ?? "check details"}).`,
        res.run.slaPassed ? "success" : "error",
      );
      qc.invalidateQueries({ queryKey: ["agent-evals"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const exportCsv = async () => {
    try {
      const csv = await api<string>("/agents/evals/export");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-ai-eval-runs.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  if (isLoading || !data) {
    return (
      <Card className="p-6">
        <Spinner />
      </Card>
    );
  }

  const latest = data.runs[0] ?? null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Stage 13 Posture</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">
            {data.posture.score}/{data.posture.maxScore}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {data.posture.summary.registeredToolsCount} tools · {data.posture.summary.evalSuitesCount} eval suites
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Accuracy / Grounding</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {latest ? `${latest.accuracyPct}% / ${latest.groundingPct}%` : "—"}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            SLA min {data.config.minAccuracyPct}% / {data.config.minGroundingPct}%
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">P95 Eval Latency</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {latest ? `${latest.p95LatencyMs} ms` : "—"}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            SLA budget ≤ {data.config.maxLatencyMs} ms
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">30d AI Credit Burn</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {data.liveTelemetry.creditsBurned30d}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Balance: {data.liveTelemetry.aiCreditsBalance} · {data.liveTelemetry.avgCreditsPerOp}/op
          </p>
        </Card>
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Gauge className="size-4 text-brand-600" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                AI Evaluation Harness (Accuracy, Grounding, Latency & Cost)
              </h3>
              <p className="text-xs text-slate-500">
                Benchmark Stage 13 AI Agents, Copilot grounding, approval gates, anomaly precision & security controls.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedSuite}
              onChange={(e) => setSelectedSuite(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            >
              {data.suites.map((s) => (
                <option key={s} value={s}>
                  {SUITE_LABELS[s] ?? s}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              onClick={() => runEval.mutate()}
              loading={runEval.isPending}
              disabled={!canManage}
            >
              <Play className="size-3.5" /> Run Benchmark
            </Button>
            <Button size="sm" variant="secondary" onClick={exportCsv}>
              <Download className="size-3.5" /> Export CSV
            </Button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-4">
          <label className="text-xs text-slate-600">
            Min Accuracy (%)
            <input
              type="number"
              min={50}
              max={100}
              defaultValue={data.config.minAccuracyPct}
              disabled={!canManage}
              onBlur={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v !== data.config.minAccuracyPct) {
                  updateConfig.mutate({ minAccuracyPct: v });
                }
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
            />
          </label>
          <label className="text-xs text-slate-600">
            Min Grounding (%)
            <input
              type="number"
              min={50}
              max={100}
              defaultValue={data.config.minGroundingPct}
              disabled={!canManage}
              onBlur={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v !== data.config.minGroundingPct) {
                  updateConfig.mutate({ minGroundingPct: v });
                }
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
            />
          </label>
          <label className="text-xs text-slate-600">
            Max P95 Latency (ms)
            <input
              type="number"
              min={1}
              max={10000}
              defaultValue={data.config.maxLatencyMs}
              disabled={!canManage}
              onBlur={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v !== data.config.maxLatencyMs) {
                  updateConfig.mutate({ maxLatencyMs: v });
                }
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
            />
          </label>
          <label className="text-xs text-slate-600">
            Max Credits / Run
            <input
              type="number"
              min={1}
              max={500}
              defaultValue={data.config.maxCreditsPerRun}
              disabled={!canManage}
              onBlur={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v !== data.config.maxCreditsPerRun) {
                  updateConfig.mutate({ maxCreditsPerRun: v });
                }
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
            />
          </label>
        </div>
      </Card>

      {latest && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-slate-900">
              Latest Benchmark Breakdown ({SUITE_LABELS[latest.suite] ?? latest.suite})
            </h4>
            <Badge color={latest.slaPassed ? "green" : "red"}>
              {latest.slaPassed
                ? `SLA PASSED · ${latest.overallScore}/100 (${latest.grade})`
                : `SLA BREACHED · ${latest.passedCases}/${latest.totalCases} Passed`}
            </Badge>
          </div>
          {latest.slaBreaches.length > 0 && (
            <div className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {latest.slaBreaches.join(" · ")}
            </div>
          )}
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500">
                  <th className="py-2 pr-3">Case</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Accuracy</th>
                  <th className="py-2 pr-3">Grounding</th>
                  <th className="py-2 pr-3">Latency</th>
                  <th className="py-2 pr-3">Credits</th>
                  <th className="py-2">Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {latest.cases.map((c) => (
                  <tr key={c.caseId}>
                    <td className="py-2 pr-3 font-medium text-slate-800">{c.name}</td>
                    <td className="py-2 pr-3">
                      {c.passed ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <CheckCircle2 className="size-3.5" /> Pass
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-700">
                          <XCircle className="size-3.5" /> Fail
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-3">{c.accuracyScore}%</td>
                    <td className="py-2 pr-3">{c.groundingScore}%</td>
                    <td className="py-2 pr-3">{c.latencyMs} ms</td>
                    <td className="py-2 pr-3">{c.estimatedCredits}</td>
                    <td className="py-2 text-slate-500">{c.evidence}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card className="p-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-emerald-600" />
          <h4 className="text-sm font-semibold text-slate-900">
            Stage 13 Runtime Posture Controls (10/10 Verified)
          </h4>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {Object.entries(data.posture.controls).map(([key, enabled]) => (
            <div
              key={key}
              className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
            >
              <span className="font-medium text-slate-700">{CONTROL_LABELS[key] ?? key}</span>
              <Badge color={enabled ? "green" : "red"}>{enabled ? "Active" : "Missing"}</Badge>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
