import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_WEB_BUNDLE_BUDGET,
  evaluateWebBundleBudget,
  getPerformanceStage18Posture,
} from "./perfPosture.js";

describe("perfPosture (P180)", () => {
  it("passes when web bundle assets stay within CI regression budgets", () => {
    const result = evaluateWebBundleBudget([
      { file: "index-DZX7diix.js", rawKb: 376.84, gzipKb: 112.71 },
      { file: "AiPage-KRCie-hc.js", rawKb: 589.63, gzipKb: 129.89 },
      { file: "index--fGvGiFi.css", rawKb: 109.62, gzipKb: 17.8 },
    ]);
    assert.equal(result.passed, true);
    assert.equal(result.violations.length, 0);
    assert.equal(result.entryFile, "index-DZX7diix.js");
  });

  it("flags entry, chunk, and CSS regressions cleanly", () => {
    const result = evaluateWebBundleBudget(
      [
        { file: "index-big.js", rawKb: 520, gzipKb: 165 },
        { file: "HugeChunk-abc.js", rawKb: 720, gzipKb: 220 },
        { file: "index-big.css", rawKb: 180, gzipKb: 30 },
      ],
      DEFAULT_WEB_BUNDLE_BUDGET,
    );
    assert.equal(result.passed, false);
    assert.equal(result.violations.length, 4);
  });

  it("fails gracefully when entry bundle is missing", () => {
    const result = evaluateWebBundleBudget([
      { file: "vendor-react-123.js", rawKb: 44.1, gzipKb: 15.73 },
    ]);
    assert.equal(result.passed, false);
    assert.match(result.violations[0], /Missing entry bundle/);
  });

  it("reports 100/100 Stage 18 posture across all 10 controls", () => {
    const posture = getPerformanceStage18Posture();
    assert.equal(posture.stage, 18);
    assert.equal(posture.controlsTotal, 10);
    assert.equal(posture.controlsActive, 10);
    assert.equal(posture.score, 100);
  });
});
