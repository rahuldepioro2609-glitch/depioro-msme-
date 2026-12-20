import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { getSecurityQaStage19Posture, STAGE_19_CONTROLS } from "./securityQaPosture.js";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

describe("securityQaPosture (P190 — Stage 19 Sign-Off)", () => {
  it("reports 100/100 Stage 19 posture across all 10 security, a11y & QA controls", () => {
    const posture = getSecurityQaStage19Posture();
    assert.equal(posture.stage, 19);
    assert.equal(posture.score, 100);
    assert.equal(posture.controlsVerified, 10);
    assert.equal(posture.owaspScore, 100);
    assert.equal(posture.wcagThemePassed, true);
    assert.deepEqual(posture.controls, [...STAGE_19_CONTROLS]);
  });

  it("confirms all Stage 19 governance and QA runbook docs exist", () => {
    const docs = [
      "OWASP_HARDENING.md",
      "KEY_ROTATION.md",
      "DATA_PRIVACY.md",
      "ACCESSIBILITY_AUDIT.md",
      "TEST_COVERAGE.md",
      "WEB_E2E.md",
      "MOBILE_SMOKE_TESTS.md",
      "SUPPLY_CHAIN_SECURITY.md",
    ];
    for (const doc of docs) {
      assert.equal(existsSync(path.join(REPO_ROOT, "docs", doc)), true, `Missing doc: docs/${doc}`);
    }
  });
});
