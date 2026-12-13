import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { inspectImageBuffer, summarizeMediaCoverage, validateGbpMediaUpload } from "./gbpMedia.js";

function makePngBuffer(width: number, height: number, totalBytes = 12_000): Buffer {
  const buf = Buffer.alloc(totalBytes, 0);
  // PNG signature
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write("IHDR", 12, "ascii");
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

function makeJpegBuffer(width: number, height: number, totalBytes = 12_000): Buffer {
  const buf = Buffer.alloc(totalBytes, 0);
  buf[0] = 0xff;
  buf[1] = 0xd8; // SOI
  buf[2] = 0xff;
  buf[3] = 0xc0; // SOF0
  buf.writeUInt16BE(17, 4);
  buf[6] = 8;
  buf.writeUInt16BE(height, 7);
  buf.writeUInt16BE(width, 9);
  return buf;
}

function makeWebpVp8xBuffer(width: number, height: number, totalBytes = 12_000): Buffer {
  const buf = Buffer.alloc(totalBytes, 0);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(totalBytes - 8, 4);
  buf.write("WEBP", 8, "ascii");
  buf.write("VP8X", 12, "ascii");
  const w = width - 1;
  const h = height - 1;
  buf[24] = w & 0xff;
  buf[25] = (w >> 8) & 0xff;
  buf[26] = (w >> 16) & 0xff;
  buf[27] = h & 0xff;
  buf[28] = (h >> 8) & 0xff;
  buf[29] = (h >> 16) & 0xff;
  return buf;
}

describe("gbpMedia", () => {
  it("extracts exact dimensions from PNG, JPEG, and WebP binary headers", () => {
    const png = inspectImageBuffer(makePngBuffer(1080, 720));
    assert.deepEqual(png, { width: 1080, height: 720, detectedFormat: "png" });

    const jpg = inspectImageBuffer(makeJpegBuffer(800, 600));
    assert.deepEqual(jpg, { width: 800, height: 600, detectedFormat: "jpeg" });

    const webp = inspectImageBuffer(makeWebpVp8xBuffer(1200, 900));
    assert.deepEqual(webp, { width: 1200, height: 900, detectedFormat: "webp" });
  });

  it("rejects spoofed MIME headers and undersized dimensions", () => {
    const pngBytes = makePngBuffer(800, 800).toString("base64");
    assert.throws(
      () => validateGbpMediaUpload(`data:image/jpeg;base64,${pngBytes}`),
      /does not match declared type/i,
    );

    const tinyPng = makePngBuffer(180, 180).toString("base64");
    assert.throws(
      () => validateGbpMediaUpload(`data:image/png;base64,${tinyPng}`),
      /minimum/i,
    );
  });

  it("validates compliant uploads and emits a qualityWarning below 720x720", () => {
    const medium = validateGbpMediaUpload(
      `data:image/png;base64,${makePngBuffer(500, 500).toString("base64")}`,
    );
    assert.equal(medium.width, 500);
    assert.equal(medium.height, 500);
    assert.ok(medium.qualityWarning?.includes("720"));

    const crisp = validateGbpMediaUpload(
      `data:image/jpeg;base64,${makeJpegBuffer(1080, 1080).toString("base64")}`,
    );
    assert.equal(crisp.ext, "jpg");
    assert.equal(crisp.qualityWarning, null);
  });

  it("computes category coverage and readiness score excluding failed uploads", () => {
    const summary = summarizeMediaCoverage([
      { category: "COVER", status: "UPLOADED" },
      { category: "PRODUCT", status: "SCHEDULED" },
      { category: "EXTERIOR", status: "FAILED" },
    ]);
    assert.equal(summary.total, 2);
    assert.equal(summary.readinessScore, 50);
    assert.deepEqual(summary.missingRecommended, ["EXTERIOR", "INTERIOR"]);
  });
});
