/**
 * Pure rank-tracking schedule evaluator, delta calculator, and rank-drop alert classifier.
 */

export type RankCadence = "DAILY" | "WEEKLY";

export interface RankScheduleConfig {
  cadence: RankCadence;
  hour: number; // 0-23 IST
  dropThreshold: number; // 1-10 positions
  notifyInApp: boolean;
}

export const DEFAULT_RANK_SCHEDULE: RankScheduleConfig = {
  cadence: "WEEKLY",
  hour: 8,
  dropThreshold: 3,
  notifyInApp: true,
};

export type RankAlertKind = "TOP3_EXIT" | "RANK_DROP" | "TOP3_ENTRY" | "RANK_GAIN";
export type RankAlertSeverity = "HIGH" | "MEDIUM" | "POSITIVE";

export interface RankAlert {
  keyword: string;
  kind: RankAlertKind;
  severity: RankAlertSeverity;
  previousRank: number | null;
  currentRank: number | null;
  delta: number | null;
  title: string;
  body: string;
}

export interface RankSnapshotRow {
  keyword: string;
  rank: number | null;
  previousRank: number | null;
  delta: number | null;
  checkedAt?: Date | string;
}

export interface RankHistorySummary {
  totalChecks: number;
  improvedCount: number;
  droppedCount: number;
  unchangedCount: number;
  top3Exits: number;
  top3Entries: number;
  biggestDrop: { keyword: string; delta: number; previousRank: number | null; rank: number | null } | null;
  biggestGain: { keyword: string; delta: number; previousRank: number | null; rank: number | null } | null;
}

function istDateString(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function istHourValue(d: Date): number {
  return Number(
    new Intl.DateTimeFormat("en-IN", {
      hour: "numeric",
      hour12: false,
      timeZone: "Asia/Kolkata",
    }).format(d),
  );
}

function daysBetweenIstDates(a: Date, b: Date): number {
  const [ay, am, ad] = istDateString(a).split("-").map(Number);
  const [by, bm, bd] = istDateString(b).split("-").map(Number);
  const utcA = Date.UTC(ay, am - 1, ad);
  const utcB = Date.UTC(by, bm - 1, bd);
  return Math.floor((utcB - utcA) / 86_400_000);
}

/** Normalize raw JSON config into a safe, bounded RankScheduleConfig. */
export function normalizeRankSchedule(raw: unknown): RankScheduleConfig {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const cadence: RankCadence = obj.cadence === "DAILY" || obj.cadence === "WEEKLY" ? obj.cadence : DEFAULT_RANK_SCHEDULE.cadence;
  const rawHour = Number(obj.hour);
  const hour = Number.isFinite(rawHour) ? Math.min(23, Math.max(0, Math.round(rawHour))) : DEFAULT_RANK_SCHEDULE.hour;
  const rawThreshold = Number(obj.dropThreshold);
  const dropThreshold = Number.isFinite(rawThreshold)
    ? Math.min(10, Math.max(1, Math.round(rawThreshold)))
    : DEFAULT_RANK_SCHEDULE.dropThreshold;
  const notifyInApp = typeof obj.notifyInApp === "boolean" ? obj.notifyInApp : DEFAULT_RANK_SCHEDULE.notifyInApp;
  return { cadence, hour, dropThreshold, notifyInApp };
}

/**
 * Positive delta means rank improved (e.g. #5 -> #2 = +3).
 * Negative delta means rank dropped (e.g. #2 -> #6 = -4).
 * Unranked (null) is treated as #21 when comparing against a ranked position.
 */
export function computeRankDelta(previousRank: number | null, currentRank: number | null): number | null {
  if (previousRank == null && currentRank == null) return null;
  if (previousRank != null && currentRank != null) return previousRank - currentRank;
  if (previousRank != null && currentRank == null) return previousRank - 21;
  return 21 - currentRank!;
}

function fmtRank(r: number | null): string {
  return r == null ? "Not in top 20" : `#${r}`;
}

/** Classify a rank transition into an actionable alert if it crosses Top-3 or exceeds dropThreshold. */
export function classifyRankMovement(input: {
  keyword: string;
  previousRank: number | null;
  currentRank: number | null;
  dropThreshold: number;
}): RankAlert | null {
  const { keyword, previousRank, currentRank } = input;
  const threshold = Math.max(1, Math.round(input.dropThreshold));
  if (previousRank == null && currentRank == null) return null;
  if (previousRank === currentRank) return null;

  const delta = computeRankDelta(previousRank, currentRank);
  if (delta == null) return null;

  const wasTop3 = previousRank != null && previousRank <= 3;
  const isTop3 = currentRank != null && currentRank <= 3;

  if (wasTop3 && !isTop3) {
    return {
      keyword,
      kind: "TOP3_EXIT",
      severity: "HIGH",
      previousRank,
      currentRank,
      delta,
      title: `Dropped out of Top 3: "${keyword}"`,
      body: `"${keyword}" moved from ${fmtRank(previousRank)} to ${fmtRank(currentRank)} (${delta}).`,
    };
  }

  if (delta <= -threshold) {
    const severity: RankAlertSeverity = delta <= -(threshold + 3) ? "HIGH" : "MEDIUM";
    return {
      keyword,
      kind: "RANK_DROP",
      severity,
      previousRank,
      currentRank,
      delta,
      title: `Rank drop on "${keyword}"`,
      body: `"${keyword}" dropped ${Math.abs(delta)} spots (${fmtRank(previousRank)} → ${fmtRank(currentRank)}).`,
    };
  }

  if (!wasTop3 && isTop3) {
    return {
      keyword,
      kind: "TOP3_ENTRY",
      severity: "POSITIVE",
      previousRank,
      currentRank,
      delta,
      title: `Entered Top 3: "${keyword}"`,
      body: `"${keyword}" climbed from ${fmtRank(previousRank)} to ${fmtRank(currentRank)} (+${delta}).`,
    };
  }

  if (delta >= threshold) {
    return {
      keyword,
      kind: "RANK_GAIN",
      severity: "POSITIVE",
      previousRank,
      currentRank,
      delta,
      title: `Rank gain on "${keyword}"`,
      body: `"${keyword}" gained ${delta} spots (${fmtRank(previousRank)} → ${fmtRank(currentRank)}).`,
    };
  }

  return null;
}

/** Decide whether an automated rank tracking schedule is due to run at `now` (IST). */
export function isRankScheduleDue(config: RankScheduleConfig, lastRunAt: Date | null, now = new Date()): boolean {
  if (istHourValue(now) < config.hour) return false;
  if (!lastRunAt) return true;
  const daysElapsed = daysBetweenIstDates(lastRunAt, now);
  if (config.cadence === "DAILY") return daysElapsed >= 1;
  return daysElapsed >= 7;
}

/** Aggregate movement counts, Top-3 transitions, and biggest movers across snapshots. */
export function summarizeRankHistory(snapshots: RankSnapshotRow[]): RankHistorySummary {
  let improvedCount = 0;
  let droppedCount = 0;
  let unchangedCount = 0;
  let top3Exits = 0;
  let top3Entries = 0;
  let biggestDrop: RankHistorySummary["biggestDrop"] = null;
  let biggestGain: RankHistorySummary["biggestGain"] = null;

  for (const s of snapshots) {
    const delta = s.delta;
    if (delta == null || delta === 0) {
      unchangedCount++;
    } else if (delta > 0) {
      improvedCount++;
      if (!biggestGain || delta > biggestGain.delta) {
        biggestGain = { keyword: s.keyword, delta, previousRank: s.previousRank, rank: s.rank };
      }
    } else {
      droppedCount++;
      if (!biggestDrop || delta < biggestDrop.delta) {
        biggestDrop = { keyword: s.keyword, delta, previousRank: s.previousRank, rank: s.rank };
      }
    }

    const wasTop3 = s.previousRank != null && s.previousRank <= 3;
    const isTop3 = s.rank != null && s.rank <= 3;
    if (wasTop3 && !isTop3) top3Exits++;
    if (!wasTop3 && isTop3) top3Entries++;
  }

  return {
    totalChecks: snapshots.length,
    improvedCount,
    droppedCount,
    unchangedCount,
    top3Exits,
    top3Entries,
    biggestDrop,
    biggestGain,
  };
}
