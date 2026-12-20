export interface BundleAssetStat {
  file: string;
  bytes: number;
  kb: number;
  kind: "js" | "css" | "other";
}

export interface BundleBudgetReport {
  totalJsKb: number;
  totalCssKb: number;
  largestJsFile: string | null;
  largestJsKb: number;
  entryJsFile: string | null;
  entryJsKb: number;
  maxEntryJsKb: number;
  maxChunkJsKb: number;
  passed: boolean;
  violations: string[];
}

export const DEFAULT_BUNDLE_BUDGETS = {
  maxEntryJsKb: 500,
  maxChunkJsKb: 600,
} as const;

export function evaluateBundleBudget(
  assets: Array<{ file: string; bytes: number }>,
  budgets: { maxEntryJsKb?: number; maxChunkJsKb?: number } = DEFAULT_BUNDLE_BUDGETS,
): BundleBudgetReport {
  const maxEntryJsKb = budgets.maxEntryJsKb ?? DEFAULT_BUNDLE_BUDGETS.maxEntryJsKb;
  const maxChunkJsKb = budgets.maxChunkJsKb ?? DEFAULT_BUNDLE_BUDGETS.maxChunkJsKb;

  const stats: BundleAssetStat[] = assets.map((a) => {
    const ext = a.file.toLowerCase().endsWith(".js")
      ? "js"
      : a.file.toLowerCase().endsWith(".css")
        ? "css"
        : "other";
    return {
      file: a.file,
      bytes: a.bytes,
      kb: Math.round((a.bytes / 1024) * 10) / 10,
      kind: ext,
    };
  });

  const jsAssets = stats.filter((s) => s.kind === "js");
  const cssAssets = stats.filter((s) => s.kind === "css");
  const totalJsKb = Math.round(jsAssets.reduce((sum, s) => sum + s.kb, 0) * 10) / 10;
  const totalCssKb = Math.round(cssAssets.reduce((sum, s) => sum + s.kb, 0) * 10) / 10;

  const largest = jsAssets.reduce<BundleAssetStat | null>(
    (best, cur) => (!best || cur.bytes > best.bytes ? cur : best),
    null,
  );
  const entry =
    jsAssets.find((s) => /^index-[\w-]+\.js$/i.test(s.file)) ??
    jsAssets.find((s) => s.file.toLowerCase().includes("index")) ??
    null;

  const violations: string[] = [];
  if (entry && entry.kb > maxEntryJsKb) {
    violations.push(`Entry bundle "${entry.file}" (${entry.kb} kB) exceeds budget (${maxEntryJsKb} kB).`);
  }
  for (const s of jsAssets) {
    if (s.kb > maxChunkJsKb) {
      violations.push(`JS chunk "${s.file}" (${s.kb} kB) exceeds budget (${maxChunkJsKb} kB).`);
    }
  }

  return {
    totalJsKb,
    totalCssKb,
    largestJsFile: largest?.file ?? null,
    largestJsKb: largest?.kb ?? 0,
    entryJsFile: entry?.file ?? null,
    entryJsKb: entry?.kb ?? 0,
    maxEntryJsKb,
    maxChunkJsKb,
    passed: violations.length === 0,
    violations,
  };
}
