import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BUILT_IN_SEGMENTS,
  evaluateSegment,
  formatSegmentMembersCsv,
  unifyAudienceContacts,
} from "./crmSegmentation.js";

describe("crmSegmentation (Phase 106)", () => {
  const now = new Date("2026-12-17T10:00:00Z");

  it("unifies and deduplicates CRM leads and linked customers", () => {
    const contacts = unifyAudienceContacts(
      [
        {
          id: "l1",
          customerId: "c1",
          name: "Aarav Sharma",
          phone: "+919876543210",
          email: "aarav@example.com",
          company: "Sharma Traders",
          source: "WHATSAPP",
          status: "OPEN",
          temperature: "HOT",
          score: 88,
          estimatedValuePaise: 3_000_000,
          tags: ["vip"],
          lastContactedAt: "2026-12-16T10:00:00Z",
          updatedAt: "2026-12-16T10:00:00Z",
        },
        {
          id: "l2",
          customerId: null,
          name: "Neha Verma",
          phone: "+919811112222",
          email: null,
          company: null,
          source: "GBP",
          status: "OPEN",
          temperature: "WARM",
          score: 52,
          estimatedValuePaise: 800_000,
          tags: ["festive"],
          lastContactedAt: "2026-12-08T10:00:00Z",
          updatedAt: "2026-12-08T10:00:00Z",
        },
      ],
      [
        {
          id: "c1",
          name: "Aarav Sharma",
          phone: "+919876543210",
          balance: 150_000,
          tags: ["repeat"],
          updatedAt: "2026-12-15T10:00:00Z",
        },
        {
          id: "c2",
          name: "Rohan Patel",
          phone: "+919822223333",
          balance: 400_000,
          tags: ["wholesale"],
          updatedAt: "2026-12-10T10:00:00Z",
        },
      ],
      now,
    );

    assert.equal(contacts.length, 3);
    const aarav = contacts.find((c) => c.customerId === "c1");
    assert.ok(aarav);
    assert.equal(aarav.recordType, "BOTH");
    assert.equal(aarav.dueBalancePaise, 150_000);
    assert.ok(aarav.tags.includes("vip") && aarav.tags.includes("repeat"));
  });

  it("evaluates ALL and ANY rules accurately across built-in segments", () => {
    const contacts = unifyAudienceContacts(
      [
        {
          id: "l1",
          customerId: null,
          name: "Hot Buyer",
          phone: "+919876543210",
          email: null,
          company: null,
          source: "WHATSAPP",
          status: "OPEN",
          temperature: "HOT",
          score: 85,
          estimatedValuePaise: 4_000_000,
          tags: [],
          lastContactedAt: "2026-12-17T08:00:00Z",
          updatedAt: "2026-12-17T08:00:00Z",
        },
        {
          id: "l2",
          customerId: null,
          name: "Stale Prospect",
          phone: null,
          email: "stale@example.com",
          company: null,
          source: "WEB_STORE",
          status: "OPEN",
          temperature: "COLD",
          score: 30,
          estimatedValuePaise: 500_000,
          tags: [],
          lastContactedAt: "2026-12-01T08:00:00Z",
          updatedAt: "2026-12-01T08:00:00Z",
        },
      ],
      [
        {
          id: "c1",
          name: "Due Buyer",
          phone: "+919833334444",
          balance: 250_000,
          tags: ["vip"],
          updatedAt: "2026-12-10T08:00:00Z",
        },
      ],
      now,
    );

    const hotSeg = BUILT_IN_SEGMENTS.find((s) => s.id === "builtin-hot-open")!;
    const staleSeg = BUILT_IN_SEGMENTS.find((s) => s.id === "builtin-stale-followup")!;
    const dueSeg = BUILT_IN_SEGMENTS.find((s) => s.id === "builtin-khata-due")!;
    const wonOrVip = BUILT_IN_SEGMENTS.find((s) => s.id === "builtin-won-repeat")!;

    assert.equal(evaluateSegment(hotSeg, contacts).memberCount, 1);
    assert.equal(evaluateSegment(staleSeg, contacts).memberCount, 1);
    assert.equal(evaluateSegment(dueSeg, contacts).memberCount, 1);
    assert.equal(evaluateSegment(wonOrVip, contacts).memberCount, 1);
  });

  it("neutralizes OWASP CSV formula injection on export", () => {
    const csv = formatSegmentMembersCsv("Test", [
      {
        key: "lead:1",
        recordType: "LEAD",
        leadId: "1",
        customerId: null,
        name: "=HYPERLINK(\"http://evil\")",
        phone: "+919876543210",
        email: null,
        company: null,
        source: "WHATSAPP",
        status: "OPEN",
        temperature: "HOT",
        score: 90,
        estimatedValuePaise: 100_000,
        dueBalancePaise: 0,
        tags: ["vip"],
        daysInactive: 0,
      },
    ]);
    assert.ok(csv.includes('"\'=HYPERLINK(""http://evil"")"'));
  });
});
