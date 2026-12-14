/**
 * Stage 09 (Phase 83) — Visual Social Publishing Calendar, Collision/Gap Detector & Bulk IST Slot Planner.
 *
 * Pure zero-dependency engine supporting:
 *  - Monthly IST (Asia/Kolkata, UTC+05:30) unified calendar across Facebook, Instagram & GBP posts
 *  - Same-channel scheduling collision detection (within 3 hours) & multi-day gap analysis
 *  - Conflict-free bulk IST auto-slot planner for unscheduled drafts
 *  - RFC 5545 (.ics) iCalendar & OWASP formula-safe CSV exporters
 */

export type CalendarChannel = "FACEBOOK" | "INSTAGRAM" | "GBP";
export type BulkCadence = "DAILY" | "ALTERNATE_DAYS" | "WEEKDAYS_ONLY";

export interface CalendarSourceSocialPost {
  id: string;
  headline: string;
  caption: string;
  channels: string[];
  status: "DRAFT" | "SCHEDULED" | "PUBLISHED" | "FAILED";
  imagePath: string | null;
  scheduledAt: Date | null;
  publishedAt: Date | null;
  forDate: string | null;
}

export interface CalendarSourceGooglePost {
  id: string;
  summary: string;
  topicType: string;
  status: string;
  scheduledAt: Date;
  postedAt: Date | null;
}

export interface CalendarItem {
  id: string;
  source: "SOCIAL" | "GBP";
  title: string;
  channels: CalendarChannel[];
  status: string;
  dateIst: string; // YYYY-MM-DD
  timeIst: string; // e.g. "11:00 AM"
  isoAt: string;
  hasImage: boolean;
  canReschedule: boolean;
}

export interface CalendarCollision {
  dateIst: string;
  channel: CalendarChannel;
  postIds: string[];
  reason: string;
}

export interface CalendarDayBucket {
  dateIst: string;
  dayOfMonth: number;
  dayOfWeek: number; // 0=Sun..6=Sat
  density: "EMPTY" | "LIGHT" | "OPTIMAL" | "CROWDED";
  hasCollision: boolean;
  items: CalendarItem[];
}

export interface SocialCalendarView {
  month: string; // YYYY-MM
  daysInMonth: number;
  firstDayOfWeek: number; // 0=Sun..6=Sat
  days: CalendarDayBucket[];
  collisions: CalendarCollision[];
  stats: {
    totalItems: number;
    scheduledCount: number;
    publishedCount: number;
    failedCount: number;
    activeDays: number;
    coveragePct: number;
    collisionCount: number;
    longestGapDays: number;
    byChannel: Record<CalendarChannel, number>;
  };
}

const IST_OFFSET_MS = 330 * 60_000;

export function toIstDateAndTime(d: Date): { dateIst: string; timeIst: string; hourIst: number; dowIst: number } {
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const day = String(ist.getUTCDate()).padStart(2, "0");
  const hour = ist.getUTCHours();
  const min = String(ist.getUTCMinutes()).padStart(2, "0");
  const ampm = hour >= 12 ? "PM" : "AM";
  const hr12 = hour % 12 === 0 ? 12 : hour % 12;
  return {
    dateIst: `${y}-${m}-${day}`,
    timeIst: `${hr12}:${min} ${ampm}`,
    hourIst: hour,
    dowIst: ist.getUTCDay(),
  };
}

export function istDateTimeToUtc(dateIst: string, hourIst: number, minuteIst = 0): Date {
  const hr = String(Math.max(0, Math.min(23, Math.round(hourIst)))).padStart(2, "0");
  const mn = String(Math.max(0, Math.min(59, Math.round(minuteIst)))).padStart(2, "0");
  return new Date(`${dateIst}T${hr}:${mn}:00+05:30`);
}

export function normalizeMonthKey(raw?: string | null, now = new Date()): string {
  if (raw && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw.trim())) return raw.trim();
  const { dateIst } = toIstDateAndTime(now);
  return dateIst.slice(0, 7);
}

export function getMonthUtcBounds(month: string): { startUtc: Date; endUtc: Date; daysInMonth: number; firstDayOfWeek: number } {
  const [yStr, mStr] = month.split("-");
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();
  const firstDayOfWeek = new Date(Date.UTC(year, monthIdx, 1)).getUTCDay();
  // Start at 00:00:00+05:30 on day 1, end at 23:59:59.999+05:30 on last day
  const startUtc = new Date(`${month}-01T00:00:00+05:30`);
  const endUtc = new Date(`${month}-${String(daysInMonth).padStart(2, "0")}T23:59:59.999+05:30`);
  return { startUtc, endUtc, daysInMonth, firstDayOfWeek };
}

export function buildSocialCalendarView(input: {
  month: string;
  socialPosts: CalendarSourceSocialPost[];
  googlePosts: CalendarSourceGooglePost[];
}): SocialCalendarView {
  const month = normalizeMonthKey(input.month);
  const { daysInMonth, firstDayOfWeek } = getMonthUtcBounds(month);

  const items: CalendarItem[] = [];

  for (const p of input.socialPosts) {
    const dt = p.publishedAt ?? p.scheduledAt;
    if (!dt) continue;
    const { dateIst, timeIst } = toIstDateAndTime(dt);
    if (!dateIst.startsWith(month)) continue;
    const channels = p.channels.filter((c): c is CalendarChannel => c === "FACEBOOK" || c === "INSTAGRAM");
    items.push({
      id: p.id,
      source: "SOCIAL",
      title: (p.headline || p.caption).slice(0, 64),
      channels: channels.length ? channels : ["FACEBOOK"],
      status: p.status,
      dateIst,
      timeIst,
      isoAt: dt.toISOString(),
      hasImage: Boolean(p.imagePath),
      canReschedule: p.status === "SCHEDULED" || p.status === "DRAFT" || p.status === "FAILED",
    });
  }

  for (const g of input.googlePosts) {
    const dt = g.postedAt ?? g.scheduledAt;
    if (!dt) continue;
    const { dateIst, timeIst } = toIstDateAndTime(dt);
    if (!dateIst.startsWith(month)) continue;
    items.push({
      id: g.id,
      source: "GBP",
      title: g.summary.slice(0, 64),
      channels: ["GBP"],
      status: g.status,
      dateIst,
      timeIst,
      isoAt: dt.toISOString(),
      hasImage: false,
      canReschedule: false,
    });
  }

  items.sort((a, b) => a.isoAt.localeCompare(b.isoAt));

  // Collision detection: 2+ posts on the same channel within 3 hours on the same IST date
  const collisions: CalendarCollision[] = [];
  const collisionDates = new Set<string>();
  const byDateAndChannel = new Map<string, CalendarItem[]>();

  for (const item of items) {
    for (const ch of item.channels) {
      const key = `${item.dateIst}|${ch}`;
      const list = byDateAndChannel.get(key) ?? [];
      list.push(item);
      byDateAndChannel.set(key, list);
    }
  }

  for (const [key, list] of byDateAndChannel.entries()) {
    if (list.length < 2) continue;
    const [dateIst, ch] = key.split("|") as [string, CalendarChannel];
    for (let i = 1; i < list.length; i++) {
      const diffMs = new Date(list[i].isoAt).getTime() - new Date(list[i - 1].isoAt).getTime();
      if (diffMs <= 3 * 3600_000) {
        collisionDates.add(dateIst);
        collisions.push({
          dateIst,
          channel: ch,
          postIds: [list[i - 1].id, list[i].id],
          reason: `${list.length} ${ch} posts scheduled within 3 hours on ${dateIst}`,
        });
        break;
      }
    }
  }

  const itemsByDate = new Map<string, CalendarItem[]>();
  for (const item of items) {
    const list = itemsByDate.get(item.dateIst) ?? [];
    list.push(item);
    itemsByDate.set(item.dateIst, list);
  }

  const days: CalendarDayBucket[] = [];
  let activeDays = 0;
  let longestGapDays = 0;
  let currentGap = 0;

  for (let d = 1; d <= daysInMonth; d++) {
    const dateIst = `${month}-${String(d).padStart(2, "0")}`;
    const dow = (firstDayOfWeek + d - 1) % 7;
    const dayItems = itemsByDate.get(dateIst) ?? [];
    if (dayItems.length > 0) {
      activeDays++;
      currentGap = 0;
    } else {
      currentGap++;
      if (currentGap > longestGapDays) longestGapDays = currentGap;
    }
    const density: CalendarDayBucket["density"] =
      dayItems.length === 0 ? "EMPTY" : dayItems.length === 1 ? "LIGHT" : dayItems.length <= 3 ? "OPTIMAL" : "CROWDED";
    days.push({
      dateIst,
      dayOfMonth: d,
      dayOfWeek: dow,
      density,
      hasCollision: collisionDates.has(dateIst),
      items: dayItems,
    });
  }

  const byChannel: Record<CalendarChannel, number> = { FACEBOOK: 0, INSTAGRAM: 0, GBP: 0 };
  let scheduledCount = 0;
  let publishedCount = 0;
  let failedCount = 0;

  for (const item of items) {
    for (const ch of item.channels) byChannel[ch]++;
    if (item.status === "SCHEDULED") scheduledCount++;
    else if (item.status === "PUBLISHED" || item.status === "POSTED") publishedCount++;
    else if (item.status === "FAILED") failedCount++;
  }

  return {
    month,
    daysInMonth,
    firstDayOfWeek,
    days,
    collisions,
    stats: {
      totalItems: items.length,
      scheduledCount,
      publishedCount,
      failedCount,
      activeDays,
      coveragePct: Math.round((activeDays / daysInMonth) * 100),
      collisionCount: collisions.length,
      longestGapDays,
      byChannel,
    },
  };
}

export interface PlannedBulkSlot {
  postId: string;
  dateIst: string;
  scheduledAt: Date;
  isoIst: string;
}

export function planBulkScheduleSlots(input: {
  postIds: string[];
  startDateIst: string; // YYYY-MM-DD
  hourIst: number; // 7..21
  minuteIst?: number;
  cadence: BulkCadence;
  occupiedDatesIst?: Iterable<string>;
  skipOccupiedDays?: boolean;
}): PlannedBulkSlot[] {
  const occupied = new Set(input.occupiedDatesIst ?? []);
  const hour = Math.max(7, Math.min(21, Math.round(input.hourIst)));
  const minute = Math.max(0, Math.min(59, Math.round(input.minuteIst ?? 0)));
  const baseDate = new Date(`${input.startDateIst}T00:00:00+05:30`);
  if (Number.isNaN(baseDate.getTime())) {
    throw new Error("Invalid startDateIst (expected YYYY-MM-DD)");
  }

  const stepDays = input.cadence === "ALTERNATE_DAYS" ? 2 : 1;
  const planned: PlannedBulkSlot[] = [];
  let cursorOffset = 0;
  let safety = 0;

  for (const postId of input.postIds) {
    while (safety < 180) {
      safety++;
      const candidate = new Date(baseDate.getTime() + cursorOffset * 86_400_000);
      const { dateIst, dowIst } = toIstDateAndTime(candidate);

      const isWeekend = dowIst === 0 || dowIst === 6;
      if (input.cadence === "WEEKDAYS_ONLY" && isWeekend) {
        cursorOffset += 1;
        continue;
      }
      if (input.skipOccupiedDays && occupied.has(dateIst)) {
        cursorOffset += 1;
        continue;
      }

      const isoIst = `${dateIst}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+05:30`;
      planned.push({
        postId,
        dateIst,
        scheduledAt: new Date(isoIst),
        isoIst,
      });
      occupied.add(dateIst);
      cursorOffset += stepDays;
      break;
    }
  }

  return planned;
}

function escapeIcsText(raw: string): string {
  return raw
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function toIcsUtc(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

export function formatCalendarIcs(businessName: string, view: SocialCalendarView): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//DEPIORO AI//Social Publishing Calendar//EN",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${escapeIcsText(`${businessName} — Social Calendar (${view.month})`)}`,
  ];

  for (const day of view.days) {
    for (const item of day.items) {
      const start = new Date(item.isoAt);
      const end = new Date(start.getTime() + 30 * 60_000);
      lines.push(
        "BEGIN:VEVENT",
        `UID:depioro-${item.source.toLowerCase()}-${item.id}@depioro.ai`,
        `DTSTAMP:${toIcsUtc(start)}`,
        `DTSTART:${toIcsUtc(start)}`,
        `DTEND:${toIcsUtc(end)}`,
        `SUMMARY:${escapeIcsText(`[${item.channels.join("+")}] ${item.title}`)}`,
        `DESCRIPTION:${escapeIcsText(`Status: ${item.status} | Channels: ${item.channels.join(", ")} | Time (IST): ${item.timeIst}`)}`,
        "END:VEVENT",
      );
    }
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

function csvCell(value: string | number): string {
  const s = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function formatCalendarCsv(view: SocialCalendarView): string {
  const header = ["Date (IST)", "Time (IST)", "Source", "Channels", "Status", "Title", "Post ID"].map(csvCell).join(",");
  const rows: string[] = [header];
  for (const day of view.days) {
    for (const item of day.items) {
      rows.push(
        [item.dateIst, item.timeIst, item.source, item.channels.join(" | "), item.status, item.title, item.id]
          .map(csvCell)
          .join(","),
      );
    }
  }
  return rows.join("\n");
}
