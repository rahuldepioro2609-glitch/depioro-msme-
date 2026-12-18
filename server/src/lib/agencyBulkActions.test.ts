import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BULK_ACTION_MAX_LOCATIONS,
  buildBulkActionPreview,
  buildBulkActionSummary,
  buildStandardBusinessHoursJson,
  formatBulkActionsAuditCsv,
  interpolateLocationTemplate,
  normalizeBulkActionStore,
  validateBulkActionRequest,
} from "./agencyBulkActions.js";

describe("Phase 146 — Bulk Multi-Location Actions", () => {
  it("interpolates per-location tokens safely with graceful fallbacks", () => {
    const rendered = interpolateLocationTemplate(
      "Visit {{businessName}} ({{branchLabel}}) in {{city}} or call {{phone}}!",
      { name: "Shree Sweets", city: "Indore", branchLabel: "Vijay Nagar", phone: "+919876543210" },
    );
    assert.equal(rendered, "Visit Shree Sweets (Vijay Nagar) in Indore or call +919876543210!");

    const fallback = interpolateLocationTemplate("Welcome to {{businessName}} in {{city}}", {
      name: "Apex Dental",
      city: null,
      branchLabel: null,
      phone: "",
    });
    assert.equal(fallback, "Welcome to Apex Dental in your city");
  });

  it("enforces strict tenant isolation, batch limits, and action payload validation", () => {
    const accessible = new Set(["biz_1", "biz_2"]);

    const crossTenant = validateBulkActionRequest(
      {
        actionType: "GBP_POST_BROADCAST",
        businessIds: ["biz_1", "biz_foreign_999"],
        payload: { body: "Flat 20% Diwali sale at {{businessName}}!" },
      },
      accessible,
    );
    assert.equal(crossTenant.valid, false);
    assert.deepEqual(crossTenant.authorizedIds, ["biz_1"]);
    assert.deepEqual(crossTenant.unauthorizedIds, ["biz_foreign_999"]);

    const badHours = validateBulkActionRequest(
      {
        actionType: "HOURS_SYNC",
        businessIds: ["biz_1"],
        payload: { openTime: "21:00", closeTime: "09:00" },
      },
      accessible,
    );
    assert.equal(badHours.valid, false);

    const tooManyIds = Array.from({ length: BULK_ACTION_MAX_LOCATIONS + 5 }, (_, i) => `b_${i}`);
    const overCap = validateBulkActionRequest(
      {
        actionType: "STORE_BANNER_NOTE_SYNC",
        businessIds: tooManyIds,
        payload: { body: "Same-day delivery open!" },
      },
      new Set(tooManyIds),
    );
    assert.equal(overCap.valid, false);

    const hoursJson = buildStandardBusinessHoursJson({
      openTime: "10:00",
      closeTime: "21:00",
      closedDays: ["sun"],
    });
    assert.equal(hoursJson.mon.closed, false);
    assert.equal(hoursJson.sun.closed, true);
  });

  it("builds zero-write dry-run previews with GBP connection warnings and aggregates KPIs", () => {
    const preview = buildBulkActionPreview(
      {
        actionType: "GBP_POST_BROADCAST",
        businessIds: ["biz_1", "biz_2"],
        payload: { title: "Festival Offer at {{branchLabel}}", body: "Flat 15% off in {{city}}!" },
      },
      [
        { businessId: "biz_1", name: "Branch A", city: "Indore", branchLabel: "Palasia", phone: "+91111", gbpConnected: true },
        { businessId: "biz_2", name: "Branch B", city: "Bhopal", branchLabel: "MP Nagar", phone: "+91222", gbpConnected: false },
      ],
    );
    assert.equal(preview.length, 2);
    assert.equal(preview[0].warning, null);
    assert.match(preview[1].warning ?? "", /not OAuth-connected/i);
    assert.equal(preview[1].renderedBody, "Flat 15% off in Bhopal!");

    const store = normalizeBulkActionStore({
      runs: [
        {
          id: "blk_1",
          timestamp: "2026-12-18T10:00:00.000Z",
          actionType: "GBP_POST_BROADCAST",
          actorName: "Rahul",
          totalTargets: 4,
          succeeded: 3,
          failed: 1,
          skipped: 0,
          summary: "Scheduled GBP broadcast",
          results: [],
        },
      ],
    });
    const summary = buildBulkActionSummary(store);
    assert.equal(summary.totalRuns, 1);
    assert.equal(summary.successRatePct, 75);
    assert.equal(summary.byActionType.GBP_POST_BROADCAST, 1);
  });

  it("neutralizes OWASP CSV formula injection in bulk actions audit export", () => {
    const store = normalizeBulkActionStore({
      runs: [
        {
          id: "blk_csv",
          timestamp: "2026-12-18T10:00:00.000Z",
          actionType: "STORE_BANNER_NOTE_SYNC",
          actorName: "=HYPERLINK(\"evil\")",
          totalTargets: 2,
          succeeded: 2,
          failed: 0,
          skipped: 0,
          summary: "+CMD|'/C calc'!A0",
          results: [],
        },
      ],
    });
    const csv = formatBulkActionsAuditCsv(store);
    assert.match(csv, /'=HYPERLINK/);
    assert.match(csv, /'\+CMD/);
  });
});
