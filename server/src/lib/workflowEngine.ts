/**
 * Phase 111 — Event-Driven Marketing Automation Engine
 *
 * Zero-dependency domain engine for:
 * - Workflow trigger & step catalogs, validation, and sanitization
 * - Trigger filter matching & conditional branching evaluation
 * - Safe {{variable}} template interpolation
 * - Deterministic SHA-256 event idempotency keys & IST quiet-hours deferral
 * - Portfolio KPI rollups & OWASP formula-safe CSV export
 */

import { createHash } from "node:crypto";

export const WORKFLOW_TRIGGER_TYPES = [
  "LEAD_CREATED",
  "LEAD_STAGE_CHANGED",
  "ORDER_PLACED",
  "INVOICE_PAID",
  "REVIEW_RECEIVED",
  "KHATA_DUE_THRESHOLD",
  "TAG_ADDED",
  "MANUAL_TRIGGER",
] as const;

export type WorkflowTriggerType = (typeof WORKFLOW_TRIGGER_TYPES)[number];

export const WORKFLOW_STEP_TYPES = [
  "SEND_WHATSAPP",
  "SEND_SMS",
  "ADD_CRM_TAG",
  "CREATE_FOLLOWUP_TASK",
  "CREATE_NOTIFICATION",
  "CONDITION",
  "DELAY",
  "WEBHOOK",
] as const;

export type WorkflowStepType = (typeof WORKFLOW_STEP_TYPES)[number];

export const WORKFLOW_STATUSES = ["DRAFT", "ACTIVE", "PAUSED", "ARCHIVED"] as const;
export type WorkflowStatus = (typeof WORKFLOW_STATUSES)[number];

export const WORKFLOW_RUN_STATUSES = [
  "PENDING",
  "RUNNING",
  "WAITING",
  "COMPLETED",
  "FAILED",
  "SKIPPED",
  "CANCELLED",
] as const;
export type WorkflowRunStatus = (typeof WORKFLOW_RUN_STATUSES)[number];

export const WORKFLOW_MAX_STEPS = 20;
export const WORKFLOW_MAX_DELAY_MINUTES = 43_200; // 30 days

export interface WorkflowTriggerMeta {
  type: WorkflowTriggerType;
  label: string;
  description: string;
  category: "CRM" | "COMMERCE" | "REPUTATION" | "KHATA" | "MANUAL";
}

export const WORKFLOW_TRIGGER_CATALOG: WorkflowTriggerMeta[] = [
  {
    type: "LEAD_CREATED",
    label: "New CRM Lead Captured",
    description: "Fires when a new lead arrives from WhatsApp, Storefront, GBP, or Manual entry.",
    category: "CRM",
  },
  {
    type: "LEAD_STAGE_CHANGED",
    label: "Deal Stage Changed",
    description: "Fires when a CRM deal moves to a target pipeline stage (e.g. Proposal Sent or Won).",
    category: "CRM",
  },
  {
    type: "ORDER_PLACED",
    label: "New Store Order Placed",
    description: "Fires when a customer places an order on your online storefront.",
    category: "COMMERCE",
  },
  {
    type: "INVOICE_PAID",
    label: "GST Invoice Paid",
    description: "Fires when an invoice is marked PAID — ideal for thank-you & review requests.",
    category: "COMMERCE",
  },
  {
    type: "REVIEW_RECEIVED",
    label: "Customer Review Received",
    description: "Fires on a new Google or Smart Funnel rating — great for low-rating recovery.",
    category: "REPUTATION",
  },
  {
    type: "KHATA_DUE_THRESHOLD",
    label: "Khata Due Crosses Limit",
    description: "Fires when a customer's unpaid credit balance exceeds your configured INR threshold.",
    category: "KHATA",
  },
  {
    type: "TAG_ADDED",
    label: "Contact Tag Added",
    description: "Fires when a specific tag (e.g. vip, wholesale) is added to a lead or customer.",
    category: "CRM",
  },
  {
    type: "MANUAL_TRIGGER",
    label: "Manual / On-Demand Trigger",
    description: "Triggered manually from the Automation Hub or via API for targeted journeys.",
    category: "MANUAL",
  },
];

export interface WorkflowStepMeta {
  type: WorkflowStepType;
  label: string;
  description: string;
  kind: "ACTION" | "LOGIC" | "TIMING";
}

export const WORKFLOW_STEP_CATALOG: WorkflowStepMeta[] = [
  {
    type: "SEND_WHATSAPP",
    label: "Send WhatsApp Message",
    description: "Deliver a personalized WhatsApp message using {{contactName}}, {{businessName}}, etc.",
    kind: "ACTION",
  },
  {
    type: "SEND_SMS",
    label: "Send SMS Fallback",
    description: "Deliver a concise SMS message to the contact's mobile number.",
    kind: "ACTION",
  },
  {
    type: "ADD_CRM_TAG",
    label: "Add CRM Tag",
    description: "Tag the lead or customer (e.g. nurtured, vip-buyer) for segmentation.",
    kind: "ACTION",
  },
  {
    type: "CREATE_FOLLOWUP_TASK",
    label: "Schedule Follow-Up Task",
    description: "Create a sales follow-up reminder and update the lead's nextFollowUpAt.",
    kind: "ACTION",
  },
  {
    type: "CREATE_NOTIFICATION",
    label: "Alert Business Owner",
    description: "Create a real-time in-app notification for the store owner/team.",
    kind: "ACTION",
  },
  {
    type: "CONDITION",
    label: "If / Condition Filter",
    description: "Continue only if a field (amountInr, rating, source, tag) matches the rule.",
    kind: "LOGIC",
  },
  {
    type: "DELAY",
    label: "Wait / Delay",
    description: "Pause the journey for a specified number of minutes/hours before the next step.",
    kind: "TIMING",
  },
  {
    type: "WEBHOOK",
    label: "Outbound HTTPS Webhook",
    description: "Record/dispatch a structured JSON event payload to an HTTPS endpoint.",
    kind: "ACTION",
  },
];

export type ConditionOperator = "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "contains" | "exists";

export interface WorkflowStepDefinition {
  id: string;
  type: WorkflowStepType;
  name: string;
  config: {
    message?: string;
    tag?: string;
    delayMinutes?: number;
    taskTitle?: string;
    taskType?: string;
    dueInHours?: number;
    notificationTitle?: string;
    notificationType?: "INFO" | "SUCCESS" | "WARNING" | "ERROR";
    field?: string;
    operator?: ConditionOperator;
    value?: string | number | boolean;
    webhookUrl?: string;
  };
}

export interface WorkflowTriggerConfig {
  source?: string | null;
  stageSlug?: string | null;
  tag?: string | null;
  minAmountPaise?: number | null;
  maxAmountPaise?: number | null;
  minRating?: number | null;
  maxRating?: number | null;
}

export interface WorkflowEventPayload {
  eventId?: string;
  contactKey?: string;
  contactName?: string;
  contactPhone?: string;
  leadId?: string;
  customerId?: string;
  source?: string;
  stageSlug?: string;
  tag?: string;
  amountPaise?: number;
  amountInr?: number;
  rating?: number;
  orderNumber?: string | number;
  invoiceNumber?: string;
  businessName?: string;
  extra?: Record<string, unknown>;
}

export function normalizeTriggerConfig(raw: unknown): WorkflowTriggerConfig {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  const strOrNull = (v: unknown) => {
    const s = typeof v === "string" ? v.trim() : "";
    return s.length > 0 ? s.slice(0, 80) : null;
  };
  const numOrNull = (v: unknown) => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  return {
    source: strOrNull(r.source),
    stageSlug: strOrNull(r.stageSlug),
    tag: strOrNull(r.tag)?.toLowerCase() ?? null,
    minAmountPaise: numOrNull(r.minAmountPaise),
    maxAmountPaise: numOrNull(r.maxAmountPaise),
    minRating: numOrNull(r.minRating),
    maxRating: numOrNull(r.maxRating),
  };
}

export function normalizeWorkflowSteps(raw: unknown): {
  steps: WorkflowStepDefinition[];
  errors: string[];
} {
  if (!Array.isArray(raw)) {
    return { steps: [], errors: ["Steps must be an array."] };
  }
  if (raw.length === 0) {
    return { steps: [], errors: ["Workflow must include at least 1 step."] };
  }
  if (raw.length > WORKFLOW_MAX_STEPS) {
    return { steps: [], errors: [`Workflow cannot exceed ${WORKFLOW_MAX_STEPS} steps.`] };
  }

  const validTypes = new Set<string>(WORKFLOW_STEP_TYPES);
  const validOps = new Set<string>(["eq", "neq", "gt", "gte", "lt", "lte", "contains", "exists"]);
  const steps: WorkflowStepDefinition[] = [];
  const errors: string[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== "object") {
      errors.push(`Step ${i + 1} is invalid.`);
      continue;
    }
    const r = item as Record<string, unknown>;
    const type = String(r.type ?? "").toUpperCase();
    if (!validTypes.has(type)) {
      errors.push(`Step ${i + 1} has unsupported type "${type}".`);
      continue;
    }

    const id =
      typeof r.id === "string" && r.id.trim()
        ? r.id.trim().slice(0, 64)
        : `step_${i + 1}`;
    const meta = WORKFLOW_STEP_CATALOG.find((m) => m.type === type);
    const name =
      typeof r.name === "string" && r.name.trim()
        ? r.name.trim().slice(0, 80)
        : meta?.label ?? type;
    const cfg = (r.config && typeof r.config === "object" ? r.config : {}) as Record<string, unknown>;
    const cleanConfig: WorkflowStepDefinition["config"] = {};

    if (type === "SEND_WHATSAPP" || type === "SEND_SMS") {
      const msg = String(cfg.message ?? "").trim().slice(0, 1500);
      if (!msg) errors.push(`Step ${i + 1} (${type}) requires a message template.`);
      cleanConfig.message = msg;
    } else if (type === "ADD_CRM_TAG") {
      const tag = String(cfg.tag ?? "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, "")
        .slice(0, 40);
      if (!tag) errors.push(`Step ${i + 1} (ADD_CRM_TAG) requires a valid tag.`);
      cleanConfig.tag = tag;
    } else if (type === "CREATE_FOLLOWUP_TASK") {
      const title = String(cfg.taskTitle ?? "Follow up with customer").trim().slice(0, 120);
      const dueInHours = Math.min(720, Math.max(1, Math.round(Number(cfg.dueInHours ?? 24) || 24)));
      cleanConfig.taskTitle = title;
      cleanConfig.taskType = String(cfg.taskType ?? "CALL").toUpperCase().slice(0, 24);
      cleanConfig.dueInHours = dueInHours;
    } else if (type === "CREATE_NOTIFICATION") {
      cleanConfig.notificationTitle = String(cfg.notificationTitle ?? "Automation Alert").trim().slice(0, 120);
      cleanConfig.message = String(cfg.message ?? "Workflow triggered for {{contactName}}.").trim().slice(0, 500);
      const nType = String(cfg.notificationType ?? "INFO").toUpperCase();
      cleanConfig.notificationType = (["INFO", "SUCCESS", "WARNING", "ERROR"].includes(nType)
        ? nType
        : "INFO") as "INFO" | "SUCCESS" | "WARNING" | "ERROR";
    } else if (type === "CONDITION") {
      const field = String(cfg.field ?? "").trim().slice(0, 60);
      const operator = String(cfg.operator ?? "eq").toLowerCase();
      if (!field) errors.push(`Step ${i + 1} (CONDITION) requires a field name.`);
      if (!validOps.has(operator)) {
        errors.push(`Step ${i + 1} (CONDITION) has invalid operator "${operator}".`);
      }
      cleanConfig.field = field;
      cleanConfig.operator = (validOps.has(operator) ? operator : "eq") as ConditionOperator;
      if (cfg.value !== undefined) {
        cleanConfig.value =
          typeof cfg.value === "number" || typeof cfg.value === "boolean"
            ? cfg.value
            : String(cfg.value).slice(0, 120);
      }
    } else if (type === "DELAY") {
      const mins = Math.round(Number(cfg.delayMinutes ?? 0));
      if (!Number.isFinite(mins) || mins < 1 || mins > WORKFLOW_MAX_DELAY_MINUTES) {
        errors.push(`Step ${i + 1} (DELAY) delayMinutes must be between 1 and ${WORKFLOW_MAX_DELAY_MINUTES}.`);
      }
      cleanConfig.delayMinutes = Math.min(WORKFLOW_MAX_DELAY_MINUTES, Math.max(1, mins || 15));
    } else if (type === "WEBHOOK") {
      const url = String(cfg.webhookUrl ?? "").trim();
      if (!/^https:\/\/[^\s/$.?#].[^\s]*$/i.test(url)) {
        errors.push(`Step ${i + 1} (WEBHOOK) requires a valid https:// URL.`);
      }
      cleanConfig.webhookUrl = url.slice(0, 500);
    }

    steps.push({ id, type: type as WorkflowStepType, name, config: cleanConfig });
  }

  return { steps, errors };
}

export function matchesTriggerConfig(
  config: WorkflowTriggerConfig,
  payload: WorkflowEventPayload,
): boolean {
  if (config.source && String(payload.source ?? "").toUpperCase() !== config.source.toUpperCase()) {
    return false;
  }
  if (config.stageSlug && String(payload.stageSlug ?? "").toLowerCase() !== config.stageSlug.toLowerCase()) {
    return false;
  }
  if (config.tag && String(payload.tag ?? "").toLowerCase() !== config.tag.toLowerCase()) {
    return false;
  }
  const amountPaise =
    typeof payload.amountPaise === "number"
      ? payload.amountPaise
      : typeof payload.amountInr === "number"
        ? Math.round(payload.amountInr * 100)
        : null;
  if (config.minAmountPaise !== null && config.minAmountPaise !== undefined) {
    if (amountPaise === null || amountPaise < config.minAmountPaise) return false;
  }
  if (config.maxAmountPaise !== null && config.maxAmountPaise !== undefined) {
    if (amountPaise === null || amountPaise > config.maxAmountPaise) return false;
  }
  if (config.minRating !== null && config.minRating !== undefined) {
    if (typeof payload.rating !== "number" || payload.rating < config.minRating) return false;
  }
  if (config.maxRating !== null && config.maxRating !== undefined) {
    if (typeof payload.rating !== "number" || payload.rating > config.maxRating) return false;
  }
  return true;
}

export function evaluateConditionStep(
  config: WorkflowStepDefinition["config"],
  context: Record<string, unknown>,
): boolean {
  const field = config.field ?? "";
  if (!field) return false;
  const actual = context[field];
  const expected = config.value;
  const op = config.operator ?? "eq";

  switch (op) {
    case "exists":
      return actual !== null && actual !== undefined && String(actual).trim() !== "";
    case "eq":
      return String(actual ?? "").toLowerCase() === String(expected ?? "").toLowerCase();
    case "neq":
      return String(actual ?? "").toLowerCase() !== String(expected ?? "").toLowerCase();
    case "gt":
      return Number(actual) > Number(expected);
    case "gte":
      return Number(actual) >= Number(expected);
    case "lt":
      return Number(actual) < Number(expected);
    case "lte":
      return Number(actual) <= Number(expected);
    case "contains":
      return String(actual ?? "")
        .toLowerCase()
        .includes(String(expected ?? "").toLowerCase());
    default:
      return false;
  }
}

export function interpolateWorkflowTemplate(
  template: string,
  context: Record<string, unknown>,
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) => {
    const val = context[key];
    if (val === null || val === undefined) return "";
    return String(val);
  });
}

export function buildEventIdempotencyKey(input: {
  workflowId: string;
  triggerEvent: string;
  contactKey?: string | null;
  eventId?: string | null;
}): string {
  const raw = [
    input.workflowId,
    input.triggerEvent,
    (input.contactKey ?? "anon").trim().toLowerCase(),
    (input.eventId ?? "").trim(),
  ].join("|");
  return createHash("sha256").update(raw).digest("hex").slice(0, 32);
}

/**
 * Checks whether a UTC timestamp falls in Indian MSME quiet hours (21:00–09:00 IST)
 * and returns the next 09:00 IST resume Date if quiet.
 */
export function evaluateIstQuietHours(now: Date = new Date()): {
  isQuiet: boolean;
  istHour: number;
  nextAllowedAt: Date;
} {
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const istDate = new Date(now.getTime() + istOffsetMs);
  const istHour = istDate.getUTCHours();
  const isQuiet = istHour >= 21 || istHour < 9;

  if (!isQuiet) {
    return { isQuiet: false, istHour, nextAllowedAt: now };
  }

  const nextIst = new Date(istDate.getTime());
  if (istHour >= 21) {
    nextIst.setUTCDate(nextIst.getUTCDate() + 1);
  }
  nextIst.setUTCHours(9, 0, 0, 0);
  const nextAllowedAt = new Date(nextIst.getTime() - istOffsetMs);
  return { isQuiet: true, istHour, nextAllowedAt };
}

export interface WorkflowSummaryMetrics {
  totalWorkflows: number;
  activeWorkflows: number;
  pausedWorkflows: number;
  draftWorkflows: number;
  totalRuns: number;
  completedRuns: number;
  waitingRuns: number;
  failedRuns: number;
  completionRatePct: number;
}

export function computeWorkflowSummary(
  workflows: Array<{
    status: string;
    totalRuns: number;
    completedRuns: number;
    failedRuns: number;
  }>,
  waitingRunsCount: number,
): WorkflowSummaryMetrics {
  let activeWorkflows = 0;
  let pausedWorkflows = 0;
  let draftWorkflows = 0;
  let totalRuns = 0;
  let completedRuns = 0;
  let failedRuns = 0;

  for (const wf of workflows) {
    if (wf.status === "ACTIVE") activeWorkflows += 1;
    else if (wf.status === "PAUSED") pausedWorkflows += 1;
    else if (wf.status === "DRAFT") draftWorkflows += 1;
    totalRuns += wf.totalRuns || 0;
    completedRuns += wf.completedRuns || 0;
    failedRuns += wf.failedRuns || 0;
  }

  const completionRatePct =
    totalRuns > 0 ? Math.round((completedRuns / totalRuns) * 1000) / 10 : 0;

  return {
    totalWorkflows: workflows.length,
    activeWorkflows,
    pausedWorkflows,
    draftWorkflows,
    totalRuns,
    completedRuns,
    waitingRuns: waitingRunsCount,
    failedRuns,
    completionRatePct,
  };
}

function csvSafeCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function formatWorkflowRunsCsv(
  runs: Array<{
    id: string;
    workflowName: string;
    triggerEvent: string;
    contactName: string | null;
    contactPhone: string | null;
    status: string;
    stepsExecuted: number;
    error: string | null;
    startedAt: Date | string;
    completedAt: Date | string | null;
  }>,
): string {
  const header = [
    "Run ID",
    "Workflow",
    "Trigger Event",
    "Contact Name",
    "Contact Phone",
    "Status",
    "Steps Executed",
    "Error",
    "Started At",
    "Completed At",
  ];
  const lines = [header.map(csvSafeCell).join(",")];
  for (const r of runs) {
    lines.push(
      [
        r.id,
        r.workflowName,
        r.triggerEvent,
        r.contactName ?? "",
        r.contactPhone ?? "",
        r.status,
        r.stepsExecuted,
        r.error ?? "",
        r.startedAt instanceof Date ? r.startedAt.toISOString() : r.startedAt,
        r.completedAt instanceof Date ? r.completedAt.toISOString() : r.completedAt ?? "",
      ]
        .map(csvSafeCell)
        .join(","),
    );
  }
  return lines.join("\n");
}
