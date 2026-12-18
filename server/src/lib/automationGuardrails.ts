/**
 * Phase 118 — Goal-Based Exit Conditions & Frequency Capping Engine
 *
 * Zero-dependency domain engine for:
 * - Global workspace per-contact daily/weekly frequency caps across automated channels
 * - Minimum gap cooldown between consecutive automated messages
 * - IST overnight quiet-hours enforcement (default 21:00–09:00 IST)
 * - DND / suppression registry (normalized Indian 10-digit phone matching)
 * - Goal-based exit triggers (LEAD_WON, INVOICE_PAID, ORDER_PLACED, REVIEW_SUBMITTED, LEAD_LOST)
 * - Real-time eligibility evaluator, KPI summary & OWASP formula-safe CSV export
 */

export const AUTOMATION_GUARDRAILS_RULE_TYPE = "AUTOMATION_GUARDRAILS_POLICY";

export const GOAL_EXIT_EVENTS = [
  "LEAD_WON",
  "INVOICE_PAID",
  "ORDER_PLACED",
  "REVIEW_SUBMITTED",
  "LEAD_LOST",
] as const;

export type GoalExitEvent = (typeof GOAL_EXIT_EVENTS)[number];

export const GOAL_EXIT_CATALOG: Array<{
  key: GoalExitEvent;
  label: string;
  description: string;
}> = [
  {
    key: "LEAD_WON",
    label: "Lead Won",
    description: "Exit nurture & follow-up automations as soon as a CRM lead is marked Won.",
  },
  {
    key: "INVOICE_PAID",
    label: "Invoice Paid",
    description: "Stop payment reminders and checkout nudges once the invoice is settled.",
  },
  {
    key: "ORDER_PLACED",
    label: "Order Placed",
    description: "Suppress abandoned inquiry/promo nudges after a fresh store order.",
  },
  {
    key: "REVIEW_SUBMITTED",
    label: "Review Submitted",
    description: "Exit review-request loops once the customer submits feedback or a rating.",
  },
  {
    key: "LEAD_LOST",
    label: "Lead Lost",
    description: "Halt active drip sequences when a deal is marked Lost.",
  },
];

export interface SuppressionEntry {
  phone: string;
  reason: string;
  addedAt: string;
}

export type GuardrailDecisionStatus =
  | "ALLOWED"
  | "BLOCKED_DND"
  | "BLOCKED_GOAL_EXIT"
  | "BLOCKED_QUIET_HOURS"
  | "BLOCKED_DAILY_CAP"
  | "BLOCKED_WEEKLY_CAP"
  | "BLOCKED_MIN_GAP";

export interface GuardrailDecisionLog {
  id: string;
  phone: string;
  contactName: string;
  channel: string;
  status: GuardrailDecisionStatus;
  reason: string;
  sentLast24h: number;
  sentLast7d: number;
  goalEvent: string | null;
  checkedAt: string;
}

export interface AutomationGuardrailsConfig {
  enabled: boolean;
  maxMessagesPerDay: number; // 1..20
  maxMessagesPerWeek: number; // 1..50
  minGapMinutes: number; // 0..1440
  respectQuietHours: boolean;
  quietHoursStartIst: number; // 0..23 (default 21)
  quietHoursEndIst: number; // 0..23 (default 9)
  enabledGoalExits: GoalExitEvent[];
  suppressedPhones: SuppressionEntry[];
  recentDecisions: GuardrailDecisionLog[];
}

export function normalizePhoneKey(raw: string | null | undefined): string {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function normalizeGuardrailsConfig(raw: unknown): AutomationGuardrailsConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const validGoals = new Set<string>(GOAL_EXIT_EVENTS);

  const enabledGoalExits: GoalExitEvent[] = Array.isArray(r.enabledGoalExits)
    ? Array.from(
        new Set(
          r.enabledGoalExits
            .map((g) => String(g).toUpperCase().trim())
            .filter((g): g is GoalExitEvent => validGoals.has(g)),
        ),
      )
    : ["LEAD_WON", "INVOICE_PAID", "ORDER_PLACED", "REVIEW_SUBMITTED"];

  const seenPhones = new Set<string>();
  const suppressedPhones: SuppressionEntry[] = [];
  if (Array.isArray(r.suppressedPhones)) {
    for (const item of r.suppressedPhones) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const phone = normalizePhoneKey(String(obj.phone ?? ""));
      if (!phone || seenPhones.has(phone)) continue;
      seenPhones.add(phone);
      suppressedPhones.push({
        phone,
        reason: String(obj.reason ?? "Customer requested opt-out / DND").trim().slice(0, 160),
        addedAt:
          typeof obj.addedAt === "string" && obj.addedAt.trim()
            ? obj.addedAt
            : new Date().toISOString(),
      });
    }
  }

  const maxMessagesPerDay = clampInt(r.maxMessagesPerDay, 2, 1, 20);
  const maxMessagesPerWeek = Math.max(
    maxMessagesPerDay,
    clampInt(r.maxMessagesPerWeek, 5, 1, 50),
  );

  return {
    enabled: typeof r.enabled === "boolean" ? r.enabled : true,
    maxMessagesPerDay,
    maxMessagesPerWeek,
    minGapMinutes: clampInt(r.minGapMinutes, 120, 0, 1440),
    respectQuietHours: typeof r.respectQuietHours === "boolean" ? r.respectQuietHours : true,
    quietHoursStartIst: clampInt(r.quietHoursStartIst, 21, 0, 23),
    quietHoursEndIst: clampInt(r.quietHoursEndIst, 9, 0, 23),
    enabledGoalExits,
    suppressedPhones: suppressedPhones.slice(0, 500),
    recentDecisions: Array.isArray(r.recentDecisions)
      ? (r.recentDecisions as GuardrailDecisionLog[]).slice(0, 150)
      : [],
  };
}

export function getIstHour(date: Date = new Date()): number {
  const istMs = date.getTime() + 5.5 * 3_600_000;
  return new Date(istMs).getUTCHours();
}

export function isQuietHoursIst(
  date: Date,
  startHourIst: number,
  endHourIst: number,
): { inQuietHours: boolean; istHour: number } {
  const istHour = getIstHour(date);
  if (startHourIst === endHourIst) {
    return { inQuietHours: false, istHour };
  }
  const inQuietHours =
    startHourIst < endHourIst
      ? istHour >= startHourIst && istHour < endHourIst
      : istHour >= startHourIst || istHour < endHourIst;
  return { inQuietHours, istHour };
}

export interface EligibilityCheckResult {
  allowed: boolean;
  status: GuardrailDecisionStatus;
  reason: string;
  normalizedPhone: string;
  sentLast24h: number;
  sentLast7d: number;
  minutesSinceLastSend: number | null;
  istHour: number;
}

export function checkContactEligibility(input: {
  config: AutomationGuardrailsConfig;
  phone: string;
  recentSentTimestamps: Array<Date | string>;
  achievedGoals?: GoalExitEvent[];
  ignoreQuietHours?: boolean;
  now?: Date;
}): EligibilityCheckResult {
  const now = input.now ?? new Date();
  const normalizedPhone = normalizePhoneKey(input.phone);
  const nowMs = now.getTime();
  const dayMs = 24 * 3_600_000;
  const weekMs = 7 * dayMs;

  let sentLast24h = 0;
  let sentLast7d = 0;
  let mostRecentMs: number | null = null;

  for (const rawTs of input.recentSentTimestamps) {
    const ms = rawTs instanceof Date ? rawTs.getTime() : new Date(rawTs).getTime();
    if (!Number.isFinite(ms) || ms > nowMs) continue;
    const ageMs = nowMs - ms;
    if (ageMs <= dayMs) sentLast24h += 1;
    if (ageMs <= weekMs) sentLast7d += 1;
    if (mostRecentMs === null || ms > mostRecentMs) mostRecentMs = ms;
  }

  const minutesSinceLastSend =
    mostRecentMs === null ? null : Math.max(0, Math.round((nowMs - mostRecentMs) / 60_000));
  const quietCheck = isQuietHoursIst(
    now,
    input.config.quietHoursStartIst,
    input.config.quietHoursEndIst,
  );

  const base = {
    normalizedPhone,
    sentLast24h,
    sentLast7d,
    minutesSinceLastSend,
    istHour: quietCheck.istHour,
  };

  if (!input.config.enabled) {
    return {
      ...base,
      allowed: true,
      status: "ALLOWED",
      reason: "Guardrails policy is currently disabled — message allowed.",
    };
  }

  // 1. DND / Suppression list
  const isSuppressed = input.config.suppressedPhones.some((s) => s.phone === normalizedPhone);
  if (isSuppressed) {
    return {
      ...base,
      allowed: false,
      status: "BLOCKED_DND",
      reason: "Contact is on the workspace DND / suppression list.",
    };
  }

  // 2. Goal-based exit condition
  const enabledGoalSet = new Set(input.config.enabledGoalExits);
  const triggeredGoal = (input.achievedGoals ?? []).find((g) => enabledGoalSet.has(g));
  if (triggeredGoal) {
    return {
      ...base,
      allowed: false,
      status: "BLOCKED_GOAL_EXIT",
      reason: `Goal exit condition reached (${triggeredGoal}). Stop further automation.`,
    };
  }

  // 3. IST quiet hours
  if (input.config.respectQuietHours && !input.ignoreQuietHours && quietCheck.inQuietHours) {
    return {
      ...base,
      allowed: false,
      status: "BLOCKED_QUIET_HOURS",
      reason: `Blocked by IST quiet hours (${input.config.quietHoursStartIst}:00–${input.config.quietHoursEndIst}:00 IST).`,
    };
  }

  // 4. Daily cap
  if (sentLast24h >= input.config.maxMessagesPerDay) {
    return {
      ...base,
      allowed: false,
      status: "BLOCKED_DAILY_CAP",
      reason: `Daily cap reached (${sentLast24h}/${input.config.maxMessagesPerDay} messages in 24h).`,
    };
  }

  // 5. Weekly cap
  if (sentLast7d >= input.config.maxMessagesPerWeek) {
    return {
      ...base,
      allowed: false,
      status: "BLOCKED_WEEKLY_CAP",
      reason: `Weekly cap reached (${sentLast7d}/${input.config.maxMessagesPerWeek} messages in 7d).`,
    };
  }

  // 6. Minimum gap cooldown
  if (
    input.config.minGapMinutes > 0 &&
    minutesSinceLastSend !== null &&
    minutesSinceLastSend < input.config.minGapMinutes
  ) {
    return {
      ...base,
      allowed: false,
      status: "BLOCKED_MIN_GAP",
      reason: `Minimum gap cooldown active (${minutesSinceLastSend}m elapsed, requires ${input.config.minGapMinutes}m).`,
    };
  }

  return {
    ...base,
    allowed: true,
    status: "ALLOWED",
    reason: "Eligible under all active frequency caps, quiet hours, DND & goal-exit rules.",
  };
}

export function computeGuardrailsSummary(
  config: AutomationGuardrailsConfig,
  recentAutomatedMessages: Array<{ to: string; createdAt: Date | string }>,
  now: Date = new Date(),
) {
  const nowMs = now.getTime();
  const dayMs = 24 * 3_600_000;
  const countsToday = new Map<string, number>();

  for (const m of recentAutomatedMessages) {
    const ms = m.createdAt instanceof Date ? m.createdAt.getTime() : new Date(m.createdAt).getTime();
    if (!Number.isFinite(ms) || nowMs - ms > dayMs) continue;
    const key = normalizePhoneKey(m.to);
    if (!key) continue;
    countsToday.set(key, (countsToday.get(key) ?? 0) + 1);
  }

  let contactsAtDailyCapToday = 0;
  for (const cnt of countsToday.values()) {
    if (cnt >= config.maxMessagesPerDay) contactsAtDailyCapToday += 1;
  }

  const blockedDecisions = config.recentDecisions.filter((d) => d.status !== "ALLOWED").length;
  const allowedDecisions = config.recentDecisions.filter((d) => d.status === "ALLOWED").length;

  return {
    enabled: config.enabled,
    activeGoalExits: config.enabledGoalExits.length,
    suppressedCount: config.suppressedPhones.length,
    contactsAtDailyCapToday,
    automatedSent7d: recentAutomatedMessages.length,
    blockedChecksCount: blockedDecisions,
    allowedChecksCount: allowedDecisions,
  };
}

function csvSafeCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function formatGuardrailsCsv(decisions: GuardrailDecisionLog[]): string {
  const header = [
    "Decision ID",
    "Contact Name",
    "Phone",
    "Channel",
    "Status",
    "Sent 24h",
    "Sent 7d",
    "Goal Event",
    "Reason",
    "Checked At",
  ];
  const lines = [header.map(csvSafeCell).join(",")];
  for (const d of decisions) {
    lines.push(
      [
        d.id,
        d.contactName,
        d.phone,
        d.channel,
        d.status,
        d.sentLast24h,
        d.sentLast7d,
        d.goalEvent ?? "",
        d.reason,
        d.checkedAt,
      ]
        .map(csvSafeCell)
        .join(","),
    );
  }
  return lines.join("\n");
}
