/**
 * Phase 119 — Automation Analytics & Conversion Funnel Engine
 *
 * Zero-dependency analytics engine for:
 * - 7 / 30 / 90-day workflow run & automated message KPIs
 * - 5-stage Conversion Funnel (Triggered -> Delivered -> Engaged -> Goal Reached -> Revenue Converted)
 * - Per-workflow performance leaderboard (runs, completion %, failure count)
 * - Journey / message-kind & channel breakdown
 * - Daily IST trend buckets
 * - Actionable insights & OWASP formula-safe CSV export
 */

export const AUTOMATION_ANALYTICS_WINDOWS = [7, 30, 90] as const;
export type AutomationAnalyticsWindow = (typeof AUTOMATION_ANALYTICS_WINDOWS)[number];

export interface AnalyticsWorkflowInput {
  id: string;
  name: string;
  triggerType: string;
  status: string;
}

export interface AnalyticsRunInput {
  id: string;
  workflowId: string;
  status: string; // COMPLETED | FAILED | SKIPPED | WAITING | RUNNING
  contactPhone: string | null;
  createdAt: Date | string;
}

export interface AnalyticsMessageInput {
  id: string;
  channel: string;
  kind: string;
  to: string;
  status: string; // SENT | DELIVERED | READ | FAILED | QUEUED
  createdAt: Date | string;
}

export interface AnalyticsLeadInput {
  id: string;
  phone: string | null;
  status: string; // OPEN | WON | LOST
  lastContactedAt: Date | string | null;
  updatedAt: Date | string;
}

export interface AnalyticsRevenueInput {
  phone: string | null;
  amountPaise: number;
  paidAt: Date | string;
}

export interface FunnelStage {
  key: "TRIGGERED" | "DELIVERED" | "ENGAGED" | "GOAL_EXITED" | "CONVERTED_REVENUE";
  label: string;
  count: number;
  rateFromTopPct: number;
  rateFromPrevPct: number;
}

export interface WorkflowPerfRow {
  workflowId: string;
  name: string;
  triggerType: string;
  status: string;
  runs: number;
  completed: number;
  failed: number;
  skipped: number;
  successRatePct: number;
}

export interface JourneyKindRow {
  kind: string;
  channel: string;
  total: number;
  delivered: number;
  failed: number;
  deliveryRatePct: number;
}

export interface DailyTrendBucket {
  dateIst: string; // YYYY-MM-DD
  runs: number;
  messagesSent: number;
  failures: number;
}

export interface AutomationAnalyticsReport {
  windowDays: number;
  kpis: {
    totalRuns: number;
    completedRuns: number;
    failedRuns: number;
    skippedRuns: number;
    runSuccessRatePct: number;
    automatedMessagesSent: number;
    deliveryRatePct: number;
    uniqueContactsReached: number;
    convertedContacts: number;
    conversionRatePct: number;
    attributedRevenuePaise: number;
  };
  funnel: FunnelStage[];
  workflows: WorkflowPerfRow[];
  journeys: JourneyKindRow[];
  dailyTrend: DailyTrendBucket[];
  insights: string[];
}

function phoneKey(raw: string | null | undefined): string {
  const digits = String(raw ?? "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function toIstDateKey(raw: Date | string): string {
  const dt = raw instanceof Date ? raw : new Date(raw);
  const istMs = dt.getTime() + 5.5 * 3_600_000;
  return new Date(istMs).toISOString().slice(0, 10);
}

function pct(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.round((part / whole) * 1000) / 10;
}

export function normalizeAnalyticsWindow(raw: unknown): AutomationAnalyticsWindow {
  const n = Number(raw);
  if (n === 7 || n === 30 || n === 90) return n;
  return 30;
}

export function buildAutomationAnalyticsReport(input: {
  windowDays: AutomationAnalyticsWindow;
  workflows: AnalyticsWorkflowInput[];
  runs: AnalyticsRunInput[];
  messages: AnalyticsMessageInput[];
  leads: AnalyticsLeadInput[];
  revenueEvents: AnalyticsRevenueInput[];
  now?: Date;
}): AutomationAnalyticsReport {
  const now = input.now ?? new Date();
  const wfMap = new Map(input.workflows.map((w) => [w.id, w]));

  // Run aggregations
  let completedRuns = 0;
  let failedRuns = 0;
  let skippedRuns = 0;
  const reachedPhones = new Set<string>();
  const wfStats = new Map<
    string,
    { runs: number; completed: number; failed: number; skipped: number }
  >();

  for (const w of input.workflows) {
    wfStats.set(w.id, { runs: 0, completed: 0, failed: 0, skipped: 0 });
  }

  for (const r of input.runs) {
    const pk = phoneKey(r.contactPhone);
    if (pk) reachedPhones.add(pk);
    const st = wfStats.get(r.workflowId) ?? { runs: 0, completed: 0, failed: 0, skipped: 0 };
    st.runs += 1;
    const upper = r.status.toUpperCase();
    if (upper === "COMPLETED") {
      completedRuns += 1;
      st.completed += 1;
    } else if (upper === "FAILED") {
      failedRuns += 1;
      st.failed += 1;
    } else if (upper === "SKIPPED") {
      skippedRuns += 1;
      st.skipped += 1;
    }
    wfStats.set(r.workflowId, st);
  }

  // Message aggregations
  let deliveredMessages = 0;
  let failedMessages = 0;
  const engagedPhones = new Set<string>();
  const journeyMap = new Map<string, JourneyKindRow>();

  for (const m of input.messages) {
    const pk = phoneKey(m.to);
    if (pk) reachedPhones.add(pk);
    const st = m.status.toUpperCase();
    const isDelivered = st === "SENT" || st === "DELIVERED" || st === "READ";
    const isFailed = st === "FAILED";
    if (isDelivered) deliveredMessages += 1;
    if (isFailed) failedMessages += 1;
    if (st === "READ" && pk) engagedPhones.add(pk);

    const key = `${m.kind}::${m.channel}`;
    const row = journeyMap.get(key) ?? {
      kind: m.kind,
      channel: m.channel,
      total: 0,
      delivered: 0,
      failed: 0,
      deliveryRatePct: 0,
    };
    row.total += 1;
    if (isDelivered) row.delivered += 1;
    if (isFailed) row.failed += 1;
    journeyMap.set(key, row);
  }

  const journeys: JourneyKindRow[] = Array.from(journeyMap.values())
    .map((j) => ({ ...j, deliveryRatePct: pct(j.delivered, j.total) }))
    .sort((a, b) => b.total - a.total);

  // Leads engagement & goal exits
  const goalExitedPhones = new Set<string>();
  for (const l of input.leads) {
    const pk = phoneKey(l.phone);
    if (!pk || !reachedPhones.has(pk)) continue;
    if (l.lastContactedAt) engagedPhones.add(pk);
    if (l.status.toUpperCase() === "WON") goalExitedPhones.add(pk);
  }

  // Attributed revenue from reached contacts
  const convertedPhones = new Set<string>();
  let attributedRevenuePaise = 0;
  for (const ev of input.revenueEvents) {
    const pk = phoneKey(ev.phone);
    if (!pk || !reachedPhones.has(pk)) continue;
    convertedPhones.add(pk);
    attributedRevenuePaise += Math.max(0, Math.round(ev.amountPaise || 0));
  }

  const totalRuns = input.runs.length;
  const automatedMessagesSent = input.messages.length;
  const runSuccessRatePct = pct(completedRuns, totalRuns);
  const deliveryRatePct = pct(deliveredMessages, automatedMessagesSent);
  const uniqueContactsReached = reachedPhones.size;
  const convertedContacts = convertedPhones.size;
  const conversionRatePct = pct(convertedContacts, uniqueContactsReached);

  // 5-stage funnel (monotonic non-negative counts)
  const triggeredCount = Math.max(uniqueContactsReached, totalRuns, automatedMessagesSent);
  const deliveredCount = deliveredMessages;
  const engagedCount = engagedPhones.size;
  const goalCount = goalExitedPhones.size;
  const convertedCount = convertedContacts;

  const funnel: FunnelStage[] = [
    {
      key: "TRIGGERED",
      label: "Triggered & Initiated",
      count: triggeredCount,
      rateFromTopPct: triggeredCount > 0 ? 100 : 0,
      rateFromPrevPct: triggeredCount > 0 ? 100 : 0,
    },
    {
      key: "DELIVERED",
      label: "Messages Delivered",
      count: deliveredCount,
      rateFromTopPct: pct(deliveredCount, triggeredCount),
      rateFromPrevPct: pct(deliveredCount, triggeredCount),
    },
    {
      key: "ENGAGED",
      label: "Contacts Engaged",
      count: engagedCount,
      rateFromTopPct: pct(engagedCount, triggeredCount),
      rateFromPrevPct: pct(engagedCount, Math.max(deliveredCount, 1)),
    },
    {
      key: "GOAL_EXITED",
      label: "Goal Achieved (Won)",
      count: goalCount,
      rateFromTopPct: pct(goalCount, triggeredCount),
      rateFromPrevPct: pct(goalCount, Math.max(engagedCount, 1)),
    },
    {
      key: "CONVERTED_REVENUE",
      label: "Paid Revenue Customers",
      count: convertedCount,
      rateFromTopPct: pct(convertedCount, triggeredCount),
      rateFromPrevPct: pct(convertedCount, Math.max(engagedCount, goalCount, 1)),
    },
  ];

  // Per-workflow leaderboard
  const workflows: WorkflowPerfRow[] = Array.from(wfStats.entries())
    .map(([workflowId, st]) => {
      const wf = wfMap.get(workflowId);
      return {
        workflowId,
        name: wf?.name ?? "Deleted Workflow",
        triggerType: wf?.triggerType ?? "UNKNOWN",
        status: wf?.status ?? "ARCHIVED",
        runs: st.runs,
        completed: st.completed,
        failed: st.failed,
        skipped: st.skipped,
        successRatePct: pct(st.completed, st.runs),
      };
    })
    .sort((a, b) => b.runs - a.runs || b.successRatePct - a.successRatePct);

  // Daily IST trend buckets (show up to last 14 days for compact UI readability when window >= 14)
  const bucketDays = Math.min(input.windowDays, 14);
  const dailyMap = new Map<string, DailyTrendBucket>();
  for (let i = bucketDays - 1; i >= 0; i -= 1) {
    const d = new Date(now.getTime() - i * 86_400_000);
    const key = toIstDateKey(d);
    dailyMap.set(key, { dateIst: key, runs: 0, messagesSent: 0, failures: 0 });
  }
  for (const r of input.runs) {
    const key = toIstDateKey(r.createdAt);
    const b = dailyMap.get(key);
    if (!b) continue;
    b.runs += 1;
    if (r.status.toUpperCase() === "FAILED") b.failures += 1;
  }
  for (const m of input.messages) {
    const key = toIstDateKey(m.createdAt);
    const b = dailyMap.get(key);
    if (!b) continue;
    b.messagesSent += 1;
    if (m.status.toUpperCase() === "FAILED") b.failures += 1;
  }
  const dailyTrend = Array.from(dailyMap.values());

  // Insights
  const insights: string[] = [];
  if (workflows[0] && workflows[0].runs > 0) {
    insights.push(
      `Top workflow "${workflows[0].name}" processed ${workflows[0].runs} run(s) with ${workflows[0].successRatePct}% completion.`,
    );
  }
  if (automatedMessagesSent > 0) {
    insights.push(
      `Automated delivery rate is ${deliveryRatePct}% (${deliveredMessages}/${automatedMessagesSent} messages).`,
    );
  }
  if (failedRuns > 0 || failedMessages > 0) {
    insights.push(
      `Detected ${failedRuns} failed run(s) and ${failedMessages} failed message(s) — check templates or provider keys.`,
    );
  }
  if (attributedRevenuePaise > 0) {
    const inr = Math.round(attributedRevenuePaise / 100).toLocaleString("en-IN");
    insights.push(
      `₹${inr} in paid invoices/orders matched ${convertedContacts} automation-reached contact(s) in the last ${input.windowDays} days.`,
    );
  }
  if (insights.length === 0) {
    insights.push(
      `No automated runs or dispatches recorded in the last ${input.windowDays} days yet.`,
    );
  }

  return {
    windowDays: input.windowDays,
    kpis: {
      totalRuns,
      completedRuns,
      failedRuns,
      skippedRuns,
      runSuccessRatePct,
      automatedMessagesSent,
      deliveryRatePct,
      uniqueContactsReached,
      convertedContacts,
      conversionRatePct,
      attributedRevenuePaise,
    },
    funnel,
    workflows,
    journeys,
    dailyTrend,
    insights,
  };
}

function csvSafeCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function formatAutomationAnalyticsCsv(report: AutomationAnalyticsReport): string {
  const lines: string[] = [];
  lines.push(["Section", "Name / Kind", "Channel / Trigger", "Total", "Success / Delivered", "Failed", "Rate %"].map(csvSafeCell).join(","));
  for (const w of report.workflows) {
    lines.push(
      ["WORKFLOW", w.name, w.triggerType, w.runs, w.completed, w.failed, w.successRatePct]
        .map(csvSafeCell)
        .join(","),
    );
  }
  for (const j of report.journeys) {
    lines.push(
      ["JOURNEY", j.kind, j.channel, j.total, j.delivered, j.failed, j.deliveryRatePct]
        .map(csvSafeCell)
        .join(","),
    );
  }
  return lines.join("\n");
}
