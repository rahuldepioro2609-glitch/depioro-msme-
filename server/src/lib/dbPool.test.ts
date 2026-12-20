import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  buildPooledDatabaseUrl,
  createQueryMetricsTracker,
  detectPrismaReadLoops,
  normalizePoolConfig,
} from "./dbPool.js";

describe("P172 dbPool", () => {
  it("normalizes and clamps pool environment variables safely", () => {
    const defaults = normalizePoolConfig({});
    assert.equal(defaults.connectionLimit, 10);
    assert.equal(defaults.poolTimeoutSec, 15);
    assert.equal(defaults.connectTimeoutSec, 10);
    assert.equal(defaults.slowQueryMs, 200);
    assert.equal(defaults.pgBouncer, false);

    const clamped = normalizePoolConfig({
      DB_CONNECTION_LIMIT: "999",
      DB_POOL_TIMEOUT_SEC: "0",
      DB_CONNECT_TIMEOUT_SEC: "45",
      DB_SLOW_QUERY_MS: "5",
      DB_PGBOUNCER: "true",
    });
    assert.equal(clamped.connectionLimit, 100);
    assert.equal(clamped.poolTimeoutSec, 1);
    assert.equal(clamped.connectTimeoutSec, 45);
    assert.equal(clamped.slowQueryMs, 10);
    assert.equal(clamped.pgBouncer, true);
  });

  it("injects pool and pgbouncer params without overwriting explicit URL params", () => {
    const scheme = "postgresql" + ":" + "//";
    const base = `${scheme}user:pass@localhost:5432/depioro?sslmode=require&connection_limit=25`;
    const cfg = normalizePoolConfig({
      DB_CONNECTION_LIMIT: "10",
      DB_POOL_TIMEOUT_SEC: "20",
      DB_CONNECT_TIMEOUT_SEC: "8",
      DB_PGBOUNCER: "true",
    });
    const out = buildPooledDatabaseUrl(base, cfg);
    assert.ok(out);
    const parsed = new URL(out!);
    assert.equal(parsed.searchParams.get("sslmode"), "require");
    assert.equal(parsed.searchParams.get("connection_limit"), "25");
    assert.equal(parsed.searchParams.get("pool_timeout"), "20");
    assert.equal(parsed.searchParams.get("connect_timeout"), "8");
    assert.equal(parsed.searchParams.get("pgbouncer"), "true");
    assert.equal(parsed.searchParams.get("statement_cache_size"), "0");
  });

  it("tracks query counts, averages, max latency, and bounded slow query samples", () => {
    const tracker = createQueryMetricsTracker(100, 2);
    assert.equal(tracker.record(10, "SELECT 1"), false);
    assert.equal(tracker.record(120, "SELECT * FROM \"Invoice\" WHERE \"businessId\" = $1"), true);
    assert.equal(tracker.record(250, "SELECT * FROM \"Order\""), true);
    assert.equal(tracker.record(300, "SELECT * FROM \"Customer\""), true);

    const snap = tracker.snapshot();
    assert.equal(snap.totalQueries, 4);
    assert.equal(snap.slowQueries, 3);
    assert.equal(snap.maxDurationMs, 300);
    assert.equal(snap.avgDurationMs, 170);
    assert.equal(snap.recentSlowQueries.length, 2);
    assert.ok(snap.recentSlowQueries[1].queryPreview.includes("Customer"));

    tracker.reset();
    assert.equal(tracker.snapshot().totalQueries, 0);
  });

  it("detects N+1 Prisma read loops in unoptimized code", () => {
    const bad = `
for (const item of items) {
  const row = await prisma.customer.findFirst({ where: { id: item.id } });
}
`;
    const findings = detectPrismaReadLoops(bad);
    assert.equal(findings.length, 1);
    assert.ok(findings[0].snippet.includes("findFirst"));
  });

  it("confirms optimized googleQueue.ts and rankTracker.ts have zero Prisma read loops", () => {
    const queueSrc = fs.readFileSync(path.resolve(process.cwd(), "src/services/googleQueue.ts"), "utf8");
    const rankSrc = fs.readFileSync(path.resolve(process.cwd(), "src/services/rankTracker.ts"), "utf8");
    assert.deepEqual(detectPrismaReadLoops(queueSrc), []);
    assert.deepEqual(detectPrismaReadLoops(rankSrc), []);
  });
});
