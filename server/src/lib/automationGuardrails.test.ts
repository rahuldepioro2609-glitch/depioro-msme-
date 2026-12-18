import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  checkContactEligibility,
  computeGuardrailsSummary,
  formatGuardrailsCsv,
  isQuietHoursIst,
  normalizeGuardrailsConfig,
} from "./automationGuardrails.js";

describe("Phase 118 — Goal-Based Exit Conditions & Frequency Capping", () => {
  it("normalizes defaults, clamps bounds, and deduplicates suppressed phones", () => {
    const cfg = normalizeGuardrailsConfig({
      maxMessagesPerDay: 99,
      maxMessagesPerWeek: 2,
      minGapMinutes: -10,
      enabledGoalExits: ["LEAD_WON", "INVALID_GOAL", "lead_won"],
      suppressedPhones: [
        { phone: "+91 98765-43210", reason: "STOP" },
        { phone: "9876543210", reason: "Duplicate" },
      ],
    });
    assert.equal(cfg.maxMessagesPerDay, 20);
    assert.equal(cfg.maxMessagesPerWeek, 20); // weekly >= daily
    assert.equal(cfg.minGapMinutes, 0);
    assert.deepEqual(cfg.enabledGoalExits, ["LEAD_WON"]);
    assert.equal(cfg.suppressedPhones.length, 1);
    assert.equal(cfg.suppressedPhones[0].phone, "9876543210");
  });

  it("evaluates overnight IST quiet hours accurately", () => {
    // 2026-12-18 16:30 UTC = 22:00 IST (inside 21:00–09:00 quiet hours)
    const lateNight = new Date("2026-12-18T16:30:00.000Z");
    assert.equal(isQuietHoursIst(lateNight, 21, 9).inQuietHours, true);

    // 2026-12-18 06:30 UTC = 12:00 IST (outside quiet hours)
    const noon = new Date("2026-12-18T06:30:00.000Z");
    assert.equal(isQuietHoursIst(noon, 21, 9).inQuietHours, false);
  });

  it("enforces DND, goal exits, quiet hours, daily/weekly caps, and min-gap cooldown", () => {
    const noonUtc = new Date("2026-12-18T06:30:00.000Z"); // 12:00 IST
    const baseCfg = normalizeGuardrailsConfig({
      maxMessagesPerDay: 2,
      maxMessagesPerWeek: 3,
      minGapMinutes: 60,
      respectQuietHours: true,
      quietHoursStartIst: 21,
      quietHoursEndIst: 9,
      enabledGoalExits: ["LEAD_WON", "INVOICE_PAID"],
      suppressedPhones: [{ phone: "9000011111", reason: "Opt-out" }],
    });

    const dndRes = checkContactEligibility({
      config: baseCfg,
      phone: "+91 9000011111",
      recentSentTimestamps: [],
      now: noonUtc,
    });
    assert.equal(dndRes.allowed, false);
    assert.equal(dndRes.status, "BLOCKED_DND");

    const goalRes = checkContactEligibility({
      config: baseCfg,
      phone: "9876543210",
      recentSentTimestamps: [],
      achievedGoals: ["INVOICE_PAID"],
      now: noonUtc,
    });
    assert.equal(goalRes.allowed, false);
    assert.equal(goalRes.status, "BLOCKED_GOAL_EXIT");

    const dailyRes = checkContactEligibility({
      config: baseCfg,
      phone: "9876543210",
      recentSentTimestamps: [
        new Date(noonUtc.getTime() - 2 * 3_600_000),
        new Date(noonUtc.getTime() - 4 * 3_600_000),
      ],
      now: noonUtc,
    });
    assert.equal(dailyRes.allowed, false);
    assert.equal(dailyRes.status, "BLOCKED_DAILY_CAP");

    const gapRes = checkContactEligibility({
      config: baseCfg,
      phone: "9876543210",
      recentSentTimestamps: [new Date(noonUtc.getTime() - 20 * 60_000)],
      now: noonUtc,
    });
    assert.equal(gapRes.allowed, false);
    assert.equal(gapRes.status, "BLOCKED_MIN_GAP");

    const okRes = checkContactEligibility({
      config: baseCfg,
      phone: "9876543210",
      recentSentTimestamps: [new Date(noonUtc.getTime() - 180 * 60_000)],
      now: noonUtc,
    });
    assert.equal(okRes.allowed, true);
    assert.equal(okRes.status, "ALLOWED");
  });

  it("computes summary KPIs and neutralizes CSV formula injection", () => {
    const now = new Date("2026-12-18T06:30:00.000Z");
    const cfg = normalizeGuardrailsConfig({
      maxMessagesPerDay: 2,
      recentDecisions: [
        {
          id: "d1",
          phone: "9876543210",
          contactName: "=CMD|' /C calc'!A0",
          channel: "WHATSAPP",
          status: "BLOCKED_DAILY_CAP",
          reason: "Daily cap reached",
          sentLast24h: 2,
          sentLast7d: 2,
          goalEvent: null,
          checkedAt: now.toISOString(),
        },
      ],
    });
    const summary = computeGuardrailsSummary(
      cfg,
      [
        { to: "+919876543210", createdAt: new Date(now.getTime() - 3_600_000) },
        { to: "9876543210", createdAt: new Date(now.getTime() - 7_200_000) },
      ],
      now,
    );
    assert.equal(summary.contactsAtDailyCapToday, 1);
    assert.equal(summary.blockedChecksCount, 1);

    const csv = formatGuardrailsCsv(cfg.recentDecisions);
    assert.ok(csv.includes(`"'=CMD|' /C calc'!A0"`));
  });
});
