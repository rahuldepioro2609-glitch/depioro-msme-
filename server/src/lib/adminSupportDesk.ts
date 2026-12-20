export const SUPPORT_SLA_POLICY_KEY = "admin_support_sla_policy";
export const SUPPORT_CANNED_REPLIES_KEY = "admin_support_canned_replies";

export const SUPPORT_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export type SupportPriority = (typeof SUPPORT_PRIORITIES)[number];

export const SUPPORT_CATEGORIES = ["GENERAL", "BILLING", "INTEGRATIONS", "BUG", "FEATURE"] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];

export type SlaTarget = {
  firstResponseMinutes: number;
  resolutionMinutes: number;
};

export type SupportSlaPolicy = Record<SupportPriority, SlaTarget>;

export const DEFAULT_SLA_POLICY: SupportSlaPolicy = {
  URGENT: { firstResponseMinutes: 15, resolutionMinutes: 120 },
  HIGH: { firstResponseMinutes: 60, resolutionMinutes: 480 },
  MEDIUM: { firstResponseMinutes: 240, resolutionMinutes: 1440 },
  LOW: { firstResponseMinutes: 720, resolutionMinutes: 2880 },
};

export type SlaState = "MET" | "ON_TRACK" | "AT_RISK" | "BREACHED";

export type TicketSlaEvaluation = {
  priority: SupportPriority;
  firstResponseDueAt: string;
  resolutionDueAt: string;
  firstRespondedAt: string | null;
  firstResponseElapsedMinutes: number | null;
  resolutionElapsedMinutes: number | null;
  firstResponseStatus: SlaState;
  resolutionStatus: SlaState;
  remainingMinutes: number | null;
  breached: boolean;
  isAtRisk: boolean;
  overallStatus: SlaState;
};

export type TicketRoutingSuggestion = {
  suggestedPriority: SupportPriority;
  queueTeam: string;
  reason: string;
  escalated: boolean;
};

export type CannedReply = {
  id: string;
  title: string;
  category: SupportCategory;
  shortcut: string;
  body: string;
  updatedAt: string;
};

export const STARTER_CANNED_REPLIES: CannedReply[] = [
  {
    id: "ack-received",
    title: "Ticket Received",
    category: "GENERAL",
    shortcut: "/ack",
    body: "Namaste {{name}}, we've received your ticket {{ticketNumber}} for {{business}}. Our team is reviewing it and will share an update shortly.",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "billing-upi-check",
    title: "Razorpay / UPI Payment Verification",
    category: "BILLING",
    shortcut: "/billing",
    body: "Namaste {{name}}, thanks for reaching out regarding billing on {{ticketNumber}}. Please share the Razorpay payment ID or UPI UTR reference for {{business}} so we can reconcile and confirm your invoice right away.",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "gbp-reconnect",
    title: "Reconnect Google Business Profile",
    category: "INTEGRATIONS",
    shortcut: "/gbp",
    body: "Hi {{name}}, it looks like the Google Business Profile token for {{business}} needs a quick refresh. Please go to Settings → Integrations → Reconnect Google and approve permissions. Let us know on {{ticketNumber}} if you hit any snag.",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "bug-escalated",
    title: "Escalated to Engineering",
    category: "BUG",
    shortcut: "/escalate",
    body: "Hi {{name}}, we've reproduced the issue reported in {{ticketNumber}} for {{business}} and escalated it to our engineering team. We'll notify you as soon as the fix is deployed.",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "resolved-followup",
    title: "Issue Resolved Check-in",
    category: "GENERAL",
    shortcut: "/resolved",
    body: "Hi {{name}}, the issue on {{ticketNumber}} for {{business}} has been resolved on our end. Please verify and reply here if you need anything else—otherwise we'll close this ticket shortly.",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function normalizeSlaPolicy(raw: unknown): SupportSlaPolicy {
  const input = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const result = {} as SupportSlaPolicy;

  for (const priority of SUPPORT_PRIORITIES) {
    const defaults = DEFAULT_SLA_POLICY[priority];
    const row = input[priority] && typeof input[priority] === "object" ? (input[priority] as Record<string, unknown>) : {};
    const firstResponseMinutes = clampInt(row.firstResponseMinutes, defaults.firstResponseMinutes, 5, 10_080);
    const resolutionMinutes = clampInt(row.resolutionMinutes, defaults.resolutionMinutes, firstResponseMinutes, 43_200);
    result[priority] = { firstResponseMinutes, resolutionMinutes };
  }

  return result;
}

function asPriority(value: string): SupportPriority {
  const upper = value.toUpperCase();
  return (SUPPORT_PRIORITIES as readonly string[]).includes(upper) ? (upper as SupportPriority) : "MEDIUM";
}

function asCategory(value: string): SupportCategory {
  const upper = value.toUpperCase();
  return (SUPPORT_CATEGORIES as readonly string[]).includes(upper) ? (upper as SupportCategory) : "GENERAL";
}

const PRIORITY_RANK: Record<SupportPriority, number> = {
  LOW: 0,
  MEDIUM: 1,
  HIGH: 2,
  URGENT: 3,
};

export function evaluateTicketSla(
  ticket: {
    priority: string;
    status: string;
    createdAt: Date | string;
    resolvedAt?: Date | string | null;
  },
  messages: Array<{ isAdmin: boolean; isInternal: boolean; createdAt: Date | string }>,
  policy: SupportSlaPolicy,
  now: Date = new Date(),
): TicketSlaEvaluation {
  const priority = asPriority(ticket.priority);
  const target = policy[priority] ?? DEFAULT_SLA_POLICY.MEDIUM;
  const createdMs = new Date(ticket.createdAt).getTime();
  const nowMs = now.getTime();
  const isClosed = ticket.status === "RESOLVED" || ticket.status === "CLOSED";
  const resolvedMs = ticket.resolvedAt ? new Date(ticket.resolvedAt).getTime() : isClosed ? nowMs : null;

  const firstResponseDueMs = createdMs + target.firstResponseMinutes * 60_000;
  const resolutionDueMs = createdMs + target.resolutionMinutes * 60_000;

  const firstAdminReply = messages
    .filter((m) => m.isAdmin && !m.isInternal)
    .map((m) => new Date(m.createdAt).getTime())
    .sort((a, b) => a - b)[0];

  const firstRespondedAt = Number.isFinite(firstAdminReply) ? new Date(firstAdminReply).toISOString() : null;
  const firstResponseElapsedMinutes = Number.isFinite(firstAdminReply)
    ? Math.max(0, Math.round((firstAdminReply - createdMs) / 60_000))
    : null;

  let firstResponseStatus: SlaState;
  if (Number.isFinite(firstAdminReply)) {
    firstResponseStatus = firstAdminReply <= firstResponseDueMs ? "MET" : "BREACHED";
  } else if (isClosed) {
    const refMs = resolvedMs ?? nowMs;
    firstResponseStatus = refMs <= firstResponseDueMs ? "MET" : "BREACHED";
  } else {
    const remMs = firstResponseDueMs - nowMs;
    if (remMs < 0) firstResponseStatus = "BREACHED";
    else if (remMs <= target.firstResponseMinutes * 60_000 * 0.25) firstResponseStatus = "AT_RISK";
    else firstResponseStatus = "ON_TRACK";
  }

  let resolutionStatus: SlaState;
  let resolutionElapsedMinutes: number | null = null;
  if (isClosed) {
    const refMs = resolvedMs ?? nowMs;
    resolutionElapsedMinutes = Math.max(0, Math.round((refMs - createdMs) / 60_000));
    resolutionStatus = refMs <= resolutionDueMs ? "MET" : "BREACHED";
  } else {
    const remMs = resolutionDueMs - nowMs;
    if (remMs < 0) resolutionStatus = "BREACHED";
    else if (remMs <= target.resolutionMinutes * 60_000 * 0.25) resolutionStatus = "AT_RISK";
    else resolutionStatus = "ON_TRACK";
  }

  const breached = firstResponseStatus === "BREACHED" || resolutionStatus === "BREACHED";
  const isAtRisk = !breached && (firstResponseStatus === "AT_RISK" || resolutionStatus === "AT_RISK");

  let overallStatus: SlaState;
  if (breached) overallStatus = "BREACHED";
  else if (isAtRisk) overallStatus = "AT_RISK";
  else if (isClosed) overallStatus = "MET";
  else overallStatus = "ON_TRACK";

  let remainingMinutes: number | null = null;
  if (!isClosed) {
    if (!Number.isFinite(firstAdminReply)) {
      remainingMinutes = Math.round((firstResponseDueMs - nowMs) / 60_000);
    } else {
      remainingMinutes = Math.round((resolutionDueMs - nowMs) / 60_000);
    }
  }

  return {
    priority,
    firstResponseDueAt: new Date(firstResponseDueMs).toISOString(),
    resolutionDueAt: new Date(resolutionDueMs).toISOString(),
    firstRespondedAt,
    firstResponseElapsedMinutes,
    resolutionElapsedMinutes,
    firstResponseStatus,
    resolutionStatus,
    remainingMinutes,
    breached,
    isAtRisk,
    overallStatus,
  };
}

const URGENT_KEYWORDS = /\b(outage|down|cannot login|can't login|payment failed|double charged|charged twice|hacked|breach|data loss|500 error|urgent|emergency)\b/i;
const HIGH_KEYWORDS = /\b(refund|gst invoice|invoice|billing error|webhook|broken|crash|stuck|failed to publish|razorpay|upi failed)\b/i;

export function suggestTicketRouting(ticket: {
  subject: string;
  category: string;
  priority: string;
}): TicketRoutingSuggestion {
  const category = asCategory(ticket.category);
  const currentPriority = asPriority(ticket.priority);
  const text = ticket.subject.trim();

  let queueTeam = "Customer Success";
  let basePriority: SupportPriority = "MEDIUM";
  let reason = "Standard category routing";

  switch (category) {
    case "BILLING":
      queueTeam = "Billing & Payments";
      basePriority = "HIGH";
      reason = "Billing issues affect subscription continuity";
      break;
    case "INTEGRATIONS":
      queueTeam = "Integrations Ops";
      basePriority = "HIGH";
      reason = "Integration disconnect impacts live channels";
      break;
    case "BUG":
      queueTeam = "Engineering Escalations";
      basePriority = "HIGH";
      reason = "Bug reports route directly to engineering triage";
      break;
    case "FEATURE":
      queueTeam = "Product Feedback";
      basePriority = "LOW";
      reason = "Feature requests queued for product review";
      break;
    case "GENERAL":
    default:
      queueTeam = "Customer Success";
      basePriority = "MEDIUM";
      break;
  }

  if (URGENT_KEYWORDS.test(text)) {
    basePriority = "URGENT";
    reason = "Escalated to URGENT due to outage or critical payment keywords";
  } else if (HIGH_KEYWORDS.test(text) && PRIORITY_RANK[basePriority] < PRIORITY_RANK.HIGH) {
    basePriority = "HIGH";
    reason = "Escalated to HIGH due to billing or service-impact keywords";
  }

  const suggestedPriority =
    PRIORITY_RANK[basePriority] > PRIORITY_RANK[currentPriority] ? basePriority : currentPriority;
  const escalated = PRIORITY_RANK[suggestedPriority] > PRIORITY_RANK[currentPriority];

  return {
    suggestedPriority,
    queueTeam,
    reason,
    escalated,
  };
}

export function normalizeCannedReplies(raw: unknown): CannedReply[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return STARTER_CANNED_REPLIES.map((r) => ({ ...r }));
  }

  const cleaned: CannedReply[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === "string" ? obj.id.trim().toLowerCase().slice(0, 60) : "";
    const title = typeof obj.title === "string" ? obj.title.trim().slice(0, 80) : "";
    const body = typeof obj.body === "string" ? obj.body.trim().slice(0, 2000) : "";
    if (!id || !title || !body || seen.has(id)) continue;
    seen.add(id);
    const shortcutRaw = typeof obj.shortcut === "string" ? obj.shortcut.trim() : `/${id}`;
    const shortcut = shortcutRaw.startsWith("/") ? shortcutRaw.slice(0, 24) : `/${shortcutRaw.slice(0, 23)}`;
    cleaned.push({
      id,
      title,
      category: asCategory(typeof obj.category === "string" ? obj.category : "GENERAL"),
      shortcut,
      body,
      updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : new Date().toISOString(),
    });
  }

  return cleaned.length > 0 ? cleaned : STARTER_CANNED_REPLIES.map((r) => ({ ...r }));
}

export function validateCannedReplyInput(raw: {
  id?: string;
  title: string;
  category?: string;
  shortcut?: string;
  body: string;
}): { valid: true; record: CannedReply } | { valid: false; error: string } {
  const title = raw.title.trim();
  const body = raw.body.trim();
  if (title.length < 2 || title.length > 80) {
    return { valid: false, error: "Title must be between 2 and 80 characters" };
  }
  if (body.length < 5 || body.length > 2000) {
    return { valid: false, error: "Body must be between 5 and 2000 characters" };
  }
  const slugBase = (raw.id?.trim() || title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
  if (!slugBase) {
    return { valid: false, error: "Could not derive a valid canned reply ID" };
  }
  const rawShortcut = (raw.shortcut?.trim() || `/${slugBase.slice(0, 12)}`).toLowerCase().replace(/\s+/g, "-");
  const shortcut = rawShortcut.startsWith("/") ? rawShortcut.slice(0, 24) : `/${rawShortcut.slice(0, 23)}`;

  return {
    valid: true,
    record: {
      id: slugBase,
      title,
      category: asCategory(raw.category ?? "GENERAL"),
      shortcut,
      body,
      updatedAt: new Date().toISOString(),
    },
  };
}

export function renderCannedReply(
  template: string,
  vars: { name?: string | null; business?: string | null; ticketNumber?: string | null },
): string {
  return template
    .replace(/\{\{\s*name\s*\}\}/gi, vars.name?.trim() || "there")
    .replace(/\{\{\s*business\s*\}\}/gi, vars.business?.trim() || "your business")
    .replace(/\{\{\s*ticketNumber\s*\}\}/gi, vars.ticketNumber?.trim() || "your ticket");
}

export type SupportDeskSummary = {
  total: number;
  open: number;
  inProgress: number;
  waitingCustomer: number;
  resolved: number;
  slaBreached: number;
  slaAtRisk: number;
  slaCompliancePct: number;
  avgFirstResponseMinutes: number | null;
  unassignedCount: number;
  byPriority: Record<SupportPriority, number>;
};

export function summarizeSupportDesk(
  tickets: Array<{
    status: string;
    priority: string;
    assignedToId?: string | null;
    sla: TicketSlaEvaluation;
  }>,
): SupportDeskSummary {
  const byPriority: Record<SupportPriority, number> = {
    LOW: 0,
    MEDIUM: 0,
    HIGH: 0,
    URGENT: 0,
  };

  let open = 0;
  let inProgress = 0;
  let waitingCustomer = 0;
  let resolved = 0;
  let slaBreached = 0;
  let slaAtRisk = 0;
  let unassignedCount = 0;
  const responseTimes: number[] = [];

  for (const t of tickets) {
    byPriority[asPriority(t.priority)] += 1;
    if (t.status === "OPEN") open += 1;
    else if (t.status === "IN_PROGRESS") inProgress += 1;
    else if (t.status === "WAITING_FOR_CUSTOMER") waitingCustomer += 1;
    else if (t.status === "RESOLVED" || t.status === "CLOSED") resolved += 1;

    if (!t.assignedToId && t.status !== "RESOLVED" && t.status !== "CLOSED") {
      unassignedCount += 1;
    }
    if (t.sla.breached) slaBreached += 1;
    else if (t.sla.isAtRisk) slaAtRisk += 1;

    if (t.sla.firstResponseElapsedMinutes !== null) {
      responseTimes.push(t.sla.firstResponseElapsedMinutes);
    }
  }

  const total = tickets.length;
  const slaCompliancePct = total === 0 ? 100 : Math.round(((total - slaBreached) / total) * 100);
  const avgFirstResponseMinutes =
    responseTimes.length === 0
      ? null
      : Math.round(responseTimes.reduce((acc, v) => acc + v, 0) / responseTimes.length);

  return {
    total,
    open,
    inProgress,
    waitingCustomer,
    resolved,
    slaBreached,
    slaAtRisk,
    slaCompliancePct,
    avgFirstResponseMinutes,
    unassignedCount,
    byPriority,
  };
}

function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function formatSupportDeskCsv(
  tickets: Array<{
    ticketNumber: string;
    subject: string;
    category: string;
    priority: string;
    status: string;
    businessName?: string | null;
    userName?: string | null;
    assignedToId?: string | null;
    sla: TicketSlaEvaluation;
    routing: TicketRoutingSuggestion;
    createdAt: Date | string;
  }>,
): string {
  const headers = [
    "Ticket Number",
    "Subject",
    "Category",
    "Priority",
    "Status",
    "Business",
    "Customer",
    "Queue Team",
    "Assigned",
    "SLA Status",
    "First Response Min",
    "Remaining Min",
    "Created At",
  ];
  const rows = tickets.map((t) => [
    t.ticketNumber,
    t.subject,
    t.category,
    t.priority,
    t.status,
    t.businessName ?? "",
    t.userName ?? "",
    t.routing.queueTeam,
    t.assignedToId ? "Yes" : "No",
    t.sla.overallStatus,
    t.sla.firstResponseElapsedMinutes ?? "",
    t.sla.remainingMinutes ?? "",
    new Date(t.createdAt).toISOString(),
  ]);
  return [headers, ...rows].map((row) => row.map(escapeCsvCell).join(",")).join("\n");
}
