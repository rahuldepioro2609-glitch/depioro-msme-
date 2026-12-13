import assert from "node:assert/strict";
import test from "node:test";
import { MemoryCacheStore } from "./cache.js";
import { createLockoutGuard } from "./lockout.js";

test("createLockoutGuard locks account after maxAttempts and clears on success", async () => {
  const store = new MemoryCacheStore();
  const guard = createLockoutGuard(store, {
    namespace: "test_lock",
    maxAttempts: 3,
    windowMs: 60_000,
    lockoutMs: 30_000,
  });

  const initial = await guard.checkLocked("Owner@Example.com");
  assert.equal(initial.locked, false);
  assert.equal(initial.attempts, 0);

  const f1 = await guard.recordFailure("owner@example.com");
  assert.equal(f1.locked, false);
  assert.equal(f1.remainingAttempts, 2);

  const f2 = await guard.recordFailure("owner@example.com");
  assert.equal(f2.locked, false);
  assert.equal(f2.remainingAttempts, 1);

  const f3 = await guard.recordFailure("owner@example.com");
  assert.equal(f3.locked, true);
  assert.equal(f3.justLocked, true);
  assert.equal(f3.remainingAttempts, 0);
  assert.ok(f3.retryAfterSeconds >= 25);

  const check = await guard.checkLocked("OWNER@EXAMPLE.COM");
  assert.equal(check.locked, true);
  assert.ok(check.retryAfterSeconds >= 1);

  await guard.clearFailures("owner@example.com");
  const afterClear = await guard.checkLocked("owner@example.com");
  assert.equal(afterClear.locked, false);
  assert.equal(afterClear.attempts, 0);
});
