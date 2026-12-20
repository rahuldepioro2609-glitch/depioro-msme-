import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MemoryCacheStore } from "./cache.js";
import { MultiTierCache } from "./multiTierCache.js";

describe("P173 MultiTierCache", () => {
  it("serves L1 hits, promotes L2 hits into L1, and reports misses", async () => {
    const l2 = new MemoryCacheStore("test-p173-1:");
    const cache = new MultiTierCache({ l2 });

    assert.equal(await cache.get("missing"), null);
    await cache.set("k1", { ok: true }, 10_000);
    assert.deepEqual(await cache.get("k1"), { ok: true });

    // Clear L1 to force L2 hit + promotion back to L1
    cache.clearL1();
    assert.deepEqual(await cache.get("k1"), { ok: true });
    assert.deepEqual(await cache.get("k1"), { ok: true });

    const stats = cache.stats();
    assert.equal(stats.misses, 1);
    assert.equal(stats.l2Hits, 1);
    assert.equal(stats.l1Hits, 2);
    assert.equal(stats.hitRatePct, 75);
  });

  it("coalesces concurrent cold-key requests into a single loader call", async () => {
    const l2 = new MemoryCacheStore("test-p173-2:");
    const cache = new MultiTierCache({ l2 });
    let loads = 0;

    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        cache.getOrLoad("hot-key", 10_000, async () => {
          loads += 1;
          await new Promise((r) => setTimeout(r, 15));
          return { count: 42 };
        }),
      ),
    );

    assert.equal(loads, 1);
    assert.ok(results.every((r) => r.count === 42));
    assert.ok(cache.stats().coalesced >= 1);
  });

  it("invalidates entries cleanly by tag across L1 and L2", async () => {
    const l2 = new MemoryCacheStore("test-p173-3:");
    const cache = new MultiTierCache({ l2 });

    await cache.set("store:demo", { name: "Demo" }, 60_000, { tags: ["store:demo"] });
    await cache.set("other:1", { name: "Other" }, 60_000, { tags: ["other:1"] });
    assert.deepEqual(await cache.get("store:demo"), { name: "Demo" });

    await cache.invalidateByTag("store:demo");
    assert.equal(await cache.get("store:demo"), null);
    assert.deepEqual(await cache.get("other:1"), { name: "Other" });
  });

  it("evicts least-recently-used entries when L1 exceeds maxL1Entries", async () => {
    const l2 = new MemoryCacheStore("test-p173-4:");
    const cache = new MultiTierCache({ l2, maxL1Entries: 10 });

    for (let i = 0; i < 15; i += 1) {
      await cache.set(`item:${i}`, i, 60_000);
    }

    assert.equal(cache.stats().l1Size, 10);
  });

  it("supports explicit key invalidation and stats reset", async () => {
    const l2 = new MemoryCacheStore("test-p173-5:");
    const cache = new MultiTierCache({ l2 });

    await cache.set("plan:list", ["FREE", "STARTER"], 60_000);
    await cache.invalidate("plan:list");
    assert.equal(await cache.get("plan:list"), null);

    cache.resetStats();
    assert.equal(cache.stats().misses, 0);
    assert.equal(cache.stats().invalidations, 0);
  });
});
