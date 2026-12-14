/**
 * Phase 62: Auto-Reply Rules Engine & Negative Review Escalation SLA
 *
 * Pure policy normalizer, review routing classifier (auto-reply vs approval queue vs urgent escalation),
 * and SLA deadline/breach evaluator for 1-3 star customer reviews.
 */

export type ReplyTone = "friendly" | "professional" | "concise";

export interface ReviewAutoReplyPolicy {
  enabled: boolean;
  minAutoReplyStars: 3 | 4 | 5;
  tone: ReplyTone;
  requireReviewText: boolean;
  escalationMaxStars: 1 | 2 | 3;
  slaHours: number; // 1..72
  notifyInApp: boolean;
}

export const DEFAULT_REVIEW_POLICY: ReviewAutoReplyPolicy = {
  enabled: false,
  minAutoReplyStars: 4,
  tone: "friendly",
  requireReviewText: false,
  escalationMaxStars: 2,
  slaHours: 4,
  notifyInApp: true,
};

export type ReviewRouteDecision = "ALREADY_REPLIED" | "AUTO_REPLY" | "APPROVAL_QUEUE" | "ESCALATE_URGENT";
export type SlaState = "BREACHED" | "AT_RISK" | "ON_TRACK" | "RESOLVED";

export interface ReviewSlaInput {
  id: string;
  author: string;
  rating: number;
  text: string;
  replyStatus: string;
  googleName?: string | null;
  reviewedAt?: Date | string | null;
  createdAt: Date | string;
}

export interface ReviewSlaItem {
  id: string;
  author: string;
  rating: number;
  text: string;
  replyStatus: string;
  route: ReviewRouteDecision;
  slaState: SlaState;
  receivedAt: string;
  deadlineAt: string;
  hoursElapsed: number;
  minutesRemaining: number;
}

export interface ReviewEscalationSlaSummary {
  totalTrackedNegative: number;
  resolvedCount: number;
  breachedCount: number;
  atRiskCount: number;
  onTrackCount: number;
  compliancePct: number;
  approvalQueueCount: number;
  autoReplyEligibleCount: number;
  escalatedItems: ReviewSlaItem[];
}

export function normalizeReviewPolicy(raw: unknown, enabledOverride?: boolean): ReviewAutoReplyPolicy {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const rawMinStars = Number(obj.minAutoReplyStars ?? obj.minStars);
  const minAutoReplyStars: 3 | 4 | 5 =
    rawMinStars === 3 || rawMinStars === 5 ? rawMinStars : DEFAULT_REVIEW_POLICY.minAutoReplyStars;

  const rawTone = String(obj.tone ?? "");
  const tone: ReplyTone =
    rawTone === "professional" || rawTone === "concise" ? rawTone : DEFAULT_REVIEW_POLICY.tone;

  const rawEsc = Number(obj.escalationMaxStars);
  const escalationMaxStars: 1 | 2 | 3 =
    rawEsc === 1 || rawEsc === 3 ? rawEsc : DEFAULT_REVIEW_POLICY.escalationMaxStars;

  const rawSla = Number(obj.slaHours);
  const slaHours = Number.isFinite(rawSla)
    ? Math.max(1, Math.min(72, Math.round(rawSla)))
    : DEFAULT_REVIEW_POLICY.slaHours;

  const enabled =
    typeof enabledOverride === "boolean"
      ? enabledOverride
      : typeof obj.enabled === "boolean"
        ? obj.enabled
        : DEFAULT_REVIEW_POLICY.enabled;

  return {
    enabled,
    minAutoReplyStars,
    tone,
    requireReviewText:
      typeof obj.requireReviewText === "boolean"
        ? obj.requireReviewText
        : DEFAULT_REVIEW_POLICY.requireReviewText,
    escalationMaxStars,
    slaHours,
    notifyInApp:
      typeof obj.notifyInApp === "boolean" ? obj.notifyInApp : DEFAULT_REVIEW_POLICY.notifyInApp,
  };
}

export function evaluateReviewRouting(
  review: Pick<ReviewSlaInput, "rating" | "text" | "replyStatus">,
  policy: ReviewAutoReplyPolicy,
): ReviewRouteDecision {
  if (review.replyStatus === "REPLIED") return "ALREADY_REPLIED";
  const stars = Math.max(1, Math.min(5, Math.round(review.rating || 3)));
  if (stars <= policy.escalationMaxStars) return "ESCALATE_URGENT";
  if (stars >= policy.minAutoReplyStars) {
    if (policy.requireReviewText && !(review.text ?? "").trim()) {
      return "APPROVAL_QUEUE";
    }
    return policy.enabled ? "AUTO_REPLY" : "APPROVAL_QUEUE";
  }
  return "APPROVAL_QUEUE";
}

export function evaluateEscalationSla(
  reviews: ReviewSlaInput[],
  policy: ReviewAutoReplyPolicy,
  now = new Date(),
): ReviewEscalationSlaSummary {
  const nowMs = now.getTime();
  const slaMs = policy.slaHours * 3_600_000;

  let totalTrackedNegative = 0;
  let resolvedCount = 0;
  let breachedCount = 0;
  let atRiskCount = 0;
  let onTrackCount = 0;
  let approvalQueueCount = 0;
  let autoReplyEligibleCount = 0;

  const escalatedItems: ReviewSlaItem[] = [];

  for (const r of reviews) {
    const stars = Math.max(1, Math.min(5, Math.round(r.rating || 3)));
    const route = evaluateReviewRouting(r, policy);
    if (route === "APPROVAL_QUEUE") approvalQueueCount++;
    if (route === "AUTO_REPLY") autoReplyEligibleCount++;

    if (stars > policy.escalationMaxStars) continue;

    totalTrackedNegative++;
    const received = new Date(r.reviewedAt ?? r.createdAt);
    const receivedMs = Number.isNaN(received.getTime()) ? nowMs : received.getTime();
    const deadlineMs = receivedMs + slaMs;
    const elapsedMs = Math.max(0, nowMs - receivedMs);
    const remainingMs = deadlineMs - nowMs;
    const hoursElapsed = Math.round((elapsedMs / 3_600_000) * 10) / 10;
    const minutesRemaining = Math.round(remainingMs / 60_000);

    let slaState: SlaState;
    if (r.replyStatus === "REPLIED") {
      slaState = "RESOLVED";
      resolvedCount++;
    } else if (remainingMs <= 0) {
      slaState = "BREACHED";
      breachedCount++;
    } else if (remainingMs <= slaMs * 0.25) {
      slaState = "AT_RISK";
      atRiskCount++;
    } else {
      slaState = "ON_TRACK";
      onTrackCount++;
    }

    if (slaState !== "RESOLVED") {
      escalatedItems.push({
        id: r.id,
        author: r.author,
        rating: stars,
        text: r.text ?? "",
        replyStatus: r.replyStatus,
        route,
        slaState,
        receivedAt: new Date(receivedMs).toISOString(),
        deadlineAt: new Date(deadlineMs).toISOString(),
        hoursElapsed,
        minutesRemaining,
      });
    }
  }

  const slaOrder: Record<SlaState, number> = {
    BREACHED: 0,
    AT_RISK: 1,
    ON_TRACK: 2,
    RESOLVED: 3,
  };
  escalatedItems.sort(
    (a, b) => slaOrder[a.slaState] - slaOrder[b.slaState] || a.minutesRemaining - b.minutesRemaining,
  );

  const compliancePct =
    totalTrackedNegative > 0
      ? Math.round(((totalTrackedNegative - breachedCount) / totalTrackedNegative) * 100)
      : 100;

  return {
    totalTrackedNegative,
    resolvedCount,
    breachedCount,
    atRiskCount,
    onTrackCount,
    compliancePct,
    approvalQueueCount,
    autoReplyEligibleCount,
    escalatedItems: escalatedItems.slice(0, 15),
  };
}
