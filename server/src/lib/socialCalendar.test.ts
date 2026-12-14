import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildSocialCalendarView,
  formatCalendarCsv,
  formatCalendarIcs,
  planBulkScheduleSlots,
} from "./socialCalendar.js";

describe("socialCalendar (Phase 83 — Visual Calendar, Collisions, Bulk IST Planner & ICS/CSV)", () => {
  it("merges SocialPost & GooglePost into an IST monthly grid with density, coverage, and longest gap", () => {
    const view = buildSocialCalendarView({
      month: "2026-12",
      socialPosts: [
        {
          id: "sp1",
          headline: "Winter Mithai Box",
          caption: "Order fresh boxes today",
          channels: ["FACEBOOK", "INSTAGRAM"],
          status: "SCHEDULED",
          imagePath: "/uploads/sp1.png",
          scheduledAt: new Date("2026-12-05T11:00:00+05:30"),
          publishedAt: null,
          forDate: "2026-12-05",
        },
        {
          id: "sp2",
          headline: "Sunday Special",
          caption: "Flat 10% off",
          channels: ["FACEBOOK"],
          status: "PUBLISHED",
          imagePath: null,
          scheduledAt: null,
          publishedAt: new Date("2026-12-20T18:00:00+05:30"),
          forDate: "2026-12-20",
        },
      ],
      googlePosts: [
        {
          id: "gp1",
          summary: "Fresh Jalebi every Sunday morning in Indore!",
          topicType: "STANDARD",
          status: "POSTED",
          scheduledAt: new Date("2026-12-05T12:00:00+05:30"),
          postedAt: new Date("2026-12-05T12:00:00+05:30"),
        },
      ],
    });

    assert.equal(view.daysInMonth, 31);
    assert.equal(view.stats.totalItems, 3);
    assert.equal(view.stats.activeDays, 2);
    assert.equal(view.stats.byChannel.FACEBOOK, 2);
    assert.equal(view.stats.byChannel.INSTAGRAM, 1);
    assert.equal(view.stats.byChannel.GBP, 1);
    assert.equal(view.stats.longestGapDays, 14); // Dec 6..19 empty
    const dec5 = view.days.find((d) => d.dateIst === "2026-12-05");
    assert.equal(dec5?.items.length, 2);
    assert.equal(dec5?.density, "OPTIMAL");
  });

  it("detects same-channel scheduling collisions within 3 hours", () => {
    const view = buildSocialCalendarView({
      month: "2026-12",
      socialPosts: [
        {
          id: "sp1",
          headline: "Post A",
          caption: "A",
          channels: ["INSTAGRAM"],
          status: "SCHEDULED",
          imagePath: "/uploads/a.png",
          scheduledAt: new Date("2026-12-16T11:00:00+05:30"),
          publishedAt: null,
          forDate: null,
        },
        {
          id: "sp2",
          headline: "Post B",
          caption: "B",
          channels: ["INSTAGRAM"],
          status: "SCHEDULED",
          imagePath: "/uploads/b.png",
          scheduledAt: new Date("2026-12-16T13:00:00+05:30"),
          publishedAt: null,
          forDate: null,
        },
      ],
      googlePosts: [],
    });

    assert.equal(view.stats.collisionCount, 1);
    assert.equal(view.collisions[0]?.channel, "INSTAGRAM");
    assert.equal(view.days.find((d) => d.dateIst === "2026-12-16")?.hasCollision, true);
  });

  it("plans conflict-free bulk IST slots respecting cadence, weekends, and occupied dates", () => {
    // 2026-12-18 is Friday, 2026-12-19 Sat, 2026-12-20 Sun, 2026-12-21 Mon
    const slots = planBulkScheduleSlots({
      postIds: ["p1", "p2", "p3"],
      startDateIst: "2026-12-18",
      hourIst: 18,
      cadence: "WEEKDAYS_ONLY",
      occupiedDatesIst: ["2026-12-21"],
      skipOccupiedDays: true,
    });

    assert.equal(slots.length, 3);
    assert.equal(slots[0]?.dateIst, "2026-12-18"); // Fri
    assert.equal(slots[1]?.dateIst, "2026-12-22"); // Tue (skipped Sat/Sun + occupied Mon)
    assert.equal(slots[2]?.dateIst, "2026-12-23"); // Wed
    assert.ok(slots[0]?.isoIst.endsWith("T18:00:00+05:30"));
  });

  it("exports valid RFC 5545 ICS and OWASP formula-safe CSV", () => {
    const view = buildSocialCalendarView({
      month: "2026-12",
      socialPosts: [
        {
          id: "sp-evil",
          headline: "=SUM(1,2) Festive Offer",
          caption: "Offer",
          channels: ["FACEBOOK"],
          status: "SCHEDULED",
          imagePath: null,
          scheduledAt: new Date("2026-12-25T11:00:00+05:30"),
          publishedAt: null,
          forDate: null,
        },
      ],
      googlePosts: [],
    });

    const ics = formatCalendarIcs("Indore Sweets", view);
    assert.ok(ics.includes("BEGIN:VCALENDAR"));
    assert.ok(ics.includes("BEGIN:VEVENT"));
    assert.ok(ics.includes("UID:depioro-social-sp-evil@depioro.ai"));
    assert.ok(ics.includes("END:VCALENDAR"));

    const csv = formatCalendarCsv(view);
    assert.ok(csv.includes("'=SUM(1,2) Festive Offer"));
  });
});
