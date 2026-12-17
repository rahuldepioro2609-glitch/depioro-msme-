import { useMutation } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bell,
  CalendarClock,
  CheckCircle2,
  Clock,
  Copy,
  GitBranch,
  Globe,
  MessageSquare,
  Play,
  Plus,
  Save,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tag,
  Trash2,
  XCircle,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import { patch, post } from "../lib/api";
import { Badge, Button, Card, Field, Input, Select, cx, errorText, useToast } from "./ui";

export interface BuilderWorkflowStep {
  id: string;
  type: string;
  name: string;
  config: Record<string, unknown>;
}

export interface BuilderWorkflowRecord {
  id: string;
  name: string;
  description: string | null;
  triggerType: string;
  triggerConfig: Record<string, unknown>;
  status: "DRAFT" | "ACTIVE" | "PAUSED" | "ARCHIVED";
  steps: BuilderWorkflowStep[];
  maxRunsPerContactPerDay: number;
  cooldownMinutes: number;
  respectQuietHours: boolean;
  version: number;
}

export interface BuilderCatalog {
  triggers: Array<{ type: string; label: string; description: string; category: string }>;
  steps: Array<{ type: string; label: string; description: string; kind: string }>;
  variables?: Array<{ key: string; token: string; label: string; example: string }>;
}

interface LintIssue {
  severity: "ERROR" | "WARNING";
  code: string;
  stepId?: string;
  stepIndex?: number;
  message: string;
}

interface ValidationReport {
  valid: boolean;
  score: number;
  errors: LintIssue[];
  warnings: LintIssue[];
  stats: {
    stepCount: number;
    actionCount: number;
    logicCount: number;
    timingCount: number;
    estimatedTotalDelayMinutes: number;
    referencedVariables: string[];
    unknownVariables: string[];
  };
}

interface SimulatedStepTrace {
  stepId: string;
  stepIndex: number;
  stepType: string;
  stepName: string;
  status: "EXECUTED" | "CONDITION_PASSED" | "CONDITION_BLOCKED" | "WAITING_DELAY" | "SKIPPED";
  preview: string;
  details: Record<string, unknown>;
}

interface SimulationResult {
  triggerMatched: boolean;
  finalStatus: "COMPLETED" | "WAITING" | "STOPPED_AT_CONDITION" | "FILTERED_OUT";
  executedSteps: number;
  skippedSteps: number;
  totalDelayMinutes: number;
  traces: SimulatedStepTrace[];
}

interface WorkflowVisualBuilderProps {
  initialWorkflow: BuilderWorkflowRecord | null;
  catalog: BuilderCatalog;
  onClose: () => void;
  onSaved: () => void;
}

const DEFAULT_VARIABLES = [
  { key: "contactName", token: "{{contactName}}", label: "Contact Name", example: "Aarav Sharma" },
  { key: "contactPhone", token: "{{contactPhone}}", label: "Contact Phone", example: "+919876543210" },
  { key: "businessName", token: "{{businessName}}", label: "Business Name", example: "Your Business" },
  { key: "amountInr", token: "{{amountInr}}", label: "Amount (INR)", example: "3500" },
  { key: "rating", token: "{{rating}}", label: "Review Rating", example: "5" },
  { key: "orderNumber", token: "{{orderNumber}}", label: "Order #", example: "ORD-1042" },
  { key: "invoiceNumber", token: "{{invoiceNumber}}", label: "Invoice #", example: "INV-2026-089" },
  { key: "source", token: "{{source}}", label: "Lead Source", example: "WHATSAPP" },
  { key: "tag", token: "{{tag}}", label: "Contact Tag", example: "vip" },
];

function makeStepId(): string {
  return `step_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function createDefaultStep(type: string): BuilderWorkflowStep {
  const id = makeStepId();
  switch (type) {
    case "SEND_WHATSAPP":
      return {
        id,
        type,
        name: "Send WhatsApp Message",
        config: {
          message: "Namaste {{contactName}}! Thank you for connecting with {{businessName}}.",
        },
      };
    case "SEND_SMS":
      return {
        id,
        type,
        name: "Send SMS Alert",
        config: {
          message: "Hi {{contactName}}, quick update from {{businessName}}.",
        },
      };
    case "ADD_CRM_TAG":
      return {
        id,
        type,
        name: "Add CRM Tag",
        config: { tag: "auto-nurtured" },
      };
    case "CREATE_FOLLOWUP_TASK":
      return {
        id,
        type,
        name: "Schedule Follow-Up",
        config: { taskTitle: "Call {{contactName}}", taskType: "CALL", dueInHours: 24 },
      };
    case "CREATE_NOTIFICATION":
      return {
        id,
        type,
        name: "Notify Business Owner",
        config: {
          notificationTitle: "Workflow Triggered",
          message: "{{contactName}} ({{contactPhone}}) reached this step.",
          notificationType: "INFO",
        },
      };
    case "CONDITION":
      return {
        id,
        type,
        name: "Check Condition",
        config: { field: "amountInr", operator: "gte", value: 1000 },
      };
    case "DELAY":
      return {
        id,
        type,
        name: "Wait / Delay",
        config: { delayMinutes: 60 },
      };
    case "WEBHOOK":
      return {
        id,
        type,
        name: "Call Webhook",
        config: { webhookUrl: "" },
      };
    default:
      return { id, type, name: type, config: {} };
  }
}

function stepIcon(type: string) {
  switch (type) {
    case "SEND_WHATSAPP":
      return MessageSquare;
    case "SEND_SMS":
      return Smartphone;
    case "ADD_CRM_TAG":
      return Tag;
    case "CREATE_FOLLOWUP_TASK":
      return CalendarClock;
    case "CREATE_NOTIFICATION":
      return Bell;
    case "CONDITION":
      return GitBranch;
    case "DELAY":
      return Clock;
    case "WEBHOOK":
      return Globe;
    default:
      return Zap;
  }
}

function summarizeStepPreview(step: BuilderWorkflowStep): string {
  const cfg = step.config ?? {};
  switch (step.type) {
    case "SEND_WHATSAPP":
    case "SEND_SMS": {
      const msg = String(cfg.message ?? "");
      return msg.length > 74 ? `${msg.slice(0, 74)}...` : msg || "Configure message template";
    }
    case "ADD_CRM_TAG":
      return cfg.tag ? `Apply tag #${String(cfg.tag)}` : "No tag selected";
    case "CREATE_FOLLOWUP_TASK":
      return `${String(cfg.taskTitle ?? "Follow up")} · due in ${String(cfg.dueInHours ?? 24)}h`;
    case "CREATE_NOTIFICATION":
      return String(cfg.notificationTitle ?? "Owner notification");
    case "CONDITION":
      return `If ${String(cfg.field ?? "?")} ${String(cfg.operator ?? "eq")} ${String(cfg.value ?? "")}`.trim();
    case "DELAY": {
      const mins = Number(cfg.delayMinutes ?? 0);
      if (mins >= 1440) return `Wait ${Math.round((mins / 1440) * 10) / 10} day(s) (${mins}m)`;
      if (mins >= 60) return `Wait ${Math.round((mins / 60) * 10) / 10} hour(s) (${mins}m)`;
      return `Wait ${mins} minute(s)`;
    }
    case "WEBHOOK":
      return String(cfg.webhookUrl || "Configure HTTPS webhook endpoint");
    default:
      return step.type;
  }
}

export function WorkflowVisualBuilder({
  initialWorkflow,
  catalog,
  onClose,
  onSaved,
}: WorkflowVisualBuilderProps) {
  const toast = useToast();
  const isEditing = Boolean(initialWorkflow);
  const variables = catalog.variables && catalog.variables.length > 0 ? catalog.variables : DEFAULT_VARIABLES;

  // Blueprint state
  const [name, setName] = useState(initialWorkflow?.name ?? "New Lead Welcome Journey");
  const [description, setDescription] = useState(initialWorkflow?.description ?? "");
  const [triggerType, setTriggerType] = useState(initialWorkflow?.triggerType ?? "LEAD_CREATED");
  const [status, setStatus] = useState<"DRAFT" | "ACTIVE" | "PAUSED">(
    initialWorkflow?.status === "ACTIVE" || initialWorkflow?.status === "PAUSED" ? initialWorkflow.status : "DRAFT",
  );
  const [maxRunsPerDay, setMaxRunsPerDay] = useState(String(initialWorkflow?.maxRunsPerContactPerDay ?? 3));
  const [cooldownMinutes, setCooldownMinutes] = useState(String(initialWorkflow?.cooldownMinutes ?? 60));
  const [respectQuietHours, setRespectQuietHours] = useState(initialWorkflow?.respectQuietHours ?? true);

  // Trigger filter fields
  const initCfg = initialWorkflow?.triggerConfig ?? {};
  const [filterSource, setFilterSource] = useState(String(initCfg.source ?? ""));
  const [filterStage, setFilterStage] = useState(String(initCfg.stageSlug ?? ""));
  const [filterTag, setFilterTag] = useState(String(initCfg.tag ?? ""));
  const [filterMinAmountInr, setFilterMinAmountInr] = useState(
    typeof initCfg.minAmountPaise === "number" ? String(Math.round(initCfg.minAmountPaise / 100)) : "",
  );
  const [filterMaxAmountInr, setFilterMaxAmountInr] = useState(
    typeof initCfg.maxAmountPaise === "number" ? String(Math.round(initCfg.maxAmountPaise / 100)) : "",
  );
  const [filterMinRating, setFilterMinRating] = useState(
    typeof initCfg.minRating === "number" ? String(initCfg.minRating) : "",
  );
  const [filterMaxRating, setFilterMaxRating] = useState(
    typeof initCfg.maxRating === "number" ? String(initCfg.maxRating) : "",
  );

  // Steps state
  const [steps, setSteps] = useState<BuilderWorkflowStep[]>(() => {
    if (initialWorkflow && Array.isArray(initialWorkflow.steps) && initialWorkflow.steps.length > 0) {
      return initialWorkflow.steps.map((s) => ({
        id: s.id || makeStepId(),
        type: s.type,
        name: s.name || s.type,
        config: { ...(s.config ?? {}) },
      }));
    }
    return [
      {
        id: makeStepId(),
        type: "SEND_WHATSAPP",
        name: "Instant WhatsApp Welcome",
        config: {
          message:
            "Namaste {{contactName}}! Thank you for contacting {{businessName}}. Humari team jaldi aapse baat karegi.",
        },
      },
      {
        id: makeStepId(),
        type: "CREATE_NOTIFICATION",
        name: "Alert Business Owner",
        config: {
          notificationTitle: "New Lead Workflow Triggered",
          message: "{{contactName}} ({{contactPhone}}) entered the funnel.",
          notificationType: "INFO",
        },
      },
    ];
  });

  // Selection & UI state
  const [selectedNode, setSelectedNode] = useState<"TRIGGER" | number>("TRIGGER");
  const [insertAtIndex, setInsertAtIndex] = useState<number | null>(null);
  const [inspectorTab, setInspectorTab] = useState<"CONFIG" | "SIMULATE" | "HEALTH">("CONFIG");

  // Validation & simulation state
  const [validation, setValidation] = useState<ValidationReport | null>(null);
  const [simulation, setSimulation] = useState<SimulationResult | null>(null);

  // Sample payload for zero-write simulator
  const [simName, setSimName] = useState("Aarav Sharma");
  const [simPhone, setSimPhone] = useState("+919876543210");
  const [simSource, setSimSource] = useState("WHATSAPP");
  const [simTag, setSimTag] = useState("vip");
  const [simAmountInr, setSimAmountInr] = useState("3500");
  const [simRating, setSimRating] = useState("5");
  const [simOrderNumber, setSimOrderNumber] = useState("ORD-1042");
  const [simInvoiceNumber, setSimInvoiceNumber] = useState("INV-2026-089");

  function buildTriggerConfigPayload(): Record<string, unknown> {
    const cfg: Record<string, unknown> = {};
    if (filterSource.trim()) cfg.source = filterSource.trim();
    if (filterStage.trim()) cfg.stageSlug = filterStage.trim();
    if (filterTag.trim()) cfg.tag = filterTag.trim();
    if (filterMinAmountInr.trim()) cfg.minAmountPaise = Math.round(Number(filterMinAmountInr) * 100);
    if (filterMaxAmountInr.trim()) cfg.maxAmountPaise = Math.round(Number(filterMaxAmountInr) * 100);
    if (filterMinRating.trim()) cfg.minRating = Number(filterMinRating);
    if (filterMaxRating.trim()) cfg.maxRating = Number(filterMaxRating);
    return cfg;
  }

  const validateMut = useMutation({
    mutationFn: () =>
      post<{ validation: ValidationReport }>("/workflows/validate", {
        triggerType,
        triggerConfig: buildTriggerConfigPayload(),
        steps,
      }),
    onSuccess: (res) => {
      setValidation(res.validation);
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const simulateMut = useMutation({
    mutationFn: () =>
      post<{ validation: ValidationReport; simulation: SimulationResult }>("/workflows/simulate", {
        triggerType,
        triggerConfig: buildTriggerConfigPayload(),
        steps,
        samplePayload: {
          contactName: simName.trim() || "Aarav Sharma",
          contactPhone: simPhone.trim() || "+919876543210",
          source: simSource.trim() || "WHATSAPP",
          tag: simTag.trim() || undefined,
          amountInr: Number(simAmountInr) || 0,
          rating: Number(simRating) || 5,
          orderNumber: simOrderNumber.trim() || "ORD-1042",
          invoiceNumber: simInvoiceNumber.trim() || "INV-2026-089",
        },
      }),
    onSuccess: (res) => {
      setValidation(res.validation);
      setSimulation(res.simulation);
      setInspectorTab("SIMULATE");
      toast(`Simulation complete: ${res.simulation.finalStatus.replace(/_/g, " ")}`);
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const saveMut = useMutation({
    mutationFn: () => {
      const payload = {
        name: name.trim(),
        description: description.trim() || null,
        triggerType,
        triggerConfig: buildTriggerConfigPayload(),
        status,
        steps,
        maxRunsPerContactPerDay: Math.max(1, Number(maxRunsPerDay) || 3),
        cooldownMinutes: Math.max(0, Number(cooldownMinutes) || 0),
        respectQuietHours,
      };
      if (initialWorkflow) {
        return patch(`/workflows/${initialWorkflow.id}`, payload);
      }
      return post("/workflows", payload);
    },
    onSuccess: () => {
      toast(isEditing ? "Workflow updated" : "Workflow saved");
      onSaved();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  // Run initial validation once on mount
  useEffect(() => {
    validateMut.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function addStepAt(type: string, index?: number) {
    if (steps.length >= 20) {
      toast("Maximum 20 steps allowed per workflow", "error");
      return;
    }
    const next = createDefaultStep(type);
    const targetIdx = typeof index === "number" ? index : steps.length;
    setSteps((prev) => [...prev.slice(0, targetIdx), next, ...prev.slice(targetIdx)]);
    setSelectedNode(targetIdx);
    setInsertAtIndex(null);
    setInspectorTab("CONFIG");
    setSimulation(null);
  }

  function moveStep(idx: number, direction: -1 | 1) {
    const nextIdx = idx + direction;
    if (nextIdx < 0 || nextIdx >= steps.length) return;
    setSteps((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
    setSelectedNode(nextIdx);
    setSimulation(null);
  }

  function duplicateStep(idx: number) {
    if (steps.length >= 20) {
      toast("Maximum 20 steps allowed per workflow", "error");
      return;
    }
    const src = steps[idx];
    const clone: BuilderWorkflowStep = {
      id: makeStepId(),
      type: src.type,
      name: `${src.name} (Copy)`,
      config: { ...src.config },
    };
    setSteps((prev) => [...prev.slice(0, idx + 1), clone, ...prev.slice(idx + 1)]);
    setSelectedNode(idx + 1);
    setSimulation(null);
  }

  function removeStep(idx: number) {
    if (steps.length <= 1) {
      toast("Workflow must have at least 1 step", "error");
      return;
    }
    setSteps((prev) => prev.filter((_, i) => i !== idx));
    if (selectedNode === idx) {
      setSelectedNode(idx > 0 ? idx - 1 : "TRIGGER");
    } else if (typeof selectedNode === "number" && selectedNode > idx) {
      setSelectedNode(selectedNode - 1);
    }
    setSimulation(null);
  }

  function updateStep(idx: number, patchObj: Partial<BuilderWorkflowStep>) {
    setSteps((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patchObj } : s)));
    setSimulation(null);
  }

  function updateStepConfig(idx: number, patchCfg: Record<string, unknown>) {
    setSteps((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, config: { ...s.config, ...patchCfg } } : s)),
    );
    setSimulation(null);
  }

  function insertVariableToken(token: string) {
    if (typeof selectedNode !== "number") {
      navigator.clipboard?.writeText(token).catch(() => {});
      toast(`Copied ${token} — select a message or task step to auto-insert`);
      return;
    }
    const step = steps[selectedNode];
    if (!step) return;
    if (step.type === "SEND_WHATSAPP" || step.type === "SEND_SMS" || step.type === "CREATE_NOTIFICATION") {
      const current = String(step.config.message ?? "");
      updateStepConfig(selectedNode, { message: current ? `${current} ${token}` : token });
      toast(`Inserted ${token}`);
    } else if (step.type === "CREATE_FOLLOWUP_TASK") {
      const current = String(step.config.taskTitle ?? "");
      updateStepConfig(selectedNode, { taskTitle: current ? `${current} ${token}` : token });
      toast(`Inserted ${token}`);
    } else {
      navigator.clipboard?.writeText(token).catch(() => {});
      toast(`Copied ${token}`);
    }
  }

  const triggerMeta = catalog.triggers.find((t) => t.type === triggerType);
  const selectedStep = typeof selectedNode === "number" ? steps[selectedNode] : null;
  const totalDelayMins = steps.reduce(
    (sum, s) => sum + (s.type === "DELAY" ? Number(s.config.delayMinutes ?? 0) : 0),
    0,
  );

  const groupedPalette = {
    ACTION: catalog.steps.filter((s) => s.kind === "ACTION"),
    LOGIC: catalog.steps.filter((s) => s.kind === "LOGIC"),
    TIMING: catalog.steps.filter((s) => s.kind === "TIMING"),
  };

  return (
    <div className="space-y-4">
      {/* Top Studio Header Bar */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
            <Button size="sm" variant="secondary" onClick={onClose}>
              <ArrowLeft className="size-3.5" /> Back
            </Button>
            <div className="min-w-[220px] flex-1">
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Workflow name..."
                className="font-semibold"
              />
            </div>
            <Select
              value={status}
              onChange={(e) => setStatus(e.target.value as "DRAFT" | "ACTIVE" | "PAUSED")}
              className="w-32"
            >
              <option value="DRAFT">Draft</option>
              <option value="ACTIVE">Active (Live)</option>
              <option value="PAUSED">Paused</option>
            </Select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {validation && (
              <button
                type="button"
                onClick={() => setInspectorTab("HEALTH")}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold",
                  validation.valid && validation.warnings.length === 0
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : validation.valid
                      ? "border-amber-200 bg-amber-50 text-amber-700"
                      : "border-red-200 bg-red-50 text-red-700",
                )}
              >
                <ShieldCheck className="size-3.5" />
                Health {validation.score}/100
              </button>
            )}
            <Button
              size="sm"
              variant="secondary"
              onClick={() => validateMut.mutate()}
              loading={validateMut.isPending}
            >
              <Sparkles className="size-3.5" /> Lint
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => simulateMut.mutate()}
              loading={simulateMut.isPending}
            >
              <Play className="size-3.5" /> Simulate
            </Button>
            <Button
              size="sm"
              onClick={() => saveMut.mutate()}
              loading={saveMut.isPending}
              disabled={name.trim().length < 2 || steps.length === 0}
            >
              <Save className="size-3.5" /> {isEditing ? "Save Changes" : "Save Workflow"}
            </Button>
          </div>
        </div>
      </Card>

      {/* 3-Pane Visual Studio */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* LEFT PANE: Node Library & Variable Chips */}
        <Card className="p-4 lg:col-span-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Node Library</h3>
          <p className="mt-0.5 text-[11px] text-slate-400">Click any node to add it to your journey canvas.</p>

          <div className="mt-3 space-y-4">
            {(["ACTION", "LOGIC", "TIMING"] as const).map((group) => (
              <div key={group} className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {group === "ACTION" ? "Actions" : group === "LOGIC" ? "Branching Logic" : "Timing & Delays"}
                </p>
                {groupedPalette[group].map((item) => {
                  const Icon = stepIcon(item.type);
                  return (
                    <button
                      key={item.type}
                      type="button"
                      onClick={() =>
                        addStepAt(
                          item.type,
                          typeof selectedNode === "number" ? selectedNode + 1 : steps.length,
                        )
                      }
                      className="flex w-full items-start gap-2.5 rounded-xl border border-slate-200/80 bg-white p-2.5 text-left transition hover:border-brand-400 hover:bg-brand-50/40 dark:border-slate-700 dark:bg-slate-800/60"
                    >
                      <span
                        className={cx(
                          "mt-0.5 rounded-lg p-1.5",
                          group === "LOGIC"
                            ? "bg-violet-100 text-violet-700"
                            : group === "TIMING"
                              ? "bg-amber-100 text-amber-700"
                              : "bg-brand-100 text-brand-700",
                        )}
                      >
                        <Icon className="size-3.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">{item.label}</p>
                        <p className="line-clamp-2 text-[11px] text-slate-500">{item.description}</p>
                      </div>
                      <Plus className="mt-1 size-3.5 shrink-0 text-slate-400" />
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          {/* Merge Variables */}
          <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Merge Variables
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">Click to insert into selected step.</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {variables.map((v) => (
                <button
                  key={v.key}
                  type="button"
                  onClick={() => insertVariableToken(v.token)}
                  title={`${v.label} (e.g. ${v.example})`}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-700 hover:border-brand-400 hover:bg-brand-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {v.token}
                </button>
              ))}
            </div>
          </div>
        </Card>

        {/* CENTER PANE: Visual Blueprint Flow Canvas */}
        <div
          className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-900/50 lg:col-span-5"
          style={{
            backgroundImage: "radial-gradient(rgba(148,163,184,0.28) 1px, transparent 1px)",
            backgroundSize: "16px 16px",
          }}
        >
          <div className="mx-auto flex max-w-md flex-col items-center">
            {/* TRIGGER NODE */}
            <button
              type="button"
              onClick={() => {
                setSelectedNode("TRIGGER");
                setInspectorTab("CONFIG");
              }}
              className={cx(
                "w-full rounded-2xl border-2 bg-white p-4 text-left shadow-sm transition dark:bg-slate-900",
                selectedNode === "TRIGGER"
                  ? "border-brand-500 ring-4 ring-brand-500/15"
                  : "border-emerald-300/80 hover:border-brand-400",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                  <Zap className="size-3" /> Trigger
                </span>
                <span className="text-[11px] text-slate-400">{triggerMeta?.category ?? "EVENT"}</span>
              </div>
              <p className="mt-2 text-sm font-bold text-slate-900 dark:text-white">
                {triggerMeta?.label ?? triggerType}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">{triggerMeta?.description}</p>
              <div className="mt-2 flex flex-wrap gap-1">
                {filterSource && <Badge color="brand">Source: {filterSource}</Badge>}
                {filterTag && <Badge color="brand">Tag: #{filterTag}</Badge>}
                {filterMinAmountInr && <Badge color="green">Min ₹{filterMinAmountInr}</Badge>}
                {filterMaxAmountInr && <Badge color="green">Max ₹{filterMaxAmountInr}</Badge>}
                {filterMinRating && <Badge color="amber">Rating &gt;= {filterMinRating}★</Badge>}
                {filterMaxRating && <Badge color="amber">Rating &lt;= {filterMaxRating}★</Badge>}
                {simulation && !simulation.triggerMatched && (
                  <Badge color="red">Filtered Out in Simulation</Badge>
                )}
              </div>
            </button>

            {/* STEP NODES */}
            {steps.map((step, idx) => {
              const Icon = stepIcon(step.type);
              const isSelected = selectedNode === idx;
              const stepErrors = validation?.errors.filter((e) => e.stepIndex === idx) ?? [];
              const stepWarnings = validation?.warnings.filter((w) => w.stepIndex === idx) ?? [];
              const trace = simulation?.traces[idx];
              const prevWasCondition = idx > 0 && steps[idx - 1].type === "CONDITION";

              const borderTone =
                stepErrors.length > 0
                  ? "border-red-400"
                  : step.type === "CONDITION"
                    ? "border-violet-300/90"
                    : step.type === "DELAY"
                      ? "border-amber-300/90"
                      : "border-slate-200 dark:border-slate-700";

              return (
                <div key={step.id} className="flex w-full flex-col items-center">
                  {/* Connector + inline insert button */}
                  <div className="relative flex flex-col items-center py-1.5">
                    <div className="h-3 w-0.5 bg-slate-300 dark:bg-slate-600" />
                    {prevWasCondition && (
                      <span className="mb-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                        If True
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setInsertAtIndex(insertAtIndex === idx ? null : idx)}
                      title="Insert step here"
                      className="flex size-5 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-500 shadow-xs transition hover:border-brand-500 hover:bg-brand-50 hover:text-brand-600 dark:border-slate-600 dark:bg-slate-800"
                    >
                      <Plus className="size-3" />
                    </button>
                    {insertAtIndex === idx && (
                      <div className="mt-1.5 flex flex-wrap justify-center gap-1 rounded-xl border border-slate-200 bg-white p-2 shadow-md dark:border-slate-700 dark:bg-slate-800">
                        {catalog.steps.map((cat) => (
                          <button
                            key={cat.type}
                            type="button"
                            onClick={() => addStepAt(cat.type, idx)}
                            className="rounded-lg bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-brand-100 hover:text-brand-700 dark:bg-slate-700 dark:text-slate-200"
                          >
                            + {cat.label}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="h-3 w-0.5 bg-slate-300 dark:bg-slate-600" />
                  </div>

                  {/* Node Card */}
                  <div
                    onClick={() => {
                      setSelectedNode(idx);
                      setInspectorTab("CONFIG");
                    }}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        setSelectedNode(idx);
                        setInspectorTab("CONFIG");
                      }
                    }}
                    className={cx(
                      "w-full cursor-pointer rounded-2xl border-2 bg-white p-3.5 text-left shadow-sm transition dark:bg-slate-900",
                      isSelected ? "border-brand-500 ring-4 ring-brand-500/15" : borderTone,
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={cx(
                            "rounded-lg p-1.5",
                            step.type === "CONDITION"
                              ? "bg-violet-100 text-violet-700"
                              : step.type === "DELAY"
                                ? "bg-amber-100 text-amber-700"
                                : "bg-brand-100 text-brand-700",
                          )}
                        >
                          <Icon className="size-3.5" />
                        </span>
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Step {idx + 1} · {step.type.replace(/_/g, " ")}
                          </p>
                          <p className="text-sm font-semibold text-slate-900 dark:text-white">{step.name}</p>
                        </div>
                      </div>

                      {/* Inline Node Actions */}
                      <div
                        className="flex items-center gap-0.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveStep(idx, -1)}
                          title="Move up"
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                        >
                          <ArrowUp className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === steps.length - 1}
                          onClick={() => moveStep(idx, 1)}
                          title="Move down"
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                        >
                          <ArrowDown className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => duplicateStep(idx)}
                          title="Duplicate step"
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Copy className="size-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeStep(idx)}
                          title="Remove step"
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </div>

                    <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                      {summarizeStepPreview(step)}
                    </p>

                    {/* Branch indicator for CONDITION */}
                    {step.type === "CONDITION" && (
                      <div className="mt-2 flex items-center justify-between rounded-lg bg-violet-50/70 px-2.5 py-1 text-[11px] font-medium text-violet-700 dark:bg-violet-950/40 dark:text-violet-300">
                        <span>True → Continue to Step {idx + 2}</span>
                        <span>False → Exit Journey</span>
                      </div>
                    )}

                    {/* Lint & Simulation badges */}
                    {(stepErrors.length > 0 || stepWarnings.length > 0 || trace) && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        {stepErrors.length > 0 && (
                          <Badge color="red">{stepErrors.length} error(s)</Badge>
                        )}
                        {stepWarnings.length > 0 && (
                          <Badge color="amber">{stepWarnings.length} warning(s)</Badge>
                        )}
                        {trace && (
                          <Badge
                            color={
                              trace.status === "EXECUTED" || trace.status === "CONDITION_PASSED"
                                ? "green"
                                : trace.status === "WAITING_DELAY"
                                  ? "amber"
                                  : trace.status === "CONDITION_BLOCKED"
                                    ? "red"
                                    : "slate"
                            }
                          >
                            Sim: {trace.status.replace(/_/g, " ")}
                          </Badge>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Final Connector + End Node */}
            <div className="h-6 w-0.5 bg-slate-300 dark:bg-slate-600" />
            <div className="flex w-full items-center justify-between rounded-2xl border border-dashed border-slate-300 bg-white/80 px-4 py-3 text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/60">
              <span className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
                <CheckCircle2 className="size-4 text-emerald-500" /> Journey Complete
              </span>
              <span>
                {steps.length} step(s) · {totalDelayMins}m delay
              </span>
            </div>
          </div>
        </div>

        {/* RIGHT PANE: Inspector (Config | Simulate | Health) */}
        <Card className="p-4 lg:col-span-4">
          <div className="mb-4 flex rounded-xl bg-slate-100 p-1 text-xs font-semibold dark:bg-slate-800">
            {(["CONFIG", "SIMULATE", "HEALTH"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setInspectorTab(tab)}
                className={cx(
                  "flex-1 rounded-lg py-1.5 transition",
                  inspectorTab === tab
                    ? "bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white"
                    : "text-slate-500 hover:text-slate-700",
                )}
              >
                {tab === "CONFIG" ? "Node Config" : tab === "SIMULATE" ? "Simulator" : "Health & Lint"}
              </button>
            ))}
          </div>

          {/* TAB 1: NODE CONFIG */}
          {inspectorTab === "CONFIG" && (
            <div className="space-y-4">
              {selectedNode === "TRIGGER" ? (
                <>
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Trigger & Guardrails
                    </h4>
                    <p className="text-xs text-slate-500">
                      Configure which event starts this workflow and optional entry filters.
                    </p>
                  </div>

                  <Field label="Trigger Event">
                    <Select value={triggerType} onChange={(e) => setTriggerType(e.target.value)}>
                      {catalog.triggers.map((t) => (
                        <option key={t.type} value={t.type}>
                          {t.label}
                        </option>
                      ))}
                    </Select>
                  </Field>

                  <Field label="Description">
                    <Input
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="What business goal does this workflow automate?"
                    />
                  </Field>

                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 space-y-2.5 dark:border-slate-700 dark:bg-slate-800/40">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Optional Entry Filters
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="Lead Source">
                        <Input
                          value={filterSource}
                          onChange={(e) => setFilterSource(e.target.value)}
                          placeholder="e.g. WHATSAPP"
                        />
                      </Field>
                      <Field label="Contact Tag">
                        <Input
                          value={filterTag}
                          onChange={(e) => setFilterTag(e.target.value)}
                          placeholder="e.g. vip"
                        />
                      </Field>
                      <Field label="Min Amount (₹)">
                        <Input
                          inputMode="numeric"
                          value={filterMinAmountInr}
                          onChange={(e) => setFilterMinAmountInr(e.target.value.replace(/\D/g, ""))}
                          placeholder="e.g. 1000"
                        />
                      </Field>
                      <Field label="Max Amount (₹)">
                        <Input
                          inputMode="numeric"
                          value={filterMaxAmountInr}
                          onChange={(e) => setFilterMaxAmountInr(e.target.value.replace(/\D/g, ""))}
                          placeholder="optional"
                        />
                      </Field>
                      <Field label="Min Rating (1–5)">
                        <Input
                          inputMode="numeric"
                          value={filterMinRating}
                          onChange={(e) => setFilterMinRating(e.target.value.replace(/[^1-5]/g, "").slice(0, 1))}
                          placeholder="e.g. 4"
                        />
                      </Field>
                      <Field label="Max Rating (1–5)">
                        <Input
                          inputMode="numeric"
                          value={filterMaxRating}
                          onChange={(e) => setFilterMaxRating(e.target.value.replace(/[^1-5]/g, "").slice(0, 1))}
                          placeholder="e.g. 3"
                        />
                      </Field>
                    </div>
                    <Field label="Pipeline Stage Slug">
                      <Input
                        value={filterStage}
                        onChange={(e) => setFilterStage(e.target.value)}
                        placeholder="e.g. proposal-sent"
                      />
                    </Field>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Max Runs / Day">
                      <Input
                        inputMode="numeric"
                        value={maxRunsPerDay}
                        onChange={(e) => setMaxRunsPerDay(e.target.value.replace(/\D/g, ""))}
                      />
                    </Field>
                    <Field label="Cooldown (mins)">
                      <Input
                        inputMode="numeric"
                        value={cooldownMinutes}
                        onChange={(e) => setCooldownMinutes(e.target.value.replace(/\D/g, ""))}
                      />
                    </Field>
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      className="size-4 accent-brand-600"
                      checked={respectQuietHours}
                      onChange={(e) => setRespectQuietHours(e.target.checked)}
                    />
                    Respect IST Quiet Hours (9 PM – 9 AM)
                  </label>
                </>
              ) : selectedStep ? (
                <>
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Step {(selectedNode as number) + 1} Inspector
                      </h4>
                      <p className="text-xs text-slate-500">{selectedStep.type.replace(/_/g, " ")}</p>
                    </div>
                    <Badge color="brand">#{selectedStep.id.slice(-4)}</Badge>
                  </div>

                  <Field label="Step Label">
                    <Input
                      value={selectedStep.name}
                      onChange={(e) => updateStep(selectedNode as number, { name: e.target.value })}
                    />
                  </Field>

                  {(selectedStep.type === "SEND_WHATSAPP" || selectedStep.type === "SEND_SMS") && (
                    <Field label="Message Template">
                      <textarea
                        rows={4}
                        value={String(selectedStep.config.message ?? "")}
                        onChange={(e) =>
                          updateStepConfig(selectedNode as number, { message: e.target.value })
                        }
                        placeholder="Write your message using {{contactName}}, {{businessName}}..."
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </Field>
                  )}

                  {selectedStep.type === "ADD_CRM_TAG" && (
                    <Field label="CRM Tag">
                      <Input
                        value={String(selectedStep.config.tag ?? "")}
                        onChange={(e) =>
                          updateStepConfig(selectedNode as number, { tag: e.target.value })
                        }
                        placeholder="e.g. vip, repeat-buyer, follow-up"
                      />
                    </Field>
                  )}

                  {selectedStep.type === "CREATE_FOLLOWUP_TASK" && (
                    <div className="space-y-3">
                      <Field label="Task Title">
                        <Input
                          value={String(selectedStep.config.taskTitle ?? "")}
                          onChange={(e) =>
                            updateStepConfig(selectedNode as number, { taskTitle: e.target.value })
                          }
                        />
                      </Field>
                      <div className="grid grid-cols-2 gap-2">
                        <Field label="Task Type">
                          <Select
                            value={String(selectedStep.config.taskType ?? "CALL")}
                            onChange={(e) =>
                              updateStepConfig(selectedNode as number, { taskType: e.target.value })
                            }
                          >
                            <option value="CALL">Phone Call</option>
                            <option value="WHATSAPP">WhatsApp</option>
                            <option value="MEETING">Meeting</option>
                            <option value="EMAIL">Email</option>
                          </Select>
                        </Field>
                        <Field label="Due In (Hours)">
                          <Input
                            inputMode="numeric"
                            value={String(selectedStep.config.dueInHours ?? 24)}
                            onChange={(e) =>
                              updateStepConfig(selectedNode as number, {
                                dueInHours: Math.max(1, Number(e.target.value) || 24),
                              })
                            }
                          />
                        </Field>
                      </div>
                    </div>
                  )}

                  {selectedStep.type === "CREATE_NOTIFICATION" && (
                    <div className="space-y-3">
                      <Field label="Notification Title">
                        <Input
                          value={String(selectedStep.config.notificationTitle ?? "")}
                          onChange={(e) =>
                            updateStepConfig(selectedNode as number, {
                              notificationTitle: e.target.value,
                            })
                          }
                        />
                      </Field>
                      <Field label="Notification Body">
                        <textarea
                          rows={3}
                          value={String(selectedStep.config.message ?? "")}
                          onChange={(e) =>
                            updateStepConfig(selectedNode as number, { message: e.target.value })
                          }
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                        />
                      </Field>
                      <Field label="Severity">
                        <Select
                          value={String(selectedStep.config.notificationType ?? "INFO")}
                          onChange={(e) =>
                            updateStepConfig(selectedNode as number, {
                              notificationType: e.target.value,
                            })
                          }
                        >
                          <option value="INFO">Info</option>
                          <option value="SUCCESS">Success</option>
                          <option value="WARNING">Warning</option>
                          <option value="ALERT">Alert</option>
                        </Select>
                      </Field>
                    </div>
                  )}

                  {selectedStep.type === "CONDITION" && (
                    <div className="space-y-3">
                      <Field label="Field to Check">
                        <Select
                          value={String(selectedStep.config.field ?? "amountInr")}
                          onChange={(e) =>
                            updateStepConfig(selectedNode as number, { field: e.target.value })
                          }
                        >
                          <option value="amountInr">amountInr (Order / Invoice ₹)</option>
                          <option value="rating">rating (Review Stars 1–5)</option>
                          <option value="source">source (Lead Source)</option>
                          <option value="tag">tag (Contact Tag)</option>
                          <option value="contactPhone">contactPhone</option>
                          <option value="contactName">contactName</option>
                        </Select>
                      </Field>
                      <div className="grid grid-cols-2 gap-2">
                        <Field label="Operator">
                          <Select
                            value={String(selectedStep.config.operator ?? "gte")}
                            onChange={(e) =>
                              updateStepConfig(selectedNode as number, { operator: e.target.value })
                            }
                          >
                            <option value="eq">equals (=)</option>
                            <option value="neq">not equals (!=)</option>
                            <option value="gte">greater or equal (&gt;=)</option>
                            <option value="lte">less or equal (&lt;=)</option>
                            <option value="contains">contains</option>
                            <option value="exists">exists</option>
                          </Select>
                        </Field>
                        <Field label="Target Value">
                          <Input
                            value={String(selectedStep.config.value ?? "")}
                            onChange={(e) =>
                              updateStepConfig(selectedNode as number, { value: e.target.value })
                            }
                          />
                        </Field>
                      </div>
                    </div>
                  )}

                  {selectedStep.type === "DELAY" && (
                    <div className="space-y-3">
                      <Field label="Delay Duration (Minutes)">
                        <Input
                          inputMode="numeric"
                          value={String(selectedStep.config.delayMinutes ?? 60)}
                          onChange={(e) =>
                            updateStepConfig(selectedNode as number, {
                              delayMinutes: Math.max(1, Number(e.target.value) || 15),
                            })
                          }
                        />
                      </Field>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { label: "15m", mins: 15 },
                          { label: "1h", mins: 60 },
                          { label: "6h", mins: 360 },
                          { label: "24h", mins: 1440 },
                          { label: "3d", mins: 4320 },
                        ].map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() =>
                              updateStepConfig(selectedNode as number, { delayMinutes: preset.mins })
                            }
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-amber-50 hover:border-amber-300"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {selectedStep.type === "WEBHOOK" && (
                    <Field label="HTTPS Webhook Endpoint">
                      <Input
                        value={String(selectedStep.config.webhookUrl ?? "")}
                        onChange={(e) =>
                          updateStepConfig(selectedNode as number, { webhookUrl: e.target.value })
                        }
                        placeholder="Enter your HTTPS webhook endpoint"
                      />
                    </Field>
                  )}
                </>
              ) : null}
            </div>
          )}

          {/* TAB 2: ZERO-WRITE SIMULATOR */}
          {inspectorTab === "SIMULATE" && (
            <div className="space-y-3">
              <p className="text-xs text-slate-500">
                Test your draft workflow in memory with zero database writes or live messages sent.
              </p>

              <div className="grid grid-cols-2 gap-2">
                <Field label="Contact Name">
                  <Input value={simName} onChange={(e) => setSimName(e.target.value)} />
                </Field>
                <Field label="Phone">
                  <Input value={simPhone} onChange={(e) => setSimPhone(e.target.value)} />
                </Field>
                <Field label="Amount (₹)">
                  <Input
                    inputMode="numeric"
                    value={simAmountInr}
                    onChange={(e) => setSimAmountInr(e.target.value.replace(/\D/g, ""))}
                  />
                </Field>
                <Field label="Rating (1–5)">
                  <Select value={simRating} onChange={(e) => setSimRating(e.target.value)}>
                    {[5, 4, 3, 2, 1].map((r) => (
                      <option key={r} value={String(r)}>
                        {r} Star
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Source">
                  <Input value={simSource} onChange={(e) => setSimSource(e.target.value)} />
                </Field>
                <Field label="Tag">
                  <Input value={simTag} onChange={(e) => setSimTag(e.target.value)} />
                </Field>
                <Field label="Order #">
                  <Input value={simOrderNumber} onChange={(e) => setSimOrderNumber(e.target.value)} />
                </Field>
                <Field label="Invoice #">
                  <Input
                    value={simInvoiceNumber}
                    onChange={(e) => setSimInvoiceNumber(e.target.value)}
                  />
                </Field>
              </div>

              <Button
                size="sm"
                className="w-full"
                onClick={() => simulateMut.mutate()}
                loading={simulateMut.isPending}
              >
                <Play className="size-3.5" /> Run Zero-Write Simulation
              </Button>

              {simulation && (
                <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">Outcome</span>
                    <Badge
                      color={
                        simulation.finalStatus === "COMPLETED"
                          ? "green"
                          : simulation.finalStatus === "WAITING"
                            ? "amber"
                            : "red"
                      }
                    >
                      {simulation.finalStatus.replace(/_/g, " ")}
                    </Badge>
                  </div>
                  <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                    {simulation.traces.map((tr) => (
                      <div
                        key={tr.stepId}
                        className="rounded-xl border border-slate-200/80 bg-slate-50 p-2.5 text-xs dark:border-slate-700 dark:bg-slate-800/50"
                      >
                        <div className="flex items-center justify-between gap-2 font-semibold text-slate-800 dark:text-slate-100">
                          <span>
                            #{tr.stepIndex + 1} {tr.stepName}
                          </span>
                          <Badge
                            color={
                              tr.status === "EXECUTED" || tr.status === "CONDITION_PASSED"
                                ? "green"
                                : tr.status === "WAITING_DELAY"
                                  ? "amber"
                                  : tr.status === "CONDITION_BLOCKED"
                                    ? "red"
                                    : "slate"
                            }
                          >
                            {tr.status.replace(/_/g, " ")}
                          </Badge>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                          {tr.preview}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: HEALTH & LINT */}
          {inspectorTab === "HEALTH" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-500">Blueprint Quality Score</p>
                  <p className="text-2xl font-bold text-slate-900 dark:text-white">
                    {validation ? `${validation.score}/100` : "—"}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => validateMut.mutate()}
                  loading={validateMut.isPending}
                >
                  Re-check
                </Button>
              </div>

              {validation && (
                <>
                  <div className="grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="rounded-xl bg-slate-50 p-2 dark:bg-slate-800">
                      <p className="font-bold text-slate-900 dark:text-white">
                        {validation.stats.actionCount}
                      </p>
                      <p className="text-[10px] text-slate-500">Actions</p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2 dark:bg-slate-800">
                      <p className="font-bold text-slate-900 dark:text-white">
                        {validation.stats.logicCount}
                      </p>
                      <p className="text-[10px] text-slate-500">Conditions</p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-2 dark:bg-slate-800">
                      <p className="font-bold text-slate-900 dark:text-white">
                        {validation.stats.estimatedTotalDelayMinutes}m
                      </p>
                      <p className="text-[10px] text-slate-500">Total Delay</p>
                    </div>
                  </div>

                  {validation.errors.length === 0 && validation.warnings.length === 0 ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                      <p className="flex items-center gap-1.5 font-semibold">
                        <CheckCircle2 className="size-4" /> Blueprint passed all checks
                      </p>
                      <p className="mt-1">Ready to publish live with zero errors or warnings.</p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {validation.errors.map((err, i) => (
                        <button
                          key={`err-${i}`}
                          type="button"
                          onClick={() => {
                            if (typeof err.stepIndex === "number") {
                              setSelectedNode(err.stepIndex);
                              setInspectorTab("CONFIG");
                            }
                          }}
                          className="flex w-full items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-2.5 text-left text-xs text-red-800"
                        >
                          <XCircle className="mt-0.5 size-4 shrink-0 text-red-600" />
                          <span>{err.message}</span>
                        </button>
                      ))}
                      {validation.warnings.map((warn, i) => (
                        <button
                          key={`warn-${i}`}
                          type="button"
                          onClick={() => {
                            if (typeof warn.stepIndex === "number") {
                              setSelectedNode(warn.stepIndex);
                              setInspectorTab("CONFIG");
                            }
                          }}
                          className="flex w-full items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-left text-xs text-amber-800"
                        >
                          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                          <span>{warn.message}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
