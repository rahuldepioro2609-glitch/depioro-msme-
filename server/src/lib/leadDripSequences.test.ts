import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildDripDispatchPlan,
  computeDripSummary,
  formatDripLogsCsv,
  normalizeDripConfig,
} from "./leadDripSequences.js";

describe("Phase 116 — Lead Nurture Drip Sequences", () => {
  it("seeds default Indian MSME drip sequences when config is empty", () => {
    const cfg = normalizeDripConfig({});
    assert.equal(cfg.sequences.length, 2);
    assert.equal(cfg.sequences[0].steps.length, 4);
    assert.equal(cfg.sequences[1].steps.length, 3);
    assert.equal(cfg.sequences[0].steps[0].delayHours, 0);
  });

  it("plans due drip steps based on delayHours and respects IST quiet hours", () => {
    const cfg = normalizeDripConfig({});
    cfg.enrollments = [
      {
        id: "enr_1",
        sequenceId: cfg.sequences[0].id,
        leadId: "lead_1",
        contactName: "Aarav",
        contactPhone: "+919876543210",
        status: "ACTIVE",
        currentStepIndex: 0,
        enrolledAt: "2026-12-18T00:00:00.000Z",
        lastSentAt: null,
        completedAt: null,
      },
      {
        id: "enr_2",
        sequenceId: cfg.sequences[0].id,
        leadId: "lead_2",
        contactName: "Meera",
        contactPhone: "+919876543211",
        status: "ACTIVE",
        currentStepIndex: 1, // 48h step
        enrolledAt: "2026-12-18T00:00:00.000Z",
        lastSentAt: "2026-12-18T00:00:00.000Z",
        completedAt: null,
      },
    ];
    const leadsById = new Map([
      ["lead_1", { id: "lead_1", name: "Aarav", phone: "+919876543210", status: "OPEN" }],
      ["lead_2", { id: "lead_2", name: "Meera", phone: "+919876543211", status: "OPEN" }],
    ]);

    // 2026-12-18T06:00:00Z = 11:30 AM IST (daytime)
    const dayPlan = buildDripDispatchPlan({
      config: cfg,
      leadsById,
      businessName: "Shree Electronics",
      storeUrl: "/s/shree",
      now: new Date("2026-12-18T06:00:00.000Z"),
    });
    assert.equal(dayPlan.planned.length, 1);
    assert.equal(dayPlan.planned[0].leadId, "lead_1");
    assert.match(dayPlan.planned[0].message, /Shree Electronics/);
    assert.match(dayPlan.planned[0].message, /\/s\/shree/);

    // 2026-12-18T17:00:00Z = 10:30 PM IST (quiet hours)
    const nightPlan = buildDripDispatchPlan({
      config: cfg,
      leadsById,
      businessName: "Shree Electronics",
      now: new Date("2026-12-18T17:00:00.000Z"),
    });
    assert.equal(nightPlan.planned.length, 0);
    assert.equal(nightPlan.skippedQuietHours, 1);
  });

  it("auto-exits enrolled leads when they convert to WON or LOST", () => {
    const cfg = normalizeDripConfig({});
    cfg.enrollments = [
      {
        id: "enr_won",
        sequenceId: cfg.sequences[0].id,
        leadId: "lead_won",
        contactName: "Priya",
        contactPhone: "+919999900001",
        status: "ACTIVE",
        currentStepIndex: 1,
        enrolledAt: "2026-12-01T00:00:00.000Z",
        lastSentAt: null,
        completedAt: null,
      },
      {
        id: "enr_lost",
        sequenceId: cfg.sequences[0].id,
        leadId: "lead_lost",
        contactName: "Karan",
        contactPhone: "+919999900002",
        status: "ACTIVE",
        currentStepIndex: 1,
        enrolledAt: "2026-12-01T00:00:00.000Z",
        lastSentAt: null,
        completedAt: null,
      },
    ];
    const leadsById = new Map([
      ["lead_won", { id: "lead_won", name: "Priya", phone: "+919999900001", status: "WON" }],
      ["lead_lost", { id: "lead_lost", name: "Karan", phone: "+919999900002", status: "LOST" }],
    ]);

    const plan = buildDripDispatchPlan({
      config: cfg,
      leadsById,
      businessName: "Demo Store",
      now: new Date("2026-12-18T06:00:00.000Z"),
    });
    assert.equal(plan.planned.length, 0);
    assert.equal(plan.autoExits.length, 2);
    assert.equal(plan.autoExits[0].newStatus, "EXITED_WON");
    assert.equal(plan.autoExits[1].newStatus, "EXITED_LOST");

    const summary = computeDripSummary(cfg, 0);
    assert.equal(summary.activeSequences, 2);
    assert.equal(summary.activeEnrollments, 2);
  });

  it("neutralizes OWASP formula injection in drip logs CSV export", () => {
    const csv = formatDripLogsCsv([
      {
        id: "log_1",
        sequenceId: "seq_1",
        sequenceName: "=SUM(A1:A2)",
        enrollmentId: "enr_1",
        leadId: "lead_1",
        contactName: "@Admin",
        contactPhone: "+919876543210",
        stepOrder: 1,
        stepTitle: "+Check",
        channel: "WHATSAPP",
        message: "Hello world",
        status: "SENT",
        sentAt: "2026-12-18T06:00:00.000Z",
      },
    ]);
    assert.match(csv, /"'=SUM\(A1:A2\)"/);
    assert.match(csv, /"'@Admin"/);
    assert.match(csv, /"'\+Check"/);
  });
});
