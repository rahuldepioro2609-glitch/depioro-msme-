/**
 * Phase 52: Deep 40-Point Local SEO Audit Engine
 *
 * Deterministic 40-check Local SEO audit organized across 5 pillars (8 checks each,
 * integer weights summing to exactly 20 points per pillar = 100 total points).
 */

export type SeoAuditPillarId =
  | "GBP_FOUNDATION"
  | "GBP_ACTIVITY"
  | "VISUAL_MEDIA"
  | "REPUTATION"
  | "RANKINGS_GEOGRID";

export interface LocalSeoCheck {
  id: string;
  pillar: SeoAuditPillarId;
  label: string;
  passed: boolean;
  points: number;
  maxPoints: number;
  impact: "HIGH" | "MEDIUM" | "LOW";
  tip: string;
}

export interface LocalSeoPillarSummary {
  id: SeoAuditPillarId;
  title: string;
  score: number;
  maxScore: number;
  passedCount: number;
  totalCount: number;
  checks: LocalSeoCheck[];
}

export interface LocalSeoAuditReport {
  score: number;
  maxScore: number;
  grade: "A+" | "A" | "B" | "C" | "D";
  label: string;
  totalChecks: number;
  passedChecks: number;
  failedChecks: number;
  pillars: LocalSeoPillarSummary[];
  quickWins: LocalSeoCheck[];
}

export interface LocalSeoAuditInput {
  // Pillar 1: GBP Foundation & NAP
  name?: string | null;
  category?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  pincode?: string | null;
  websiteUrl?: string | null;
  storeEnabled?: boolean;
  description?: string | null;
  hasBusinessHours: boolean;
  specialHoursCount: number;

  // Pillar 2: GBP Ecosystem & Activity
  gbpConnected: boolean;
  hasGooglePlaceOrMaps: boolean;
  hasGeoCoords: boolean;
  postsLast30d: number;
  failedPosts: number;
  activeProductsCount: number;
  totalQuestions: number;
  unansweredQuestions: number;

  // Pillar 3: Visual Media & Brand Identity
  hasLogo: boolean;
  hasCover: boolean;
  uploadedMediaCount: number;
  failedMediaCount: number;
  mediaCategories: string[];

  // Pillar 4: Reviews & Reputation Velocity
  reviewCount: number;
  avgRating: number | null;
  daysSinceLatestReview: number | null;
  repliedReviewsCount: number;
  hasReviewUrl: boolean;

  // Pillar 5: Local Rankings, Geo-Grid & Competitive Edge
  trackedKeywordsCount: number;
  keywordsCheckedRecently: boolean;
  top3KeywordsCount: number;
  geoGridScansCount: number;
  latestGeoGridSolv: number | null;
  hasCompetitorSnapshot: boolean;
}

function check(
  id: string,
  pillar: SeoAuditPillarId,
  label: string,
  passed: boolean,
  maxPoints: number,
  tip: string,
): LocalSeoCheck {
  const impact: LocalSeoCheck["impact"] = maxPoints >= 3 ? "HIGH" : maxPoints === 2 ? "MEDIUM" : "LOW";
  return {
    id,
    pillar,
    label,
    passed,
    points: passed ? maxPoints : 0,
    maxPoints,
    impact,
    tip,
  };
}

export function evaluateLocalSeoAudit(input: LocalSeoAuditInput): LocalSeoAuditReport {
  const mediaCats = new Set(input.mediaCategories.map((c) => c.toUpperCase()));
  const replyRate = input.reviewCount > 0 ? input.repliedReviewsCount / input.reviewCount : 0;

  // Pillar 1: GBP Foundation & NAP (8 checks, 20 pts: 3+3+3+3+2+2+2+2 = 20)
  const foundationChecks: LocalSeoCheck[] = [
    check(
      "nap_name",
      "GBP_FOUNDATION",
      "Exact storefront business name set",
      Boolean(input.name?.trim() && input.name.trim().length >= 2),
      3,
      "Set your official storefront business name without keyword stuffing.",
    ),
    check(
      "nap_category",
      "GBP_FOUNDATION",
      "Primary business category configured",
      Boolean(input.category?.trim()),
      3,
      "Select the most specific primary category for your Indian MSME vertical.",
    ),
    check(
      "nap_phone",
      "GBP_FOUNDATION",
      "Primary phone / WhatsApp number verified",
      (input.phone ?? "").replace(/\D/g, "").length >= 10,
      3,
      "Add a 10-digit local phone number consistent across Google Maps and directories.",
    ),
    check(
      "nap_address",
      "GBP_FOUNDATION",
      "Full street address, city & 6-digit pincode",
      Boolean(input.address?.trim() && input.city?.trim() && /^\d{6}$/.test((input.pincode ?? "").trim())),
      3,
      "Complete your street address, city, and 6-digit Indian pincode for local Map Pack accuracy.",
    ),
    check(
      "nap_website",
      "GBP_FOUNDATION",
      "Website or Depioro online store URL linked",
      Boolean(input.websiteUrl?.trim() || input.storeEnabled),
      2,
      "Link your website or enable your Depioro storefront URL on your GBP listing.",
    ),
    check(
      "nap_description",
      "GBP_FOUNDATION",
      "Keyword-rich business description (80+ chars)",
      (input.description ?? "").trim().length >= 80,
      2,
      "Write at least 80 characters highlighting products, locality, and services.",
    ),
    check(
      "nap_hours",
      "GBP_FOUNDATION",
      "Regular weekly opening hours configured",
      input.hasBusinessHours,
      2,
      "Configure opening and closing hours for every day of the week.",
    ),
    check(
      "nap_special_hours",
      "GBP_FOUNDATION",
      "Festival & holiday special hours scheduled",
      input.specialHoursCount > 0,
      2,
      "Add upcoming Indian festival/holiday hours so Google doesn't mark your shop 'Hours might differ'.",
    ),
  ];

  // Pillar 2: GBP Ecosystem & Activity (8 checks, 20 pts: 3+3+2+3+2+2+3+2 = 20)
  const activityChecks: LocalSeoCheck[] = [
    check(
      "act_gbp_oauth",
      "GBP_ACTIVITY",
      "Google Business Profile OAuth connected",
      input.gbpConnected,
      3,
      "Connect your Google Business Profile in Settings to enable live sync and publishing.",
    ),
    check(
      "act_place_id",
      "GBP_ACTIVITY",
      "Google Place ID / Maps listing linked",
      input.hasGooglePlaceOrMaps,
      3,
      "Link your verified Google Maps listing so ranks, audits, and reviews tie to the right shop.",
    ),
    check(
      "act_coords",
      "GBP_ACTIVITY",
      "Precise map coordinates (lat/lng) captured",
      input.hasGeoCoords,
      2,
      "Capture exact storefront coordinates to power hyper-local Geo-Grid scans.",
    ),
    check(
      "act_post_recent",
      "GBP_ACTIVITY",
      "Active GBP update published in last 30 days",
      input.postsLast30d >= 1,
      3,
      "Publish at least one GBP update, offer, or event every month to signal an active storefront.",
    ),
    check(
      "act_post_cadence",
      "GBP_ACTIVITY",
      "Weekly GBP posting cadence (4+ posts in 30d)",
      input.postsLast30d >= 4,
      2,
      "Post weekly offers or product spotlights to stay ahead of local competitors.",
    ),
    check(
      "act_post_queue",
      "GBP_ACTIVITY",
      "Zero failed GBP posts in publishing queue",
      input.failedPosts === 0,
      2,
      "Retry or resolve failed GBP posts in the GBP Posts tab.",
    ),
    check(
      "act_catalog",
      "GBP_ACTIVITY",
      "Active store products/services ready for GBP Catalog",
      input.activeProductsCount >= 3,
      3,
      "List at least 3 active products/services and sync them to GBP Services.",
    ),
    check(
      "act_qa",
      "GBP_ACTIVITY",
      "GBP Q&A seeded with zero unanswered questions",
      input.totalQuestions > 0 && input.unansweredQuestions === 0,
      2,
      "Seed starter FAQs and answer all pending customer questions in GBP Q&A.",
    ),
  ];

  // Pillar 3: Visual Media & Brand Identity (8 checks, 20 pts: 3+3+2+3+2+2+3+2 = 20)
  const mediaChecks: LocalSeoCheck[] = [
    check(
      "med_logo",
      "VISUAL_MEDIA",
      "Workspace brand logo uploaded",
      input.hasLogo,
      3,
      "Upload a crisp square business logo in Brand Profile settings.",
    ),
    check(
      "med_cover",
      "VISUAL_MEDIA",
      "Storefront cover banner uploaded",
      input.hasCover,
      3,
      "Upload a landscape cover banner representing your shop or flagship products.",
    ),
    check(
      "med_any",
      "VISUAL_MEDIA",
      "At least 1 validated GBP photo uploaded",
      input.uploadedMediaCount >= 1,
      2,
      "Upload high-resolution (>=720×720) storefront photos to GBP Media.",
    ),
    check(
      "med_volume",
      "VISUAL_MEDIA",
      "Rich photo gallery (5+ uploaded GBP photos)",
      input.uploadedMediaCount >= 5,
      3,
      "Listings with 5+ authentic photos earn significantly more direction requests.",
    ),
    check(
      "med_cat_cover",
      "VISUAL_MEDIA",
      "GBP COVER photo category populated",
      mediaCats.has("COVER"),
      2,
      "Tag your strongest storefront photo under the COVER category.",
    ),
    check(
      "med_cat_space",
      "VISUAL_MEDIA",
      "GBP EXTERIOR or INTERIOR photo uploaded",
      mediaCats.has("EXTERIOR") || mediaCats.has("INTERIOR"),
      2,
      "Add an exterior signage or interior photo so walk-in buyers recognize your shop.",
    ),
    check(
      "med_cat_product",
      "VISUAL_MEDIA",
      "GBP PRODUCT photo category populated",
      mediaCats.has("PRODUCT"),
      3,
      "Showcase bestselling products with real photos tagged under PRODUCT.",
    ),
    check(
      "med_queue",
      "VISUAL_MEDIA",
      "Zero failed GBP photo uploads",
      input.failedMediaCount === 0,
      2,
      "Retry or replace failed photo uploads in GBP Photos.",
    ),
  ];

  // Pillar 4: Reviews & Reputation Velocity (8 checks, 20 pts: 3+3+3+2+3+2+2+2 = 20)
  const reputationChecks: LocalSeoCheck[] = [
    check(
      "rep_count_10",
      "REPUTATION",
      "Foundational social proof (10+ Google reviews)",
      input.reviewCount >= 10,
      3,
      "Share your Google review link on WhatsApp after every completed order.",
    ),
    check(
      "rep_count_50",
      "REPUTATION",
      "Market-leading review volume (50+ Google reviews)",
      input.reviewCount >= 50,
      3,
      "Build consistent weekly review requests to surpass nearby competitors.",
    ),
    check(
      "rep_rating_40",
      "REPUTATION",
      "Strong average star rating (>= 4.0★)",
      input.avgRating != null && input.avgRating >= 4.0,
      3,
      "Follow up quickly on low ratings and invite happy repeat customers to review.",
    ),
    check(
      "rep_rating_45",
      "REPUTATION",
      "Elite average star rating (>= 4.5★)",
      input.avgRating != null && input.avgRating >= 4.5,
      2,
      "Maintain 4.5★+ ratings to maximize clicks from Google's 3-Pack.",
    ),
    check(
      "rep_fresh_30d",
      "REPUTATION",
      "Fresh customer review within last 30 days",
      input.daysSinceLatestReview != null && input.daysSinceLatestReview <= 30,
      3,
      "Recent reviews carry higher ranking weight than older reviews.",
    ),
    check(
      "rep_reply_50",
      "REPUTATION",
      "At least 50% of reviews replied to by owner",
      input.reviewCount > 0 && replyRate >= 0.5,
      2,
      "Use AI reply drafts in the Reviews tab to respond to customer feedback.",
    ),
    check(
      "rep_reply_90",
      "REPUTATION",
      "Near-complete review response rate (>= 90%)",
      input.reviewCount > 0 && replyRate >= 0.9,
      2,
      "Reply to every review (positive and negative) to demonstrate active ownership.",
    ),
    check(
      "rep_review_url",
      "REPUTATION",
      "Direct Google review shortcut link configured",
      input.hasReviewUrl,
      2,
      "Save your 'Write a Review' link for QR standees and WhatsApp campaigns.",
    ),
  ];

  // Pillar 5: Local Rankings, Geo-Grid & Competitive Edge (8 checks, 20 pts: 2+2+2+3+3+3+3+2 = 20)
  const rankingChecks: LocalSeoCheck[] = [
    check(
      "rnk_kw_3",
      "RANKINGS_GEOGRID",
      "At least 3 local search keywords tracked",
      input.trackedKeywordsCount >= 3,
      2,
      "Add or AI-suggest local buyer keywords in the Keywords tab.",
    ),
    check(
      "rnk_kw_8",
      "RANKINGS_GEOGRID",
      "Comprehensive keyword set (8+ local keywords)",
      input.trackedKeywordsCount >= 8,
      2,
      "Track 8+ service + locality keywords to monitor full local demand.",
    ),
    check(
      "rnk_kw_fresh",
      "RANKINGS_GEOGRID",
      "Keyword ranks checked within last 14 days",
      input.keywordsCheckedRecently,
      2,
      "Run a fresh rank check in the Keywords tab to spot rank drops early.",
    ),
    check(
      "rnk_top3_1",
      "RANKINGS_GEOGRID",
      "At least 1 keyword ranking in Google Top 3",
      input.top3KeywordsCount >= 1,
      3,
      "Optimize your primary category, description, and reviews for your top target keyword.",
    ),
    check(
      "rnk_top3_3",
      "RANKINGS_GEOGRID",
      "Strong Map Pack footprint (3+ keywords in Top 3)",
      input.top3KeywordsCount >= 3,
      3,
      "Weave high-intent local keywords into GBP posts, Q&A, and review replies.",
    ),
    check(
      "rnk_geogrid_run",
      "RANKINGS_GEOGRID",
      "Geo-Grid multi-point rank scan completed",
      input.geoGridScansCount >= 1,
      3,
      "Run a 3×3 or 5×5 Geo-Grid scan in the Keywords tab to map neighborhood visibility.",
    ),
    check(
      "rnk_geogrid_solv",
      "RANKINGS_GEOGRID",
      "Geo-Grid Share of Local Voice (SoLV) >= 35%",
      input.latestGeoGridSolv != null && input.latestGeoGridSolv >= 35,
      3,
      "Improve outer-ring neighborhood visibility with localized posts, citations, and reviews.",
    ),
    check(
      "rnk_competitors",
      "RANKINGS_GEOGRID",
      "Nearby competitor benchmark analyzed",
      input.hasCompetitorSnapshot,
      2,
      "Run a Competitor Analysis to compare your rating, reviews, and photos against top rivals.",
    ),
  ];

  const pillarDefs: Array<{ id: SeoAuditPillarId; title: string; checks: LocalSeoCheck[] }> = [
    { id: "GBP_FOUNDATION", title: "GBP Foundation & NAP", checks: foundationChecks },
    { id: "GBP_ACTIVITY", title: "GBP Ecosystem & Activity", checks: activityChecks },
    { id: "VISUAL_MEDIA", title: "Visual Media & Brand", checks: mediaChecks },
    { id: "REPUTATION", title: "Reviews & Reputation", checks: reputationChecks },
    { id: "RANKINGS_GEOGRID", title: "Rankings, Geo-Grid & Rivals", checks: rankingChecks },
  ];

  const pillars: LocalSeoPillarSummary[] = pillarDefs.map((p) => {
    const score = p.checks.reduce((s, c) => s + c.points, 0);
    const maxScore = p.checks.reduce((s, c) => s + c.maxPoints, 0);
    const passedCount = p.checks.filter((c) => c.passed).length;
    return {
      id: p.id,
      title: p.title,
      score,
      maxScore,
      passedCount,
      totalCount: p.checks.length,
      checks: p.checks,
    };
  });

  const allChecks = pillars.flatMap((p) => p.checks);
  const score = pillars.reduce((s, p) => s + p.score, 0);
  const maxScore = pillars.reduce((s, p) => s + p.maxScore, 0);
  const passedChecks = allChecks.filter((c) => c.passed).length;
  const failedChecks = allChecks.length - passedChecks;

  const grade: LocalSeoAuditReport["grade"] =
    score >= 90 ? "A+" : score >= 80 ? "A" : score >= 65 ? "B" : score >= 50 ? "C" : "D";
  const label =
    score >= 80 ? "Strong Local SEO" : score >= 65 ? "Competitive" : score >= 50 ? "Needs Optimization" : "Critical Gaps";

  const quickWins = allChecks
    .filter((c) => !c.passed)
    .sort((a, b) => b.maxPoints - a.maxPoints)
    .slice(0, 5);

  return {
    score,
    maxScore,
    grade,
    label,
    totalChecks: allChecks.length,
    passedChecks,
    failedChecks,
    pillars,
    quickWins,
  };
}

export function formatLocalSeoAuditMarkdown(report: LocalSeoAuditReport, businessName: string): string {
  const lines: string[] = [
    `# DEPIORO AI — 40-Point Local SEO Audit`,
    `Business: ${businessName}`,
    `Overall Score: ${report.score}/${report.maxScore} (Grade ${report.grade} — ${report.label})`,
    `Checks Passed: ${report.passedChecks}/${report.totalChecks}`,
    ``,
    `## Pillar Breakdown`,
    ...report.pillars.map(
      (p) => `- **${p.title}**: ${p.score}/${p.maxScore} pts (${p.passedCount}/${p.totalCount} passed)`,
    ),
    ``,
    `## Top Quick Wins`,
    ...(report.quickWins.length > 0
      ? report.quickWins.map((w, i) => `${i + 1}. [+${w.maxPoints} pts] **${w.label}** — ${w.tip}`)
      : ["All 40 checks passed!"]),
    ``,
    `## Full 40-Point Checklist`,
  ];

  for (const p of report.pillars) {
    lines.push(``, `### ${p.title} (${p.score}/${p.maxScore})`);
    for (const c of p.checks) {
      lines.push(`- [${c.passed ? "x" : " "}] ${c.label} (${c.points}/${c.maxPoints} pts)${c.passed ? "" : ` — ${c.tip}`}`);
    }
  }

  return lines.join("\n");
}
