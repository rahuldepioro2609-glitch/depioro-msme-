/**
 * Phase 112 — Visual No-Code Workflow Builder Domain Engine
 *
 * Zero-dependency domain engine for:
 * - Template variable catalog & unknown-placeholder detection
 * - Visual node-and-edge graph projection (Trigger -> Steps -> Condition branches -> End)
 * - Pre-flight blueprint linting, health scoring (0–100), and best-practice warnings
 * - Pure in-memory dry-run path simulator (zero DB writes) with rendered message previews
 */

import {
  evaluateConditionStep,
  interpolateWorkflowTemplate,
  matchesTriggerConfig,
  normalizeTriggerConfig,
  normalizeWorkflowSteps,
  WORKFLOW_STEP_CATALOG,
  WORKFLOW_TRIGGER_CATALOG,
  type WorkflowEventPayload,
  type WorkflowStepDefinition,
  type WorkflowTriggerConfig,
  type WorkflowTriggerType,
} from "./workflowEngine.js";

export interface WorkflowTemplateVariable {
  key: string;
  token: string;
  label: string;
  example: string;
}

export const WORKFLOW_TEMPLATE_VARIABLES: WorkflowTemplateVariable[] = [
  { key: "contactName", token: "{{contactName}}", label: "Contact Name", example: "Aarav Sharma" },
  { key: "contactPhone", token: "{{contactPhone}}", label: "Contact Phone", example: "+919876543210" },
  { key: "businessName", token: "{{businessName}}", label: "Business Name", example: "Sharma Electronics" },
  { key: "amountInr", token: "{{amountInr}}", label: "Amount (INR)", example: "3500" },
  { key: "rating", token: "{{rating}}", label: "Review Rating", example: "5" },
  { key: "orderNumber", token: "{{orderNumber}}", label: "Order #", example: "ORD-1042" },
  { key: "invoiceNumber", token: "{{invoiceNumber}}", label: "Invoice #", example: "INV-2026-089" },
  { key: "source", token: "{{source}}", label: "Lead Source", example: "WHATSAPP" },
  { key: "tag", token: "{{tag}}", label: "Contact Tag", example: "vip" },
];

const KNOWN_VARIABLE_KEYS = new Set(WORKFLOW_TEMPLATE_VARIABLES.map((v) => v.key));

export interface VisualWorkflowNode {
  id: string;
  kind: "TRIGGER" | "ACTION" | "LOGIC" | "TIMING" | "END";
  stepIndex: number | null;
  type: string;
  label: string;
  subtitle: string;
  row: number;
  column: number;
  hasErrors: boolean;
  badges: string[];
}

export interface VisualWorkflowEdge {
  id: string;
  from: string;
  to: string;
  kind: "NEXT" | "TRUE_BRANCH" | "FALSE_EXIT";
  label?: string;
}

export interface VisualWorkflowGraph {
  nodes: VisualWorkflowNode[];
  edges: VisualWorkflowEdge[];
  canvasMetrics: {
    totalNodes: number;
    totalEdges: number;
    branchCount: number;
    estimatedTotalDelayMinutes: number;
  };
}

export interface WorkflowLintIssue {
  severity: "ERROR" | "WARNING";
  code: string;
  stepId?: string;
  stepIndex?: number;
  message: string;
}

export interface WorkflowValidationReport {
  valid: boolean;
  score: number;
  errors: WorkflowLintIssue[];
  warnings: WorkflowLintIssue[];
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

export interface SimulatedStepTrace {
  stepId: string;
  stepIndex: number;
  stepType: string;
  stepName: string;
  status: "EXECUTED" | "CONDITION_PASSED" | "CONDITION_BLOCKED" | "WAITING_DELAY" | "SKIPPED";
  preview: string;
  details: Record<string, unknown>;
}

export interface WorkflowSimulationResult {
  triggerMatched: boolean;
  finalStatus: "COMPLETED" | "WAITING" | "STOPPED_AT_CONDITION" | "FILTERED_OUT";
  executedSteps: number;
  skippedSteps: number;
  totalDelayMinutes: number;
  contextUsed: Record<string, unknown>;
  traces: SimulatedStepTrace[];
}

export function extractTemplateVariables(text: string): string[] {
  const found = new Set<string>();
  const regex = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    found.add(match[1]);
  }
  return Array.from(found);
}

function summarizeTriggerFilters(cfg: WorkflowTriggerConfig): string[] {
  const badges: string[] = [];
  if (cfg.source) badges.push(`Source: ${cfg.source}`);
  if (cfg.stageSlug) badges.push(`Stage: ${cfg.stageSlug}`);
  if (cfg.tag) badges.push(`Tag: #${cfg.tag}`);
  if (cfg.minAmountPaise !== null && cfg.minAmountPaise !== undefined) {
    badges.push(`Min ₹${Math.round(cfg.minAmountPaise / 100)}`);
  }
  if (cfg.maxAmountPaise !== null && cfg.maxAmountPaise !== undefined) {
    badges.push(`Max ₹${Math.round(cfg.maxAmountPaise / 100)}`);
  }
  if (cfg.minRating !== null && cfg.minRating !== undefined) {
    badges.push(`Rating >= ${cfg.minRating}★`);
  }
  if (cfg.maxRating !== null && cfg.maxRating !== undefined) {
    badges.push(`Rating <= ${cfg.maxRating}★`);
  }
  return badges;
}

function summarizeStep(step: WorkflowStepDefinition): { subtitle: string; badges: string[] } {
  const cfg = step.config;
  switch (step.type) {
    case "SEND_WHATSAPP":
    case "SEND_SMS": {
      const msg = cfg.message ?? "";
      return {
        subtitle: msg.length > 72 ? `${msg.slice(0, 72)}...` : msg || "No message configured",
        badges: [step.type === "SEND_WHATSAPP" ? "WhatsApp" : "SMS"],
      };
    }
    case "ADD_CRM_TAG":
      return {
        subtitle: cfg.tag ? `Apply tag #${cfg.tag} to contact` : "No tag configured",
        badges: cfg.tag ? [`#${cfg.tag}`] : [],
      };
    case "CREATE_FOLLOWUP_TASK":
      return {
        subtitle: `${cfg.taskTitle || "Follow up"} (due in ${cfg.dueInHours ?? 24}h)`,
        badges: [cfg.taskType ?? "CALL", `+${cfg.dueInHours ?? 24}h`],
      };
    case "CREATE_NOTIFICATION":
      return {
        subtitle: cfg.notificationTitle || "In-app owner alert",
        badges: [cfg.notificationType ?? "INFO"],
      };
    case "CONDITION":
      return {
        subtitle: `If ${cfg.field || "?"} ${cfg.operator || "eq"} ${cfg.value ?? ""}`.trim(),
        badges: ["Branch Gate"],
      };
    case "DELAY": {
      const mins = cfg.delayMinutes ?? 0;
      const readable =
        mins >= 1440
          ? `${Math.round((mins / 1440) * 10) / 10}d`
          : mins >= 60
            ? `${Math.round((mins / 60) * 10) / 10}h`
            : `${mins}m`;
      return {
        subtitle: `Pause journey for ${readable} (${mins} mins)`,
        badges: [`Wait ${readable}`],
      };
    }
    case "WEBHOOK":
      return {
        subtitle: cfg.webhookUrl || "No HTTPS URL configured",
        badges: ["HTTPS POST"],
      };
    default:
      return { subtitle: step.type, badges: [] };
  }
}

export function validateWorkflowBlueprint(input: {
  triggerType: WorkflowTriggerType;
  triggerConfig?: unknown;
  steps: unknown;
}): WorkflowValidationReport {
  const triggerConfig = normalizeTriggerConfig(input.triggerConfig);
  const parsed = normalizeWorkflowSteps(input.steps);
  const errors: WorkflowLintIssue[] = parsed.errors.map((message, idx) => ({
    severity: "ERROR",
    code: "STEP_SCHEMA_ERROR",
    stepIndex: idx,
    message,
  }));
  const warnings: WorkflowLintIssue[] = [];

  const seenIds = new Set<string>();
  const referencedVars = new Set<string>();
  const unknownVars = new Set<string>();

  let actionCount = 0;
  let logicCount = 0;
  let timingCount = 0;
  let estimatedTotalDelayMinutes = 0;
  let consecutiveOutboundCount = 0;

  for (let i = 0; i < parsed.steps.length; i++) {
    const step = parsed.steps[i];
    if (seenIds.has(step.id)) {
      errors.push({
        severity: "ERROR",
        code: "DUPLICATE_STEP_ID",
        stepId: step.id,
        stepIndex: i,
        message: `Duplicate step ID "${step.id}" at step ${i + 1}.`,
      });
    }
    seenIds.add(step.id);

    const meta = WORKFLOW_STEP_CATALOG.find((m) => m.type === step.type);
    if (meta?.kind === "LOGIC") logicCount += 1;
    else if (meta?.kind === "TIMING") timingCount += 1;
    else actionCount += 1;

    if (step.type === "DELAY") {
      estimatedTotalDelayMinutes += step.config.delayMinutes ?? 0;
      consecutiveOutboundCount = 0;
      if (i === parsed.steps.length - 1) {
        warnings.push({
          severity: "WARNING",
          code: "TRAILING_DELAY",
          stepId: step.id,
          stepIndex: i,
          message: `Step ${i + 1} (${step.name}) is a Delay at the end of the workflow with no following action.`,
        });
      }
    } else if (step.type === "CONDITION") {
      consecutiveOutboundCount = 0;
    } else if (step.type === "SEND_WHATSAPP" || step.type === "SEND_SMS") {
      consecutiveOutboundCount += 1;
      if (consecutiveOutboundCount >= 2) {
        warnings.push({
          severity: "WARNING",
          code: "BACK_TO_BACK_MESSAGES",
          stepId: step.id,
          stepIndex: i,
          message: `Step ${i + 1} sends another outbound message immediately after the previous one. Consider adding a Delay step.`,
        });
      }
      const msg = step.config.message ?? "";
      const vars = extractTemplateVariables(msg);
      if (vars.length === 0) {
        warnings.push({
          severity: "WARNING",
          code: "UNPERSONALIZED_MESSAGE",
          stepId: step.id,
          stepIndex: i,
          message: `Step ${i + 1} (${step.name}) has no personalization tokens like {{contactName}}.`,
        });
      }
    }

    // Collect template variables across text fields
    const textFields = [
      step.config.message,
      step.config.taskTitle,
      step.config.notificationTitle,
    ].filter((v): v is string => typeof v === "string" && v.length > 0);

    for (const txt of textFields) {
      for (const v of extractTemplateVariables(txt)) {
        referencedVars.add(v);
        if (!KNOWN_VARIABLE_KEYS.has(v)) {
          unknownVars.add(v);
          warnings.push({
            severity: "WARNING",
            code: "UNKNOWN_TEMPLATE_VARIABLE",
            stepId: step.id,
            stepIndex: i,
            message: `Step ${i + 1} references unknown variable "{{${v}}}".`,
          });
        }
      }
    }
  }

  if (
    input.triggerType === "REVIEW_RECEIVED" &&
    triggerConfig.minRating === null &&
    triggerConfig.maxRating === null &&
    !parsed.steps.some((s) => s.type === "CONDITION" && s.config.field === "rating")
  ) {
    warnings.push({
      severity: "WARNING",
      code: "UNFILTERED_REVIEW_TRIGGER",
      message: "Review trigger has no rating filter or Condition step — it will run for both 1-star and 5-star reviews.",
    });
  }

  const rawScore = 100 - errors.length * 25 - warnings.length * 8;
  const score = Math.max(0, Math.min(100, rawScore));

  return {
    valid: errors.length === 0,
    score,
    errors,
    warnings,
    stats: {
      stepCount: parsed.steps.length,
      actionCount,
      logicCount,
      timingCount,
      estimatedTotalDelayMinutes,
      referencedVariables: Array.from(referencedVars),
      unknownVariables: Array.from(unknownVars),
    },
  };
}

export function buildWorkflowVisualGraph(input: {
  triggerType: WorkflowTriggerType;
  triggerConfig?: unknown;
  steps: WorkflowStepDefinition[];
  errorStepIndexes?: Set<number>;
}): VisualWorkflowGraph {
  const triggerConfig = normalizeTriggerConfig(input.triggerConfig);
  const triggerMeta = WORKFLOW_TRIGGER_CATALOG.find((t) => t.type === input.triggerType);
  const nodes: VisualWorkflowNode[] = [];
  const edges: VisualWorkflowEdge[] = [];

  const triggerNodeId = "node_trigger";
  nodes.push({
    id: triggerNodeId,
    kind: "TRIGGER",
    stepIndex: null,
    type: input.triggerType,
    label: triggerMeta?.label ?? input.triggerType,
    subtitle: triggerMeta?.description ?? "Event trigger entry point",
    row: 0,
    column: 0,
    hasErrors: false,
    badges: summarizeTriggerFilters(triggerConfig),
  });

  let prevNodeId = triggerNodeId;
  let branchCount = 0;
  let estimatedTotalDelayMinutes = 0;

  for (let i = 0; i < input.steps.length; i++) {
    const step = input.steps[i];
    const meta = WORKFLOW_STEP_CATALOG.find((m) => m.type === step.type);
    const kind = meta?.kind ?? "ACTION";
    const summary = summarizeStep(step);
    const nodeId = `node_step_${step.id}`;

    if (step.type === "DELAY") {
      estimatedTotalDelayMinutes += step.config.delayMinutes ?? 0;
    }

    nodes.push({
      id: nodeId,
      kind,
      stepIndex: i,
      type: step.type,
      label: step.name || meta?.label || step.type,
      subtitle: summary.subtitle,
      row: i + 1,
      column: 0,
      hasErrors: Boolean(input.errorStepIndexes?.has(i)),
      badges: summary.badges,
    });

    const prevWasCondition = i > 0 && input.steps[i - 1].type === "CONDITION";
    edges.push({
      id: `edge_${prevNodeId}_to_${nodeId}`,
      from: prevNodeId,
      to: nodeId,
      kind: prevWasCondition ? "TRUE_BRANCH" : "NEXT",
      label: prevWasCondition ? "If True" : undefined,
    });

    if (step.type === "CONDITION") {
      branchCount += 1;
      edges.push({
        id: `edge_${nodeId}_to_exit`,
        from: nodeId,
        to: "node_end",
        kind: "FALSE_EXIT",
        label: "If False -> Exit",
      });
    }

    prevNodeId = nodeId;
  }

  const endNodeId = "node_end";
  nodes.push({
    id: endNodeId,
    kind: "END",
    stepIndex: null,
    type: "END",
    label: "Journey Complete",
    subtitle: `${input.steps.length} step(s) · ${estimatedTotalDelayMinutes}m total delay`,
    row: input.steps.length + 1,
    column: 0,
    hasErrors: false,
    badges: [],
  });

  const lastWasCondition = input.steps.length > 0 && input.steps[input.steps.length - 1].type === "CONDITION";
  edges.push({
    id: `edge_${prevNodeId}_to_${endNodeId}`,
    from: prevNodeId,
    to: endNodeId,
    kind: lastWasCondition ? "TRUE_BRANCH" : "NEXT",
    label: lastWasCondition ? "If True" : undefined,
  });

  return {
    nodes,
    edges,
    canvasMetrics: {
      totalNodes: nodes.length,
      totalEdges: edges.length,
      branchCount,
      estimatedTotalDelayMinutes,
    },
  };
}

export function simulateWorkflowBlueprint(input: {
  triggerType: WorkflowTriggerType;
  triggerConfig?: unknown;
  steps: WorkflowStepDefinition[];
  payload?: WorkflowEventPayload;
  businessName?: string;
}): WorkflowSimulationResult {
  const triggerConfig = normalizeTriggerConfig(input.triggerConfig);
  const p = input.payload ?? {};
  const amountInr =
    typeof p.amountInr === "number"
      ? p.amountInr
      : typeof p.amountPaise === "number"
        ? Math.round(p.amountPaise / 100)
        : 2500;
  const normalizedPayload: WorkflowEventPayload = {
    contactName: p.contactName ?? "Aarav Sharma",
    contactPhone: p.contactPhone ?? "+919876543210",
    source: p.source ?? "WHATSAPP",
    stageSlug: p.stageSlug,
    tag: p.tag ?? "new-lead",
    amountInr,
    amountPaise: typeof p.amountPaise === "number" ? p.amountPaise : Math.round(amountInr * 100),
    rating: typeof p.rating === "number" ? p.rating : 5,
    orderNumber: p.orderNumber ?? "ORD-1042",
    invoiceNumber: p.invoiceNumber ?? "INV-2026-089",
    businessName: p.businessName ?? input.businessName ?? "Your Business",
  };

  const context: Record<string, unknown> = {
    contactName: normalizedPayload.contactName,
    contactPhone: normalizedPayload.contactPhone,
    businessName: normalizedPayload.businessName,
    amountInr: normalizedPayload.amountInr,
    amountPaise: normalizedPayload.amountPaise,
    rating: normalizedPayload.rating,
    source: normalizedPayload.source,
    stageSlug: normalizedPayload.stageSlug ?? "",
    tag: normalizedPayload.tag ?? "",
    orderNumber: normalizedPayload.orderNumber,
    invoiceNumber: normalizedPayload.invoiceNumber,
  };

  const triggerMatched = matchesTriggerConfig(triggerConfig, normalizedPayload);
  if (!triggerMatched) {
    return {
      triggerMatched: false,
      finalStatus: "FILTERED_OUT",
      executedSteps: 0,
      skippedSteps: input.steps.length,
      totalDelayMinutes: 0,
      contextUsed: context,
      traces: input.steps.map((s, i) => ({
        stepId: s.id,
        stepIndex: i,
        stepType: s.type,
        stepName: s.name,
        status: "SKIPPED",
        preview: "Skipped because trigger filters did not match sample payload.",
        details: {},
      })),
    };
  }

  const traces: SimulatedStepTrace[] = [];
  let executedSteps = 0;
  let skippedSteps = 0;
  let totalDelayMinutes = 0;
  let halted = false;
  let finalStatus: WorkflowSimulationResult["finalStatus"] = "COMPLETED";

  for (let i = 0; i < input.steps.length; i++) {
    const step = input.steps[i];
    if (halted) {
      skippedSteps += 1;
      traces.push({
        stepId: step.id,
        stepIndex: i,
        stepType: step.type,
        stepName: step.name,
        status: "SKIPPED",
        preview: "Skipped because an earlier condition exited the journey.",
        details: {},
      });
      continue;
    }

    if (step.type === "CONDITION") {
      const passed = evaluateConditionStep(step.config, context);
      executedSteps += 1;
      traces.push({
        stepId: step.id,
        stepIndex: i,
        stepType: step.type,
        stepName: step.name,
        status: passed ? "CONDITION_PASSED" : "CONDITION_BLOCKED",
        preview: passed
          ? `Condition passed (${step.config.field} ${step.config.operator} ${step.config.value})`
          : `Condition false (${step.config.field}=${String(context[step.config.field ?? ""] ?? "empty")}) — exiting journey`,
        details: {
          field: step.config.field,
          operator: step.config.operator,
          expected: step.config.value,
          actual: context[step.config.field ?? ""],
          passed,
        },
      });
      if (!passed) {
        halted = true;
        finalStatus = "STOPPED_AT_CONDITION";
      }
      continue;
    }

    if (step.type === "DELAY") {
      const mins = step.config.delayMinutes ?? 15;
      totalDelayMinutes += mins;
      executedSteps += 1;
      finalStatus = "WAITING";
      traces.push({
        stepId: step.id,
        stepIndex: i,
        stepType: step.type,
        stepName: step.name,
        status: "WAITING_DELAY",
        preview: `Pauses run for ${mins} minute(s) before continuing.`,
        details: { delayMinutes: mins },
      });
      continue;
    }

    executedSteps += 1;
    if (step.type === "SEND_WHATSAPP" || step.type === "SEND_SMS") {
      const rendered = interpolateWorkflowTemplate(step.config.message ?? "", context);
      traces.push({
        stepId: step.id,
        stepIndex: i,
        stepType: step.type,
        stepName: step.name,
        status: "EXECUTED",
        preview: rendered,
        details: { channel: step.type === "SEND_WHATSAPP" ? "WHATSAPP" : "SMS", to: context.contactPhone, rendered },
      });
    } else if (step.type === "ADD_CRM_TAG") {
      traces.push({
        stepId: step.id,
        stepIndex: i,
        stepType: step.type,
        stepName: step.name,
        status: "EXECUTED",
        preview: `Adds CRM tag #${step.config.tag} to ${context.contactName}.`,
        details: { tag: step.config.tag },
      });
    } else if (step.type === "CREATE_FOLLOWUP_TASK") {
      const title = interpolateWorkflowTemplate(step.config.taskTitle ?? "Follow up", context);
      traces.push({
        stepId: step.id,
        stepIndex: i,
        stepType: step.type,
        stepName: step.name,
        status: "EXECUTED",
        preview: `Schedules ${step.config.taskType ?? "CALL"} task "${title}" due in ${step.config.dueInHours ?? 24}h.`,
        details: { title, dueInHours: step.config.dueInHours ?? 24 },
      });
    } else if (step.type === "CREATE_NOTIFICATION") {
      const title = interpolateWorkflowTemplate(step.config.notificationTitle ?? "Alert", context);
      const body = interpolateWorkflowTemplate(step.config.message ?? "", context);
      traces.push({
        stepId: step.id,
        stepIndex: i,
        stepType: step.type,
        stepName: step.name,
        status: "EXECUTED",
        preview: `${title}: ${body}`,
        details: { title, body, notificationType: step.config.notificationType ?? "INFO" },
      });
    } else if (step.type === "WEBHOOK") {
      traces.push({
        stepId: step.id,
        stepIndex: i,
        stepType: step.type,
        stepName: step.name,
        status: "EXECUTED",
        preview: `POST JSON payload to ${step.config.webhookUrl}`,
        details: { webhookUrl: step.config.webhookUrl },
      });
    }
  }

  return {
    triggerMatched: true,
    finalStatus,
    executedSteps,
    skippedSteps,
    totalDelayMinutes,
    contextUsed: context,
    traces,
  };
}
