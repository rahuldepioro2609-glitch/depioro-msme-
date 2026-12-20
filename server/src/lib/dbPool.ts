export interface DbPoolConfig {
  connectionLimit: number;
  poolTimeoutSec: number;
  connectTimeoutSec: number;
  slowQueryMs: number;
  pgBouncer: boolean;
}

export interface SlowQuerySample {
  durationMs: number;
  queryPreview: string;
  at: string;
}

export interface QueryMetricsSnapshot {
  totalQueries: number;
  slowQueries: number;
  avgDurationMs: number;
  maxDurationMs: number;
  slowQueryThresholdMs: number;
  recentSlowQueries: SlowQuerySample[];
}

export interface QueryMetricsTracker {
  record: (durationMs: number, query: string) => boolean;
  snapshot: () => QueryMetricsSnapshot;
  reset: () => void;
}

function clampInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(String(raw ?? ""), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

export function normalizePoolConfig(env: Record<string, string | undefined> = process.env): DbPoolConfig {
  const pgBouncerRaw = String(env.DB_PGBOUNCER ?? "").trim().toLowerCase();
  return {
    connectionLimit: clampInt(env.DB_CONNECTION_LIMIT, 10, 1, 100),
    poolTimeoutSec: clampInt(env.DB_POOL_TIMEOUT_SEC, 15, 1, 120),
    connectTimeoutSec: clampInt(env.DB_CONNECT_TIMEOUT_SEC, 10, 1, 60),
    slowQueryMs: clampInt(env.DB_SLOW_QUERY_MS, 200, 10, 10_000),
    pgBouncer: pgBouncerRaw === "true" || pgBouncerRaw === "1" || pgBouncerRaw === "yes",
  };
}

/**
 * Safely appends Prisma connection-pool query parameters to a PostgreSQL URL
 * without overwriting parameters already explicitly provided by the operator.
 */
export function buildPooledDatabaseUrl(databaseUrl: string | undefined, cfg: DbPoolConfig): string | undefined {
  if (!databaseUrl || !databaseUrl.trim()) return databaseUrl;
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl.trim());
  } catch {
    return databaseUrl;
  }
  if (!parsed.protocol.startsWith("postgres")) return databaseUrl;

  if (!parsed.searchParams.has("connection_limit")) {
    parsed.searchParams.set("connection_limit", String(cfg.connectionLimit));
  }
  if (!parsed.searchParams.has("pool_timeout")) {
    parsed.searchParams.set("pool_timeout", String(cfg.poolTimeoutSec));
  }
  if (!parsed.searchParams.has("connect_timeout")) {
    parsed.searchParams.set("connect_timeout", String(cfg.connectTimeoutSec));
  }
  if (cfg.pgBouncer) {
    if (!parsed.searchParams.has("pgbouncer")) {
      parsed.searchParams.set("pgbouncer", "true");
    }
    if (!parsed.searchParams.has("statement_cache_size")) {
      parsed.searchParams.set("statement_cache_size", "0");
    }
  }
  return parsed.toString();
}

export function createQueryMetricsTracker(slowQueryThresholdMs = 200, maxSamples = 20): QueryMetricsTracker {
  let totalQueries = 0;
  let slowQueries = 0;
  let totalDurationMs = 0;
  let maxDurationMs = 0;
  const recentSlowQueries: SlowQuerySample[] = [];

  const record = (durationMs: number, query: string): boolean => {
    const safeDuration = Number.isFinite(durationMs) && durationMs >= 0 ? durationMs : 0;
    totalQueries += 1;
    totalDurationMs += safeDuration;
    if (safeDuration > maxDurationMs) maxDurationMs = safeDuration;

    const isSlow = safeDuration >= slowQueryThresholdMs;
    if (isSlow) {
      slowQueries += 1;
      const preview = String(query ?? "").replace(/\s+/g, " ").trim().slice(0, 140);
      recentSlowQueries.push({
        durationMs: Math.round(safeDuration * 10) / 10,
        queryPreview: preview,
        at: new Date().toISOString(),
      });
      if (recentSlowQueries.length > maxSamples) {
        recentSlowQueries.shift();
      }
    }
    return isSlow;
  };

  const snapshot = (): QueryMetricsSnapshot => ({
    totalQueries,
    slowQueries,
    avgDurationMs: totalQueries === 0 ? 0 : Math.round((totalDurationMs / totalQueries) * 10) / 10,
    maxDurationMs: Math.round(maxDurationMs * 10) / 10,
    slowQueryThresholdMs,
    recentSlowQueries: [...recentSlowQueries],
  });

  const reset = () => {
    totalQueries = 0;
    slowQueries = 0;
    totalDurationMs = 0;
    maxDurationMs = 0;
    recentSlowQueries.length = 0;
  };

  return { record, snapshot, reset };
}

/**
 * Lightweight static check detecting obvious Prisma read queries inside loops
 * (e.g. `await prisma.foo.findFirst(` inside a `for (...)` or `while (...)` block).
 */
export function detectPrismaReadLoops(sourceCode: string): { line: number; snippet: string }[] {
  const lines = sourceCode.split(/\r?\n/);
  const findings: { line: number; snippet: string }[] = [];
  let braceDepth = 0;
  const loopDepths: number[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();
    if (trimmed.startsWith("//") || trimmed.startsWith("*")) continue;

    if (/\b(for|while)\s*\(/.test(trimmed) && line.includes("{")) {
      loopDepths.push(braceDepth + 1);
    }

    const isPrismaRead =
      /await\s+prisma\.\w+\.(findFirst|findUnique|findMany|count|aggregate|groupBy)\s*\(/.test(trimmed);
    if (isPrismaRead && loopDepths.length > 0) {
      findings.push({ line: i + 1, snippet: trimmed.slice(0, 120) });
    }

    for (const ch of line) {
      if (ch === "{") braceDepth += 1;
      if (ch === "}") {
        if (loopDepths.length > 0 && loopDepths[loopDepths.length - 1] === braceDepth) {
          loopDepths.pop();
        }
        braceDepth = Math.max(0, braceDepth - 1);
      }
    }
  }

  return findings;
}
