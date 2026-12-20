import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_SLA_POLICY } from "./adminSupportDesk.js";
import {
  enrichCustomerTicketSummary,
  filterCustomerTickets,
  formatResponseTargetLabel,
  sanitizeCustomerThreadView,
  validateCustomerStatusTransition,
} from "./supportThreads.js";

describe("supportThreads (Phase 157)", () => {
  it("strips internal notes from customer ticket summary and thread view", () => {
    const messages = [
      { id: "m1", isAdmin: false, isInternal: false, body: "My GBP link broke", createdAt: "2026-12-20T01:00:00.000Z" },
      { id: "m2", isAdmin: true, isInternal: true, body: "INTERNAL: check OAuth token vault", createdAt: "2026-12-20T01:05:00.000Z" },
      { id: "m3", isAdmin: true, isInternal: false, body: "Please reconnect Google in Settings.", createdAt: "2026-12-20T01:10:00.000Z" },
    ];

    const summary = enrichCustomerTicketSummary(
      { id: "t1", priority: "HIGH", status: "WAITING_FOR_CUSTOMER", messages },
      DEFAULT_SLA_POLICY,
    );
    assert.equal(summary.publicMessageCount, 2);
    assert.equal(summary.awaitingReply, true);
    assert.equal(summary.lastMessage?.body, "Please reconnect Google in Settings.");
    assert.equal(summary.lastMessage?.isAdmin, true);
    assert.equal(summary.responseTargetLabel, "1h");

    const thread = sanitizeCustomerThreadView(
      { id: "t1", priority: "HIGH", status: "WAITING_FOR_CUSTOMER", messages },
      DEFAULT_SLA_POLICY,
    );
    assert.equal(thread.messages.length, 2);
    assert.equal(thread.messages.some((m) => m.isInternal), false);
    assert.equal(thread.firstAdminReplyAt, "2026-12-20T01:10:00.000Z");
  });

  it("truncates long message previews and formats SLA target labels cleanly", () => {
    const longBody = "A".repeat(180);
    const summary = enrichCustomerTicketSummary(
      {
        id: "t2",
        priority: "URGENT",
        status: "OPEN",
        messages: [{ isAdmin: false, isInternal: false, body: longBody, createdAt: "2026-12-20T02:00:00.000Z" }],
      },
      DEFAULT_SLA_POLICY,
    );
    assert.equal(summary.responseTargetMinutes, 15);
    assert.equal(summary.responseTargetLabel, "15m");
    assert.equal(summary.awaitingReply, false);
    assert.equal(summary.slaStateLabel, "TARGET_SET");
    assert.ok(summary.lastMessage && summary.lastMessage.body.length <= 120);
    assert.ok(summary.lastMessage?.body.endsWith("…"));
    assert.equal(formatResponseTargetLabel(1440), "1d");
    assert.equal(formatResponseTargetLabel(90), "1h 30m");
  });

  it("filters customer tickets by status bucket and search keyword", () => {
    const list = [
      { ticketNumber: "DEP-AAA111", subject: "Razorpay invoice missing", category: "BILLING", status: "OPEN" },
      { ticketNumber: "DEP-BBB222", subject: "Meta token expired", category: "INTEGRATIONS", status: "WAITING_FOR_CUSTOMER" },
      { ticketNumber: "DEP-CCC333", subject: "Feature request: dark mode", category: "FEATURE", status: "CLOSED" },
    ];

    assert.equal(filterCustomerTickets(list, { status: "ALL" }).length, 3);
    assert.equal(filterCustomerTickets(list, { status: "ACTIVE" }).length, 2);
    assert.equal(filterCustomerTickets(list, { status: "AWAITING_REPLY" }).length, 1);
    assert.equal(filterCustomerTickets(list, { status: "CLOSED" }).length, 1);
    assert.deepEqual(
      filterCustomerTickets(list, { q: "razorpay" }).map((t) => t.ticketNumber),
      ["DEP-AAA111"],
    );
    assert.deepEqual(
      filterCustomerTickets(list, { status: "ACTIVE", q: "bbb222" }).map((t) => t.ticketNumber),
      ["DEP-BBB222"],
    );
  });

  it("validates customer status transitions and reopen detection", () => {
    assert.deepEqual(validateCustomerStatusTransition("CLOSED", "OPEN"), {
      valid: true,
      changed: true,
      reopened: true,
    });
    assert.deepEqual(validateCustomerStatusTransition("WAITING_FOR_CUSTOMER", "OPEN"), {
      valid: true,
      changed: true,
      reopened: true,
    });
    assert.deepEqual(validateCustomerStatusTransition("OPEN", "OPEN"), {
      valid: true,
      changed: false,
      reopened: false,
    });
    assert.equal(validateCustomerStatusTransition("OPEN", "IN_PROGRESS").valid, false);
  });
});
