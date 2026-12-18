/**
 * Phase 121 — Agentic Orchestration Framework (Tool Registry, Memory & Approval Gates)
 *
 * Zero-dependency domain engine for:
 * - Typed MSME Agent Tool Registry (8 tools across ANALYTICS, CRM, REPUTATION, MARKETING)
 * - Risk-tiered human-in-the-loop Approval Gates (HIGH risk always requires human approval)
 * - Persistent Workspace Agent Memory (GOAL, PREFERENCE, CONSTRAINT, AUDIENCE, OFFER)
 * - Action Proposal Lifecycle (PENDING_APPROVAL -> APPROVED_EXECUTED | REJECTED)
 * - KPI Summary & OWASP formula-safe CSV export
 */

export const AGENT_ORCHESTRATOR_RULE_TYPE = "AGENT_ORCHESTRATION_STATE";

export const AGENT_AUTONOMY_MODES = [
  "MANUAL_APPROVE_ALL",
  "AUTO_LOW_RISK",
  "AUTO_LOW_AND_MEDIUM",
] as const;
export type AgentAutonomyMode = (typeof AGENT_AUTONOMY_MODES)[number];

export const AGENT_MEMORY_CATEGORIES = [
  "GOAL",
  "PREFERENCE",
  "CONSTRAINT",
  "AUDIENCE",
  "OFFER",
] as const;
export type AgentMemoryCategory = (typeof AGENT_MEMORY_CATEGORIES)[number];

export type AgentToolRisk = "LOW" | "MEDIUM" | "HIGH";
export type AgentToolCategory = "ANALYTICS" | "CRM" | "REPUTATION" | "MARKETING";

export interface AgentToolDefinition {
  key: string;
  name: string;
  category: AgentToolCategory;
  riskLevel: AgentToolRisk;
  readOnly: boolean;
  description: string;
}

export const AGENT_TOOL_REGISTRY: AgentToolDefinition[] = [
  {
    key: "get_business_kpis",
    name: "Read Business KPIs",
    category: "ANALYTICS",
    riskLevel: "LOW",
    readOnly: true,
    description: "Read live revenue, orders, invoices, and customer counts.",
  },
  {
    key: "scan_unreplied_reviews",
    name: "Scan Unreplied Reviews",
    category: "REPUTATION",
    riskLevel: "LOW",
    readOnly: true,
    description: "Inspect recent Google reviews and private feedback awaiting reply.",
  },
  {
    key: "list_hot_crm_leads",
    name: "List Hot CRM Leads",
    category: "CRM",
    riskLevel: "LOW",
    readOnly: true,
    description: "Fetch high-score open CRM leads needing immediate follow-up.",
  },
  {
    key: "audit_local_seo_gaps",
    name: "Audit Local SEO Gaps",
    category: "ANALYTICS",
    riskLevel: "LOW",
    readOnly: true,
    description: "Identify missing GBP attributes, keyword drops, and citation drift.",
  },
  {
    key: "draft_whatsapp_campaign",
    name: "Draft WhatsApp Campaign",
    category: "MARKETING",
    riskLevel: "MEDIUM",
    readOnly: false,
    description: "Prepare a segmented WhatsApp promotional campaign draft for review.",
  },
  {
    key: "draft_review_replies",
    name: "Draft Review Replies",
    category: "REPUTATION",
    riskLevel: "MEDIUM",
    readOnly: false,
    description: "Generate brand-voiced replies for pending Google reviews.",
  },
  {
    key: "schedule_gbp_update",
    name: "Schedule GBP Update",
    category: "MARKETING",
    riskLevel: "MEDIUM",
    readOnly: false,
    description: "Queue a keyword-rich Google Business Profile update post.",
  },
  {
    key: "launch_broadcast_blast",
    name: "Launch Broadcast Blast",
    category: "MARKETING",
    riskLevel: "HIGH",
    readOnly: false,
    description: "Send a live bulk WhatsApp/SMS broadcast to customer segments (always gated).",
  },
];

export interface AgentMemoryItem {
  id: string;
  category: AgentMemoryCategory;
  key: string;
  value: string;
  pinned: boolean;
  updatedAt: string;
}

export type AgentProposalStatus = "PENDING_APPROVAL" | "APPROVED_EXECUTED" | "REJECTED";

export interface AgentActionProposal {
  id: string;
  agentName: string;
  toolKey: string;
  toolName: string;
  riskLevel: AgentToolRisk;
  title: string;
  rationale: string;
  payloadSummary: string;
  status: AgentProposalStatus;
  autoApproved: boolean;
  decisionNote?: string;
  createdAt: string;
  decidedAt: string | null;
}

export interface AgentOrchestratorConfig {
  enabled: boolean;
  autonomyMode: AgentAutonomyMode;
  maxAutoActionsPerDay: number; // 1..50
  enabledToolKeys: string[];
  notifyOwnerOnGate: boolean;
  memories: AgentMemoryItem[];
  proposals: AgentActionProposal[];
}

export function normalizeOrchestratorConfig(raw: unknown): AgentOrchestratorConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const validTools = new Set(AGENT_TOOL_REGISTRY.map((t) => t.key));
  const rawMode = String(r.autonomyMode ?? "AUTO_LOW_RISK").toUpperCase();
  const autonomyMode: AgentAutonomyMode = (AGENT_AUTONOMY_MODES as readonly string[]).includes(
    rawMode,
  )
    ? (rawMode as AgentAutonomyMode)
    : "AUTO_LOW_RISK";

  const enabledToolKeys = Array.isArray(r.enabledToolKeys)
    ? Array.from(
        new Set(
          r.enabledToolKeys
            .map((k) => String(k).trim())
            .filter((k) => validTools.has(k)),
        ),
      )
    : AGENT_TOOL_REGISTRY.map((t) => t.key);

  const maxRaw = Number(r.maxAutoActionsPerDay ?? 15);
  const maxAutoActionsPerDay = Number.isFinite(maxRaw)
    ? Math.min(50, Math.max(1, Math.round(maxRaw)))
    : 15;

  const validCats = new Set<string>(AGENT_MEMORY_CATEGORIES);
  const seenKeys = new Set<string>();
  const memories: AgentMemoryItem[] = [];
  if (Array.isArray(r.memories)) {
    for (const item of r.memories) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const key = String(obj.key ?? "").trim().slice(0, 80);
      const value = String(obj.value ?? "").trim().slice(0, 400);
      if (!key || !value) continue;
      const dedupeKey = key.toLowerCase();
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      const rawCat = String(obj.category ?? "PREFERENCE").toUpperCase();
      memories.push({
        id:
          typeof obj.id === "string" && obj.id.trim()
            ? obj.id.trim()
            : `mem_${Date.now().toString(36)}_${memories.length}`,
        category: validCats.has(rawCat) ? (rawCat as AgentMemoryCategory) : "PREFERENCE",
        key,
        value,
        pinned: Boolean(obj.pinned),
        updatedAt:
          typeof obj.updatedAt === "string" && obj.updatedAt.trim()
            ? obj.updatedAt
            : new Date().toISOString(),
      });
    }
  }

  const proposals = Array.isArray(r.proposals)
    ? (r.proposals as AgentActionProposal[]).slice(0, 200)
    : [];

  return {
    enabled: typeof r.enabled === "boolean" ? r.enabled : true,
    autonomyMode,
    maxAutoActionsPerDay,
    enabledToolKeys,
    notifyOwnerOnGate: typeof r.notifyOwnerOnGate === "boolean" ? r.notifyOwnerOnGate : true,
    memories: memories.slice(0, 100),
    proposals,
  };
}

export function getToolByKey(toolKey: string): AgentToolDefinition | null {
  return AGENT_TOOL_REGISTRY.find((t) => t.key === toolKey) ?? null;
}

export interface ApprovalGateEvaluation {
  allowed: boolean;
  requiresApproval: boolean;
  reason: string;
}

export function evaluateToolApprovalPolicy(input: {
  config: AgentOrchestratorConfig;
  toolKey: string;
  autoActionsExecutedToday: number;
}): ApprovalGateEvaluation {
  if (!input.config.enabled) {
    return {
      allowed: false,
      requiresApproval: true,
      reason: "Agentic orchestration is paused for this workspace.",
    };
  }
  const tool = getToolByKey(input.toolKey);
  if (!tool) {
    return {
      allowed: false,
      requiresApproval: true,
      reason: `Unknown tool "${input.toolKey}".`,
    };
  }
  if (!input.config.enabledToolKeys.includes(tool.key)) {
    return {
      allowed: false,
      requiresApproval: true,
      reason: `Tool "${tool.name}" is disabled in workspace policy.`,
    };
  }

  // HIGH risk tools ALWAYS require explicit human approval
  if (tool.riskLevel === "HIGH") {
    return {
      allowed: true,
      requiresApproval: true,
      reason: `High-risk action "${tool.name}" always requires explicit human approval.`,
    };
  }

  if (input.config.autonomyMode === "MANUAL_APPROVE_ALL") {
    return {
      allowed: true,
      requiresApproval: true,
      reason: "Workspace autonomy mode requires manual approval for all agent actions.",
    };
  }

  if (input.autoActionsExecutedToday >= input.config.maxAutoActionsPerDay) {
    return {
      allowed: true,
      requiresApproval: true,
      reason: `Daily auto-execution budget reached (${input.autoActionsExecutedToday}/${input.config.maxAutoActionsPerDay}); routed to approval queue.`,
    };
  }

  if (tool.riskLevel === "LOW") {
    return {
      allowed: true,
      requiresApproval: false,
      reason: `Auto-approved low-risk read tool "${tool.name}".`,
    };
  }

  // MEDIUM risk
  if (input.config.autonomyMode === "AUTO_LOW_AND_MEDIUM") {
    return {
      allowed: true,
      requiresApproval: false,
      reason: `Auto-approved medium-risk tool "${tool.name}" under AUTO_LOW_AND_MEDIUM policy.`,
    };
  }

  return {
    allowed: true,
    requiresApproval: true,
    reason: `Medium-risk action "${tool.name}" requires approval under AUTO_LOW_RISK policy.`,
  };
}

export function compileAgentMemoryContext(memories: AgentMemoryItem[]): string {
  if (memories.length === 0) return "";
  const sorted = [...memories].sort(
    (a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt),
  );
  return sorted
    .slice(0, 20)
    .map((m) => `[${m.category}] ${m.key}: ${m.value}`)
    .join("\n");
}

export function computeOrchestratorSummary(
  config: AgentOrchestratorConfig,
  now: Date = new Date(),
) {
  const dayAgoMs = now.getTime() - 24 * 3_600_000;
  let pendingApprovals = 0;
  let approvedExecuted = 0;
  let rejected = 0;
  let autoExecutedToday = 0;

  for (const p of config.proposals) {
    if (p.status === "PENDING_APPROVAL") pendingApprovals += 1;
    else if (p.status === "APPROVED_EXECUTED") {
      approvedExecuted += 1;
      const ts = new Date(p.decidedAt ?? p.createdAt).getTime();
      if (p.autoApproved && Number.isFinite(ts) && ts >= dayAgoMs) {
        autoExecutedToday += 1;
      }
    } else if (p.status === "REJECTED") rejected += 1;
  }

  const totalDecided = approvedExecuted + rejected;
  const approvalRatePct = totalDecided > 0 ? Math.round((approvedExecuted / totalDecided) * 100) : 0;

  return {
    enabled: config.enabled,
    autonomyMode: config.autonomyMode,
    enabledToolsCount: config.enabledToolKeys.length,
    totalToolsCount: AGENT_TOOL_REGISTRY.length,
    memoriesCount: config.memories.length,
    pinnedMemoriesCount: config.memories.filter((m) => m.pinned).length,
    pendingApprovals,
    approvedExecuted,
    rejected,
    autoExecutedToday,
    approvalRatePct,
  };
}

function csvSafeCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function formatAgentProposalsCsv(proposals: AgentActionProposal[]): string {
  const header = [
    "Proposal ID",
    "Agent",
    "Tool Key",
    "Risk Level",
    "Title",
    "Status",
    "Auto-Approved",
    "Rationale",
    "Decision Note",
    "Created At",
    "Decided At",
  ];
  const lines = [header.map(csvSafeCell).join(",")];
  for (const p of proposals) {
    lines.push(
      [
        p.id,
        p.agentName,
        p.toolKey,
        p.riskLevel,
        p.title,
        p.status,
        p.autoApproved ? "Yes" : "No",
        p.rationale,
        p.decisionNote ?? "",
        p.createdAt,
        p.decidedAt ?? "",
      ]
        .map(csvSafeCell)
        .join(","),
    );
  }
  return lines.join("\n");
}
