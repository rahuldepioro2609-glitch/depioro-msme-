/**
 * Phase 96 — Multi-Channel Communication Fallback & Cost Routing Engine
 *
 * Zero-dependency failover cascade across WhatsApp -> SMS -> Voice Call (Hindi TTS):
 * - Workspace-configurable routing modes: RELIABILITY_FIRST, COST_OPTIMIZED, URGENT_ESCALATION
 * - Per-channel enablement, priority order, retry count, and unit cost (paise)
 * - Automatic IST quiet-hours voice-call guardrail (prevents late-night automated calls)
 * - Budget cap enforcement per dispatch
 * - 30-day multi-channel delivery & spend analytics + OWASP formula-safe CSV export
 *
 * Persisted per-workspace in Prisma `AutomationRule` (type: `COMM_FALLBACK_ROUTING`).
 */

export const COMM_FALLBACK_RULE_TYPE = "COMM_FALLBACK_ROUTING";

export const COMM_CHANNELS = ["WHATSAPP", "SMS", "CALL"] as const;
export type CommChannel = (typeof COMM_CHANNELS)[number];

export const ROUTING_MODES = ["RELIABILITY_FIRST", "COST_OPTIMIZED", "URGENT_ESCALATION"] as const;
export type RoutingMode = (typeof ROUTING_MODES)[number];

export interface FallbackRoutingPolicy {
  enabled: boolean;
  mode: RoutingMode;
  channelOrder: CommChannel[];
  enabledChannels: Record<CommChannel, boolean>;
  maxRetriesPerChannel: number;
  retryBackoffSeconds: number;
  maxCostPerMessagePaise: number;
  costPaise: Record<CommChannel, number>;
  respectQuietHoursForVoice: boolean;
  updatedAt: string;
}

export interface ChannelPlanStep {
  channel: CommChannel;
  unitCostPaise: number;
  maxAttempts: number;
}

export interface SkippedChannelReason {
  channel: CommChannel;
  reason: "DISABLED" | "QUIET_HOURS_VOICE" | "OVER_BUDGET";
  detail: string;
}

export interface ChannelExecutionPlan {
  steps: ChannelPlanStep[];
  skipped: SkippedChannelReason[];
  estimatedMinCostPaise: number;
  estimatedMaxCostPaise: number;
}

export interface DispatchAttempt {
  channel: CommChannel;
  attempt: number;
  ok: boolean;
  provider: string;
  ref?: string | null;
  error?: string | null;
  costPaise: number;
}

export interface MultiChannelDispatchResult {
  delivered: boolean;
  finalChannel: CommChannel | null;
  finalProvider: string | null;
  finalRef: string | null;
  fallbackTriggered: boolean;
  totalCostPaise: number;
  attempts: DispatchAttempt[];
  skipped: SkippedChannelReason[];
}

export interface ChannelSenderResult {
  ok: boolean;
  provider: string;
  ref?: string;
  error?: string;
}

export type ChannelSenders = Record<CommChannel, (toE164: string, body: string) => Promise<ChannelSenderResult>>;

export function buildDefaultFallbackPolicy(nowIso = new Date().toISOString()): FallbackRoutingPolicy {
  return {
    enabled: true,
    mode: "RELIABILITY_FIRST",
    channelOrder: ["WHATSAPP", "SMS", "CALL"],
    enabledChannels: {
      WHATSAPP: true,
      SMS: true,
      CALL: true,
    },
    maxRetriesPerChannel: 1,
    retryBackoffSeconds: 60,
    maxCostPerMessagePaise: 300,
    costPaise: {
      WHATSAPP: 45,
      SMS: 25,
      CALL: 120,
    },
    respectQuietHoursForVoice: true,
    updatedAt: nowIso,
  };
}

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const n = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function normalizeFallbackPolicy(raw: unknown): FallbackRoutingPolicy {
  const def = buildDefaultFallbackPolicy();
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};

  const mode = ROUTING_MODES.includes(obj.mode as RoutingMode) ? (obj.mode as RoutingMode) : def.mode;

  const rawOrder = Array.isArray(obj.channelOrder) ? obj.channelOrder : [];
  const dedupedOrder: CommChannel[] = [];
  for (const item of rawOrder) {
    const ch = String(item).toUpperCase() as CommChannel;
    if (COMM_CHANNELS.includes(ch) && !dedupedOrder.includes(ch)) {
      dedupedOrder.push(ch);
    }
  }
  for (const ch of COMM_CHANNELS) {
    if (!dedupedOrder.includes(ch)) dedupedOrder.push(ch);
  }

  const rawEnabled =
    obj.enabledChannels && typeof obj.enabledChannels === "object"
      ? (obj.enabledChannels as Record<string, unknown>)
      : {};
  const enabledChannels: Record<CommChannel, boolean> = {
    WHATSAPP: typeof rawEnabled.WHATSAPP === "boolean" ? rawEnabled.WHATSAPP : def.enabledChannels.WHATSAPP,
    SMS: typeof rawEnabled.SMS === "boolean" ? rawEnabled.SMS : def.enabledChannels.SMS,
    CALL: typeof rawEnabled.CALL === "boolean" ? rawEnabled.CALL : def.enabledChannels.CALL,
  };

  const rawCosts =
    obj.costPaise && typeof obj.costPaise === "object"
      ? (obj.costPaise as Record<string, unknown>)
      : {};
  const costPaise: Record<CommChannel, number> = {
    WHATSAPP: clampInt(rawCosts.WHATSAPP, def.costPaise.WHATSAPP, 0, 10_000),
    SMS: clampInt(rawCosts.SMS, def.costPaise.SMS, 0, 10_000),
    CALL: clampInt(rawCosts.CALL, def.costPaise.CALL, 0, 10_000),
  };

  return {
    enabled: typeof obj.enabled === "boolean" ? obj.enabled : def.enabled,
    mode,
    channelOrder: dedupedOrder,
    enabledChannels,
    maxRetriesPerChannel: clampInt(obj.maxRetriesPerChannel, def.maxRetriesPerChannel, 0, 3),
    retryBackoffSeconds: clampInt(obj.retryBackoffSeconds, def.retryBackoffSeconds, 15, 3600),
    maxCostPerMessagePaise: clampInt(obj.maxCostPerMessagePaise, def.maxCostPerMessagePaise, 0, 50_000),
    costPaise,
    respectQuietHoursForVoice:
      typeof obj.respectQuietHoursForVoice === "boolean"
        ? obj.respectQuietHoursForVoice
        : def.respectQuietHoursForVoice,
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : def.updatedAt,
  };
}

export function resolveChannelExecutionPlan(args: {
  policy: FallbackRoutingPolicy;
  isUrgent?: boolean;
  inQuietHours?: boolean;
}): ChannelExecutionPlan {
  const { policy, isUrgent = false, inQuietHours = false } = args;

  let ordered: CommChannel[] = [...policy.channelOrder];
  if (policy.mode === "COST_OPTIMIZED" && !isUrgent) {
    ordered = [...ordered].sort((a, b) => policy.costPaise[a] - policy.costPaise[b]);
  } else if (policy.mode === "URGENT_ESCALATION" && isUrgent) {
    ordered = ["WHATSAPP", "CALL", "SMS"];
  }

  const steps: ChannelPlanStep[] = [];
  const skipped: SkippedChannelReason[] = [];

  for (const ch of ordered) {
    if (!policy.enabledChannels[ch]) {
      skipped.push({ channel: ch, reason: "DISABLED", detail: `${ch} is disabled in routing policy.` });
      continue;
    }
    if (ch === "CALL" && policy.respectQuietHoursForVoice && inQuietHours) {
      skipped.push({
        channel: ch,
        reason: "QUIET_HOURS_VOICE",
        detail: "Automated voice calls are paused during IST quiet hours.",
      });
      continue;
    }
    const unitCostPaise = policy.costPaise[ch];
    if (policy.maxCostPerMessagePaise > 0 && unitCostPaise > policy.maxCostPerMessagePaise) {
      skipped.push({
        channel: ch,
        reason: "OVER_BUDGET",
        detail: `Unit cost (${unitCostPaise}p) exceeds max budget (${policy.maxCostPerMessagePaise}p).`,
      });
      continue;
    }
    steps.push({
      channel: ch,
      unitCostPaise,
      maxAttempts: policy.enabled ? 1 + policy.maxRetriesPerChannel : 1,
    });
    if (!policy.enabled) break;
  }

  const estimatedMinCostPaise = steps.length > 0 ? steps[0].unitCostPaise : 0;
  const estimatedMaxCostPaise = steps.reduce((sum, s) => sum + s.unitCostPaise, 0);

  return {
    steps,
    skipped,
    estimatedMinCostPaise,
    estimatedMaxCostPaise,
  };
}

export async function executeMultiChannelDispatch(args: {
  toE164: string;
  body: string;
  policy: FallbackRoutingPolicy;
  isUrgent?: boolean;
  inQuietHours?: boolean;
  senders: ChannelSenders;
}): Promise<MultiChannelDispatchResult> {
  const plan = resolveChannelExecutionPlan({
    policy: args.policy,
    isUrgent: args.isUrgent,
    inQuietHours: args.inQuietHours,
  });

  const attempts: DispatchAttempt[] = [];
  const skipped: SkippedChannelReason[] = [...plan.skipped];
  let totalCostPaise = 0;

  for (let idx = 0; idx < plan.steps.length; idx++) {
    const step = plan.steps[idx];
    if (
      args.policy.maxCostPerMessagePaise > 0 &&
      totalCostPaise + step.unitCostPaise > args.policy.maxCostPerMessagePaise
    ) {
      skipped.push({
        channel: step.channel,
        reason: "OVER_BUDGET",
        detail: `Cumulative cost would exceed ${args.policy.maxCostPerMessagePaise}p cap.`,
      });
      continue;
    }

    for (let attempt = 1; attempt <= step.maxAttempts; attempt++) {
      let res: ChannelSenderResult;
      try {
        res = await args.senders[step.channel](args.toE164, args.body);
      } catch (err) {
        res = { ok: false, provider: "error", error: (err as Error).message };
      }

      const billedPaise = res.ok ? step.unitCostPaise : 0;
      totalCostPaise += billedPaise;

      attempts.push({
        channel: step.channel,
        attempt,
        ok: res.ok,
        provider: res.provider,
        ref: res.ref ?? null,
        error: res.error ?? null,
        costPaise: billedPaise,
      });

      if (res.ok) {
        return {
          delivered: true,
          finalChannel: step.channel,
          finalProvider: res.provider,
          finalRef: res.ref ?? null,
          fallbackTriggered: idx > 0,
          totalCostPaise,
          attempts,
          skipped,
        };
      }
    }
  }

  return {
    delivered: false,
    finalChannel: null,
    finalProvider: null,
    finalRef: null,
    fallbackTriggered: plan.steps.length > 1 && attempts.length > 1,
    totalCostPaise,
    attempts,
    skipped,
  };
}

export interface ChannelLogStatRow {
  channel: string;
  status: string;
  count: number;
}

export function summarizeChannelHealth(rows: ChannelLogStatRow[], policy: FallbackRoutingPolicy) {
  const byChannel: Record<
    CommChannel,
    { channel: CommChannel; sent: number; failed: number; total: number; deliveryRatePct: number; estimatedSpendPaise: number }
  > = {
    WHATSAPP: { channel: "WHATSAPP", sent: 0, failed: 0, total: 0, deliveryRatePct: 0, estimatedSpendPaise: 0 },
    SMS: { channel: "SMS", sent: 0, failed: 0, total: 0, deliveryRatePct: 0, estimatedSpendPaise: 0 },
    CALL: { channel: "CALL", sent: 0, failed: 0, total: 0, deliveryRatePct: 0, estimatedSpendPaise: 0 },
  };

  for (const r of rows) {
    const ch = r.channel.toUpperCase() as CommChannel;
    if (!byChannel[ch]) continue;
    const isSuccess = r.status === "SENT" || r.status === "DELIVERED" || r.status === "READ";
    if (isSuccess) {
      byChannel[ch].sent += r.count;
    } else if (r.status === "FAILED") {
      byChannel[ch].failed += r.count;
    }
    byChannel[ch].total += r.count;
  }

  let totalSent = 0;
  let totalFailed = 0;
  let totalSpendPaise = 0;

  for (const ch of COMM_CHANNELS) {
    const s = byChannel[ch];
    const denom = s.sent + s.failed;
    s.deliveryRatePct = denom > 0 ? Math.round((s.sent / denom) * 100) : 100;
    s.estimatedSpendPaise = s.sent * policy.costPaise[ch];
    totalSent += s.sent;
    totalFailed += s.failed;
    totalSpendPaise += s.estimatedSpendPaise;
  }

  const overallDenom = totalSent + totalFailed;
  const overallDeliveryRatePct = overallDenom > 0 ? Math.round((totalSent / overallDenom) * 100) : 100;

  return {
    overallDeliveryRatePct,
    totalSent,
    totalFailed,
    totalSpendPaise,
    channels: COMM_CHANNELS.map((c) => byChannel[c]),
  };
}

function csvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export interface FallbackLogCsvRow {
  createdAt: Date | string;
  channel: string;
  kind: string;
  to: string;
  status: string;
  provider: string;
  error?: string | null;
}

export function formatFallbackLogsCsv(rows: FallbackLogCsvRow[]): string {
  const header = ["Timestamp", "Channel", "Kind", "Recipient", "Status", "Provider", "Error"];
  const lines = [header.map(csvCell).join(",")];
  for (const r of rows) {
    const ts = r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt);
    lines.push([ts, r.channel, r.kind, r.to, r.status, r.provider, r.error ?? ""].map(csvCell).join(","));
  }
  return lines.join("\n");
}
