import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatAdminPostureCsv,
  getAdminSupportPosture,
  runAdminSupportVerificationSuite,
} from "./adminSupportPosture.js";

describe("Phase 160 — Super Admin RBAC, Audit Export & Support SLA Verification", () => {
  it("reports 100/100 posture score across all 10 Stage 16 controls", () => {
    const posture = getAdminSupportPosture();
    assert.equal(posture.score, 100);
    assert.equal(posture.grade, "A+");
    assert.equal(posture.totalControls, 10);
    assert.equal(posture.passingControls, 10);
    assert.equal(posture.capabilities.rbacProtectedAdminRoutes, true);
    assert.equal(posture.capabilities.supportDeskSlaRouting, true);
    assert.equal(posture.capabilities.owaspCsvNeutralization, true);
  });

  it("passes all 10 live cross-engine RBAC, security, SLA, KB, and announcement QA checks", () => {
    const qa = runAdminSupportVerificationSuite();
    assert.equal(qa.total, 10);
    assert.equal(qa.failed, 0, JSON.stringify(qa.checks.filter((c) => !c.passed)));
    assert.equal(qa.passed, 10);
  });

  it("exports Stage 16 posture and QA verification results as OWASP-safe CSV", () => {
    const posture = getAdminSupportPosture();
    const qa = runAdminSupportVerificationSuite();
    const csv = formatAdminPostureCsv({
      posture: {
        ...posture,
        controls: [
          {
            ...posture.controls[0],
            title: "=HYPERLINK(\"http://evil\")",
          },
        ],
      },
      qa,
    });
    assert.ok(csv.startsWith("record_type,id,phase_or_category,title_or_check,status,detail"));
    assert.ok(csv.includes(`"'=HYPERLINK`));
    assert.ok(csv.includes(`"QA_CHECK"`));
  });

  it("covers all Stage 16 phases from P151 through P160 sequentially", () => {
    const posture = getAdminSupportPosture();
    const phases = posture.controls.map((c) => c.phase);
    assert.deepEqual(phases, [
      "P151",
      "P152",
      "P153",
      "P154",
      "P155",
      "P156",
      "P157",
      "P158",
      "P159",
      "P160",
    ]);
  });
});
