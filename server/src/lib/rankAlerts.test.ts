import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyRankMovement,
  computeRankDelta,
  isRankScheduleDue,
  normalizeRankSchedule,
  summarizeRankHistory,
} from "./rankAlerts.js";

test("computeRankDelta & classifyRankMovement detect Top-3 exits, drops, gains, and ignore noise", () => {
  assert.equal(computeRankDelta(2, 6), -4);
  assert.equal(computeRankDelta(6, 2), 4);
  assert.equal(computeRankDelta(3, null), -18);
  assert.equal(computeRankDelta(null, 5), 16);
  assert.equal(computeRankDelta(null, null), null);

  const exit = classifyRankMovement({ keyword: "bakery near me", previousRank: 2, currentRank: 5, dropThreshold: 3 });
  assert.equal(exit?.kind, "TOP3_EXIT");
  assert.equal(exit?.severity, "HIGH");

  const drop = classifyRankMovement({ keyword: "cake shop indore", previousRank: 5, currentRank: 9, dropThreshold: 3 });
  assert.equal(drop?.kind, "RANK_DROP");
  assert.equal(drop?.delta, -4);

  const entry = classifyRankMovement({ keyword: "custom cakes", previousRank: 6, currentRank: 2, dropThreshold: 3 });
  assert.equal(entry?.kind, "TOP3_ENTRY");
  assert.equal(entry?.severity, "POSITIVE");

  const noise = classifyRankMovement({ keyword: "pastry shop", previousRank: 6, currentRank: 7, dropThreshold: 3 });
  assert.equal(noise, null);
});

test("isRankScheduleDue evaluates DAILY and WEEKLY schedules in IST", () => {
  // 2026-12-14T03:30:00Z == 2026-12-14 09:00 IST
  const nineAmIst = new Date("2026-12-14T03:30:00Z");
  // 2026-12-14T01:30:00Z == 2026-12-14 07:00 IST
  const sevenAmIst = new Date("2026-12-14T01:30:00Z");

  const daily = { cadence: "DAILY" as const, hour: 8, dropThreshold: 3, notifyInApp: true };
  assert.equal(isRankScheduleDue(daily, null, sevenAmIst), false);
  assert.equal(isRankScheduleDue(daily, null, nineAmIst), true);
  assert.equal(isRankScheduleDue(daily, new Date("2026-12-14T02:45:00Z"), nineAmIst), false);
  assert.equal(isRankScheduleDue(daily, new Date("2026-12-13T03:00:00Z"), nineAmIst), true);

  const weekly = { cadence: "WEEKLY" as const, hour: 8, dropThreshold: 3, notifyInApp: true };
  assert.equal(isRankScheduleDue(weekly, new Date("2026-12-10T03:00:00Z"), nineAmIst), false);
  assert.equal(isRankScheduleDue(weekly, new Date("2026-12-07T03:00:00Z"), nineAmIst), true);
});

test("normalizeRankSchedule clamps out-of-range values and applies safe defaults", () => {
  const clamped = normalizeRankSchedule({ cadence: "HOURLY", hour: 99, dropThreshold: 0, notifyInApp: false });
  assert.deepEqual(clamped, {
    cadence: "WEEKLY",
    hour: 23,
    dropThreshold: 1,
    notifyInApp: false,
  });

  const defaults = normalizeRankSchedule(null);
  assert.deepEqual(defaults, {
    cadence: "WEEKLY",
    hour: 8,
    dropThreshold: 3,
    notifyInApp: true,
  });
});

test("summarizeRankHistory aggregates counts, Top-3 transitions, and biggest movers", () => {
  const summary = summarizeRankHistory([
    { keyword: "bakery near me", previousRank: 2, rank: 7, delta: -5 },
    { keyword: "cake shop", previousRank: 8, rank: 3, delta: 5 },
    { keyword: "pastry shop", previousRank: 4, rank: 4, delta: 0 },
    { keyword: "cupcakes indore", previousRank: 10, rank: 12, delta: -2 },
  ]);

  assert.equal(summary.totalChecks, 4);
  assert.equal(summary.improvedCount, 1);
  assert.equal(summary.droppedCount, 2);
  assert.equal(summary.unchangedCount, 1);
  assert.equal(summary.top3Exits, 1);
  assert.equal(summary.top3Entries, 1);
  assert.equal(summary.biggestDrop?.keyword, "bakery near me");
  assert.equal(summary.biggestDrop?.delta, -5);
  assert.equal(summary.biggestGain?.keyword, "cake shop");
  assert.equal(summary.biggestGain?.delta, 5);
});
