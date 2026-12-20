import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_MAINTENANCE_BANNER,
  computeAnnouncementsSummary,
  formatAnnouncementsCsv,
  getActivePublicNotices,
  normalizeAnnouncements,
  normalizeChangelog,
  normalizeMaintenanceBanner,
  validateAnnouncementInput,
  validateChangelogInput,
} from "./platformAnnouncements.js";

describe("platformAnnouncements engine", () => {
  it("validates announcements and blocks unsafe CTA URLs or inverted time windows", () => {
    const badUrl = validateAnnouncementInput({
      id: "xss-test",
      title: "Bad Link",
      message: "Attempt to inject a javascript URL.",
      severity: "INFO",
      ctaUrl: "javascript:alert(1)",
    });
    assert.equal(badUrl.ok, false);

    const invertedWindow = validateAnnouncementInput({
      id: "bad-window",
      title: "Bad Window",
      message: "End time is before start time.",
      severity: "WARNING",
      startsAt: "2026-12-25T10:00:00Z",
      endsAt: "2026-12-20T10:00:00Z",
    });
    assert.equal(invertedWindow.ok, false);

    const valid = validateAnnouncementInput({
      id: "pro-launch",
      title: "New AI Agent Reports",
      message: "Scheduled executive reports are now live for Professional plans.",
      severity: "SUCCESS",
      ctaLabel: "Open Reports",
      ctaUrl: "/reports",
      targetPlans: ["PROFESSIONAL", "invalid", "professional"],
    });
    assert.equal(valid.ok, true);
    if (valid.ok) {
      assert.deepEqual(valid.value.targetPlans, ["PROFESSIONAL"]);
    }
  });

  it("filters active public notices by schedule window, plan targeting, and severity order", () => {
    const now = new Date("2026-12-20T12:00:00Z");
    const maintenance = normalizeMaintenanceBanner({
      ...DEFAULT_MAINTENANCE_BANNER,
      enabled: true,
      startsAt: "2026-12-20T10:00:00Z",
      endsAt: "2026-12-20T14:00:00Z",
      severity: "CRITICAL",
    });
    const announcements = normalizeAnnouncements([
      {
        id: "info-all",
        title: "General Update",
        message: "General info visible to everyone.",
        severity: "INFO",
        active: true,
      },
      {
        id: "crit-pro",
        title: "Pro API Update",
        message: "Action needed for Professional workspaces.",
        severity: "CRITICAL",
        targetPlans: ["PROFESSIONAL"],
        active: true,
      },
      {
        id: "future-notice",
        title: "Upcoming Event",
        message: "Starts tomorrow, should not show today.",
        severity: "WARNING",
        startsAt: "2026-12-21T00:00:00Z",
        active: true,
      },
      {
        id: "expired-notice",
        title: "Old Event",
        message: "Already expired yesterday.",
        severity: "WARNING",
        endsAt: "2026-12-19T00:00:00Z",
        active: true,
      },
    ]);
    const changelog = normalizeChangelog([
      {
        id: "pub-1",
        version: "v2.15.9",
        title: "Published Release",
        summary: "This release is visible to all customers.",
        type: "FEATURE",
        published: true,
        publishedAt: "2026-12-20T00:00:00Z",
      },
      {
        id: "draft-1",
        version: "v2.16.0",
        title: "Draft Release",
        summary: "This release is still hidden as a draft.",
        type: "FEATURE",
        published: false,
        publishedAt: "2026-12-21T00:00:00Z",
      },
    ]);

    const freeView = getActivePublicNotices({ maintenance, announcements, changelog, planCode: "FREE", now });
    assert.ok(freeView.maintenance);
    assert.deepEqual(
      freeView.announcements.map((a) => a.id),
      ["info-all"],
    );
    assert.deepEqual(
      freeView.changelog.map((c) => c.id),
      ["pub-1"],
    );

    const proView = getActivePublicNotices({ maintenance, announcements, changelog, planCode: "PROFESSIONAL", now });
    assert.deepEqual(
      proView.announcements.map((a) => a.id),
      ["crit-pro", "info-all"],
    );
  });

  it("validates changelog inputs and sorts entries newest first", () => {
    const invalid = validateChangelogInput({
      id: "Invalid ID",
      version: "v1.0",
      title: "Bad",
      summary: "Short",
      type: "FEATURE",
    });
    assert.equal(invalid.ok, false);

    const list = normalizeChangelog([
      {
        id: "older-item",
        version: "v2.0.0",
        title: "Older Release",
        summary: "Older release description here.",
        type: "FIX",
        publishedAt: "2026-11-01T00:00:00Z",
      },
      {
        id: "newer-item",
        version: "v2.1.0",
        title: "Newer Release",
        summary: "Newer release description here.",
        type: "SECURITY",
        highlights: ["Item A", "item a", "Item B"],
        publishedAt: "2026-12-10T00:00:00Z",
      },
    ]);
    assert.deepEqual(
      list.map((c) => c.id),
      ["newer-item", "older-item"],
    );
    assert.deepEqual(list[0].highlights, ["Item A", "Item B"]);
  });

  it("computes summary KPIs and neutralizes CSV formula injection", () => {
    const now = new Date("2026-12-20T12:00:00Z");
    const announcements = normalizeAnnouncements([
      {
        id: "a1",
        title: "=CMD('calc')",
        message: "+danger formula test message.",
        severity: "WARNING",
        active: true,
      },
      {
        id: "a2",
        title: "Future Banner",
        message: "Scheduled for tomorrow.",
        severity: "INFO",
        active: true,
        startsAt: "2026-12-21T00:00:00Z",
      },
    ]);
    const changelog = normalizeChangelog([
      {
        id: "c1",
        version: "v2.15.9",
        title: "@mention formula",
        summary: "Published changelog entry summary.",
        type: "FEATURE",
        published: true,
      },
      {
        id: "c2",
        version: "v2.16.0",
        title: "Internal draft",
        summary: "Draft changelog entry summary.",
        type: "FIX",
        published: false,
      },
    ]);
    const maintenance = normalizeMaintenanceBanner({
      ...DEFAULT_MAINTENANCE_BANNER,
      enabled: false,
    });

    const summary = computeAnnouncementsSummary({ maintenance, announcements, changelog, now });
    assert.equal(summary.activeAnnouncements, 1);
    assert.equal(summary.scheduledAnnouncements, 1);
    assert.equal(summary.totalAnnouncements, 2);
    assert.equal(summary.publishedChangelog, 1);
    assert.equal(summary.draftChangelog, 1);
    assert.equal(summary.maintenanceActive, false);

    const csv = formatAnnouncementsCsv({ announcements, changelog });
    assert.match(csv, /"'=CMD\('calc'\)"/);
    assert.match(csv, /"'\+danger formula/);
    assert.match(csv, /"'@mention formula"/);
  });
});
