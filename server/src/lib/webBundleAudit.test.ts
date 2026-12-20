import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluateBundleBudget } from "./webBundleAudit.js";

describe("P174 webBundleAudit", () => {
  it("passes when entry and chunks stay within performance budgets", () => {
    const report = evaluateBundleBudget([
      { file: "index-abc123.js", bytes: 180 * 1024 },
      { file: "AiPage-xyz.js", bytes: 320 * 1024 },
      { file: "vendor-react-123.js", bytes: 44 * 1024 },
      { file: "index-abc123.css", bytes: 105 * 1024 },
    ]);
    assert.equal(report.passed, true);
    assert.equal(report.violations.length, 0);
    assert.equal(report.entryJsKb, 180);
    assert.equal(report.largestJsFile, "AiPage-xyz.js");
  });

  it("flags entry bundle and oversized chunks exceeding budgets", () => {
    const report = evaluateBundleBudget([
      { file: "index-big.js", bytes: 950 * 1024 },
      { file: "HeavyPage-1.js", bytes: 720 * 1024 },
    ]);
    assert.equal(report.passed, false);
    assert.equal(report.violations.length, 3); // entry > 500, entry > 600, chunk > 600
  });

  it("supports custom stricter CI budgets", () => {
    const report = evaluateBundleBudget(
      [{ file: "index-mid.js", bytes: 250 * 1024 }],
      { maxEntryJsKb: 200, maxChunkJsKb: 300 },
    );
    assert.equal(report.passed, false);
    assert.equal(report.violations.length, 1);
  });
});
