import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  auditDepioroThemeTokens,
  auditHtmlA11y,
  computeContrastRatio,
  evaluateContrastCompliance,
} from "./accessibilityAudit.js";

describe("accessibilityAudit (P185)", () => {
  it("computes exact WCAG 2.1 contrast ratios for black/white and mid tones", () => {
    assert.equal(computeContrastRatio("#000000", "#ffffff"), 21);
    assert.equal(computeContrastRatio("#ffffff", "#ffffff"), 1);

    const low = evaluateContrastCompliance("#999999", "#ffffff");
    assert.equal(low.aaNormal, false);
    assert.equal(low.aaLarge, false);

    const high = evaluateContrastCompliance("#0f172a", "#ffffff");
    assert.equal(high.aaNormal, true);
    assert.equal(high.aaaNormal, true);
  });

  it("verifies every DEPIORO AI light and dark theme token pair passes WCAG 2.1 AA (>= 4.5:1)", () => {
    const report = auditDepioroThemeTokens();
    const failures = report.pairs.filter((p) => !p.passesAa);
    assert.equal(
      report.passed,
      true,
      `Theme token pairs below WCAG AA 4.5:1: ${failures.map((f) => `${f.theme} ${f.pair} (${f.ratio}:1)`).join(", ")}`,
    );
  });

  it("accepts accessible HTML shell and flags missing lang/title or zoom-blocking viewport", () => {
    const good = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>DEPIORO AI</title></head><body></body></html>`;
    assert.equal(auditHtmlA11y(good).passed, true);

    const bad = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no" /></head><body></body></html>`;
    const result = auditHtmlA11y(bad);
    assert.equal(result.passed, false);
    assert.ok(result.issues.length >= 3);
  });
});
