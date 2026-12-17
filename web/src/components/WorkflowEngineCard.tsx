import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Pause,
  Play,
  Plus,
  Trash2,
  XCircle,
  Zap,
} from "lucide-react";
import { useState } from "react";
import { api, del, patch, post } from "../lib/api";
import { timeAgo } from "../lib/format";
import { Badge, Button, Card, Field, Input, Modal, Select, Spinner, cx, errorText, useToast } from "./ui";

interface WorkflowStep {
  id: string;
  type: string;
  name: string;
  config: Record<string, unknown>;
}

interface MarketingWorkflow {
  id: string;
  name: string;
  description: string | null;
  triggerType: string;
  triggerConfig: Record<string, unknown>;
  status: "DRAFT" | "ACTIVE" | "PAUSED" | "ARCHIVED";
  steps: WorkflowStep[];
  maxRunsPerContactPerDay: number;
  cooldownMinutes: number;
  respectQuietHours: boolean;
  version: number;
  totalRuns: number;
  completedRuns: number;
  failedRuns: number;
  lastTriggeredAt: string | null;
  updatedAt: string;
}

interface WorkflowStepLog {
  id: string;
  stepId: string;
  stepIndex: number;
  stepType: string;
  status: string;
  output?: Record<string, unknown> | null;
  error?: string | null;
  durationMs: number;
  executedAt: string;
}

interface WorkflowRun {
  id: string;
  workflowId: string;
  workflow?: { id: string; name: string; triggerType: string };
  triggerEvent: string;
  contactName: string | null;
  contactPhone: string | null;
  status: string;
  error: string | null;
  startedAt: string;
  completedAt: string | null;
  stepLogs: WorkflowStepLog[];
}

interface WorkflowsResponse {
  summary: {
    totalWorkflows: number;
    activeWorkflows: number;
    pausedWorkflows: number;
    draftWorkflows: number;
    totalRuns: number;
    completedRuns: number;
    waitingRuns: number;
    failedRuns: number;
    completionRatePct: number;
  };
  workflows: MarketingWorkflow[];
  catalog: {
    triggers: Array<{ type: string; label: string; description: string; category: string }>;
    steps: Array<{ type: string; label: string; description: string; kind: string }>;
  };
}

export function WorkflowEngineCard() {
  const qc = useQueryClient();
  const toast = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ["workflows"],
    queryFn: () => api<WorkflowsResponse>("/workflows"),
  });

  const { data: runsData } = useQuery({
    queryKey: ["workflow-runs"],
    queryFn: () => api<{ runs: WorkflowRun[] }>("/workflows/runs?limit=25"),
  });

  const [createOpen, setCreateOpen] = useState(false);
  const [testTarget, setTestTarget] = useState<MarketingWorkflow | null>(null);
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);

  // Create form state
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [triggerType, setTriggerType] = useState("LEAD_CREATED");
  const [status, setStatus] = useState<"ACTIVE" | "DRAFT">("ACTIVE");
  const [maxRunsPerDay, setMaxRunsPerDay] = useState("3");
  const [respectQuietHours, setRespectQuietHours] = useState(true);
  const [steps, setSteps] = useState<Array<{ type: string; name: string; config: Record<string, unknown> }>>([
    {
      type: "SEND_WHATSAPP",
      name: "Instant WhatsApp Welcome",
      config: { message: "Namaste {{contactName}}! Thank you for contacting {{businessName}}. Humari team jaldi aapse baat karegi." },
    },
    {
      type: "CREATE_NOTIFICATION",
      name: "Alert Business Owner",
      config: { notificationTitle: "New Lead Workflow Triggered", message: "{{contactName}} ({{contactPhone}}) entered the funnel.", notificationType: "INFO" },
    },
  ]);

  // Test trigger modal state
  const [testContactName, setTestContactName] = useState("Aarav Sharma");
  const [testContactPhone, setTestContactPhone] = useState("+919876543210");
  const [testAmountInr, setTestAmountInr] = useState("3500");
  const [testRating, setTestRating] = useState("5");
  const [testDryRun, setTestDryRun] = useState(true);
  const [lastTestRun, setLastTestRun] = useState<WorkflowRun | null>(null);

  const createMut = useMutation({
    mutationFn: () =>
      post<{ workflow: MarketingWorkflow }>("/workflows", {
        name,
        description: description.trim() || undefined,
        triggerType,
        status,
        maxRunsPerContactPerDay: Math.max(1, Number(maxRunsPerDay) || 3),
        respectQuietHours,
        steps,
      }),
    onSuccess: () => {
      toast("Workflow created");
      setCreateOpen(false);
      setName("");
      setDescription("");
      qc.invalidateQueries({ queryKey: ["workflows"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const toggleStatusMut = useMutation({
    mutationFn: ({ id, nextStatus }: { id: string; nextStatus: "ACTIVE" | "PAUSED" }) =>
      patch(`/workflows/${id}`, { status: nextStatus }),
    onSuccess: () => {
      toast("Workflow status updated");
      qc.invalidateQueries({ queryKey: ["workflows"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => del(`/workflows/${id}`),
    onSuccess: () => {
      toast("Workflow deleted");
      qc.invalidateQueries({ queryKey: ["workflows"] });
      qc.invalidateQueries({ queryKey: ["workflow-runs"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const triggerMut = useMutation({
    mutationFn: (id: string) =>
      post<{ deduplicated: boolean; run: WorkflowRun }>(`/workflows/${id}/trigger`, {
        dryRun: testDryRun,
        ignoreQuietHours: true,
        contactName: testContactName,
        contactPhone: testContactPhone,
        amountInr: Number(testAmountInr) || 0,
        rating: Number(testRating) || 5,
      }),
    onSuccess: (res) => {
      setLastTestRun(res.run);
      setExpandedRunId(res.run.id);
      toast(`Workflow run ${res.run.status.toLowerCase()} (${res.run.stepLogs.length} steps)`);
      qc.invalidateQueries({ queryKey: ["workflows"] });
      qc.invalidateQueries({ queryKey: ["workflow-runs"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  function addStep(type: string) {
    if (type === "SEND_WHATSAPP") {
      setSteps((s) => [...s, { type, name: "Send WhatsApp", config: { message: "Hi {{contactName}}, thank you from {{businessName}}!" } }]);
    } else if (type === "SEND_SMS") {
      setSteps((s) => [...s, { type, name: "Send SMS", config: { message: "Hi {{contactName}}, update from {{businessName}}." } }]);
    } else if (type === "ADD_CRM_TAG") {
      setSteps((s) => [...s, { type, name: "Add CRM Tag", config: { tag: "auto-nurtured" } }]);
    } else if (type === "CREATE_FOLLOWUP_TASK") {
      setSteps((s) => [...s, { type, name: "Schedule Follow-Up", config: { taskTitle: "Call {{contactName}}", dueInHours: 24 } }]);
    } else if (type === "CREATE_NOTIFICATION") {
      setSteps((s) => [...s, { type, name: "Notify Owner", config: { notificationTitle: "Workflow Alert", message: "Triggered for {{contactName}}", notificationType: "INFO" } }]);
    } else if (type === "CONDITION") {
      setSteps((s) => [...s, { type, name: "Condition Filter", config: { field: "amountInr", operator: "gte", value: 1000 } }]);
    } else if (type === "DELAY") {
      setSteps((s) => [...s, { type, name: "Wait / Delay", config: { delayMinutes: 60 } }]);
    }
  }

  function updateStepConfig(idx: number, patchCfg: Record<string, unknown>) {
    setSteps((prev) => prev.map((st, i) => (i === idx ? { ...st, config: { ...st.config, ...patchCfg } } : st)));
  }

  function removeStep(idx: number) {
    setSteps((prev) => prev.filter((_, i) => i !== idx));
  }

  if (isLoading || !data) return <Spinner />;

  const { summary, workflows, catalog } = data;
  const runs = runsData?.runs ?? [];

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <KpiBox label="Active Workflows" value={String(summary.activeWorkflows)} sub={`${summary.totalWorkflows} total`} accent="brand" />
        <KpiBox label="Total Runs" value={String(summary.totalRuns)} sub={`${summary.completedRuns} completed`} accent="emerald" />
        <KpiBox label="Completion Rate" value={`${summary.completionRatePct}%`} sub="Executed cleanly" accent="indigo" />
        <KpiBox label="Waiting / Delayed" value={String(summary.waitingRuns)} sub="Queued or quiet-hours" accent="amber" />
        <KpiBox label="Failed Runs" value={String(summary.failedRuns)} sub="Needs review" accent="red" />
      </div>

      {/* Header Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Event-Driven Workflows</h2>
          <p className="text-xs text-slate-500">Trigger multi-step WhatsApp, CRM tagging, follow-up tasks, delays & alerts with idempotency and IST quiet-hours protection.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href="/api/workflows/runs/export"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Download className="size-3.5" /> Export Runs CSV
          </a>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" /> New Workflow
          </Button>
        </div>
      </div>

      {/* Workflow List */}
      {workflows.length === 0 ? (
        <Card className="p-8 text-center">
          <Zap className="mx-auto size-8 text-brand-500" />
          <h3 className="mt-3 font-semibold text-slate-900 dark:text-white">No event workflows yet</h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            Create your first automated journey for new leads, paid invoices, store orders, or low ratings.
          </p>
          <Button size="sm" className="mt-4" onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" /> Create First Workflow
          </Button>
        </Card>
      ) : (
        <div className="grid gap-3">
          {workflows.map((wf) => {
            const triggerMeta = catalog.triggers.find((t) => t.type === wf.triggerType);
            const wfSteps = Array.isArray(wf.steps) ? wf.steps : [];
            return (
              <Card key={wf.id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-slate-900 dark:text-white">{wf.name}</h3>
                      <Badge color={wf.status === "ACTIVE" ? "green" : wf.status === "PAUSED" ? "amber" : "slate"}>
                        {wf.status}
                      </Badge>
                      <Badge color="brand">{triggerMeta?.label ?? wf.triggerType}</Badge>
                      <span className="text-xs text-slate-400">v{wf.version}</span>
                    </div>
                    {wf.description && <p className="mt-1 text-sm text-slate-500">{wf.description}</p>}

                    {/* Step pipeline badges */}
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
                      {wfSteps.map((st, idx) => (
                        <span
                          key={st.id || idx}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        >
                          <span className="text-slate-400">{idx + 1}.</span> {st.name || st.type}
                        </span>
                      ))}
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-500">
                      <span>Runs: <strong className="text-slate-700 dark:text-slate-200">{wf.totalRuns}</strong></span>
                      <span>Completed: <strong className="text-emerald-600">{wf.completedRuns}</strong></span>
                      <span>Failed: <strong className="text-red-600">{wf.failedRuns}</strong></span>
                      <span>Cap: {wf.maxRunsPerContactPerDay}/day</span>
                      <span>{wf.respectQuietHours ? "IST Quiet Hours On" : "24/7 Active"}</span>
                      {wf.lastTriggeredAt && <span>Last run {timeAgo(wf.lastTriggeredAt)}</span>}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setTestTarget(wf);
                        setLastTestRun(null);
                      }}
                    >
                      <Play className="size-3.5" /> Test / Run
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        toggleStatusMut.mutate({
                          id: wf.id,
                          nextStatus: wf.status === "ACTIVE" ? "PAUSED" : "ACTIVE",
                        })
                      }
                    >
                      {wf.status === "ACTIVE" ? <Pause className="size-3.5" /> : <Zap className="size-3.5" />}
                      {wf.status === "ACTIVE" ? "Pause" : "Activate"}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        if (window.confirm(`Delete workflow "${wf.name}"?`)) deleteMut.mutate(wf.id);
                      }}
                    >
                      <Trash2 className="size-3.5 text-red-500" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Recent Runs & Step Execution Logs */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
            <Activity className="size-4 text-brand-500" /> Recent Workflow Runs & Step Logs
          </h3>
          <span className="text-xs text-slate-400">Showing latest {runs.length} executions</span>
        </div>
        <Card>
          {runs.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">No workflow runs yet. Click &ldquo;Test / Run&rdquo; on any workflow to inspect step-by-step execution.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {runs.map((r) => {
                const expanded = expandedRunId === r.id;
                return (
                  <li key={r.id} className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => setExpandedRunId(expanded ? null : r.id)}
                      className="flex w-full flex-wrap items-center gap-2 text-left text-xs"
                    >
                      {expanded ? <ChevronDown className="size-4 text-slate-400" /> : <ChevronRight className="size-4 text-slate-400" />}
                      <Badge color={r.status === "COMPLETED" ? "green" : r.status === "WAITING" ? "amber" : r.status === "FAILED" ? "red" : "slate"}>
                        {r.status}
                      </Badge>
                      <span className="font-semibold text-slate-800 dark:text-slate-100">{r.workflow?.name ?? "Workflow"}</span>
                      <span className="text-slate-500">· {r.triggerEvent}</span>
                      <span className="text-slate-600 dark:text-slate-300">{r.contactName ?? r.contactPhone ?? "Contact"}</span>
                      <span className="text-slate-400">({r.stepLogs.length} steps)</span>
                      <span className="ml-auto text-slate-400">{timeAgo(r.startedAt)}</span>
                    </button>

                    {expanded && (
                      <div className="mt-3 space-y-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-900/60">
                        {r.error && <p className="text-xs font-medium text-red-600">Error: {r.error}</p>}
                        {r.stepLogs.length === 0 ? (
                          <p className="text-xs text-slate-500">No step logs recorded.</p>
                        ) : (
                          r.stepLogs.map((log) => (
                            <div
                              key={log.id}
                              className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                            >
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                                  {log.status === "SUCCESS" ? (
                                    <CheckCircle2 className="size-3.5 text-emerald-500" />
                                  ) : log.status === "WAITING" ? (
                                    <Clock className="size-3.5 text-amber-500" />
                                  ) : (
                                    <XCircle className="size-3.5 text-red-500" />
                                  )}
                                  Step {log.stepIndex + 1}: {log.stepType}
                                  <Badge color={log.status === "SUCCESS" ? "green" : log.status === "WAITING" ? "amber" : "slate"}>
                                    {log.status}
                                  </Badge>
                                </div>
                                {log.output && (
                                  <p className="font-mono text-[11px] text-slate-500 break-all">
                                    {JSON.stringify(log.output)}
                                  </p>
                                )}
                                {log.error && <p className="text-red-600">{log.error}</p>}
                              </div>
                              <span className="text-slate-400">{log.durationMs}ms</span>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {/* Create Workflow Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Event-Driven Workflow">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Workflow Name">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. New Lead Instant Welcome" />
            </Field>
            <Field label="Trigger Event">
              <Select value={triggerType} onChange={(e) => setTriggerType(e.target.value)}>
                {catalog.triggers.map((t) => (
                  <option key={t.type} value={t.type}>
                    {t.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <Field label="Description (optional)">
            <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Briefly describe what this automation achieves" />
          </Field>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Initial Status">
              <Select value={status} onChange={(e) => setStatus(e.target.value as "ACTIVE" | "DRAFT")}>
                <option value="ACTIVE">Active (Live)</option>
                <option value="DRAFT">Draft</option>
              </Select>
            </Field>
            <Field label="Max Runs / Contact / Day">
              <Input inputMode="numeric" value={maxRunsPerDay} onChange={(e) => setMaxRunsPerDay(e.target.value.replace(/\D/g, ""))} />
            </Field>
            <Field label="IST Quiet Hours (9PM–9AM)">
              <label className="mt-2 flex items-center gap-2 text-xs text-slate-600">
                <input type="checkbox" className="size-4 accent-brand-600" checked={respectQuietHours} onChange={(e) => setRespectQuietHours(e.target.checked)} />
                Defer overnight sends
              </label>
            </Field>
          </div>

          {/* Step sequence editor */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Steps ({steps.length})</span>
              <div className="flex flex-wrap gap-1">
                {["SEND_WHATSAPP", "ADD_CRM_TAG", "CREATE_FOLLOWUP_TASK", "CREATE_NOTIFICATION", "CONDITION", "DELAY"].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => addStep(t)}
                    className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    + {t.replace(/_/g, " ")}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
              {steps.map((st, idx) => (
                <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-semibold text-slate-800">
                      {idx + 1}. {st.type}
                    </span>
                    {steps.length > 1 && (
                      <button type="button" onClick={() => removeStep(idx)} className="text-red-500 hover:underline">
                        Remove
                      </button>
                    )}
                  </div>
                  {(st.type === "SEND_WHATSAPP" || st.type === "SEND_SMS") && (
                    <Input
                      value={String(st.config.message ?? "")}
                      onChange={(e) => updateStepConfig(idx, { message: e.target.value })}
                      placeholder="Message template with {{contactName}}, {{businessName}}"
                    />
                  )}
                  {st.type === "ADD_CRM_TAG" && (
                    <Input
                      value={String(st.config.tag ?? "")}
                      onChange={(e) => updateStepConfig(idx, { tag: e.target.value })}
                      placeholder="Tag name (e.g. vip, nurtured)"
                    />
                  )}
                  {st.type === "CREATE_FOLLOWUP_TASK" && (
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        value={String(st.config.taskTitle ?? "")}
                        onChange={(e) => updateStepConfig(idx, { taskTitle: e.target.value })}
                        placeholder="Task title"
                      />
                      <Input
                        inputMode="numeric"
                        value={String(st.config.dueInHours ?? 24)}
                        onChange={(e) => updateStepConfig(idx, { dueInHours: Number(e.target.value) || 24 })}
                        placeholder="Due in hours"
                      />
                    </div>
                  )}
                  {st.type === "CREATE_NOTIFICATION" && (
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        value={String(st.config.notificationTitle ?? "")}
                        onChange={(e) => updateStepConfig(idx, { notificationTitle: e.target.value })}
                        placeholder="Alert title"
                      />
                      <Input
                        value={String(st.config.message ?? "")}
                        onChange={(e) => updateStepConfig(idx, { message: e.target.value })}
                        placeholder="Alert body"
                      />
                    </div>
                  )}
                  {st.type === "CONDITION" && (
                    <div className="grid grid-cols-3 gap-2">
                      <Input
                        value={String(st.config.field ?? "amountInr")}
                        onChange={(e) => updateStepConfig(idx, { field: e.target.value })}
                        placeholder="Field (amountInr)"
                      />
                      <Select
                        value={String(st.config.operator ?? "gte")}
                        onChange={(e) => updateStepConfig(idx, { operator: e.target.value })}
                      >
                        <option value="eq">equals</option>
                        <option value="gte">&gt;=</option>
                        <option value="lte">&lt;=</option>
                        <option value="contains">contains</option>
                        <option value="exists">exists</option>
                      </Select>
                      <Input
                        value={String(st.config.value ?? "")}
                        onChange={(e) => updateStepConfig(idx, { value: e.target.value })}
                        placeholder="Value"
                      />
                    </div>
                  )}
                  {st.type === "DELAY" && (
                    <Input
                      inputMode="numeric"
                      value={String(st.config.delayMinutes ?? 60)}
                      onChange={(e) => updateStepConfig(idx, { delayMinutes: Number(e.target.value) || 15 })}
                      placeholder="Delay in minutes"
                    />
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => createMut.mutate()} loading={createMut.isPending} disabled={name.trim().length < 2}>
              Save Workflow
            </Button>
          </div>
        </div>
      </Modal>

      {/* Test / Manual Trigger Modal */}
      <Modal open={Boolean(testTarget)} onClose={() => setTestTarget(null)} title={`Run Workflow: ${testTarget?.name ?? ""}`}>
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Contact Name">
              <Input value={testContactName} onChange={(e) => setTestContactName(e.target.value)} />
            </Field>
            <Field label="Contact Phone">
              <Input value={testContactPhone} onChange={(e) => setTestContactPhone(e.target.value)} />
            </Field>
            <Field label="Sample Amount (₹)">
              <Input inputMode="numeric" value={testAmountInr} onChange={(e) => setTestAmountInr(e.target.value.replace(/\D/g, ""))} />
            </Field>
            <Field label="Sample Rating (1–5)">
              <Select value={testRating} onChange={(e) => setTestRating(e.target.value)}>
                {[5, 4, 3, 2, 1].map((r) => (
                  <option key={r} value={String(r)}>
                    {r} Star
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input type="checkbox" className="size-4 accent-brand-600" checked={testDryRun} onChange={(e) => setTestDryRun(e.target.checked)} />
            Dry-run simulation (logs step trace without sending live messages)
          </label>

          {lastTestRun && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs">
              <p className="font-semibold text-emerald-800">
                Run {lastTestRun.status} — {lastTestRun.stepLogs.length} step(s) executed
              </p>
              <div className="mt-2 space-y-1">
                {lastTestRun.stepLogs.map((l) => (
                  <div key={l.id} className="font-mono text-[11px] text-slate-700">
                    #{l.stepIndex + 1} [{l.stepType}] → {l.status} ({l.durationMs}ms)
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setTestTarget(null)}>
              Close
            </Button>
            <Button onClick={() => testTarget && triggerMut.mutate(testTarget.id)} loading={triggerMut.isPending}>
              <Play className="size-3.5" /> Execute Run
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function KpiBox({ label, value, sub, accent }: { label: string; value: string; sub: string; accent: string }) {
  const ring =
    accent === "emerald"
      ? "text-emerald-600"
      : accent === "amber"
        ? "text-amber-600"
        : accent === "red"
          ? "text-red-600"
          : "text-brand-600";
  return (
    <Card className="p-4">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={cx("mt-1 text-2xl font-bold", ring)}>{value}</p>
      <p className="mt-0.5 text-[11px] text-slate-400">{sub}</p>
    </Card>
  );
}
