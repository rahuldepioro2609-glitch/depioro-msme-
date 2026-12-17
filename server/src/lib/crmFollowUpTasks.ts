/**
 * Phase 107 — CRM Follow-Up Tasks & Calendar Sync Engine
 *
 * Zero-dependency domain engine for:
 * - Multi-channel MSME follow-up tasks (CALL, WHATSAPP, MEETING, SITE_VISIT, QUOTE_SEND, PAYMENT_FOLLOWUP)
 * - IST-aware (Asia/Kolkata +05:30) agenda bucketing: OVERDUE, TODAY, UPCOMING, COMPLETED
 * - Constant-time calendar feed token generation & verification for live .ics subscriptions
 * - RFC 5545 iCalendar (.ics) generator with VALARM reminders & stable UIDs
 * - 1-click Google Calendar & Outlook Web event deep links
 * - Lead `nextFollowUpAt` synchronization & OWASP formula-safe CSV export
 */

import crypto from "node:crypto";

export const CRM_TASKS_RULE_TYPE = "CRM_FOLLOWUP_TASKS";

export const CRM_TASK_TYPES = [
  "CALL",
  "WHATSAPP",
  "MEETING",
  "SITE_VISIT",
  "QUOTE_SEND",
  "PAYMENT_FOLLOWUP",
] as const;
export type CrmTaskType = (typeof CRM_TASK_TYPES)[number];

export const CRM_TASK_PRIORITIES = ["HIGH", "MEDIUM", "LOW"] as const;
export type CrmTaskPriority = (typeof CRM_TASK_PRIORITIES)[number];

export const CRM_TASK_STATUSES = ["PENDING", "COMPLETED", "CANCELLED"] as const;
export type CrmTaskStatus = (typeof CRM_TASK_STATUSES)[number];

export type AgendaBucket = "OVERDUE" | "TODAY" | "UPCOMING" | "COMPLETED";

export interface CrmFollowUpTask {
  id: string;
  leadId: string | null;
  leadName: string | null;
  leadPhone: string | null;
  title: string;
  type: CrmTaskType;
  priority: CrmTaskPriority;
  status: CrmTaskStatus;
  dueAt: string; // ISO UTC string
  durationMinutes: number;
  reminderMinutesBefore: number;
  notes: string | null;
  assigneeName: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface CrmTasksStoreConfig {
  calendarFeedToken: string;
  defaultDurationMinutes: number;
  defaultReminderMinutes: number;
  tasks: CrmFollowUpTask[];
}

export interface EnrichedFollowUpTask extends CrmFollowUpTask {
  bucket: AgendaBucket;
  isOverdue: boolean;
  googleCalendarUrl: string;
  outlookCalendarUrl: string;
  whatsappUrl: string | null;
}

export interface FollowUpTasksSummary {
  totalTasks: number;
  pendingCount: number;
  overdueCount: number;
  dueTodayCount: number;
  upcomingCount: number;
  completedCount: number;
  highPriorityPendingCount: number;
  completionRatePct: number;
}

const IST_OFFSET_MS = 330 * 60_000;

export function generateCalendarFeedToken(): string {
  return `cal_${crypto.randomBytes(18).toString("hex")}`;
}

export function verifyCalendarFeedToken(expected: string, provided: string): boolean {
  if (!expected || !provided) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function normalizeTasksStore(raw: unknown): CrmTasksStoreConfig {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const token =
    typeof obj.calendarFeedToken === "string" && obj.calendarFeedToken.trim().length >= 16
      ? obj.calendarFeedToken.trim()
      : generateCalendarFeedToken();
  const defaultDurationMinutes = Math.min(240, Math.max(10, Number(obj.defaultDurationMinutes) || 30));
  const defaultReminderMinutes = Math.min(1440, Math.max(0, Number(obj.defaultReminderMinutes) || 15));

  const rawTasks = Array.isArray(obj.tasks) ? obj.tasks : [];
  const tasks: CrmFollowUpTask[] = rawTasks
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((t) => {
      const type = CRM_TASK_TYPES.includes(t.type as CrmTaskType) ? (t.type as CrmTaskType) : "CALL";
      const priority = CRM_TASK_PRIORITIES.includes(t.priority as CrmTaskPriority)
        ? (t.priority as CrmTaskPriority)
        : "MEDIUM";
      const status = CRM_TASK_STATUSES.includes(t.status as CrmTaskStatus)
        ? (t.status as CrmTaskStatus)
        : "PENDING";
      const dueMs = Date.parse(String(t.dueAt ?? ""));
      const dueAt = Number.isFinite(dueMs) ? new Date(dueMs).toISOString() : new Date().toISOString();

      return {
        id: String(t.id ?? "").trim(),
        leadId: typeof t.leadId === "string" && t.leadId.trim() ? t.leadId.trim() : null,
        leadName: typeof t.leadName === "string" && t.leadName.trim() ? t.leadName.trim().slice(0, 100) : null,
        leadPhone: typeof t.leadPhone === "string" && t.leadPhone.trim() ? t.leadPhone.trim().slice(0, 30) : null,
        title: String(t.title ?? "").trim().slice(0, 140),
        type,
        priority,
        status,
        dueAt,
        durationMinutes: Math.min(240, Math.max(10, Number(t.durationMinutes) || 30)),
        reminderMinutesBefore: Math.min(1440, Math.max(0, Number(t.reminderMinutesBefore) || 15)),
        notes: typeof t.notes === "string" && t.notes.trim() ? t.notes.trim().slice(0, 500) : null,
        assigneeName:
          typeof t.assigneeName === "string" && t.assigneeName.trim() ? t.assigneeName.trim().slice(0, 80) : null,
        createdAt: String(t.createdAt ?? new Date().toISOString()),
        completedAt: typeof t.completedAt === "string" && t.completedAt.trim() ? t.completedAt : null,
      };
    })
    .filter((t) => t.id && t.title);

  return {
    calendarFeedToken: token,
    defaultDurationMinutes,
    defaultReminderMinutes,
    tasks,
  };
}

function istDateKey(date: Date): string {
  return new Date(date.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function classifyTaskBucket(task: CrmFollowUpTask, now = new Date()): AgendaBucket {
  if (task.status !== "PENDING") return "COMPLETED";
  const dueMs = Date.parse(task.dueAt);
  if (!Number.isFinite(dueMs)) return "UPCOMING";
  if (dueMs < now.getTime()) return "OVERDUE";
  if (istDateKey(new Date(dueMs)) === istDateKey(now)) return "TODAY";
  return "UPCOMING";
}

function toCompactUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

export function buildGoogleCalendarLink(task: CrmFollowUpTask, businessName: string): string {
  const start = new Date(task.dueAt);
  const end = new Date(start.getTime() + task.durationMinutes * 60_000);
  const summary = `[${task.type}] ${task.title}${task.leadName ? ` — ${task.leadName}` : ""}`;
  const detailsParts = [
    `Workspace: ${businessName}`,
    task.leadName ? `Lead: ${task.leadName}` : null,
    task.leadPhone ? `Phone: ${task.leadPhone}` : null,
    `Priority: ${task.priority}`,
    task.notes ? `Notes: ${task.notes}` : null,
  ].filter(Boolean);

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: summary,
    dates: `${toCompactUtc(start)}/${toCompactUtc(end)}`,
    details: detailsParts.join("\n"),
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildOutlookCalendarLink(task: CrmFollowUpTask, businessName: string): string {
  const start = new Date(task.dueAt);
  const end = new Date(start.getTime() + task.durationMinutes * 60_000);
  const subject = `[${task.type}] ${task.title}${task.leadName ? ` — ${task.leadName}` : ""}`;
  const bodyParts = [
    `Workspace: ${businessName}`,
    task.leadName ? `Lead: ${task.leadName}` : null,
    task.leadPhone ? `Phone: ${task.leadPhone}` : null,
    `Priority: ${task.priority}`,
    task.notes ? `Notes: ${task.notes}` : null,
  ].filter(Boolean);

  const params = new URLSearchParams({
    path: "/calendar/action/compose",
    rru: "addevent",
    subject,
    startdt: start.toISOString(),
    enddt: end.toISOString(),
    body: bodyParts.join("\n"),
  });
  return `https://outlook.live.com/calendar/0/deeplink/compose?${params.toString()}`;
}

function buildWhatsappQuickLink(task: CrmFollowUpTask, businessName: string): string | null {
  if (!task.leadPhone) return null;
  const digits = task.leadPhone.replace(/\D/g, "");
  if (digits.length < 10) return null;
  const target = digits.length === 10 ? `91${digits}` : digits;
  const msg = `Namaste ${task.leadName || ""}! Following up from ${businessName} regarding: ${task.title}`.trim();
  return `https://wa.me/${target}?text=${encodeURIComponent(msg)}`;
}

export function enrichAndSortFollowUpTasks(
  tasks: CrmFollowUpTask[],
  businessName: string,
  now = new Date(),
): EnrichedFollowUpTask[] {
  const bucketRank: Record<AgendaBucket, number> = { OVERDUE: 0, TODAY: 1, UPCOMING: 2, COMPLETED: 3 };
  const prioRank: Record<CrmTaskPriority, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };

  return tasks
    .map((task) => {
      const bucket = classifyTaskBucket(task, now);
      return {
        ...task,
        bucket,
        isOverdue: bucket === "OVERDUE",
        googleCalendarUrl: buildGoogleCalendarLink(task, businessName),
        outlookCalendarUrl: buildOutlookCalendarLink(task, businessName),
        whatsappUrl: buildWhatsappQuickLink(task, businessName),
      };
    })
    .sort((a, b) => {
      const br = bucketRank[a.bucket] - bucketRank[b.bucket];
      if (br !== 0) return br;
      if (a.bucket === "COMPLETED") {
        return Date.parse(b.completedAt ?? b.dueAt) - Date.parse(a.completedAt ?? a.dueAt);
      }
      const dueDiff = Date.parse(a.dueAt) - Date.parse(b.dueAt);
      if (dueDiff !== 0) return dueDiff;
      return prioRank[a.priority] - prioRank[b.priority];
    });
}

export function summarizeFollowUpTasks(enriched: EnrichedFollowUpTask[]): FollowUpTasksSummary {
  const totalTasks = enriched.length;
  const overdueCount = enriched.filter((t) => t.bucket === "OVERDUE").length;
  const dueTodayCount = enriched.filter((t) => t.bucket === "TODAY").length;
  const upcomingCount = enriched.filter((t) => t.bucket === "UPCOMING").length;
  const completedCount = enriched.filter((t) => t.status === "COMPLETED").length;
  const pendingCount = overdueCount + dueTodayCount + upcomingCount;
  const highPriorityPendingCount = enriched.filter(
    (t) => t.status === "PENDING" && t.priority === "HIGH",
  ).length;
  const completionRatePct = totalTasks > 0 ? Math.round((completedCount / totalTasks) * 100) : 0;

  return {
    totalTasks,
    pendingCount,
    overdueCount,
    dueTodayCount,
    upcomingCount,
    completedCount,
    highPriorityPendingCount,
    completionRatePct,
  };
}

/** Computes the earliest pending follow-up ISO timestamp for a given leadId, or null if none exist. */
export function computeEarliestPendingFollowUp(tasks: CrmFollowUpTask[], leadId: string): Date | null {
  let earliestMs: number | null = null;
  for (const t of tasks) {
    if (t.leadId !== leadId || t.status !== "PENDING") continue;
    const ms = Date.parse(t.dueAt);
    if (!Number.isFinite(ms)) continue;
    if (earliestMs === null || ms < earliestMs) earliestMs = ms;
  }
  return earliestMs !== null ? new Date(earliestMs) : null;
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** Builds an RFC 5545 iCalendar (.ics) feed for all pending CRM follow-up tasks. */
export function buildFollowUpIcsCalendar(
  businessName: string,
  tasks: CrmFollowUpTask[],
  now = new Date(),
): string {
  const dtstamp = toCompactUtc(now);
  const pending = tasks.filter((t) => t.status === "PENDING");
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//DEPIORO AI//CRM Follow-Up Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(`${businessName} — CRM Follow-Ups`)}`,
    "X-WR-TIMEZONE:Asia/Kolkata",
  ];

  for (const task of pending) {
    const start = new Date(task.dueAt);
    if (!Number.isFinite(start.getTime())) continue;
    const end = new Date(start.getTime() + task.durationMinutes * 60_000);
    const summary = `[${task.type}] ${task.title}${task.leadName ? ` — ${task.leadName}` : ""}`;
    const descParts = [
      `Priority: ${task.priority}`,
      task.leadName ? `Lead: ${task.leadName}` : null,
      task.leadPhone ? `Phone: ${task.leadPhone}` : null,
      task.assigneeName ? `Owner: ${task.assigneeName}` : null,
      task.notes ? `Notes: ${task.notes}` : null,
    ].filter(Boolean);

    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${task.id}@depioro.ai`);
    lines.push(`DTSTAMP:${dtstamp}`);
    lines.push(`DTSTART:${toCompactUtc(start)}`);
    lines.push(`DTEND:${toCompactUtc(end)}`);
    lines.push(`SUMMARY:${escapeIcsText(summary)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(descParts.join("\n"))}`);
    lines.push(`CATEGORIES:CRM,${task.type}`);
    lines.push(`PRIORITY:${task.priority === "HIGH" ? 1 : task.priority === "MEDIUM" ? 5 : 9}`);
    if (task.reminderMinutesBefore > 0) {
      lines.push("BEGIN:VALARM");
      lines.push("ACTION:DISPLAY");
      lines.push(`DESCRIPTION:${escapeIcsText(`Reminder: ${summary}`)}`);
      lines.push(`TRIGGER:-PT${task.reminderMinutesBefore}M`);
      lines.push("END:VALARM");
    }
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}

function csvSafeCell(value: unknown): string {
  const str = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function formatFollowUpTasksCsv(tasks: EnrichedFollowUpTask[]): string {
  const header = [
    "Task ID",
    "Title",
    "Type",
    "Priority",
    "Status",
    "Bucket",
    "Due At (UTC)",
    "Duration (min)",
    "Lead Name",
    "Lead Phone",
    "Assignee",
    "Notes",
    "Completed At",
  ];
  const rows = tasks.map((t) => [
    t.id,
    t.title,
    t.type,
    t.priority,
    t.status,
    t.bucket,
    t.dueAt,
    t.durationMinutes,
    t.leadName ?? "",
    t.leadPhone ?? "",
    t.assigneeName ?? "",
    t.notes ?? "",
    t.completedAt ?? "",
  ]);
  return [header, ...rows].map((r) => r.map(csvSafeCell).join(",")).join("\n");
}
