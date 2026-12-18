/**
 * Phase 123 — Autonomous Local SEO Agent
 *
 * Zero-dependency domain engine for:
 * 1. Continuous Local SEO signal analysis across GBP posting freshness,
 *    photo coverage, keyword rankings, Geo-Grid SoLV, Citation NAP drift,
 *    and review trust velocity.
 * 2. Prioritized autonomous SEO recommendations mapped to Phase 121
 *    Agent Orchestrator tools (`run_local_seo_audit`, `publish_gbp_update`,
 *    `draft_review_reply`, `trigger_automation_workflow`).
 * 3. Persistent agent config, run history, deduplicated action queue,
 *    and OWASP formula-safe CSV export.
 */

export const SEO_AGENT_RULE_TYPE = "AUTONOMOUS_LOCAL_SEO_AGENT";

export const SEO_AGENT_CADENCES = ["DAILY", "WEEKLY", "BIWEEKLY"] as const;
export type SeoAgentCadence = (typeof SEO_AGENT_CADENCES)[number];

export const SEO_AGENT_FOCUS_AREAS = [
  "GBP_POSTS",
  "KEYWORD_RANK_DEFENSE",
  "CITATIONS_NAP",
  "MEDIA_FRESHNESS",
  "REVIEW_VELOCITY",
] as const;
export type SeoAgentFocusArea = (typeof SEO_AGENT_FOCUS_AREAS)[number];

export type SeoActionPriority = "CRITICAL" | "HIGH" | "MEDIUM";
export type SeoActionStatus = "OPEN" | "PROPOSED" | "APPLIED" | "DISMISSED";

export interface SeoAgentAction {
  id: string;
  fingerprint: string;
  focusArea: SeoAgentFocusArea;
  priority: SeoActionPriority;
  toolKey: string;
  title: string;
  rationale: string;
  expectedImpact: string;
  payloadSummary: string;
  status: SeoActionStatus;
  proposalId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SeoAgentRun {
  id: string;
  ranAt: string;
  seoHealthScore: number;
  grade: string;
  findingsCount: number;
  newActionsCount: number;
  autoQueuedCount: number;
}

export interface SeoAgentConfig {
  enabled: boolean;
  cadence: SeoAgentCadence;
  autoQueueLowRisk: boolean;
  maxRecommendationsPerRun: number;
  targetCity: string;
  focusAreas: SeoAgentFocusArea[];
  lastRunAt: string | null;
  lastScore: number;
  runs: SeoAgentRun[];
  actions: SeoAgentAction[];
}

export interface LocalSeoLiveSignals {
  businessName: string;
  city: string;
  daysSinceLastGbpPost: number | null;
  totalGbpPosts30d: number;
  totalGbpPhotos: number;
  trackedKeywordsCount: number;
  top3KeywordsCount: number;
  droppingKeywords: Array<{ keyword: string; rank: number | null }>;
  citationsTotal: number;
  citationsVerified: number;
  driftedCitations: Array<{ directoryName: string; status: string; napScore: number | null }>;
  totalReviews: number;
  avgRating: number;
  unrepliedReviewsCount: number;
  latestGeoGridSolv: number | null;
  latestGeoGridKeyword: string | null;
}

export interface SeoEvaluationResult {
  seoHealthScore: number;
  grade: "A+" | "A" | "B" | "C" | "D";
  diagnostics: {
    gbpPostFreshness: "HEALTHY" | "STALE" | "MISSING";
    mediaCoverage: "HEALTHY" | "LOW";
    keywordVisibility: "STRONG" | "OPPORTUNITY" | "WEAK";
    citationConsistency: "HEALTHY" | "DRIFTED" | "UNTRACKED";
    reviewTrust: "HEALTHY" | "NEEDS_ATTENTION";
    geoGridSolv: number | null;
  };
  recommendations: Array<Omit<SeoAgentAction, "id" | "status" | "createdAt" | "updatedAt">>;
}

export function normalizeSeoAgentConfig(raw: unknown): SeoAgentConfig {
  const rec = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const cadence = SEO_AGENT_CADENCES.includes(rec.cadence as SeoAgentCadence)
    ? (rec.cadence as SeoAgentCadence)
    : "WEEKLY";

  const rawFocus = Array.isArray(rec.focusAreas) ? rec.focusAreas : [...SEO_AGENT_FOCUS_AREAS];
  const focusAreas = rawFocus.filter((f): f is SeoAgentFocusArea =>
    SEO_AGENT_FOCUS_AREAS.includes(f as SeoAgentFocusArea),
  );

  const maxRec =
    typeof rec.maxRecommendationsPerRun === "number" && Number.isFinite(rec.maxRecommendationsPerRun)
      ? Math.max(1, Math.min(10, Math.round(rec.maxRecommendationsPerRun)))
      : 5;

  const runs = Array.isArray(rec.runs)
    ? (rec.runs as SeoAgentRun[]).filter((r) => r && typeof r.id === "string").slice(0, 30)
    : [];

  const actions = Array.isArray(rec.actions)
    ? (rec.actions as SeoAgentAction[]).filter((a) => a && typeof a.id === "string").slice(0, 100)
    : [];

  return {
    enabled: typeof rec.enabled === "boolean" ? rec.enabled : true,
    cadence,
    autoQueueLowRisk: typeof rec.autoQueueLowRisk === "boolean" ? rec.autoQueueLowRisk : false,
    maxRecommendationsPerRun: maxRec,
    targetCity: typeof rec.targetCity === "string" ? rec.targetCity.trim().slice(0, 80) : "",
    focusAreas: focusAreas.length > 0 ? [...new Set(focusAreas)] : [...SEO_AGENT_FOCUS_AREAS],
    lastRunAt: typeof rec.lastRunAt === "string" ? rec.lastRunAt : null,
    lastScore: typeof rec.lastScore === "number" && Number.isFinite(rec.lastScore) ? rec.lastScore : 0,
    runs,
    actions,
  };
}

function gradeFromScore(score: number): "A+" | "A" | "B" | "C" | "D" {
  if (score >= 90) return "A+";
  if (score >= 80) return "A";
  if (score >= 65) return "B";
  if (score >= 45) return "C";
  return "D";
}

export function evaluateLocalSeoSignals(
  signals: LocalSeoLiveSignals,
  focusAreas: SeoAgentFocusArea[] = [...SEO_AGENT_FOCUS_AREAS],
  maxRecommendations = 5,
): SeoEvaluationResult {
  const activeFocus = new Set(focusAreas.length > 0 ? focusAreas : SEO_AGENT_FOCUS_AREAS);
  const recs: Array<Omit<SeoAgentAction, "id" | "status" | "createdAt" | "updatedAt">> = [];

  // 1. GBP Posting Freshness (20 pts)
  let postScore = 20;
  let gbpPostFreshness: "HEALTHY" | "STALE" | "MISSING" = "HEALTHY";
  if (signals.daysSinceLastGbpPost === null) {
    postScore = 4;
    gbpPostFreshness = "MISSING";
  } else if (signals.daysSinceLastGbpPost > 14 || signals.totalGbpPosts30d < 2) {
    postScore = 10;
    gbpPostFreshness = "STALE";
  }
  if (gbpPostFreshness !== "HEALTHY" && activeFocus.has("GBP_POSTS")) {
    const cityLabel = signals.city ? ` in ${signals.city}` : "";
    recs.push({
      fingerprint: `gbp_post_${gbpPostFreshness.toLowerCase()}`,
      focusArea: "GBP_POSTS",
      priority: gbpPostFreshness === "MISSING" ? "CRITICAL" : "HIGH",
      toolKey: "publish_gbp_update",
      title: `Publish a keyword-rich GBP update for ${signals.businessName}`,
      rationale:
        gbpPostFreshness === "MISSING"
          ? "No Google Business Profile posts have been published yet."
          : `Last GBP post was ${signals.daysSinceLastGbpPost} days ago (${signals.totalGbpPosts30d} posts in 30d).`,
      expectedImpact: "+12–18% Google Maps discovery views & call clicks",
      payloadSummary: `Type: STANDARD/OFFER · Target: ${signals.businessName}${cityLabel}`,
    });
  }

  // 2. Keyword Visibility & Geo-Grid Defense (25 pts)
  let kwScore = 25;
  let keywordVisibility: "STRONG" | "OPPORTUNITY" | "WEAK" = "STRONG";
  if (signals.trackedKeywordsCount === 0) {
    kwScore = 5;
    keywordVisibility = "WEAK";
  } else {
    const top3Ratio = signals.top3KeywordsCount / signals.trackedKeywordsCount;
    if (top3Ratio < 0.35 || (signals.latestGeoGridSolv !== null && signals.latestGeoGridSolv < 35)) {
      kwScore = 11;
      keywordVisibility = "WEAK";
    } else if (top3Ratio < 0.7 || (signals.latestGeoGridSolv !== null && signals.latestGeoGridSolv < 60)) {
      kwScore = 18;
      keywordVisibility = "OPPORTUNITY";
    }
  }
  if (keywordVisibility !== "STRONG" && activeFocus.has("KEYWORD_RANK_DEFENSE")) {
    const sampleKw = signals.droppingKeywords.slice(0, 2).map((k) => k.keyword).join(", ");
    recs.push({
      fingerprint: `kw_defense_${signals.trackedKeywordsCount === 0 ? "none" : "gaps"}`,
      focusArea: "KEYWORD_RANK_DEFENSE",
      priority: keywordVisibility === "WEAK" ? "CRITICAL" : "HIGH",
      toolKey: "run_local_seo_audit",
      title:
        signals.trackedKeywordsCount === 0
          ? "Seed & audit core local search keywords"
          : `Defend local rankings for ${signals.droppingKeywords.length || "non-Top-3"} opportunity keywords`,
      rationale:
        signals.trackedKeywordsCount === 0
          ? "Zero local keywords are currently tracked in your workspace."
          : `${signals.top3KeywordsCount}/${signals.trackedKeywordsCount} keywords are in Top-3${sampleKw ? ` (focus: ${sampleKw})` : ""}${signals.latestGeoGridSolv !== null ? ` · Geo-Grid SoLV ${Math.round(signals.latestGeoGridSolv)}%` : ""}.`,
      expectedImpact: "Move 2–4 high-intent local keywords into Google Maps 3-Pack",
      payloadSummary: `Tracked: ${signals.trackedKeywordsCount}, Top-3: ${signals.top3KeywordsCount}, SoLV: ${signals.latestGeoGridSolv ?? "N/A"}%`,
    });
  }

  // 3. Citations & NAP Consistency (20 pts)
  let citScore = 20;
  let citationConsistency: "HEALTHY" | "DRIFTED" | "UNTRACKED" = "HEALTHY";
  if (signals.citationsTotal === 0) {
    citScore = 6;
    citationConsistency = "UNTRACKED";
  } else if (signals.driftedCitations.length > 0 || signals.citationsVerified < Math.min(3, signals.citationsTotal)) {
    citScore = 12;
    citationConsistency = "DRIFTED";
  }
  if (citationConsistency !== "HEALTHY" && activeFocus.has("CITATIONS_NAP")) {
    const dirs = signals.driftedCitations.slice(0, 3).map((d) => d.directoryName).join(", ");
    recs.push({
      fingerprint: `citations_${citationConsistency.toLowerCase()}`,
      focusArea: "CITATIONS_NAP",
      priority: citationConsistency === "DRIFTED" ? "HIGH" : "MEDIUM",
      toolKey: "run_local_seo_audit",
      title:
        citationConsistency === "UNTRACKED"
          ? "Audit & submit canonical NAP across Indian local directories"
          : `Fix NAP drift on ${signals.driftedCitations.length} local directory listing(s)`,
      rationale:
        citationConsistency === "UNTRACKED"
          ? "No local directory citations (Justdial, Sulekha, IndiaMART, etc.) are tracked yet."
          : `Detected NAP/status mismatches on ${dirs || "tracked directories"}.`,
      expectedImpact: "+10–15 pts Local Authority & consistent Maps prominence",
      payloadSummary: `Verified: ${signals.citationsVerified}/${signals.citationsTotal}, Drifted: ${signals.driftedCitations.length}`,
    });
  }

  // 4. Media Freshness (15 pts)
  let mediaScore = 15;
  let mediaCoverage: "HEALTHY" | "LOW" = "HEALTHY";
  if (signals.totalGbpPhotos < 5) {
    mediaScore = signals.totalGbpPhotos === 0 ? 3 : 8;
    mediaCoverage = "LOW";
  }
  if (mediaCoverage === "LOW" && activeFocus.has("MEDIA_FRESHNESS")) {
    recs.push({
      fingerprint: "media_freshness_low",
      focusArea: "MEDIA_FRESHNESS",
      priority: "MEDIUM",
      toolKey: "publish_gbp_update",
      title: `Upload ${Math.max(3, 5 - signals.totalGbpPhotos)} fresh storefront/product photos to GBP`,
      rationale: `Only ${signals.totalGbpPhotos} GBP photo(s) tracked; top local competitors maintain 5+ recent photos.`,
      expectedImpact: "+20–30% direction requests on Google Maps",
      payloadSummary: `Current GBP Photos: ${signals.totalGbpPhotos}`,
    });
  }

  // 5. Review Trust & Reply Velocity (20 pts)
  let revScore = 20;
  let reviewTrust: "HEALTHY" | "NEEDS_ATTENTION" = "HEALTHY";
  if (signals.totalReviews === 0) {
    revScore = 6;
    reviewTrust = "NEEDS_ATTENTION";
  } else if (signals.unrepliedReviewsCount > 0 || signals.avgRating < 4.3) {
    revScore = signals.unrepliedReviewsCount >= 3 || signals.avgRating < 4.0 ? 10 : 14;
    reviewTrust = "NEEDS_ATTENTION";
  }
  if (reviewTrust === "NEEDS_ATTENTION" && activeFocus.has("REVIEW_VELOCITY")) {
    recs.push({
      fingerprint: signals.unrepliedReviewsCount > 0 ? "reviews_unreplied" : "reviews_velocity",
      focusArea: "REVIEW_VELOCITY",
      priority: signals.unrepliedReviewsCount >= 3 ? "CRITICAL" : "HIGH",
      toolKey: signals.unrepliedReviewsCount > 0 ? "draft_review_reply" : "trigger_automation_workflow",
      title:
        signals.unrepliedReviewsCount > 0
          ? `Draft & publish replies to ${signals.unrepliedReviewsCount} unreplied Google reviews`
          : "Boost 5★ review velocity with post-purchase WhatsApp invites",
      rationale:
        signals.unrepliedReviewsCount > 0
          ? `${signals.unrepliedReviewsCount} reviews lack an owner reply (avg rating ${signals.avgRating.toFixed(1)}★).`
          : `Current review volume (${signals.totalReviews}, ${signals.avgRating.toFixed(1)}★) has room to grow for 3-Pack dominance.`,
      expectedImpact: "Higher local pack click-through & customer trust signals",
      payloadSummary: `Total Reviews: ${signals.totalReviews}, Unreplied: ${signals.unrepliedReviewsCount}, Rating: ${signals.avgRating.toFixed(1)}★`,
    });
  }

  const priorityOrder: Record<SeoActionPriority, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2 };
  recs.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);

  const seoHealthScore = Math.max(0, Math.min(100, postScore + kwScore + citScore + mediaScore + revScore));

  return {
    seoHealthScore,
    grade: gradeFromScore(seoHealthScore),
    diagnostics: {
      gbpPostFreshness,
      mediaCoverage,
      keywordVisibility,
      citationConsistency,
      reviewTrust,
      geoGridSolv: signals.latestGeoGridSolv,
    },
    recommendations: recs.slice(0, Math.max(1, maxRecommendations)),
  };
}

export function computeSeoAgentSummary(config: SeoAgentConfig, liveScore?: number) {
  const openRecommendations = config.actions.filter((a) => a.status === "OPEN").length;
  const proposedOrApplied = config.actions.filter(
    (a) => a.status === "PROPOSED" || a.status === "APPLIED",
  ).length;
  const criticalOpen = config.actions.filter((a) => a.status === "OPEN" && a.priority === "CRITICAL").length;

  return {
    seoHealthScore: typeof liveScore === "number" ? liveScore : config.lastScore,
    grade: gradeFromScore(typeof liveScore === "number" ? liveScore : config.lastScore),
    openRecommendations,
    criticalOpen,
    proposedOrApplied,
    totalRuns: config.runs.length,
    cadence: config.cadence,
    autoQueueLowRisk: config.autoQueueLowRisk,
  };
}

function csvSafeCell(value: unknown): string {
  const s = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function formatSeoAgentActionsCsv(actions: SeoAgentAction[]): string {
  const header = [
    "Action ID",
    "Priority",
    "Focus Area",
    "Status",
    "Tool Key",
    "Title",
    "Rationale",
    "Expected Impact",
    "Created At",
  ].join(",");

  const rows = actions.map((a) =>
    [
      a.id,
      a.priority,
      a.focusArea,
      a.status,
      a.toolKey,
      a.title,
      a.rationale,
      a.expectedImpact,
      a.createdAt,
    ]
      .map(csvSafeCell)
      .join(","),
  );

  return [header, ...rows].join("\n");
}
