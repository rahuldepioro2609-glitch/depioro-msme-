import assert from "node:assert/strict";
import test from "node:test";
import type { Request, Response } from "express";
import { MemoryCacheStore, UpstashRestCacheStore } from "./cache.js";
import { createRateLimiter } from "./rateLimit.js";

function mockRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: unknown = undefined;
  const res = {
    setHeader(k: string, v: string) {
      headers[k.toLowerCase()] = v;
      return this;
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: unknown) {
      body = payload;
      return this;
    },
  } as unknown as Response;
  return {
    res,
    getStatus: () => statusCode,
    getBody: () => body,
    getHeader: (k: string) => headers[k.toLowerCase()],
  };
}

test("MemoryCacheStore stores, retrieves, deletes, and expires TTL keys", async () => {
  const store = new MemoryCacheStore("test:");
  await store.set("k1", { score: 88 }, 50);
  assert.deepEqual(await store.get("k1"), { score: 88 });

  await store.del("k1");
  assert.equal(await store.get("k1"), null);

  await store.set("k2", "short", 15);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(await store.get("k2"), null);
});

test("UpstashRestCacheStore executes atomic pipeline increment and falls back on failure", async () => {
  let calls = 0;
  const mockFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls += 1;
    const urlStr = String(url);
    if (urlStr.endsWith("/pipeline")) {
      const body = JSON.parse(String(init?.body)) as unknown[][];
      assert.equal(body[0][0], "INCR");
      assert.equal(body[1][0], "PEXPIRE");
      assert.equal(body[2][0], "PTTL");
      return new Response(JSON.stringify([{ result: 3 }, { result: 1 }, { result: 45000 }]), { status: 200 });
    }
    return new Response(JSON.stringify({ result: JSON.stringify({ ok: true }) }), { status: 200 });
  }) as typeof fetch;

  const store = new UpstashRestCacheStore("https://redis.example.test", "tok_test", "depioro:", mockFetch);
  const res = await store.increment("rl:auth:ip1", 60_000);
  assert.equal(res.count, 3);
  assert.ok(res.resetAt > Date.now());
  assert.deepEqual(await store.get("sample"), { ok: true });
  assert.equal(calls, 2);

  // Simulate network failure → automatic fallback to memory store
  const failingStore = new UpstashRestCacheStore(
    "https://redis.example.test",
    "tok_test",
    "depioro:",
    (async () => {
      throw new Error("network down");
    }) as typeof fetch,
  );
  const fb = await failingStore.increment("rl:auth:ip2", 60_000);
  assert.equal(fb.count, 1);
});

test("createRateLimiter works with async distributed store and sets X-RateLimit headers", async () => {
  let count = 0;
  const asyncStore = {
    backend: "redis-rest" as const,
    async get() {
      return null;
    },
    async set() {},
    async del() {},
    async increment(_key: string, windowMs: number) {
      count += 1;
      return { count, resetAt: Date.now() + windowMs };
    },
    async acquireLock() {
      return true;
    },
    async releaseLock() {},
  };

  const limiter = createRateLimiter({
    name: "dist",
    windowMs: 60_000,
    maxRequests: 1,
    store: asyncStore,
  });

  const req = { ip: "10.0.0.1", headers: {} } as unknown as Request;
  let passed = 0;

  const first = mockRes();
  await limiter(req, first.res, () => {
    passed += 1;
  });
  assert.equal(passed, 1);
  assert.equal(first.getHeader("x-ratelimit-limit"), "1");
  assert.equal(first.getHeader("x-ratelimit-remaining"), "0");

  const second = mockRes();
  await limiter(req, second.res, () => {
    passed += 1;
  });
  assert.equal(passed, 1);
  assert.equal(second.getStatus(), 429);
  assert.equal((second.getBody() as { code: string }).code, "RATE_LIMITED");
});
