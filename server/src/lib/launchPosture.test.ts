import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getLaunchStage20Posture, POST_LAUNCH_SLAS, STAGE20_CONTROLS } from "./launchPosture.js";

describe("launchPosture (P200)", () => {
  it("reports 100/100 across all 10 Stage 20 launch controls", () => {
    const posture = getLaunchStage20Posture();
    assert.equal(posture.stage, "Stage 20");
    assert.equal(posture.phasesCompleted, 10);
    assert.equal(posture.totalPhases, 10);
    assert.equal(posture.score, 100);
    assert.equal(posture.readyForProductionCutover, true);
    assert.equal(STAGE20_CONTROLS.length, 10);
  });

  it("exposes strict post-launch SLA targets and flags incomplete controls", () => {
    assert.ok(POST_LAUNCH_SLAS.uptimePct >= 99.9);
    assert.ok(POST_LAUNCH_SLAS.rpoMinutes <= 15);
    assert.ok(POST_LAUNCH_SLAS.rtoMinutes <= 60);

    const partial = getLaunchStage20Posture([
      { phase: "P191", control: "Infra", artifact: "render.production.yaml", implemented: true },
      { phase: "P192", control: "Deploy", artifact: ".github/workflows/deploy.yml", implemented: false },
    ]);
    assert.equal(partial.score, 50);
    assert.equal(partial.readyForProductionCutover, false);
  });
});
