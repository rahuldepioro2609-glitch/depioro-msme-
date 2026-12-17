import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildFollowUpIcsCalendar,
  buildGoogleCalendarLink,
  buildOutlookCalendarLink,
  computeEarliestPendingFollowUp,
  enrichAndSortFollowUpTasks,
  formatFollowUpTasksCsv,
  generateCalendarFeedToken,
  summarizeFollowUpTasks,
  verifyCalendarFeedToken,
  type CrmFollowUpTask,
} from "./crmFollowUpTasks.js";

describe("Phase 107 — CRM Follow-Up Tasks & Calendar Sync", () => {
  const now = new Date("2026-12-17T06:00:00.000Z"); // 11:30 AM IST

  const sampleTasks: CrmFollowUpTask[] = [
    {
      id: "tsk_overdue",
      leadId: "lead_1",
      leadName: "Ramesh Traders",
      leadPhone: "+919876543210",
      title: "Call for bulk order confirmation",
      type: "CALL",
      priority: "HIGH",
      status: "PENDING",
      dueAt: "2026-12-17T04:00:00.000Z", // 09:30 AM IST (overdue)
      durationMinutes: 30,
      reminderMinutesBefore: 15,
      notes: "Confirm GST invoice",
      assigneeName: "Rahul",
      createdAt: "2026-12-16T10:00:00.000Z",
      completedAt: null,
    },
    {
      id: "tsk_today",
      leadId: "lead_1",
      leadName: "Ramesh Traders",
      leadPhone: "+919876543210",
      title: "Send updated WhatsApp quote",
      type: "WHATSAPP",
      priority: "MEDIUM",
      status: "PENDING",
      dueAt: "2026-12-17T10:00:00.000Z", // 03:30 PM IST (today)
      durationMinutes: 15,
      reminderMinutesBefore: 10,
      notes: null,
      assigneeName: null,
      createdAt: "2026-12-17T01:00:00.000Z",
      completedAt: null,
    },
    {
      id: "tsk_upcoming",
      leadId: "lead_2",
      leadName: "Verma Electricals",
      leadPhone: "9811122233",
      title: "Site visit & measurement",
      type: "SITE_VISIT",
      priority: "HIGH",
      status: "PENDING",
      dueAt: "2026-12-19T05:30:00.000Z",
      durationMinutes: 60,
      reminderMinutesBefore: 30,
      notes: "Carry catalog",
      assigneeName: "Amit",
      createdAt: "2026-12-17T01:00:00.000Z",
      completedAt: null,
    },
    {
      id: "tsk_done",
      leadId: "lead_2",
      leadName: "Verma Electricals",
      leadPhone: "9811122233",
      title: "Initial intro call",
      type: "CALL",
      priority: "LOW",
      status: "COMPLETED",
      dueAt: "2026-12-16T05:30:00.000Z",
      durationMinutes: 15,
      reminderMinutesBefore: 15,
      notes: "Interested",
      assigneeName: "Amit",
      createdAt: "2026-12-15T05:30:00.000Z",
      completedAt: "2026-12-16T06:00:00.000Z",
    },
  ];

  it("classifies IST agenda buckets, sorts by urgency, and computes KPI summary", () => {
    const enriched = enrichAndSortFollowUpTasks(sampleTasks, "Shree Ganesh Store", now);
    assert.deepEqual(
      enriched.map((t) => [t.id, t.bucket]),
      [
        ["tsk_overdue", "OVERDUE"],
        ["tsk_today", "TODAY"],
        ["tsk_upcoming", "UPCOMING"],
        ["tsk_done", "COMPLETED"],
      ],
    );

    const summary = summarizeFollowUpTasks(enriched);
    assert.equal(summary.totalTasks, 4);
    assert.equal(summary.pendingCount, 3);
    assert.equal(summary.overdueCount, 1);
    assert.equal(summary.dueTodayCount, 1);
    assert.equal(summary.upcomingCount, 1);
    assert.equal(summary.completedCount, 1);
    assert.equal(summary.highPriorityPendingCount, 2);
    assert.equal(summary.completionRatePct, 25);
    assert.ok(enriched[0].whatsappUrl?.startsWith("https://wa.me/919876543210?text="));
  });

  it("computes earliest pending follow-up timestamp per lead cleanly", () => {
    const earliest = computeEarliestPendingFollowUp(sampleTasks, "lead_1");
    assert.equal(earliest?.toISOString(), "2026-12-17T04:00:00.000Z");

    const none = computeEarliestPendingFollowUp(sampleTasks, "lead_missing");
    assert.equal(none, null);
  });

  it("generates RFC 5545 .ics calendar feed with VALARM and valid Google/Outlook links + token verification", () => {
    const token = generateCalendarFeedToken();
    assert.ok(token.startsWith("cal_"));
    assert.equal(verifyCalendarFeedToken(token, token), true);
    assert.equal(verifyCalendarFeedToken(token, "cal_wrong"), false);

    const ics = buildFollowUpIcsCalendar("Shree Ganesh Store", sampleTasks, now);
    assert.ok(ics.includes("BEGIN:VCALENDAR"));
    assert.ok(ics.includes("UID:tsk_overdue@depioro.ai"));
    assert.ok(ics.includes("TRIGGER:-PT15M"));
    // Completed task must not appear in pending calendar feed
    assert.ok(!ics.includes("UID:tsk_done@depioro.ai"));

    const gcal = buildGoogleCalendarLink(sampleTasks[0], "Shree Ganesh Store");
    assert.ok(gcal.startsWith("https://calendar.google.com/calendar/render?"));
    assert.ok(gcal.includes("20261217T040000Z%2F20261217T043000Z"));

    const outlook = buildOutlookCalendarLink(sampleTasks[0], "Shree Ganesh Store");
    assert.ok(outlook.startsWith("https://outlook.live.com/calendar/0/deeplink/compose?"));
  });

  it("neutralizes OWASP spreadsheet formula injection in CSV export", () => {
    const malicious: CrmFollowUpTask = {
      ...sampleTasks[0],
      id: "tsk_xss",
      title: "=HYPERLINK(\"http://localhost:4000\",\"click\")",
      notes: "+CMD|' /C calc'!A0",
    };
    const enriched = enrichAndSortFollowUpTasks([malicious], "Test Biz", now);
    const csv = formatFollowUpTasksCsv(enriched);
    assert.ok(csv.includes("\"'=HYPERLINK("));
    assert.ok(csv.includes("\"'+CMD|"));
  });
});
