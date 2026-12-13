/**
 * Local SEO Action Plan, Impact × Effort Priority Matrix & 30-Day Sprint Checklist engine.
 * Synthesizes audit, citation, schema, keyword rank, Geo-Grid, and competitor signals into ordered sprint tasks.
 */

export type ImpactLevel = "HIGH" | "MEDIUM" | "LOW";
export type EffortLevel = "LOW" | "MEDIUM" | "HIGH";
export type PriorityQuadrant = "QUICK_WIN" | "MAJOR_PROJECT" | "FILL_IN" | "MONITOR";
export type SprintWeek = 1 | 2 | 3 | 4;

export interface SeoActionPlanInput {
  auditScore: number;
  failedAuditQuickWins: { key: string; label: string; tip: string; pillar: string }[];
  citationHealthScore: number;
  citationNeedsFixCount: number;
  citationMissingCount: number;
  schemaScore: number;
  missingSchemaKeys: string[];
  trackedKeywordsCount: number;
  top3ExitsCount: number;
  rankDropsCount: number;
  hasGeoGridScan: boolean;
  latestGeoGridSolv: number | null;
  reviewsNeededToBeatAvg: number;
  photosGapToAvg: number;
  completedTasks?: Record<string, string>; // taskKey -> ISO completedAt
}

export interface SeoActionItem {
  key: string;
  title: string;
  description: string;
  category: "GBP" | "CITATIONS" | "SCHEMA" | "KEYWORDS" | "GEOGRID" | "REPUTATION";
  impact: ImpactLevel;
  effort: EffortLevel;
  quadrant: PriorityQuadrant;
  sprintWeek: SprintWeek;
  estimatedPoints: number;
  completed: boolean;
  completedAt: string | null;
}

export interface SeoActionPlanSummary {
  totalTasks: number;
  completedTasks: number;
  completionPct: number;
  quickWinsCount: number;
  quickWinsRemaining: number;
  potentialScoreLift: number;
  quadrantCounts: Record<PriorityQuadrant, number>;
}

export interface SeoActionPlanReport {
  summary: SeoActionPlanSummary;
  tasks: SeoActionItem[];
}

export function classifyQuadrant(impact: ImpactLevel, effort: EffortLevel): PriorityQuadrant {
  if (impact === "HIGH" && effort === "LOW") return "QUICK_WIN";
  if (impact === "HIGH") return "MAJOR_PROJECT";
  if (impact === "MEDIUM" && effort === "LOW") return "FILL_IN";
  return "MONITOR";
}

const QUADRANT_PRIORITY: Record<PriorityQuadrant, number> = {
  QUICK_WIN: 4,
  MAJOR_PROJECT: 3,
  FILL_IN: 2,
  MONITOR: 1,
};

export function buildLocalSeoActionPlan(input: SeoActionPlanInput): SeoActionPlanReport {
  const completedMap = input.completedTasks ?? {};
  const raw: Omit<SeoActionItem, "quadrant" | "completed" | "completedAt">[] = [];
  const seen = new Set<string>();

  const pushTask = (item: Omit<SeoActionItem, "quadrant" | "completed" | "completedAt">) => {
    if (seen.has(item.key)) return;
    seen.add(item.key);
    raw.push(item);
  };

  // 1. Urgent Rank-Drop & Top-3 Exit Recovery
  if (input.top3ExitsCount > 0) {
    pushTask({
      key: "recover_top3_exits",
      title: `Recover ${input.top3ExitsCount} keyword(s) that exited Google's Top 3`,
      description: "Publish a keyword-rich GBP Update and request 3–5 fresh customer reviews mentioning those exact services.",
      category: "KEYWORDS",
      impact: "HIGH",
      effort: "LOW",
      sprintWeek: 1,
      estimatedPoints: 8,
    });
  } else if (input.rankDropsCount > 0) {
    pushTask({
      key: "stabilize_rank_drops",
      title: `Address ${input.rankDropsCount} recent local keyword rank drop(s)`,
      description: "Inspect the Keywords tab history, refresh GBP Posts, and verify competitors haven't overtaken your review count.",
      category: "KEYWORDS",
      impact: "HIGH",
      effort: "LOW",
      sprintWeek: 1,
      estimatedPoints: 6,
    });
  }

  // 2. NAP Drift & Citation Coverage
  if (input.citationNeedsFixCount > 0) {
    pushTask({
      key: "fix_nap_drift",
      title: `Fix NAP drift on ${input.citationNeedsFixCount} directory listing(s)`,
      description: "Copy your Canonical NAP and update mismatched Name, Address, or Phone fields so Google trusts your entity.",
      category: "CITATIONS",
      impact: "HIGH",
      effort: "LOW",
      sprintWeek: 1,
      estimatedPoints: 9,
    });
  }
  if (input.citationMissingCount >= 4) {
    pushTask({
      key: "claim_core_citations",
      title: `Claim top Indian directories (${input.citationMissingCount} unclaimed)`,
      description: "Create consistent listings on Justdial, IndiaMART, Apple Business Connect, and Bing Places using your Canonical NAP.",
      category: "CITATIONS",
      impact: "HIGH",
      effort: "MEDIUM",
      sprintWeek: 2,
      estimatedPoints: 8,
    });
  }

  // 3. Local Schema (JSON-LD) Gaps
  if (input.schemaScore < 80 && input.missingSchemaKeys.length > 0) {
    pushTask({
      key: "complete_local_schema",
      title: `Complete Local Schema (JSON-LD) fields (${input.schemaScore}/100)`,
      description: "Fill missing structured-data fields (hours, geo coordinates, logo, FAQs) to unlock Google Rich Results on your storefront.",
      category: "SCHEMA",
      impact: "HIGH",
      effort: "LOW",
      sprintWeek: 1,
      estimatedPoints: 7,
    });
  }

  // 4. Geo-Grid Visibility & SoLV
  if (!input.hasGeoGridScan) {
    pushTask({
      key: "run_first_geogrid",
      title: "Run your first 5×5 Geo-Grid local rank scan",
      description: "Map how your shop ranks across nearby neighbourhoods and establish a baseline Share of Local Voice (SoLV %).",
      category: "GEOGRID",
      impact: "MEDIUM",
      effort: "LOW",
      sprintWeek: 1,
      estimatedPoints: 5,
    });
  } else if (input.latestGeoGridSolv != null && input.latestGeoGridSolv < 40) {
    pushTask({
      key: "boost_geogrid_solv",
      title: `Lift Geo-Grid Share of Local Voice above 40% (currently ${input.latestGeoGridSolv}%)`,
      description: "Target weak outer-ring neighbourhoods with localized GBP Updates, fresh geo-relevant photos, and keyword-rich Q&A.",
      category: "GEOGRID",
      impact: "HIGH",
      effort: "HIGH",
      sprintWeek: 3,
      estimatedPoints: 10,
    });
  }

  // 5. Keyword Tracking Baseline
  if (input.trackedKeywordsCount < 5) {
    pushTask({
      key: "expand_keyword_tracking",
      title: "Track at least 8–10 high-intent local keywords",
      description: "Use Local Keyword Discovery in the Keywords tab to add 'near me', city, and product-level buyer searches.",
      category: "KEYWORDS",
      impact: "MEDIUM",
      effort: "LOW",
      sprintWeek: 1,
      estimatedPoints: 5,
    });
  }

  // 6. Competitor Review & Photo Gaps
  if (input.reviewsNeededToBeatAvg > 0) {
    pushTask({
      key: "close_competitor_review_gap",
      title: `Collect +${input.reviewsNeededToBeatAvg} Google reviews to beat local average`,
      description: "Share your Google review QR link on WhatsApp after every invoice and reply to every review within 24 hours.",
      category: "REPUTATION",
      impact: "HIGH",
      effort: "MEDIUM",
      sprintWeek: 2,
      estimatedPoints: 10,
    });
  }

  if (input.photosGapToAvg > 0) {
    pushTask({
      key: "upload_fresh_gbp_photos",
      title: `Upload ${input.photosGapToAvg}+ storefront, interior & bestseller photos`,
      description: "Queue high-resolution photos in GBP Media to match or exceed nearby competitors on visual freshness.",
      category: "GBP",
      impact: "MEDIUM",
      effort: "LOW",
      sprintWeek: 2,
      estimatedPoints: 5,
    });
  }

  // 7. Top Failed 40-Point Audit Checks
  for (const qw of input.failedAuditQuickWins.slice(0, 4)) {
    pushTask({
      key: `audit_${qw.key}`,
      title: qw.label,
      description: qw.tip,
      category: "GBP",
      impact: input.auditScore < 70 ? "HIGH" : "MEDIUM",
      effort: "LOW",
      sprintWeek: input.auditScore < 70 ? 2 : 3,
      estimatedPoints: 4,
    });
  }

  // 8. Ongoing Week 4 Maintenance Sprint
  pushTask({
    key: "monthly_local_seo_review",
    title: "Run end-of-month Local SEO & Competitor Radar benchmark",
    description: "Re-run your 40-point audit, Geo-Grid scan, and Competitor Radar to verify SoLV and authority gains.",
    category: "GEOGRID",
    impact: "LOW",
    effort: "LOW",
    sprintWeek: 4,
    estimatedPoints: 3,
  });

  const tasks: SeoActionItem[] = raw
    .slice(0, 12)
    .map((item) => {
      const quadrant = classifyQuadrant(item.impact, item.effort);
      const completedAt = completedMap[item.key] ?? null;
      return {
        ...item,
        quadrant,
        completed: Boolean(completedAt),
        completedAt,
      };
    })
    .sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      const qDiff = QUADRANT_PRIORITY[b.quadrant] - QUADRANT_PRIORITY[a.quadrant];
      if (qDiff !== 0) return qDiff;
      return b.estimatedPoints - a.estimatedPoints;
    });

  const quadrantCounts: Record<PriorityQuadrant, number> = {
    QUICK_WIN: 0,
    MAJOR_PROJECT: 0,
    FILL_IN: 0,
    MONITOR: 0,
  };
  let completedTasks = 0;
  let quickWinsRemaining = 0;
  let potentialScoreLift = 0;

  for (const t of tasks) {
    quadrantCounts[t.quadrant]++;
    if (t.completed) {
      completedTasks++;
    } else {
      potentialScoreLift += t.estimatedPoints;
      if (t.quadrant === "QUICK_WIN") quickWinsRemaining++;
    }
  }

  const totalTasks = tasks.length;
  const completionPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 100;

  return {
    summary: {
      totalTasks,
      completedTasks,
      completionPct,
      quickWinsCount: quadrantCounts.QUICK_WIN,
      quickWinsRemaining,
      potentialScoreLift: Math.min(40, potentialScoreLift),
      quadrantCounts,
    },
    tasks,
  };
}

export function formatSeoActionPlanMarkdown(report: SeoActionPlanReport, businessName: string): string {
  const lines = [
    `# ${businessName} — 30-Day Local SEO Growth Sprint`,
    ``,
    `- **Progress**: ${report.summary.completedTasks}/${report.summary.totalTasks} tasks (${report.summary.completionPct}%)`,
    `- **Quick Wins Remaining**: ${report.summary.quickWinsRemaining}`,
    `- **Estimated Score Lift**: +${report.summary.potentialScoreLift} pts`,
    ``,
  ];

  for (const week of [1, 2, 3, 4] as SprintWeek[]) {
    const weekTasks = report.tasks.filter((t) => t.sprintWeek === week);
    if (!weekTasks.length) continue;
    lines.push(`## Week ${week}`);
    for (const t of weekTasks) {
      const box = t.completed ? "[x]" : "[ ]";
      lines.push(`- ${box} **${t.title}** (${t.quadrant} · Impact: ${t.impact}, Effort: ${t.effort}, +${t.estimatedPoints} pts)`);
      lines.push(`  - ${t.description}`);
    }
    lines.push(``);
  }

  return lines.join("\n");
}
