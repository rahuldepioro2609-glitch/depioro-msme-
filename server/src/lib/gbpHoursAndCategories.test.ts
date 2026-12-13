import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getUpcomingIndianHolidays,
  normalizeHolidayHours,
  recommendGbpCategories,
  toGbpRegularHours,
  toGbpSpecialHours,
} from "./gbpHoursAndCategories.js";

describe("gbpHoursAndCategories", () => {
  it("converts Depioro weekly business hours to GBP regularHours periods skipping closed days", () => {
    const gbp = toGbpRegularHours({
      mon: { open: "09:30", close: "21:00", closed: false },
      tue: { open: "09:30", close: "21:00", closed: false },
      wed: { open: "09:30", close: "21:00", closed: false },
      thu: { open: "09:30", close: "21:00", closed: false },
      fri: { open: "09:30", close: "21:00", closed: false },
      sat: { open: "10:00", close: "22:00", closed: false },
      sun: { open: "10:00", close: "18:00", closed: true },
    });

    assert.equal(gbp.periods.length, 6);
    assert.equal(gbp.periods[0]?.openDay, "MONDAY");
    assert.deepEqual(gbp.periods[0]?.openTime, { hours: 9, minutes: 30 });
    assert.deepEqual(gbp.periods[5]?.closeTime, { hours: 22, minutes: 0 });
    assert.equal(gbp.periods.some((p) => p.openDay === "SUNDAY"), false);
  });

  it("validates, deduplicates, sorts, and converts holiday special hours to GBP format", () => {
    const normalized = normalizeHolidayHours([
      { date: "2027-01-26", label: "Republic Day", closed: true },
      { date: "2026-12-25", label: "Christmas", closed: false, open: "11:00", close: "19:00" },
      { date: "2026-12-25", label: "Christmas Eve Special", closed: false, open: "10:00", close: "20:00" },
    ]);

    assert.equal(normalized.length, 2);
    assert.equal(normalized[0]?.date, "2026-12-25");
    assert.equal(normalized[0]?.open, "10:00");

    const gbp = toGbpSpecialHours(normalized);
    assert.equal(gbp.specialHourPeriods.length, 2);
    assert.deepEqual(gbp.specialHourPeriods[0]?.startDate, { year: 2026, month: 12, day: 25 });
    assert.deepEqual(gbp.specialHourPeriods[0]?.openTime, { hours: 10, minutes: 0 });
    assert.equal(gbp.specialHourPeriods[1]?.closed, true);

    assert.throws(() => normalizeHolidayHours([{ date: "25-12-2026", label: "Bad", closed: true }]));
    assert.throws(() =>
      normalizeHolidayHours([{ date: "2026-12-25", label: "Bad", closed: false, open: "20:00", close: "10:00" }]),
    );
  });

  it("recommends relevant GBP primary and secondary categories without duplicating current primary", () => {
    const rec = recommendGbpCategories("Beauty salon", "Glow Studio", "Bridal makeup and hair styling");
    assert.equal(rec.matchedVertical, "Salon, Beauty & Wellness");
    assert.equal(rec.suggestedPrimary, "Beauty salon");
    assert.ok(rec.secondarySuggestions.some((s) => s.category === "Hair salon"));
    assert.equal(rec.secondarySuggestions.some((s) => s.category.toLowerCase() === "beauty salon"), false);
  });

  it("returns upcoming Indian holiday presets sorted chronologically from reference date", () => {
    const holidays = getUpcomingIndianHolidays(new Date("2026-12-13T00:00:00Z"));
    assert.equal(holidays.length, 6);
    assert.equal(holidays[0]?.date, "2026-12-25");
    assert.equal(holidays[0]?.label, "Christmas Day");
    assert.equal(holidays[1]?.date, "2027-01-01");
  });
});
