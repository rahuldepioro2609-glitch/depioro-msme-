import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computePeriodComparison, formatGbpInsightsCsv } from "./gbpInsights.js";

describe("gbpInsights", () => {
  it("computes totals, period-over-period percentage deltas, and action rate accurately", () => {
    const prev = [
      { date: "2026-11-01", views: 100, calls: 5, directions: 10, website: 5 },
      { date: "2026-11-02", views: 100, calls: 5, directions: 10, website: 5 },
    ];
    const curr = [
      { date: "2026-11-03", views: 150, calls: 8, directions: 15, website: 7 },
      { date: "2026-11-04", views: 100, calls: 7, directions: 10, website: 3 },
    ];

    const res = computePeriodComparison(curr, prev);
    assert.deepEqual(res.totals, { views: 250, calls: 15, directions: 25, website: 10, actions: 50 });
    assert.deepEqual(res.previousTotals, { views: 200, calls: 10, directions: 20, website: 10, actions: 40 });
    assert.equal(res.deltas.views, 25);
    assert.equal(res.deltas.calls, 50);
    assert.equal(res.deltas.directions, 25);
    assert.equal(res.deltas.website, 0);
    assert.equal(res.deltas.actions, 25);
    assert.equal(res.actionRatePct, 20);
  });

  it("identifies the peak engagement day and generates actionable highlights", () => {
    const curr = [
      { date: "2026-12-01", views: 80, calls: 2, directions: 3, website: 1 },
      { date: "2026-12-02", views: 120, calls: 6, directions: 9, website: 3 },
    ];
    const prev = [
      { date: "2026-11-29", views: 100, calls: 2, directions: 2, website: 1 },
      { date: "2026-11-30", views: 100, calls: 2, directions: 2, website: 1 },
    ];
    const res = computePeriodComparison(curr, prev);
    assert.deepEqual(res.peakDay, { date: "2026-12-02", views: 120, actions: 18 });
    assert.equal(res.highlights.length, 3);
    assert.ok(res.highlights[1].includes("Direction requests"));
  });

  it("handles zero-activity periods without NaN or division by zero", () => {
    const empty = [{ date: "2026-12-01", views: 0, calls: 0, directions: 0, website: 0 }];
    const res = computePeriodComparison(empty, empty);
    assert.equal(res.deltas.views, null);
    assert.equal(res.actionRatePct, 0);
    assert.equal(res.peakDay, null);
  });

  it("formats RFC-4180 CSV with daily totals and total actions column", () => {
    const csv = formatGbpInsightsCsv([
      { date: "2026-12-01", views: 120, calls: 4, directions: 6, website: 2 },
    ]);
    const lines = csv.split("\r\n");
    assert.equal(lines[0], "Date,Views,Calls,Directions,Website Clicks,Total Actions");
    assert.equal(lines[1], "2026-12-01,120,4,6,2,12");
  });
});
