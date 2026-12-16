import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildContact360Profile, formatContact360TimelineCsv } from "./contact360.js";

describe("Phase 103 — Unified Contact 360 Profile Engine", () => {
  it("unifies customer, deals, invoices, orders, khata, and messages into a CHAMPION profile", () => {
    const now = new Date("2026-12-17T00:00:00.000Z");
    const profile = buildContact360Profile({
      now,
      customer: {
        id: "cust_1",
        name: "Ramesh Kirana",
        phone: "+919876543210",
        address: "MG Road, Indore",
        gstin: "23ABCDE1234F1Z5",
        balance: 250_000,
        tags: ["vip", "indore"],
        createdAt: "2026-01-10T10:00:00.000Z",
      },
      leads: [
        {
          id: "lead_1",
          name: "Ramesh Kirana Bulk",
          phone: "+919876543210",
          email: "ramesh@kirana.in",
          company: "Ramesh Enterprises",
          source: "WHATSAPP",
          status: "WON",
          temperature: "HOT",
          estimatedValuePaise: 3_000_000,
          score: 92,
          tags: ["wholesale"],
          stageName: "Won",
          stageColor: "#10B981",
          createdAt: "2026-11-01T10:00:00.000Z",
          updatedAt: "2026-12-15T10:00:00.000Z",
        },
      ],
      invoices: [
        { id: "inv_1", number: "INV-101", total: 2_500_000, paidAmount: 2_250_000, status: "PARTIAL", date: "2026-12-12T10:00:00.000Z" },
        { id: "inv_2", number: "INV-102", total: 1_500_000, paidAmount: 1_500_000, status: "PAID", date: "2026-12-14T10:00:00.000Z" },
      ],
      orders: [
        { id: "ord_1", orderNumber: "ORD-55", total: 400_000, status: "DELIVERED", createdAt: "2026-12-16T08:00:00.000Z" },
      ],
      ledgerEntries: [
        { id: "led_1", type: "GAVE", amount: 250_000, note: "Credit balance", date: "2026-12-12T12:00:00.000Z" },
      ],
      messages: [
        { id: "m_1", channel: "WHATSAPP", kind: "INVOICE", body: "Invoice INV-102 sent", status: "SENT", createdAt: "2026-12-16T09:00:00.000Z" },
      ],
      leadActivities: [
        { id: "act_1", leadId: "lead_1", type: "CALL", title: "Confirmed bulk order", body: "Dispatch tomorrow", createdAt: "2026-12-16T11:00:00.000Z" },
      ],
    });

    assert.equal(profile.isLinkedCustomer, true);
    assert.equal(profile.tier, "CHAMPION");
    assert.ok(profile.healthScore >= 85);
    assert.deepEqual(profile.tags, ["vip", "indore", "wholesale"]);
    assert.equal(profile.metrics.lifetimeBilledPaise, 4_000_000);
    assert.equal(profile.metrics.wonDealsPaise, 3_000_000);
    assert.equal(profile.timeline[0].id, "crm_act_1"); // newest event first
    assert.equal(profile.timeline.length, 6);
  });

  it("classifies unlinked leads with zero transactions as PROSPECT", () => {
    const profile = buildContact360Profile({
      now: new Date("2026-12-17T00:00:00.000Z"),
      customer: null,
      leads: [
        {
          id: "lead_2",
          name: "New Walk-in",
          source: "WALK_IN",
          status: "OPEN",
          temperature: "WARM",
          estimatedValuePaise: 500_000,
          score: 55,
          tags: ["festival-offer"],
          stageName: "New Inquiry",
          stageColor: "#6366F1",
          createdAt: "2026-12-16T10:00:00.000Z",
          updatedAt: "2026-12-16T10:00:00.000Z",
        },
      ],
      invoices: [],
      orders: [],
      ledgerEntries: [],
      messages: [],
      leadActivities: [],
    });

    assert.equal(profile.isLinkedCustomer, false);
    assert.equal(profile.tier, "PROSPECT");
    assert.equal(profile.metrics.openPipelinePaise, 500_000);
  });

  it("flags stale contacts with high unpaid Khata balance as AT_RISK", () => {
    const profile = buildContact360Profile({
      now: new Date("2026-12-17T00:00:00.000Z"),
      customer: {
        id: "cust_risk",
        name: "Stale Buyer",
        balance: 1_500_000,
        tags: [],
        createdAt: "2025-01-01T00:00:00.000Z",
      },
      leads: [],
      invoices: [
        { id: "inv_old", number: "INV-01", total: 1_500_000, paidAmount: 0, status: "UNPAID", date: "2026-01-01T00:00:00.000Z" },
      ],
      orders: [],
      ledgerEntries: [],
      messages: [],
      leadActivities: [],
    });

    assert.equal(profile.tier, "AT_RISK");
    assert.ok(profile.healthScore < 40);
  });

  it("exports timeline CSV with OWASP formula-injection protection", () => {
    const csv = formatContact360TimelineCsv("=cmd|' /C calc'!A0", [
      {
        id: "e1",
        category: "CRM",
        type: "NOTE",
        title: "+SUM(A1:A2)",
        subtitle: "@evil",
        amountPaise: 150_000,
        status: "DONE",
        timestamp: "2026-12-16T10:00:00.000Z",
      },
    ]);

    assert.ok(csv.includes(`"'=cmd|' /C calc'!A0"`));
    assert.ok(csv.includes(`"'+SUM(A1:A2)"`));
    assert.ok(csv.includes(`"'@evil"`));
    assert.ok(csv.includes(`"1500.00"`));
  });
});
