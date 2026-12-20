import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_SLA_POLICY,
  evaluateTicketSla,
  formatSupportDeskCsv,
  normalizeCannedReplies,
  renderCannedReply,
  suggestTicketRouting,
  summarizeSupportDesk,
} from "./adminSupportDesk.js";

describe("adminSupportDesk", () => {
  it("evaluates SLA timers across ON_TRACK, AT_RISK, BREACHED, and MET states", () => {
    const base = new Date("2026-12-20T00:00:00.000Z");

    const onTrack = evaluateTicketSla(
      { priority: "HIGH", status: "OPEN", createdAt: base },
      [],
      DEFAULT_SLA_POLICY,
      new Date(base.getTime() + 10 * 60_000),
    );
    assert.equal(onTrack.overallStatus, "ON_TRACK");
    assert.equal(onTrack.firstResponseStatus, "ON_TRACK");
    assert.equal(onTrack.remainingMinutes, 50);

    const atRisk = evaluateTicketSla(
      { priority: "HIGH", status: "OPEN", createdAt: base },
      [],
      DEFAULT_SLA_POLICY,
      new Date(base.getTime() + 50 * 60_000),
    );
    assert.equal(atRisk.overallStatus, "AT_RISK");
    assert.equal(atRisk.isAtRisk, true);
    assert.equal(atRisk.breached, false);

    const breached = evaluateTicketSla(
      { priority: "URGENT", status: "OPEN", createdAt: base },
      [],
      DEFAULT_SLA_POLICY,
      new Date(base.getTime() + 30 * 60_000),
    );
    assert.equal(breached.overallStatus, "BREACHED");
    assert.equal(breached.breached, true);
    assert.equal(breached.remainingMinutes, -15);

    const met = evaluateTicketSla(
      {
        priority: "MEDIUM",
        status: "RESOLVED",
        createdAt: base,
        resolvedAt: new Date(base.getTime() + 90 * 60_000),
      },
      [{ isAdmin: true, isInternal: false, createdAt: new Date(base.getTime() + 25 * 60_000) }],
      DEFAULT_SLA_POLICY,
      new Date(base.getTime() + 120 * 60_000),
    );
    assert.equal(met.overallStatus, "MET");
    assert.equal(met.firstResponseElapsedMinutes, 25);
    assert.equal(met.resolutionElapsedMinutes, 90);
    assert.equal(met.remainingMinutes, null);
  });

  it("suggests priority routing and auto-escalates outage/billing keywords", () => {
    const billingUrgent = suggestTicketRouting({
      subject: "Payment failed and customer double charged twice",
      category: "BILLING",
      priority: "LOW",
    });
    assert.equal(billingUrgent.queueTeam, "Billing & Payments");
    assert.equal(billingUrgent.suggestedPriority, "URGENT");
    assert.equal(billingUrgent.escalated, true);

    const feature = suggestTicketRouting({
      subject: "Add dark mode for tablet menu",
      category: "FEATURE",
      priority: "LOW",
    });
    assert.equal(feature.queueTeam, "Product Feedback");
    assert.equal(feature.suggestedPriority, "LOW");
    assert.equal(feature.escalated, false);

    const gbp = suggestTicketRouting({
      subject: "Cannot sync posts to Google",
      category: "INTEGRATIONS",
      priority: "MEDIUM",
    });
    assert.equal(gbp.queueTeam, "Integrations Ops");
    assert.equal(gbp.suggestedPriority, "HIGH");
    assert.equal(gbp.escalated, true);
  });

  it("normalizes canned replies and interpolates template variables", () => {
    const starters = normalizeCannedReplies(null);
    assert.equal(starters.length, 5);

    const rendered = renderCannedReply(starters[0].body, {
      name: "Rahul",
      business: "Shree Cafe",
      ticketNumber: "SUP-1042",
    });
    assert.match(rendered, /Rahul/);
    assert.match(rendered, /Shree Cafe/);
    assert.match(rendered, /SUP-1042/);

    const fallbackRendered = renderCannedReply("Hi {{name}} for {{business}}", {});
    assert.equal(fallbackRendered, "Hi there for your business");
  });

  it("summarizes support desk KPIs and neutralizes CSV formulas (OWASP)", () => {
    const base = new Date("2026-12-20T00:00:00.000Z");
    const slaMet = evaluateTicketSla(
      { priority: "HIGH", status: "OPEN", createdAt: base },
      [{ isAdmin: true, isInternal: false, createdAt: new Date(base.getTime() + 20 * 60_000) }],
      DEFAULT_SLA_POLICY,
      new Date(base.getTime() + 30 * 60_000),
    );
    const slaBreached = evaluateTicketSla(
      { priority: "URGENT", status: "OPEN", createdAt: base },
      [],
      DEFAULT_SLA_POLICY,
      new Date(base.getTime() + 45 * 60_000),
    );

    const summary = summarizeSupportDesk([
      { status: "OPEN", priority: "HIGH", assignedToId: "agent-1", sla: slaMet },
      { status: "OPEN", priority: "URGENT", assignedToId: null, sla: slaBreached },
    ]);

    assert.equal(summary.total, 2);
    assert.equal(summary.slaBreached, 1);
    assert.equal(summary.slaCompliancePct, 50);
    assert.equal(summary.unassignedCount, 1);
    assert.equal(summary.avgFirstResponseMinutes, 20);
    assert.equal(summary.byPriority.URGENT, 1);

    const csv = formatSupportDeskCsv([
      {
        ticketNumber: "SUP-999",
        subject: "=cmd|' /C calc'!A0",
        category: "BUG",
        priority: "URGENT",
        status: "OPEN",
        businessName: "+EvilBiz",
        userName: "@attacker",
        assignedToId: null,
        sla: slaBreached,
        routing: { suggestedPriority: "URGENT", queueTeam: "Engineering Escalations", reason: "test", escalated: false },
        createdAt: base,
      },
    ]);
    assert.match(csv, /"'=cmd/);
    assert.match(csv, /"'\+EvilBiz"/);
    assert.match(csv, /"'@attacker"/);
  });
});
