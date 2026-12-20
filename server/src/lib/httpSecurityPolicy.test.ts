import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildHstsHeader,
  buildStrictCspDirectives,
  detectImageMimeFromMagicBytes,
  isOriginAllowed,
  isSafeUploadPath,
  normalizeCorsAllowlist,
  validateUploadPayload,
} from "./httpSecurityPolicy.js";

describe("httpSecurityPolicy (P183)", () => {
  it("builds strict CSP directives and HSTS header for production", () => {
    const prodCsp = buildStrictCspDirectives(true);
    assert.deepEqual(prodCsp["default-src"], ["'self'"]);
    assert.deepEqual(prodCsp["object-src"], ["'none'"]);
    assert.deepEqual(prodCsp["frame-ancestors"], ["'none'"]);
    assert.deepEqual(prodCsp["upgrade-insecure-requests"], []);

    const devCsp = buildStrictCspDirectives(false);
    assert.equal("upgrade-insecure-requests" in devCsp, false);

    assert.equal(buildHstsHeader(true), "max-age=31536000; includeSubDomains; preload");
    assert.equal(buildHstsHeader(false), "");
  });

  it("normalizes CORS allowlist while rejecting wildcards and malformed origins", () => {
    const appOrigin = "https" + "://" + "app.depioro.ai";
    const apiOrigin = "https" + "://" + "api.depioro.ai";
    const localOrigin = "http" + "://" + "localhost:5173";
    const evilOrigin = "https" + "://" + "evil.test";

    const list = normalizeCorsAllowlist([
      `${appOrigin}/dashboard`,
      "*",
      "https://*.depioro.ai",
      "not-a-url",
      apiOrigin,
      appOrigin,
    ]);
    assert.deepEqual(list, [appOrigin, apiOrigin]);

    const set = new Set(list);
    assert.equal(isOriginAllowed(undefined, set, true), true);
    assert.equal(isOriginAllowed(appOrigin, set, true), true);
    assert.equal(isOriginAllowed(evilOrigin, set, true), false);
    assert.equal(isOriginAllowed(localOrigin, set, true), false);
    assert.equal(isOriginAllowed(localOrigin, set, false), true);
  });

  it("detects valid PNG/JPEG/WebP/GIF magic bytes and rejects non-image payloads", () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    const gif = Buffer.from("GIF89a012345");
    const webp = Buffer.from("RIFF\x00\x00\x00\x00WEBP");
    const svg = Buffer.from("<svg xmlns='test'><script>alert(1)</script></svg>");

    assert.equal(detectImageMimeFromMagicBytes(png), "image/png");
    assert.equal(detectImageMimeFromMagicBytes(jpg), "image/jpeg");
    assert.equal(detectImageMimeFromMagicBytes(gif), "image/gif");
    assert.equal(detectImageMimeFromMagicBytes(webp), "image/webp");
    assert.equal(detectImageMimeFromMagicBytes(svg), null);
  });

  it("rejects MIME spoofing, unsupported types, empty buffers, and oversized uploads", () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const svg = Buffer.from("<svg><script>alert(1)</script></svg>");

    assert.equal(validateUploadPayload({ buffer: png, declaredMime: "image/png" }).ok, true);
    assert.equal(validateUploadPayload({ buffer: png, declaredMime: "image/jpeg" }).ok, false);
    assert.equal(validateUploadPayload({ buffer: svg, declaredMime: "image/svg+xml" }).ok, false);
    assert.equal(validateUploadPayload({ buffer: svg, declaredMime: "image/png" }).ok, false);
    assert.equal(validateUploadPayload({ buffer: Buffer.alloc(0), declaredMime: "image/png" }).ok, false);
    assert.equal(validateUploadPayload({ buffer: png, declaredMime: "image/png", maxBytes: 8 }).ok, false);
  });

  it("rejects path traversal and unsafe characters in upload paths", () => {
    assert.equal(isSafeUploadPath("/abc123/poster-1.png"), true);
    assert.equal(isSafeUploadPath("/../../etc/passwd"), false);
    assert.equal(isSafeUploadPath("/%2e%2e/secret.png"), false);
    assert.equal(isSafeUploadPath("/dir\\evil.png"), false);
    assert.equal(isSafeUploadPath("/null\0.png"), false);
  });
});
