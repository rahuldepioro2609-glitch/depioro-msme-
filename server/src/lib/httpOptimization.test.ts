import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gunzipSync } from "node:zlib";
import {
  buildCursorPage,
  compressPayload,
  computeWeakEtag,
  decodeCursor,
  encodeCursor,
  matchesIfNoneMatch,
  negotiateEncoding,
  parseCursorPageParams,
} from "./httpOptimization.js";

describe("P175 httpOptimization", () => {
  it("computes deterministic weak ETags and matches If-None-Match lists", () => {
    const body = JSON.stringify({ hello: "depioro", count: 42 });
    const etag = computeWeakEtag(body);
    assert.ok(etag.startsWith('W/"'));
    assert.equal(etag, computeWeakEtag(body));
    assert.equal(matchesIfNoneMatch(etag, etag), true);
    assert.equal(matchesIfNoneMatch(`"other", ${etag}`, etag), true);
    assert.equal(matchesIfNoneMatch("*", etag), true);
    assert.equal(matchesIfNoneMatch('"stale"', etag), false);
    assert.equal(matchesIfNoneMatch(undefined, etag), false);
  });

  it("negotiates Brotli over gzip and compresses repetitive JSON payloads effectively", () => {
    assert.equal(negotiateEncoding("gzip, deflate, br"), "br");
    assert.equal(negotiateEncoding("gzip, deflate"), "gzip");
    assert.equal(negotiateEncoding("identity"), null);
    assert.equal(negotiateEncoding("gzip, br", false), "gzip");

    const sample = Buffer.from(JSON.stringify(Array.from({ length: 100 }, (_, i) => ({ id: i, name: "Depioro MSME Store" }))));
    const gz = compressPayload(sample, "gzip");
    const br = compressPayload(sample, "br");
    assert.ok(gz.byteLength < sample.byteLength);
    assert.ok(br.byteLength < sample.byteLength);
    assert.deepEqual(gunzipSync(gz), sample);
  });

  it("encodes and decodes opaque cursor tokens and rejects invalid input", () => {
    const raw = encodeCursor({ id: "cust_123", v: "2026-12-20T00:00:00Z" });
    assert.deepEqual(decodeCursor(raw), { id: "cust_123", v: "2026-12-20T00:00:00Z" });
    assert.equal(decodeCursor("not-valid-base64!!!"), null);
    assert.equal(decodeCursor(Buffer.from("{}").toString("base64url")), null);
    assert.equal(decodeCursor(undefined), null);
  });

  it("clamps cursor pagination limits and detects hasMore cleanly", () => {
    const params = parseCursorPageParams({ limit: "999", cursor: encodeCursor({ id: "a" }) });
    assert.equal(params.limit, 100);
    assert.equal(params.cursor?.id, "a");

    const defaults = parseCursorPageParams({ limit: "abc" });
    assert.equal(defaults.limit, 25);
    assert.equal(defaults.cursor, null);

    const rows = [
      { id: "1", createdAt: "2026-12-01" },
      { id: "2", createdAt: "2026-12-02" },
      { id: "3", createdAt: "2026-12-03" },
    ];
    const page = buildCursorPage(rows, 2, (r) => r.createdAt);
    assert.equal(page.hasMore, true);
    assert.equal(page.items.length, 2);
    assert.deepEqual(decodeCursor(page.nextCursor), { id: "2", v: "2026-12-02" });

    const lastPage = buildCursorPage(rows.slice(0, 2), 2);
    assert.equal(lastPage.hasMore, false);
    assert.equal(lastPage.nextCursor, null);
  });
});
