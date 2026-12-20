import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatAgencyPostureCsv,
  getAgencyPosture,
  runAgencyIsolationQaSuite,
} from "./agencyPosture.js";
import { validateBulkActionRequest } from "./agencyBulkActions.js";
import { validateCreditTransfer } from "./agencyCreditSeats.js";
import { validateClientAssignment } from "./agencyTeamWorkload.js";

describe("Phase 150 — Agency Isolation & Bulk Operations QA", () => {
  it("reports 100/100 Stage 15 posture across all 10 controls", () => {
    const posture = getAgencyPosture();
    assert.equal(posture.stage, "STAGE_15_AGENCY_AND_MULTI_BRANCH");
    assert.equal(posture.score, 100);
    assert.equal(posture.status, "HEALTHY");
    assert.equal(posture.controlsPassed, 10);
    assert.equal(posture.controlsTotal, 10);
    assert.equal(posture.capabilities.bulkBatchMaxLocations, 50);
  });

  it("passes every automated isolation, bulk safety, crypto, and XSS QA check", () => {
    const qa = runAgencyIsolationQaSuite();
    assert.equal(qa.allPassed, true);
    assert.equal(qa.passed, qa.total);
    assert.ok(qa.total >= 9);
    for (const check of qa.checks) {
      assert.equal(check.passed, true, `QA check failed: ${check.id} (${check.detail})`);
    }
  });

  it("enforces cross-tenant rejections uniformly across bulk, credits, and workload engines", () => {
    const allowed = new Set(["ws_1", "ws_2"]);
    const bulkRes = validateBulkActionRequest(
      { actionType: "HOURS_SYNC", businessIds: ["ws_1", "ws_other"], payload: { openTime: "09:00", closeTime: "20:00" } },
      allowed,
    );
    assert.equal(bulkRes.valid, false);
    assert.deepEqual(bulkRes.unauthorizedIds, ["ws_other"]);

    const creditRes = validateCreditTransfer({
      sourceBusinessId: "ws_1",
      targetBusinessId: "ws_other",
      amount: 10,
      sourceBalance: 200,
      accessibleBusinessIds: allowed,
    });
    assert.equal(creditRes.valid, false);
    assert.equal(creditRes.code, "TENANT_FORBIDDEN");

    const assignRes = validateClientAssignment(
      { businessId: "ws_other", assigneeUserId: "usr_a", estimatedHoursPerWeek: 4 },
      new Set(["usr_a"]),
      allowed,
    );
    assert.equal(assignRes.valid, false);
    assert.equal(assignRes.code, "TENANT_FORBIDDEN");
  });

  it("exports posture and QA report as OWASP formula-safe CSV", () => {
    const posture = getAgencyPosture();
    const qa = runAgencyIsolationQaSuite();
    const csv = formatAgencyPostureCsv(posture, {
      checks: [
        ...qa.checks,
        {
          id: "formula_test",
          category: "XSS_AND_CSV",
          title: "=cmd|' /C calc'!A0",
          passed: true,
          detail: "@SUM(1,2)",
        },
      ],
    });
    assert.ok(csv.includes("CONTROL,P141,STAGE_15"));
    assert.ok(csv.includes("QA_CHECK,qa_p146_bulk_cap"));
    assert.ok(csv.includes("'=cmd|' /C calc'!A0"));
    assert.ok(csv.includes("'@SUM(1,2)"));
  });
});
