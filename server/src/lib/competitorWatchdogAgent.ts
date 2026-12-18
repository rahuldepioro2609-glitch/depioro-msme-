/**
 * Phase 126 — Competitor Watchdog Agent
 *
 * Zero-dependency domain engine for:
 * 1. Continuous local competitor monitoring across Google Maps ratings,
 *    review volume velocity, GBP photo coverage, and keyword/Geo-Grid displacements.
 * 2. Deterministic 0–100 Competitive Defense Score (Grade A+..D) & Threat Level
 *    (LOW | MODERATE | HIGH | CRITICAL).
 * 3. Deduplicated rival threat alerts paired with 1-tap counter-move playbooks
 *    mapped to Phase 121 Agent Orchestrator tools.
 * 4. OWASP formula-safe CSV export.
 */

export const WATCHDOG_AGENT_RULE_TYPE = "COMPETITOR_WATCHDOG_AGENT";

export const WATCHDOG_CADENCES = ["DAILY", "WEEKLY"] as const;
export type WatchdogCadence = (typeof WATCHDOG_CADENCES)[number];

export const WATCHDOG_ALERT_TYPES = [
  "RATING_OVERTAKE",
  "REVIEW_SURGE",
  "RANK_DISPLACEMENT",
  "PHOTO_GAP",
  "SOV_EROSION",
] as const;
export type WatchdogAlertType = (typeof WATCHDOG_ALERT_TYPES)[number];

export type WatchdogAlertSeverity = "CRITICAL" | "HIGH" | "MEDIUM";
export type WatchdogAlertStatus = "OPEN" | "COUNTERED" | "DISMISSED";
export type WatchdogThreatLevel = "LOW" | "MODERATE" | "HIGH" | "CRITICAL";

export interface WatchdogCompetitorRow {
  name: string;
  rating: number;
  reviewCount: number;
  photoCount: number;
}

export interface WatchdogAlert {
  id: string;
  fingerprint: string;
  type: WatchdogAlertType;
  severity: WatchdogAlertSeverity;
  competitorName: string;
  title: string;
  evidence: string;
  counterMoveTitle: string;
  counterMoveAction: string;
  toolKey: string;
  status: WatchdogAlertStatus;
  orchestratorProposalId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WatchdogScanRun {
  id: string;
  ranAt: string;
  defenseScore: number;
  grade: string;
  threatLevel: WatchdogThreatLevel;
  rivalsAnalyzed: number;
  newAlertsCount: number;
  criticalCount: number;
}

export interface WatchdogConfig {
  enabled: boolean;
  cadence: WatchdogCadence;
  reviewGapThreshold: number;
  ratingGapThreshold: number;
  notifyOnCritical: boolean;
  autoQueueCounterMoves: boolean;
  lastScanAt: string | null;
  lastDefenseScore: number | null;
  runs: WatchdogScanRun[];
  alerts: WatchdogAlert[];
}

export interface WatchdogLiveSignals {
  businessName: string;
  city: string;
  yourRating: number;
  yourReviewCount: number;
  yourPhotoCount: number;
  rivals: WatchdogCompetitorRow[];
  displacedKeywords: Array<{ keyword: string; rank: number | null; leaderName?: string }>;
  latestGeoGridSolv: number | null;
  now?: Date;
}

export function normalizeWatchdogConfig(raw: unknown): WatchdogConfig {
  const rec = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const cadence = WATCHDOG_CADENCES.includes(rec.cadence as WatchdogCadence)
    ? (rec.cadence as WatchdogCadence)
    : "WEEKLY";
  const reviewGapThreshold =
    typeof rec.reviewGapThreshold === "number" && Number.isFinite(rec.reviewGapThreshold)
      ? Math.max(5, Math.min(500, Math.round(rec.reviewGapThreshold)))
      : 20;
  const ratingGapThreshold =
    typeof rec.ratingGapThreshold === "number" && Number.isFinite(rec.ratingGapThreshold)
      ? Math.max(0.1, Math.min(2, Math.round(rec.ratingGapThreshold * 10) / 10))
      : 0.2;

  const runs = Array.isArray(rec.runs)
    ? (rec.runs as WatchdogScanRun[]).filter((r) => r && typeof r.id === "string").slice(0, 30)
    : [];
  const alerts = Array.isArray(rec.alerts)
    ? (rec.alerts as WatchdogAlert[]).filter((a) => a && typeof a.id === "string").slice(0, 100)
    : [];

  return {
    enabled: typeof rec.enabled === "boolean" ? rec.enabled : true,
    cadence,
    reviewGapThreshold,
    ratingGapThreshold,
    notifyOnCritical: typeof rec.notifyOnCritical === "boolean" ? rec.notifyOnCritical : true,
    autoQueueCounterMoves:
      typeof rec.autoQueueCounterMoves === "boolean" ? rec.autoQueueCounterMoves : false,
    lastScanAt: typeof rec.lastScanAt === "string" ? rec.lastScanAt : null,
    lastDefenseScore:
      typeof rec.lastDefenseScore === "number" && Number.isFinite(rec.lastDefenseScore)
        ? rec.lastDefenseScore
        : null,
    runs,
    alerts,
  };
}

export function extractCompetitorRows(rawRows: unknown): WatchdogCompetitorRow[] {
  if (!Array.isArray(rawRows)) return [];
  const rows: WatchdogCompetitorRow[] = [];
  for (const item of rawRows) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const name = String(obj.name ?? obj.title ?? "").trim();
    if (!name) continue;
    const rating = Number(obj.rating ?? 0);
    const reviewCount = Number(obj.reviewCount ?? obj.reviews ?? obj.userRatingCount ?? 0);
    const photoCount = Number(obj.photoCount ?? obj.photos ?? 0);
    rows.push({
      name: name.slice(0, 100),
      rating: Number.isFinite(rating) ? Math.max(0, Math.min(5, Math.round(rating * 10) / 10)) : 0,
      reviewCount: Number.isFinite(reviewCount) ? Math.max(0, Math.round(reviewCount)) : 0,
      photoCount: Number.isFinite(photoCount) ? Math.max(0, Math.round(photoCount)) : 0,
    });
  }
  return rows.slice(0, 20);
}

function gradeFromScore(score: number): string {
  if (score >= 90) return "A+";
  if (score >= 80) return "A";
  if (score >= 70) return "B";
  if (score >= 55) return "C";
  return "D";
}

function threatFromScore(score: number, criticalCount: number): WatchdogThreatLevel {
  if (criticalCount >= 2 || score < 45) return "CRITICAL";
  if (criticalCount >= 1 || score < 65) return "HIGH";
  if (score < 82) return "MODERATE";
  return "LOW";
}

function slugKey(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 40);
}

export function evaluateCompetitorWatchdogSignals(
  signals: WatchdogLiveSignals,
  config: WatchdogConfig,
) {
  const candidates: Array<Omit<WatchdogAlert, "id" | "status" | "createdAt" | "updatedAt">> = [];
  let penalty = 0;

  const sortedByReviews = [...signals.rivals].sort(
    (a, b) => b.reviewCount - a.reviewCount || b.rating - a.rating,
  );
  const topRival = sortedByReviews[0] ?? null;

  // 1. Rating Overtake Check
  const higherRatedRivals = signals.rivals
    .filter((r) => r.rating - signals.yourRating >= config.ratingGapThreshold)
    .sort((a, b) => b.rating - a.rating);
  if (higherRatedRivals.length > 0) {
    const leader = higherRatedRivals[0];
    const gap = Math.round((leader.rating - signals.yourRating) * 10) / 10;
    const isCritical = gap >= 0.5 || signals.yourRating < 4.0;
    penalty += isCritical ? 25 : 15;
    candidates.push({
      fingerprint: `RATING_OVERTAKE_${slugKey(leader.name)}`,
      type: "RATING_OVERTAKE",
      severity: isCritical ? "CRITICAL" : "HIGH",
      competitorName: leader.name,
      title: `${leader.name} leads by +${gap}★ on Google Maps`,
      evidence: `${leader.name} holds ${leader.rating.toFixed(1)}★ (${leader.reviewCount} reviews) vs ${signals.businessName}'s ${signals.yourRating.toFixed(1)}★ (${signals.yourReviewCount} reviews).`,
      counterMoveTitle: "Launch Happy-Customer Review Sprint & Reply Audit",
      counterMoveAction: `Draft empathetic replies for pending reviews and trigger a WhatsApp review request to recent satisfied buyers to close the ${gap}★ gap.`,
      toolKey: "draft_review_replies",
    });
  }

  // 2. Review Volume Surge / Gap Check
  const reviewLeaders = signals.rivals
    .filter((r) => r.reviewCount - signals.yourReviewCount >= config.reviewGapThreshold)
    .sort((a, b) => b.reviewCount - a.reviewCount);
  if (reviewLeaders.length > 0) {
    const leader = reviewLeaders[0];
    const gap = leader.reviewCount - signals.yourReviewCount;
    const isCritical = gap >= config.reviewGapThreshold * 3;
    penalty += isCritical ? 22 : 12;
    candidates.push({
      fingerprint: `REVIEW_SURGE_${slugKey(leader.name)}`,
      type: "REVIEW_SURGE",
      severity: isCritical ? "CRITICAL" : "HIGH",
      competitorName: leader.name,
      title: `${leader.name} has ${gap} more Google reviews`,
      evidence: `${leader.name} has ${leader.reviewCount} reviews compared to your ${signals.yourReviewCount} reviews (threshold: ${config.reviewGapThreshold}).`,
      counterMoveTitle: "Draft WhatsApp Review Generation Campaign",
      counterMoveAction: `Send a polite Hinglish review-funnel campaign to your recent buyers to add ${Math.min(gap, 25)}+ new verified reviews this month.`,
      toolKey: "draft_whatsapp_campaign",
    });
  }

  // 3. Keyword Rank Displacement Check
  const displaced = signals.displacedKeywords.filter((k) => k.rank === null || k.rank > 3);
  if (displaced.length > 0) {
    const first = displaced[0];
    const isCritical = displaced.length >= 3 || first.rank === null;
    penalty += isCritical ? 20 : 12;
    const rivalLabel = first.leaderName || topRival?.name || "Local Top-3 Rivals";
    candidates.push({
      fingerprint: `RANK_DISPLACEMENT_${slugKey(first.keyword)}`,
      type: "RANK_DISPLACEMENT",
      severity: isCritical ? "CRITICAL" : "HIGH",
      competitorName: rivalLabel,
      title: `Displaced outside Top 3 for "${first.keyword}"`,
      evidence: `${displaced.length} tracked local keyword(s) sit outside the Google Maps 3-Pack (e.g. "${first.keyword}" is ${first.rank ? `rank #${first.rank}` : "unranked"}).`,
      counterMoveTitle: `Publish Keyword-Targeted GBP Post for "${first.keyword}"`,
      counterMoveAction: `Schedule a localized GBP update featuring "${first.keyword}"${signals.city ? ` in ${signals.city}` : ""} with a direct Call/Order CTA.`,
      toolKey: "schedule_gbp_update",
    });
  }

  // 4. Visual / Photo Coverage Gap Check
  const photoLeaders = signals.rivals
    .filter((r) => r.photoCount - signals.yourPhotoCount >= 10)
    .sort((a, b) => b.photoCount - a.photoCount);
  if (photoLeaders.length > 0) {
    const leader = photoLeaders[0];
    const gap = leader.photoCount - signals.yourPhotoCount;
    penalty += 10;
    candidates.push({
      fingerprint: `PHOTO_GAP_${slugKey(leader.name)}`,
      type: "PHOTO_GAP",
      severity: "MEDIUM",
      competitorName: leader.name,
      title: `${leader.name} displays ${gap} more storefront/product photos`,
      evidence: `${leader.name} has ${leader.photoCount} GBP photos vs your ${signals.yourPhotoCount}. Visual freshness strongly lifts Maps tap-through rates.`,
      counterMoveTitle: "Run Local SEO & Visual Media Gap Audit",
      counterMoveAction: "Audit missing GBP exterior, interior, and bestselling product photos and schedule a 5-photo upload batch.",
      toolKey: "audit_local_seo_gaps",
    });
  }

  // 5. Geo-Grid Share of Local Voice (SoLV) Erosion Check
  if (signals.latestGeoGridSolv !== null && signals.latestGeoGridSolv < 50) {
    const isCritical = signals.latestGeoGridSolv < 25;
    penalty += isCritical ? 18 : 10;
    candidates.push({
      fingerprint: `SOV_EROSION_${Math.round(signals.latestGeoGridSolv)}`,
      type: "SOV_EROSION",
      severity: isCritical ? "CRITICAL" : "HIGH",
      competitorName: topRival?.name || "Surrounding Map Pack Rivals",
      title: `Low Share of Local Voice (${Math.round(signals.latestGeoGridSolv)}% SoLV)`,
      evidence: `Your latest Geo-Grid scan shows Top-3 visibility on only ${Math.round(signals.latestGeoGridSolv)}% of nearby pins, leaving surrounding neighborhoods to rivals.`,
      counterMoveTitle: "Execute Local SEO Defense Audit",
      counterMoveAction: "Strengthen NAP citations, local neighborhood keywords, and weekly GBP activity to reclaim surrounding map pins.",
      toolKey: "audit_local_seo_gaps",
    });
  }

  const defenseScore = Math.max(0, Math.min(100, 100 - penalty));
  const criticalCount = candidates.filter((c) => c.severity === "CRITICAL").length;

  return {
    defenseScore,
    grade: gradeFromScore(defenseScore),
    threatLevel: threatFromScore(defenseScore, criticalCount),
    topRival,
    rivalsAnalyzed: signals.rivals.length,
    candidates,
  };
}

export function computeWatchdogSummary(config: WatchdogConfig, liveDefenseScore: number) {
  const openAlerts = config.alerts.filter((a) => a.status === "OPEN").length;
  const criticalAlerts = config.alerts.filter(
    (a) => a.status === "OPEN" && a.severity === "CRITICAL",
  ).length;
  const counteredCount = config.alerts.filter((a) => a.status === "COUNTERED").length;
  const dismissedCount = config.alerts.filter((a) => a.status === "DISMISSED").length;

  return {
    defenseScore: liveDefenseScore,
    grade: gradeFromScore(liveDefenseScore),
    openAlerts,
    criticalAlerts,
    counteredCount,
    dismissedCount,
    totalScans: config.runs.length,
  };
}

function csvSafeCell(value: unknown): string {
  const s = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function formatWatchdogAlertsCsv(alerts: WatchdogAlert[]): string {
  const header = [
    "Alert ID",
    "Type",
    "Severity",
    "Status",
    "Competitor",
    "Title",
    "Counter-Move",
    "Tool Key",
    "Created At",
  ].join(",");

  const rows = alerts.map((a) =>
    [
      a.id,
      a.type,
      a.severity,
      a.status,
      a.competitorName,
      a.title,
      a.counterMoveTitle,
      a.toolKey,
      a.createdAt,
    ]
      .map(csvSafeCell)
      .join(","),
  );
  return [header, ...rows].join("\n");
}
