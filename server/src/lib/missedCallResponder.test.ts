import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  evaluateMissedCallEvent,
  findAbandonedInquiries,
  formatResponderEventsCsv,
  normalizeResponderConfig,
} from "./missedCallResponder.js";

describe("Phase 115 — Abandoned Inquiry & Missed-Call Auto-Responder", () => {
  it("routes missed-call text-back to in-hours vs after-hours IST templates with interpolation", () => {
    const config = normalizeResponderConfig({
      businessHoursStartIst: 9,
      businessHoursEndIst: 21,
      missedCall: { enabled: true, language: "ENGLISH" },
    });

    // 14:00 IST (08:30 UTC) — in hours
    const inHours = evaluateMissedCallEvent({
      config,
      businessName: "Sharma Electronics",
      storeUrl: "depioro.in/s/sharma",
      callerPhone: "9876543210",
      callerName: "Aarav",
      now: new Date("2026-12-17T08:30:00.000Z"),
    });
    assert.equal(inHours.shouldRespond, true);
    assert.equal(inHours.isAfterHours, false);
    assert.equal(inHours.normalizedPhone, "+919876543210");
    assert.ok(inHours.renderedMessage.includes("Sharma Electronics"));
    assert.ok(inHours.renderedMessage.includes("depioro.in/s/sharma"));

    // 22:30 IST (17:00 UTC) — after hours
    const afterHours = evaluateMissedCallEvent({
      config,
      businessName: "Sharma Electronics",
      callerPhone: "9876543210",
      now: new Date("2026-12-17T17:00:00.000Z"),
    });
    assert.equal(afterHours.shouldRespond, true);
    assert.equal(afterHours.isAfterHours, true);
    assert.ok(afterHours.renderedMessage.toLowerCase().includes("closed"));
  });

  it("suppresses duplicate missed-call text-backs within the per-caller cooldown window", () => {
    const now = new Date("2026-12-17T08:30:00.000Z");
    const tenMinsAgo = new Date(now.getTime() - 10 * 60 * 1000).toISOString();
    const config = normalizeResponderConfig({
      missedCall: { enabled: true, cooldownMinutes: 30 },
      recentEvents: [
        {
          id: "ev_1",
          kind: "MISSED_CALL",
          contactName: "Aarav",
          contactPhone: "+919876543210",
          status: "SENT",
          message: "Sent earlier",
          createdAt: tenMinsAgo,
        },
      ],
    });

    const dup = evaluateMissedCallEvent({
      config,
      businessName: "Sharma Electronics",
      callerPhone: "9876543210",
      now,
    });
    assert.equal(dup.shouldRespond, false);
    assert.equal(dup.status, "SUPPRESSED_COOLDOWN");
  });

  it("identifies stale uncontacted open inquiries while skipping already-recovered and phoneless leads", () => {
    const now = new Date("2026-12-17T10:00:00.000Z");
    const threeHoursAgo = new Date(now.getTime() - 3 * 60 * 60 * 1000);
    const tenMinsAgo = new Date(now.getTime() - 10 * 60 * 1000);

    const config = normalizeResponderConfig({
      abandonedInquiry: { enabled: true, staleMinutes: 120, lookbackDays: 7 },
      recoveredLeadIds: ["l_already"],
    });

    const result = findAbandonedInquiries({
      config,
      businessName: "Sharma Electronics",
      now,
      leads: [
        { id: "l_due", name: "Rohan", phone: "9876543210", source: "WHATSAPP", status: "OPEN", lastContactedAt: null, createdAt: threeHoursAgo },
        { id: "l_fresh", name: "Too New", phone: "9811111111", source: "WEB_STORE", status: "OPEN", lastContactedAt: null, createdAt: tenMinsAgo },
        { id: "l_already", name: "Already Nudged", phone: "9822222222", source: "GBP", status: "OPEN", lastContactedAt: null, createdAt: threeHoursAgo },
        { id: "l_nophone", name: "No Phone", phone: null, source: "MANUAL", status: "OPEN", lastContactedAt: null, createdAt: threeHoursAgo },
        { id: "l_contacted", name: "Contacted", phone: "9833333333", source: "WHATSAPP", status: "OPEN", lastContactedAt: tenMinsAgo, createdAt: threeHoursAgo },
      ],
    });

    assert.equal(result.candidates.length, 1);
    assert.equal(result.candidates[0].leadId, "l_due");
    assert.equal(result.candidates[0].contactPhone, "+919876543210");
    assert.equal(result.skippedAlreadyRecovered, 1);
    assert.equal(result.skippedNoPhone, 1);
  });

  it("neutralizes OWASP formula injection in CSV export", () => {
    const csv = formatResponderEventsCsv([
      {
        id: "ev_1",
        kind: "MISSED_CALL",
        contactName: "=HYPERLINK(\"bad\")",
        contactPhone: "+919876543210",
        status: "SENT",
        message: "+CMD",
        createdAt: "2026-12-17T08:30:00.000Z",
      },
    ]);
    assert.ok(csv.includes("\"'=HYPERLINK("));
    assert.ok(csv.includes("\"'+CMD\""));
  });
});
