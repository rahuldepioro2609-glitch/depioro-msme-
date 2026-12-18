/**
 * Phase 124 — Autonomous Reputation Agent
 *
 * Zero-dependency domain engine for:
 * 1. Continuous monitoring of Google Reviews & Smart Review Funnel feedback
 * 2. SLA breach detection for low-rating reviews (1★–3★)
 * 3. Hinglish, English & Hindi business-grounded reply drafting
 * 4. Deduplicated action queue mapped to Phase 121 Agent Orchestrator tools
 *    (`draft_review_reply`, `trigger_automation_workflow`) + OWASP CSV export
 */

export const REPUTATION_AGENT_RULE_TYPE = "AUTONOMOUS_REPUTATION_AGENT";

export const REPUTATION_TONES = ["WARM_LOCAL", "PROFESSIONAL", "EMPATHETIC_RECOVERY"] as const;
export type ReputationTone = (typeof REPUTATION_TONES)[number];

export const REPUTATION_LANGUAGES = ["HINGLISH", "ENGLISH", "HINDI"] as const;
export type ReputationLanguage = (typeof REPUTATION_LANGUAGES)[number];

export type ReputationItemPriority = "CRITICAL" | "HIGH" | "MEDIUM";
export type ReputationItemStatus = "OPEN" | "PROPOSED" | "APPLIED" | "DISMISSED";
export type ReputationItemKind = "NEGATIVE_REVIEW_SLA" | "POSITIVE_REVIEW_DRAFT" | "PRIVATE_FUNNEL_RECOVERY";

export interface ReputationAgentItem {
  id: string;
  fingerprint: string;
  kind: ReputationItemKind;
  priority: ReputationItemPriority;
  toolKey: string;
  reviewId?: string;
  author: string;
  rating: number;
  reviewSnippet: string;
  draftReply: string;
  rationale: string;
  slaBreached: boolean;
  status: ReputationItemStatus;
  proposalId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReputationAgentRun {
  id: string;
  ranAt: string;
  healthScore: number;
  grade: string;
  newItemsCount: number;
  criticalSlaCount: number;
  autoQueuedCount: number;
}

export interface ReputationAgentConfig {
  enabled: boolean;
  autoDraftPositiveMinStars: number;
  escalateMaxStars: number;
  slaHours: number;
  tone: ReputationTone;
  language: ReputationLanguage;
  autoQueueDraftsToGate: boolean;
  lastRunAt: string | null;
  lastHealthScore: number;
  runs: ReputationAgentRun[];
  items: ReputationAgentItem[];
}

export interface ReputationLiveSignals {
  businessName: string;
  reviews: Array<{
    id: string;
    author: string;
    rating: number;
    text: string;
    repliedAt: Date | null;
    createdAt: Date;
  }>;
  unresolvedFunnelFeedback: Array<{
    id: string;
    customerName: string | null;
    rating: number;
    feedback: string | null;
    createdAt: Date;
  }>;
  now?: Date;
}

export function normalizeReputationAgentConfig(raw: unknown): ReputationAgentConfig {
  const rec = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const tone = REPUTATION_TONES.includes(rec.tone as ReputationTone)
    ? (rec.tone as ReputationTone)
    : "WARM_LOCAL";
  const language = REPUTATION_LANGUAGES.includes(rec.language as ReputationLanguage)
    ? (rec.language as ReputationLanguage)
    : "HINGLISH";

  const positiveMin =
    typeof rec.autoDraftPositiveMinStars === "number" && Number.isFinite(rec.autoDraftPositiveMinStars)
      ? Math.max(4, Math.min(5, Math.round(rec.autoDraftPositiveMinStars)))
      : 4;
  const escalateMax =
    typeof rec.escalateMaxStars === "number" && Number.isFinite(rec.escalateMaxStars)
      ? Math.max(1, Math.min(3, Math.round(rec.escalateMaxStars)))
      : 3;
  const slaHours =
    typeof rec.slaHours === "number" && Number.isFinite(rec.slaHours)
      ? Math.max(2, Math.min(72, Math.round(rec.slaHours)))
      : 12;

  const runs = Array.isArray(rec.runs)
    ? (rec.runs as ReputationAgentRun[]).filter((r) => r && typeof r.id === "string").slice(0, 30)
    : [];
  const items = Array.isArray(rec.items)
    ? (rec.items as ReputationAgentItem[]).filter((i) => i && typeof i.id === "string").slice(0, 100)
    : [];

  return {
    enabled: typeof rec.enabled === "boolean" ? rec.enabled : true,
    autoDraftPositiveMinStars: positiveMin,
    escalateMaxStars: escalateMax,
    slaHours,
    tone,
    language,
    autoQueueDraftsToGate: Boolean(rec.autoQueueDraftsToGate),
    lastRunAt: typeof rec.lastRunAt === "string" ? rec.lastRunAt : null,
    lastHealthScore:
      typeof rec.lastHealthScore === "number" && Number.isFinite(rec.lastHealthScore)
        ? rec.lastHealthScore
        : 0,
    runs,
    items,
  };
}

function gradeFromScore(score: number): "A+" | "A" | "B" | "C" | "D" {
  if (score >= 90) return "A+";
  if (score >= 80) return "A";
  if (score >= 65) return "B";
  if (score >= 45) return "C";
  return "D";
}

export function draftAutonomousReviewReply(input: {
  businessName: string;
  author: string;
  rating: number;
  text: string;
  tone: ReputationTone;
  language: ReputationLanguage;
}): string {
  const firstName = (input.author || "Customer").trim().split(/\s+/)[0] || "Customer";
  const isNegative = input.rating <= 3;

  if (input.language === "ENGLISH") {
    if (isNegative) {
      return `Hi ${firstName}, we sincerely apologize for your experience at ${input.businessName}. Your feedback matters deeply to us—please reach out directly so our team can resolve this immediately and make things right.`;
    }
    if (input.tone === "PROFESSIONAL") {
      return `Thank you, ${firstName}, for your ${input.rating}-star review of ${input.businessName}. We appreciate your trust and look forward to serving you again soon.`;
    }
    return `Thank you so much, ${firstName}, for the wonderful ${input.rating}-star review! We loved serving you at ${input.businessName} and can't wait to welcome you back soon.`;
  }

  if (input.language === "HINDI") {
    if (isNegative) {
      return `नमस्ते ${firstName} जी, ${input.businessName} में आपके अनुभव के लिए हमें खेद है। कृपया हमसे सीधे संपर्क करें ताकि हम आपकी समस्या का तुरंत समाधान कर सकें।`;
    }
    return `नमस्ते ${firstName} जी, ${input.rating}-स्टार रिव्यू के लिए बहुत-बहुत धन्यवाद! ${input.businessName} में आपकी सेवा करके हमें खुशी हुई, जल्द फिर आइएगा।`;
  }

  // HINGLISH default
  if (isNegative) {
    return `Namaste ${firstName} ji, ${input.businessName} mein aapko hui asuvidha ke liye hum dil se maafi chahte hain. Kripya humse seedha sampark karein taaki hum aapka issue turant solve kar sakein.`;
  }
  return `Namaste ${firstName} ji! ${input.rating}-star review ke liye bahut bahut dhanyavaad. ${input.businessName} mein aapki seva karke humein bahut khushi hui — jaldi phir aaiyega!`;
}

export function evaluateReputationAgentSignals(
  signals: ReputationLiveSignals,
  config: ReputationAgentConfig,
): {
  healthScore: number;
  grade: "A+" | "A" | "B" | "C" | "D";
  avgRating: number;
  replyRatePct: number;
  unrepliedCount: number;
  slaBreachedCount: number;
  candidates: Array<Omit<ReputationAgentItem, "id" | "status" | "createdAt" | "updatedAt">>;
} {
  const now = signals.now ?? new Date();
  const totalReviews = signals.reviews.length;
  const avgRating =
    totalReviews > 0
      ? Number((signals.reviews.reduce((s, r) => s + r.rating, 0) / totalReviews).toFixed(2))
      : 0;
  const repliedCount = signals.reviews.filter((r) => Boolean(r.repliedAt)).length;
  const unreplied = signals.reviews.filter((r) => !r.repliedAt);
  const replyRatePct = totalReviews > 0 ? Math.round((repliedCount / totalReviews) * 100) : 100;

  const slaMs = config.slaHours * 60 * 60 * 1000;
  const candidates: Array<Omit<ReputationAgentItem, "id" | "status" | "createdAt" | "updatedAt">> = [];
  let slaBreachedCount = 0;

  for (const r of unreplied) {
    const ageMs = Math.max(0, now.getTime() - r.createdAt.getTime());
    const isLow = r.rating <= config.escalateMaxStars;
    const slaBreached = isLow && ageMs >= slaMs;
    if (slaBreached) slaBreachedCount += 1;

    if (isLow) {
      candidates.push({
        fingerprint: `rev_neg_${r.id}`,
        kind: "NEGATIVE_REVIEW_SLA",
        priority: "CRITICAL",
        toolKey: "draft_review_reply",
        reviewId: r.id,
        author: r.author || "Google Reviewer",
        rating: r.rating,
        reviewSnippet: (r.text || "No comment text").slice(0, 180),
        draftReply: draftAutonomousReviewReply({
          businessName: signals.businessName,
          author: r.author,
          rating: r.rating,
          text: r.text,
          tone: "EMPATHETIC_RECOVERY",
          language: config.language,
        }),
        rationale: slaBreached
          ? `${r.rating}★ review exceeded ${config.slaHours}h recovery SLA (${Math.round(ageMs / 3600000)}h old).`
          : `${r.rating}★ low-rating review requires fast empathetic response within ${config.slaHours}h SLA.`,
        slaBreached,
      });
    } else if (r.rating >= config.autoDraftPositiveMinStars) {
      candidates.push({
        fingerprint: `rev_pos_${r.id}`,
        kind: "POSITIVE_REVIEW_DRAFT",
        priority: "MEDIUM",
        toolKey: "draft_review_reply",
        reviewId: r.id,
        author: r.author || "Google Reviewer",
        rating: r.rating,
        reviewSnippet: (r.text || `${r.rating}★ rating`).slice(0, 180),
        draftReply: draftAutonomousReviewReply({
          businessName: signals.businessName,
          author: r.author,
          rating: r.rating,
          text: r.text,
          tone: config.tone,
          language: config.language,
        }),
        rationale: `Unreplied ${r.rating}★ positive review ready for warm brand-aligned thank-you reply.`,
        slaBreached: false,
      });
    }
  }

  for (const fb of signals.unresolvedFunnelFeedback.slice(0, 10)) {
    candidates.push({
      fingerprint: `funnel_${fb.id}`,
      kind: "PRIVATE_FUNNEL_RECOVERY",
      priority: "HIGH",
      toolKey: "trigger_automation_workflow",
      author: fb.customerName || "Funnel Customer",
      rating: fb.rating,
      reviewSnippet: (fb.feedback || "Private recovery feedback submitted").slice(0, 180),
      draftReply: draftAutonomousReviewReply({
        businessName: signals.businessName,
        author: fb.customerName || "Customer",
        rating: fb.rating,
        text: fb.feedback || "",
        tone: "EMPATHETIC_RECOVERY",
        language: config.language,
      }),
      rationale: `Unresolved ${fb.rating}★ private Smart Funnel feedback — resolve before customer posts publicly.`,
      slaBreached: now.getTime() - fb.createdAt.getTime() >= slaMs,
    });
  }

  const priorityOrder: Record<ReputationItemPriority, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2 };
  candidates.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);

  // Score 0–100: Rating (45) + Reply Rate (35) + SLA/Funnel Hygiene (20)
  const ratingPts = totalReviews > 0 ? Math.round((avgRating / 5) * 45) : 30;
  const replyPts = Math.round((replyRatePct / 100) * 35);
  const penalty = Math.min(20, slaBreachedCount * 7 + signals.unresolvedFunnelFeedback.length * 4);
  const hygienePts = Math.max(0, 20 - penalty);
  const healthScore = Math.max(0, Math.min(100, ratingPts + replyPts + hygienePts));

  return {
    healthScore,
    grade: gradeFromScore(healthScore),
    avgRating,
    replyRatePct,
    unrepliedCount: unreplied.length,
    slaBreachedCount,
    candidates: candidates.slice(0, 25),
  };
}

export function computeReputationAgentSummary(config: ReputationAgentConfig, liveScore?: number) {
  const score = typeof liveScore === "number" ? liveScore : config.lastHealthScore;
  const pendingItems = config.items.filter((i) => i.status === "OPEN").length;
  const criticalSlaBreaches = config.items.filter(
    (i) => i.status === "OPEN" && (i.slaBreached || i.priority === "CRITICAL"),
  ).length;
  const appliedOrProposed = config.items.filter(
    (i) => i.status === "APPLIED" || i.status === "PROPOSED",
  ).length;

  return {
    healthScore: score,
    grade: gradeFromScore(score),
    pendingItems,
    criticalSlaBreaches,
    appliedOrProposed,
    totalRuns: config.runs.length,
    slaHours: config.slaHours,
  };
}

function csvSafeCell(value: unknown): string {
  const s = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function formatReputationAgentCsv(items: ReputationAgentItem[]): string {
  const header = [
    "Item ID",
    "Priority",
    "Kind",
    "Status",
    "Author",
    "Rating",
    "SLA Breached",
    "Review Snippet",
    "Draft Reply",
    "Created At",
  ].join(",");

  const rows = items.map((i) =>
    [
      i.id,
      i.priority,
      i.kind,
      i.status,
      i.author,
      i.rating,
      i.slaBreached ? "YES" : "NO",
      i.reviewSnippet,
      i.draftReply,
      i.createdAt,
    ]
      .map(csvSafeCell)
      .join(","),
  );
  return [header, ...rows].join("\n");
}
