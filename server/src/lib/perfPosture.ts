export interface WebBundleBudget {
  entryRawKb: number;
  entryGzipKb: number;
  maxChunkRawKb: number;
  totalCssRawKb: number;
}

export interface BundleAssetMeasurement {
  file: string;
  rawKb: number;
  gzipKb: number;
}

export interface BundleBudgetEvaluation {
  passed: boolean;
  entryFile: string | null;
  entryRawKb: number;
  entryGzipKb: number;
  maxChunkFile: string | null;
  maxChunkRawKb: number;
  totalCssRawKb: number;
  violations: string[];
}

export const DEFAULT_WEB_BUNDLE_BUDGET: WebBundleBudget = {
  entryRawKb: 420,
  entryGzipKb: 140,
  maxChunkRawKb: 650,
  totalCssRawKb: 140,
};

export const STAGE_18_CONTROLS = [
  { id: "P171", name: "Database Composite Indexing & EXPLAIN Audit", status: "active" },
  { id: "P172", name: "Connection Pooling & N+1 Query Elimination", status: "active" },
  { id: "P173", name: "Multi-Tier Caching (L1 LRU + L2 Redis REST)", status: "active" },
  { id: "P174", name: "Web Bundle Optimization & Core Web Vitals", status: "active" },
  { id: "P175", name: "Response Compression, ETag & Cursor Pagination", status: "active" },
  { id: "P176", name: "Horizontal Scaling (Stateless Web + Worker)", status: "active" },
  { id: "P177", name: "Automated Backups, PITR & Restore Drill", status: "active" },
  { id: "P178", name: "Uptime Monitoring, W3C/OTel Tracing & Sentry", status: "active" },
  { id: "P179", name: "Load & Stress Testing (k6 Scenarios & SLOs)", status: "active" },
  { id: "P180", name: "Performance Regression Budgets in CI", status: "active" },
] as const;

export function evaluateWebBundleBudget(
  assets: BundleAssetMeasurement[],
  budget: WebBundleBudget = DEFAULT_WEB_BUNDLE_BUDGET,
): BundleBudgetEvaluation {
  const jsAssets = assets.filter((a) => a.file.endsWith(".js"));
  const cssAssets = assets.filter((a) => a.file.endsWith(".css"));

  const entry = jsAssets.find((a) => /^index-.*\.js$/.test(a.file)) ?? null;
  const maxChunk = jsAssets.reduce<BundleAssetMeasurement | null>(
    (best, cur) => (!best || cur.rawKb > best.rawKb ? cur : best),
    null,
  );
  const totalCssRawKb = Math.round(cssAssets.reduce((sum, a) => sum + a.rawKb, 0) * 100) / 100;

  const entryRawKb = entry ? entry.rawKb : 0;
  const entryGzipKb = entry ? entry.gzipKb : 0;
  const maxChunkRawKb = maxChunk ? maxChunk.rawKb : 0;

  const violations: string[] = [];
  if (!entry) violations.push("Missing entry bundle index-*.js");
  if (entryRawKb > budget.entryRawKb) {
    violations.push(`Entry raw ${entryRawKb} kB exceeds budget ${budget.entryRawKb} kB`);
  }
  if (entryGzipKb > budget.entryGzipKb) {
    violations.push(`Entry gzip ${entryGzipKb} kB exceeds budget ${budget.entryGzipKb} kB`);
  }
  if (maxChunkRawKb > budget.maxChunkRawKb) {
    violations.push(
      `Largest chunk ${maxChunk?.file ?? "unknown"} (${maxChunkRawKb} kB) exceeds budget ${budget.maxChunkRawKb} kB`,
    );
  }
  if (totalCssRawKb > budget.totalCssRawKb) {
    violations.push(`Total CSS ${totalCssRawKb} kB exceeds budget ${budget.totalCssRawKb} kB`);
  }

  return {
    passed: violations.length === 0,
    entryFile: entry?.file ?? null,
    entryRawKb,
    entryGzipKb,
    maxChunkFile: maxChunk?.file ?? null,
    maxChunkRawKb,
    totalCssRawKb,
    violations,
  };
}

export function getPerformanceStage18Posture() {
  const activeCount = STAGE_18_CONTROLS.filter((c) => c.status === "active").length;
  return {
    stage: 18,
    name: "Performance & Scalability",
    controlsTotal: STAGE_18_CONTROLS.length,
    controlsActive: activeCount,
    score: Math.round((activeCount / STAGE_18_CONTROLS.length) * 100),
    budget: DEFAULT_WEB_BUNDLE_BUDGET,
    controls: STAGE_18_CONTROLS,
  };
}
