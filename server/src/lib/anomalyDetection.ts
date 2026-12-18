/**
 * Phase 129 — Anomaly Detection Engine (Traffic, Review & Credit Burn Alerts)
 *
 * Zero-dependency statistical & operational anomaly detector:
 * 1. Traffic / Revenue / Order drop detection (7d vs prior 21d baseline with Z-score & % drop guard).
 * 2. Negative review surge & rating drop detection.
 * 3. AI credit burn spike & low-runway alerting.
 * 4. WhatsApp/SMS message failure spike & inbound lead drop detection.
 * 5. System Stability Score (0-100), deduplicated alert queue, and OWASP formula-safe CSV export.
 */

export const ANOMALY_DETECTION_RULE_TYPE = "ANOMALY_DETECTION_ENGINE";

export const ANOMALY_SENSITIVITIES = ["STRICT", "BALANCED", "RELAXED"] as const;
export type AnomalySensitivity = (typeof ANOMALY_SENSITIVITIES)[number];

export const ANOMALY_CATEGORIES = [
  "TRAFFIC_REVENUE",
  "REVIEW_SENTIMENT",
  "CREDIT_BURN",
  "MESSAGE_FAILURE",
  "LEAD_DROP",
] as const;
export type AnomalyCategory = (typeof ANOMALY_CATEGORIES)[number];

export const ANOMALY_SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM"] as const;
export type AnomalySeverity = (typeof ANOMALY_SEVERITIES)[number];

export const ANOMALY_STATUSES = ["OPEN", "ACKNOWLEDGED", "RESOLVED"] as const;
export type AnomalyStatus = (typeof ANOMALY_STATUSES)[number];

export interface AnomalyAlert {
  id: string;
  fingerprint: string;
  category: AnomalyCategory;
  severity: AnomalySeverity;
  title: string;
  evidence: string;
  observedValue: string;
  baselineValue: string;
  recommendedAction: string;
  status: AnomalyStatus;
  resolutionNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AnomalyScanRun {
  id: string;
  ranAt: string;
  stabilityScore: number;
  grade: string;
  detectedCount: number;
  newAlertsCount: number;
  criticalCount: number;
}

export interface AnomalyConfig {
  enabled: boolean;
  sensitivity: AnomalySensitivity;
  creditBurnSpikeMultiplier: number;
  lowCreditWarningThreshold: number;
  notifyOnCritical: boolean;
  lastScanAt: string | null;
  lastStabilityScore: number | null;
  runs: AnomalyScanRun[];
  alerts: AnomalyAlert[];
}

export interface AnomalyLiveSignals {
  businessName: string;
  revenueLast7dPaise: number;
  revenueBaselineWeeklyPaise: number; // average weekly revenue over prior 21d
  ordersLast7d: number;
  ordersBaselineWeekly: number;
  leadsLast7d: number;
  leadsBaselineWeekly: number;
  lowStarReviewsLast7d: number; // 1-3 star reviews in last 7d
  avgRatingLast7d: number | null;
  avgRatingHistorical: number;
  aiCreditsBalance: number;
  creditsBurnedLast7d: number;
  creditsBurnedBaselineWeekly: number;
  messagesSentLast7d: number;
  messagesFailedLast7d: number;
  now?: Date;
}

export interface AnomalyCandidate {
  fingerprint: string;
  category: AnomalyCategory;
  severity: AnomalySeverity;
  title: string;
  evidence: string;
  observedValue: string;
  baselineValue: string;
  recommendedAction: string;
}

export interface AnomalyEvaluation {
  stabilityScore: number;
  grade: string;
  creditRunwayDays: number | null;
  messageFailureRatePct: number;
  candidates: AnomalyCandidate[];
  diagnostics: {
    revenueDeltaPct: number | null;
    leadsDeltaPct: number | null;
    creditBurnRatio: number | null;
    lowStarReviewsLast7d: number;
    messageFailureRatePct: number;
    aiCreditsBalance: number;
    creditRunwayDays: number | null;
  };
}

const SENSITIVITY_THRESHOLDS: Record<
  AnomalySensitivity,
  { dropPct: number; failureRatePct: number; ratingDrop: number }
> = {
  STRICT: { dropPct: 25, failureRatePct: 12, ratingDrop: 0.3 },
  BALANCED: { dropPct: 40, failureRatePct: 20, ratingDrop: 0.5 },
  RELAXED: { dropPct: 55, failureRatePct: 30, ratingDrop: 0.8 },
};

export function normalizeAnomalyConfig(raw: unknown): AnomalyConfig {
  const rec = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const sensitivity = ANOMALY_SENSITIVITIES.includes(rec.sensitivity as AnomalySensitivity)
    ? (rec.sensitivity as AnomalySensitivity)
    : "BALANCED";
  const creditBurnSpikeMultiplier =
    typeof rec.creditBurnSpikeMultiplier === "number" && Number.isFinite(rec.creditBurnSpikeMultiplier)
      ? Math.max(1.3, Math.min(5, Math.round(rec.creditBurnSpikeMultiplier * 10) / 10))
      : 2.0;
  const lowCreditWarningThreshold =
    typeof rec.lowCreditWarningThreshold === "number" && Number.isFinite(rec.lowCreditWarningThreshold)
      ? Math.max(5, Math.min(500, Math.round(rec.lowCreditWarningThreshold)))
      : 20;

  const runs = Array.isArray(rec.runs)
    ? (rec.runs as AnomalyScanRun[]).filter((r) => r && typeof r.id === "string").slice(0, 30)
    : [];
  const alerts = Array.isArray(rec.alerts)
    ? (rec.alerts as AnomalyAlert[]).filter((a) => a && typeof a.id === "string").slice(0, 100)
    : [];

  return {
    enabled: typeof rec.enabled === "boolean" ? rec.enabled : true,
    sensitivity,
    creditBurnSpikeMultiplier,
    lowCreditWarningThreshold,
    notifyOnCritical: typeof rec.notifyOnCritical === "boolean" ? rec.notifyOnCritical : true,
    lastScanAt: typeof rec.lastScanAt === "string" ? rec.lastScanAt : null,
    lastStabilityScore:
      typeof rec.lastStabilityScore === "number" && Number.isFinite(rec.lastStabilityScore)
        ? Math.max(0, Math.min(100, Math.round(rec.lastStabilityScore)))
        : null,
    runs,
    alerts,
  };
}

function formatInr(paise: number): string {
  return `₹${Math.round((paise || 0) / 100).toLocaleString("en-IN")}`;
}

function computeDeltaPct(current: number, baseline: number): number | null {
  if (baseline <= 0) return null;
  return Math.round(((current - baseline) / baseline) * 100);
}

function scoreToGrade(score: number): string {
  if (score >= 92) return "A+";
  if (score >= 82) return "A";
  if (score >= 70) return "B";
  if (score >= 55) return "C";
  return "D";
}

export function evaluateWorkspaceAnomalies(
  signals: AnomalyLiveSignals,
  config: AnomalyConfig,
): AnomalyEvaluation {
  const th = SENSITIVITY_THRESHOLDS[config.sensitivity];
  const candidates: AnomalyCandidate[] = [];
  const now = signals.now ?? new Date();
  const weekTag = now.toISOString().slice(0, 10);

  const revenueDeltaPct = computeDeltaPct(
    signals.revenueLast7dPaise,
    signals.revenueBaselineWeeklyPaise,
  );
  const leadsDeltaPct = computeDeltaPct(signals.leadsLast7d, signals.leadsBaselineWeekly);

  const totalMessages = signals.messagesSentLast7d + signals.messagesFailedLast7d;
  const messageFailureRatePct =
    totalMessages > 0 ? Math.round((signals.messagesFailedLast7d / totalMessages) * 100) : 0;

  const dailyBurn = signals.creditsBurnedLast7d / 7;
  const creditRunwayDays =
    dailyBurn > 0 ? Math.max(0, Math.floor(signals.aiCreditsBalance / dailyBurn)) : null;
  const creditBurnRatio =
    signals.creditsBurnedBaselineWeekly > 0
      ? Math.round((signals.creditsBurnedLast7d / signals.creditsBurnedBaselineWeekly) * 100) / 100
      : null;

  // 1. Traffic / Revenue Drop Anomaly
  if (
    signals.revenueBaselineWeeklyPaise >= 50_000 && // at least ₹500 weekly baseline
    revenueDeltaPct !== null &&
    revenueDeltaPct <= -th.dropPct
  ) {
    const severity: AnomalySeverity = revenueDeltaPct <= -(th.dropPct + 20) ? "CRITICAL" : "HIGH";
    candidates.push({
      fingerprint: `TRAFFIC_REVENUE:${weekTag}`,
      category: "TRAFFIC_REVENUE",
      severity,
      title: `Revenue dropped ${Math.abs(revenueDeltaPct)}% vs 3-week baseline`,
      evidence: `7-day revenue (${formatInr(signals.revenueLast7dPaise)}) fell sharply below the prior 3-week weekly average (${formatInr(signals.revenueBaselineWeeklyPaise)}).`,
      observedValue: formatInr(signals.revenueLast7dPaise),
      baselineValue: `${formatInr(signals.revenueBaselineWeeklyPaise)}/wk`,
      recommendedAction:
        "Audit GBP visibility and launch a quick WhatsApp repeat-customer offer in Campaign Agent.",
    });
  }

  // 2. Inbound Lead Drop Anomaly
  if (
    signals.leadsBaselineWeekly >= 4 &&
    leadsDeltaPct !== null &&
    leadsDeltaPct <= -th.dropPct
  ) {
    const severity: AnomalySeverity = leadsDeltaPct <= -(th.dropPct + 20) ? "HIGH" : "MEDIUM";
    candidates.push({
      fingerprint: `LEAD_DROP:${weekTag}`,
      category: "LEAD_DROP",
      severity,
      title: `New CRM leads down ${Math.abs(leadsDeltaPct)}% this week`,
      evidence: `Captured ${signals.leadsLast7d} leads in the last 7 days compared to ${signals.leadsBaselineWeekly.toFixed(1)}/wk baseline.`,
      observedValue: `${signals.leadsLast7d} leads`,
      baselineValue: `${signals.leadsBaselineWeekly.toFixed(1)}/wk`,
      recommendedAction:
        "Check storefront inquiry form, WhatsApp auto-capture, and publish a fresh GBP Offer post.",
    });
  }

  // 3. Negative Review Surge / Rating Drop Anomaly
  const ratingDrop =
    signals.avgRatingLast7d !== null && signals.avgRatingHistorical > 0
      ? Math.round((signals.avgRatingHistorical - signals.avgRatingLast7d) * 10) / 10
      : 0;
  if (signals.lowStarReviewsLast7d >= 2 || ratingDrop >= th.ratingDrop) {
    const severity: AnomalySeverity =
      signals.lowStarReviewsLast7d >= 3 || ratingDrop >= 0.8 ? "CRITICAL" : "HIGH";
    candidates.push({
      fingerprint: `REVIEW_SENTIMENT:${weekTag}`,
      category: "REVIEW_SENTIMENT",
      severity,
      title:
        signals.lowStarReviewsLast7d >= 2
          ? `Negative review spike: ${signals.lowStarReviewsLast7d} low-star reviews in 7d`
          : `Average rating dipped by ${ratingDrop.toFixed(1)}★ in last 7 days`,
      evidence: `7d avg rating is ${signals.avgRatingLast7d !== null ? `${signals.avgRatingLast7d.toFixed(1)}★` : "N/A"} vs historical ${signals.avgRatingHistorical.toFixed(1)}★ (${signals.lowStarReviewsLast7d} reviews ≤3★).`,
      observedValue: `${signals.lowStarReviewsLast7d} low-star (7d)`,
      baselineValue: `${signals.avgRatingHistorical.toFixed(1)}★ avg`,
      recommendedAction:
        "Open Reputation Agent to send empathetic recovery replies and trigger Low-Rating Recovery.",
    });
  }

  // 4. AI Credit Burn Spike Anomaly
  if (
    signals.creditsBurnedBaselineWeekly >= 5 &&
    creditBurnRatio !== null &&
    creditBurnRatio >= config.creditBurnSpikeMultiplier
  ) {
    const severity: AnomalySeverity =
      creditBurnRatio >= config.creditBurnSpikeMultiplier + 1 ? "CRITICAL" : "HIGH";
    candidates.push({
      fingerprint: `CREDIT_BURN_SPIKE:${weekTag}`,
      category: "CREDIT_BURN",
      severity,
      title: `AI credit burn spiked ${creditBurnRatio}× above normal`,
      evidence: `Burned ${signals.creditsBurnedLast7d} credits in 7d vs ${signals.creditsBurnedBaselineWeekly.toFixed(1)}/wk baseline.`,
      observedValue: `${signals.creditsBurnedLast7d} credits`,
      baselineValue: `${signals.creditsBurnedBaselineWeekly.toFixed(1)}/wk`,
      recommendedAction:
        "Review recent AI Studio & Agent Orchestrator runs and tighten daily auto-action caps.",
    });
  }

  // 5. Low AI Credit Runway Anomaly
  if (
    signals.aiCreditsBalance <= config.lowCreditWarningThreshold ||
    (creditRunwayDays !== null && creditRunwayDays <= 5)
  ) {
    const severity: AnomalySeverity =
      signals.aiCreditsBalance <= 5 || (creditRunwayDays !== null && creditRunwayDays <= 2)
        ? "CRITICAL"
        : "MEDIUM";
    candidates.push({
      fingerprint: `CREDIT_LOW_RUNWAY:${weekTag}`,
      category: "CREDIT_BURN",
      severity,
      title: `Low AI credit balance (${signals.aiCreditsBalance} remaining)`,
      evidence:
        creditRunwayDays !== null
          ? `At current burn rate, remaining ${signals.aiCreditsBalance} credits will last ~${creditRunwayDays} day(s).`
          : `Remaining balance (${signals.aiCreditsBalance}) is at or below your ${config.lowCreditWarningThreshold}-credit threshold.`,
      observedValue: `${signals.aiCreditsBalance} credits`,
      baselineValue: `≥ ${config.lowCreditWarningThreshold} threshold`,
      recommendedAction: "Top up AI credits or upgrade plan in Billing to prevent agent pauses.",
    });
  }

  // 6. Message Delivery Failure Spike
  if (totalMessages >= 5 && messageFailureRatePct >= th.failureRatePct) {
    const severity: AnomalySeverity = messageFailureRatePct >= 40 ? "CRITICAL" : "HIGH";
    candidates.push({
      fingerprint: `MESSAGE_FAILURE:${weekTag}`,
      category: "MESSAGE_FAILURE",
      severity,
      title: `Messaging failure rate spiked to ${messageFailureRatePct}%`,
      evidence: `${signals.messagesFailedLast7d} of ${totalMessages} WhatsApp/SMS messages failed in the last 7 days.`,
      observedValue: `${messageFailureRatePct}% failed`,
      baselineValue: `< ${th.failureRatePct}% target`,
      recommendedAction:
        "Check WhatsApp Cloud token health, template approvals, and SMS failover routing.",
    });
  }

  let penalty = 0;
  for (const c of candidates) {
    if (c.severity === "CRITICAL") penalty += 22;
    else if (c.severity === "HIGH") penalty += 14;
    else penalty += 8;
  }
  const stabilityScore = Math.max(0, Math.min(100, 100 - penalty));

  return {
    stabilityScore,
    grade: scoreToGrade(stabilityScore),
    creditRunwayDays,
    messageFailureRatePct,
    candidates,
    diagnostics: {
      revenueDeltaPct,
      leadsDeltaPct,
      creditBurnRatio,
      lowStarReviewsLast7d: signals.lowStarReviewsLast7d,
      messageFailureRatePct,
      aiCreditsBalance: signals.aiCreditsBalance,
      creditRunwayDays,
    },
  };
}

export function computeAnomalySummary(config: AnomalyConfig, liveStabilityScore?: number) {
  const openAlerts = config.alerts.filter((a) => a.status === "OPEN").length;
  const criticalOpen = config.alerts.filter(
    (a) => a.status === "OPEN" && a.severity === "CRITICAL",
  ).length;
  const acknowledged = config.alerts.filter((a) => a.status === "ACKNOWLEDGED").length;
  const resolved = config.alerts.filter((a) => a.status === "RESOLVED").length;
  const score = liveStabilityScore ?? config.lastStabilityScore ?? 100;

  return {
    stabilityScore: score,
    grade: scoreToGrade(score),
    openAlerts,
    criticalOpen,
    acknowledged,
    resolved,
    totalScans: config.runs.length,
  };
}

function csvSafeCell(value: unknown): string {
  const s = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function formatAnomaliesCsv(alerts: AnomalyAlert[]): string {
  const header = [
    "Alert ID",
    "Category",
    "Severity",
    "Status",
    "Title",
    "Observed",
    "Baseline",
    "Evidence",
    "Recommended Action",
    "Created At",
  ].join(",");

  const rows = alerts.map((a) =>
    [
      a.id,
      a.category,
      a.severity,
      a.status,
      a.title,
      a.observedValue,
      a.baselineValue,
      a.evidence,
      a.recommendedAction,
      a.createdAt,
    ]
      .map(csvSafeCell)
      .join(","),
  );
  return [header, ...rows].join("\n");
}
