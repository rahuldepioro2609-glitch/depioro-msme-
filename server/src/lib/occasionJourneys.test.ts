import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildOccasionDispatchPlan,
  computeUpcomingOccasions,
  daysUntilAnnualOccasion,
  formatOccasionLogCsv,
  normalizeOccasionConfig,
  parseMonthDay,
} from "./occasionJourneys.js";

describe("Phase 114 — Birthday, Anniversary & Festival Auto-Offer Journeys", () => {
  it("parses valid MM-DD / YYYY-MM-DD dates, rejects invalid dates, and computes IST wrap-around days", () => {
    assert.deepEqual(parseMonthDay("1995-12-25"), { month: 12, day: 25 });
    assert.deepEqual(parseMonthDay("02-29"), { month: 2, day: 29 });
    assert.equal(parseMonthDay("02-31"), null);
    assert.equal(parseMonthDay("invalid"), null);

    // 2026-12-20 12:00 IST (06:30 UTC)
    const now = new Date("2026-12-20T06:30:00.000Z");
    const xmas = daysUntilAnnualOccasion(12, 25, now);
    assert.equal(xmas.daysAway, 5);
    assert.equal(xmas.targetYear, 2026);

    const newYear = daysUntilAnnualOccasion(1, 1, now);
    assert.equal(newYear.daysAway, 12);
    assert.equal(newYear.targetYear, 2027);
  });

  it("projects upcoming 30-day birthdays, anniversaries, and Indian festivals chronologically", () => {
    const now = new Date("2026-12-20T06:30:00.000Z");
    const config = normalizeOccasionConfig({
      enabledFestivalKeys: ["christmas", "new_year"],
      customerDates: [
        { customerId: "c1", birthday: "1994-12-22", anniversary: "2020-12-28" },
      ],
      journeys: {
        BIRTHDAY: { enabled: true, leadDays: 2, discountPct: 15 },
        ANNIVERSARY: { enabled: true, leadDays: 0, discountPct: 20 },
        FESTIVAL: { enabled: true, leadDays: 5, discountPct: 15 },
      },
    });

    const upcoming = computeUpcomingOccasions({
      config,
      customers: [{ id: "c1", name: "Aarav Sharma", phone: "+919876543210" }],
      now,
      windowDays: 30,
    });

    assert.equal(upcoming.length, 4);
    assert.equal(upcoming[0].type, "BIRTHDAY");
    assert.equal(upcoming[0].daysAway, 2);
    assert.equal(upcoming[0].isDueForDispatch, true);
    assert.equal(upcoming[1].type, "FESTIVAL");
    assert.equal(upcoming[1].daysAway, 5);
    assert.equal(upcoming[2].type, "ANNIVERSARY");
    assert.equal(upcoming[3].type, "FESTIVAL");
  });

  it("builds deduplicated dispatch plans with deterministic coupons and interpolated copy", () => {
    const now = new Date("2026-12-23T06:30:00.000Z");
    const config = normalizeOccasionConfig({
      enabledFestivalKeys: ["christmas"],
      customerDates: [
        { customerId: "c1", birthday: "12-23" },
        { customerId: "c2", birthday: "12-23" },
      ],
      sentKeys: ["BIRTHDAY:c2:2026"],
      journeys: {
        BIRTHDAY: { enabled: true, leadDays: 0, discountPct: 15, couponPrefix: "BDAY" },
        FESTIVAL: { enabled: true, leadDays: 2, discountPct: 20, couponPrefix: "FEST" },
      },
    });

    const plan = buildOccasionDispatchPlan({
      config,
      businessName: "Sharma Electronics",
      customers: [
        { id: "c1", name: "Aarav Sharma", phone: "+919876543210" },
        { id: "c2", name: "Priya Verma", phone: "+919811111111" },
        { id: "c3", name: "No Phone", phone: null },
      ],
      now,
    });

    // c1 gets Birthday + Christmas; c2 birthday is deduplicated (already sent) but gets Christmas; c3 skipped (no phone)
    assert.equal(plan.skippedAlreadySent, 1);
    assert.equal(plan.skippedNoPhone, 1);
    assert.equal(plan.planned.length, 3);

    const bday = plan.planned.find((p) => p.type === "BIRTHDAY" && p.customerId === "c1");
    assert.ok(bday);
    assert.equal(bday.couponCode, "BDAY-AARAV-26");
    assert.ok(bday.message.includes("Sharma Electronics"));
    assert.ok(bday.message.includes("15%"));
    assert.ok(bday.message.includes("BDAY-AARAV-26"));
  });

  it("neutralizes OWASP formula injection in occasion dispatch CSV export", () => {
    const csv = formatOccasionLogCsv([
      {
        id: "log_1",
        occasionKey: "BIRTHDAY:c1:2026",
        type: "BIRTHDAY",
        occasionName: "=CMD('calc')",
        customerId: "c1",
        customerName: "+SUM(A1:A2)",
        phone: "+919876543210",
        couponCode: "BDAY-TEST-26",
        message: "Happy Birthday!",
        status: "SENT",
        sentAt: "2026-12-23T06:30:00.000Z",
      },
    ]);
    assert.ok(csv.includes("\"'=CMD('calc')\""));
    assert.ok(csv.includes("\"'+SUM(A1:A2)\""));
  });
});
