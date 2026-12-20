import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyOptimisticListUpdate,
  computeBackoffMs,
  createCacheEntry,
  enqueueMutation,
  getCacheAgeLabel,
  isCacheEntryFresh,
  isCacheEntryUsable,
  markMutationFailed,
  pruneExpiredEntries,
  shouldDropMutation,
  summarizeQueue,
} from "./offlineCache.js";

describe("offlineCache (Phase 168)", () => {
  it("evaluates cache freshness, stale usability, and human age labels", () => {
    const t0 = 1_700_000_000_000;
    const entry = createCacheEntry("/ai/reviews", { total: 12 }, { now: t0, ttlMs: 60_000, maxStaleMs: 3_600_000 });
    assert.equal(isCacheEntryFresh(entry, t0 + 30_000), true);
    assert.equal(isCacheEntryFresh(entry, t0 + 90_000), false);
    assert.equal(isCacheEntryUsable(entry, t0 + 90_000), true);
    assert.equal(isCacheEntryUsable(entry, t0 + 4_000_000), false);

    assert.equal(getCacheAgeLabel(t0, t0 + 15_000), "just now");
    assert.equal(getCacheAgeLabel(t0, t0 + 5 * 60_000), "5m ago");
    assert.equal(getCacheAgeLabel(t0, t0 + 3 * 3_600_000), "3h ago");
    assert.equal(getCacheAgeLabel(t0, t0 + 3 * 86_400_000), "3d ago");
  });

  it("prunes expired cache envelopes while keeping usable stale entries", () => {
    const t0 = 1_700_000_000_000;
    const fresh = createCacheEntry("fresh", { ok: true }, { now: t0, ttlMs: 60_000, maxStaleMs: 300_000 });
    const expired = createCacheEntry("expired", { ok: false }, { now: t0 - 600_000, ttlMs: 60_000, maxStaleMs: 300_000 });
    const pruned = pruneExpiredEntries({ fresh, expired }, t0);
    assert.deepEqual(Object.keys(pruned), ["fresh"]);
  });

  it("deduplicates queued mutations by idempotencyKey and caps queue length", () => {
    const t0 = 1_700_000_000_000;
    let q = enqueueMutation([], {
      id: "m1",
      idempotencyKey: "reply:r1",
      path: "/ai/reviews/r1/reply",
      method: "POST",
      body: { reply: "Thanks!" },
      now: t0,
    }, 2);
    q = enqueueMutation(q, {
      id: "m2",
      idempotencyKey: "reply:r1",
      path: "/ai/reviews/r1/reply",
      method: "POST",
      body: { reply: "Thank you so much!" },
      now: t0 + 1_000,
    }, 2);
    assert.equal(q.length, 1);
    assert.deepEqual(q[0].body, { reply: "Thank you so much!" });

    q = enqueueMutation(q, { id: "m3", idempotencyKey: "k2", path: "/a", method: "POST", now: t0 + 2_000 }, 2);
    q = enqueueMutation(q, { id: "m4", idempotencyKey: "k3", path: "/b", method: "PUT", now: t0 + 3_000 }, 2);
    assert.equal(q.length, 2);
    assert.deepEqual(q.map((x) => x.idempotencyKey), ["k2", "k3"]);
  });

  it("computes exponential backoff, marks exhausted retries FAILED, and summarizes queue", () => {
    assert.equal(computeBackoffMs(1), 2_000);
    assert.equal(computeBackoffMs(2), 4_000);
    assert.equal(computeBackoffMs(10), 60_000);

    const t0 = 1_700_000_000_000;
    const [m1] = enqueueMutation([], {
      id: "m1",
      idempotencyKey: "k1",
      path: "/crm/leads",
      method: "POST",
      maxAttempts: 2,
      now: t0,
    });
    const retry1 = markMutationFailed(m1, "Network error", t0);
    assert.equal(retry1.status, "QUEUED");
    assert.equal(retry1.attempts, 1);
    assert.equal(retry1.nextRetryAt, t0 + 2_000);
    assert.equal(shouldDropMutation(retry1), false);

    const retry2 = markMutationFailed(retry1, "Still offline", t0 + 2_000);
    assert.equal(retry2.status, "FAILED");
    assert.equal(shouldDropMutation(retry2), true);

    const summary = summarizeQueue([retry1, retry2], t0 + 500);
    assert.deepEqual(summary, { total: 2, queued: 1, syncing: 0, failed: 1, readyNow: 0 });
  });

  it("supports optimistic prepend, patch, remove and clean rollback snapshots", () => {
    const initial = [
      { id: "1", title: "Alpha", done: false },
      { id: "2", title: "Beta", done: true },
    ];
    const prepended = applyOptimisticListUpdate(initial, { type: "prepend", item: { id: "3", title: "Gamma", done: false } });
    assert.equal(prepended.next[0].id, "3");
    assert.equal(prepended.previous.length, 2);

    const patched = applyOptimisticListUpdate(prepended.next, { type: "patch", id: "1", patch: { done: true } });
    assert.equal(patched.next.find((i) => i.id === "1")?.done, true);

    const removed = applyOptimisticListUpdate(patched.next, { type: "remove", id: "2" });
    assert.deepEqual(removed.next.map((i) => i.id), ["3", "1"]);
    // Rollback stays intact
    assert.equal(initial[0].done, false);
    assert.equal(initial.length, 2);
  });
});
