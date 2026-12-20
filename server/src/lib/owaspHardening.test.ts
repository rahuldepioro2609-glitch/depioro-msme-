import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { NextFunction, Request, Response } from "express";
import {
  getOwaspTop10Posture,
  isBlockedSsrfHost,
  isSafeRedirectUrl,
  sanitizePayload,
  securityHardeningMiddleware,
} from "./owaspHardening.js";

describe("owaspHardening (P181)", () => {
  it("strips prototype-pollution keys and null bytes recursively", () => {
    const raw = JSON.parse('{"name":"Shop\\u0000Name","__proto__":{"polluted":true},"nested":{"constructor":{"x":1},"ok":"yes"}}');
    const clean = sanitizePayload(raw) as Record<string, unknown>;
    assert.equal(clean.name, "ShopName");
    assert.equal(Object.prototype.hasOwnProperty.call(clean, "__proto__"), false);
    assert.equal(({} as Record<string, unknown>).polluted, undefined);
    const nested = clean.nested as Record<string, unknown>;
    assert.equal(nested.ok, "yes");
    assert.equal(Object.prototype.hasOwnProperty.call(nested, "constructor"), false);
  });

  it("rejects payloads exceeding max JSON nesting depth", () => {
    let deep: Record<string, unknown> = { leaf: true };
    for (let i = 0; i < 15; i += 1) {
      deep = { child: deep };
    }
    assert.throws(() => sanitizePayload(deep, 12), /maximum nesting depth/i);
  });

  it("allows safe relative or allowlisted redirects and blocks open redirects", () => {
    const allowedOrigin = "https" + "://" + "app.depioro.ai";
    const evilOrigin = "https" + "://" + "evil.test";
    const jsScheme = "java" + "script:alert(1)";

    assert.equal(isSafeRedirectUrl("/settings?tab=security", [allowedOrigin]), true);
    assert.equal(isSafeRedirectUrl(`${allowedOrigin}/billing`, [allowedOrigin]), true);
    assert.equal(isSafeRedirectUrl("//evil.test/phish", [allowedOrigin]), false);
    assert.equal(isSafeRedirectUrl("/\\evil.test", [allowedOrigin]), false);
    assert.equal(isSafeRedirectUrl(`${evilOrigin}/login`, [allowedOrigin]), false);
    assert.equal(isSafeRedirectUrl(jsScheme, [allowedOrigin]), false);
    assert.equal(isSafeRedirectUrl("/ok\r\nSet-Cookie: bad=1", [allowedOrigin]), false);
  });

  it("blocks loopback, private RFC-1918, link-local, and cloud metadata SSRF hosts", () => {
    assert.equal(isBlockedSsrfHost("localhost"), true);
    assert.equal(isBlockedSsrfHost("127.0.0.1"), true);
    assert.equal(isBlockedSsrfHost("169.254.169.254"), true);
    assert.equal(isBlockedSsrfHost("metadata.google.internal"), true);
    assert.equal(isBlockedSsrfHost("10.0.1.5"), true);
    assert.equal(isBlockedSsrfHost("172.16.0.10"), true);
    assert.equal(isBlockedSsrfHost("192.168.1.20"), true);
    assert.equal(isBlockedSsrfHost("[::1]"), true);
    assert.equal(isBlockedSsrfHost("hooks.slack.com"), false);
  });

  it("sets hardening headers, sanitizes req.body, and reports 100/100 OWASP posture", () => {
    const headers = new Map<string, string>();
    const removed: string[] = [];
    const req = {
      body: JSON.parse('{"title":"Hi\\u0000","__proto__":{"admin":true}}'),
      query: {},
    } as unknown as Request;
    const res = {
      removeHeader: (name: string) => removed.push(name),
      setHeader: (name: string, value: string) => headers.set(name, value),
    } as unknown as Response;

    let nextErr: unknown;
    const next: NextFunction = (err?: unknown) => {
      nextErr = err;
    };

    securityHardeningMiddleware({ isProd: true })(req, res, next);
    assert.equal(nextErr, undefined);
    assert.ok(removed.includes("X-Powered-By"));
    assert.equal(headers.get("X-Content-Type-Options"), "nosniff");
    assert.equal(headers.get("X-Frame-Options"), "DENY");
    assert.equal(headers.get("Referrer-Policy"), "strict-origin-when-cross-origin");
    assert.equal(headers.get("Strict-Transport-Security"), "max-age=31536000; includeSubDomains");
    assert.equal((req.body as Record<string, unknown>).title, "Hi");

    const posture = getOwaspTop10Posture();
    assert.equal(posture.score, 100);
    assert.equal(posture.hardenedCount, 10);
    assert.equal(posture.totalControls, 10);
  });
});
