import test from "node:test";
import assert from "node:assert/strict";
import {
  API_KEY_PREFIX,
  computeApiKeyExpiry,
  evaluateApiKeyState,
  generateApiKey,
  hashApiKey,
  isDepioroApiKey,
  normalizeApiKeyScopes,
} from "./apiKeys.js";

test("generateApiKey produces prefixed opaque keys with deterministic HMAC-SHA256 digests", () => {
  const first = generateApiKey();
  const second = generateApiKey();
  assert.ok(first.rawKey.startsWith(API_KEY_PREFIX));
  assert.equal(isDepioroApiKey(first.rawKey), true);
  assert.equal(isDepioroApiKey("eyJhbGciOiJIUzI1NiJ9.jwt.token"), false);
  assert.equal(first.keyHash, hashApiKey(first.rawKey));
  assert.notEqual(first.rawKey, second.rawKey);
  assert.equal(first.keyPrefix.length, API_KEY_PREFIX.length + 6);
});

test("normalizeApiKeyScopes deduplicates valid scopes and flags unknown entries", () => {
  const res = normalizeApiKeyScopes(["customers:read", "ORDERS:READ", "customers:read", "admin:root"]);
  assert.deepEqual(res.scopes, ["customers:read", "orders:read"]);
  assert.deepEqual(res.invalid, ["admin:root"]);
});

test("computeApiKeyExpiry enforces 1..365 day bounds or non-expiring null", () => {
  const base = Date.UTC(2026, 11, 13, 0, 0, 0);
  assert.equal(computeApiKeyExpiry(null, base), null);
  const in30 = computeApiKeyExpiry(30, base);
  assert.ok(in30 instanceof Date);
  assert.equal(in30.getTime() - base, 30 * 86_400_000);
  assert.throws(() => computeApiKeyExpiry(0, base));
  assert.throws(() => computeApiKeyExpiry(400, base));
});

test("evaluateApiKeyState blocks revoked, expired, and under-scoped keys", () => {
  const now = Date.UTC(2026, 11, 13, 12, 0, 0);
  const revoked = evaluateApiKeyState({
    revokedAt: new Date(now - 1000),
    expiresAt: null,
    scopes: ["orders:read"],
    nowMs: now,
  });
  assert.equal(revoked.ok, false);
  assert.equal(revoked.code, "REVOKED");

  const expired = evaluateApiKeyState({
    revokedAt: null,
    expiresAt: new Date(now - 1000),
    scopes: ["orders:read"],
    nowMs: now,
  });
  assert.equal(expired.ok, false);
  assert.equal(expired.code, "EXPIRED");

  const missingScope = evaluateApiKeyState({
    revokedAt: null,
    expiresAt: new Date(now + 86_400_000),
    scopes: ["orders:read"],
    requiredScope: "orders:write",
    nowMs: now,
  });
  assert.equal(missingScope.ok, false);
  assert.equal(missingScope.code, "INSUFFICIENT_SCOPE");

  const ok = evaluateApiKeyState({
    revokedAt: null,
    expiresAt: new Date(now + 86_400_000),
    scopes: ["orders:read", "orders:write"],
    requiredScope: "orders:write",
    nowMs: now,
  });
  assert.equal(ok.ok, true);
});
