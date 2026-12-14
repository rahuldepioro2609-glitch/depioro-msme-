import assert from "node:assert/strict";
import test from "node:test";
import {
  applyConsentCommand,
  computeComplianceScore,
  DEFAULT_COMPLIANCE_POLICY,
  detectConsentCommand,
  evaluateBroadcastAudience,
  formatOptOutRegistryCsv,
  isInIstQuietHours,
  type WhatsAppComplianceStore,
} from "./whatsappBroadcastCompliance.js";

test("isInIstQuietHours enforces overnight IST quiet window (21:00 to 09:00 IST)", () => {
  // 2026-12-15T17:00:00Z = 22:30 IST (inside 21:00-09:00 quiet window)
  const lateNight = isInIstQuietHours(DEFAULT_COMPLIANCE_POLICY, new Date("2026-12-15T17:00:00.000Z"));
  assert.equal(lateNight.inQuietHours, true);
  assert.equal(lateNight.currentIstHour, 22);
  assert.ok(lateNight.nextAllowedIso);
  // Next 09:00 IST on Dec 16 is 03:30 UTC on Dec 16
  assert.equal(lateNight.nextAllowedIso, "2026-12-16T03:30:00.000Z");

  // 2026-12-15T08:30:00Z = 14:00 IST (outside quiet window)
  const afternoon = isInIstQuietHours(DEFAULT_COMPLIANCE_POLICY, new Date("2026-12-15T08:30:00.000Z"));
  assert.equal(afternoon.inQuietHours, false);
  assert.equal(afternoon.currentIstHour, 14);
  assert.equal(afternoon.nextAllowedIso, null);
});

test("detectConsentCommand & applyConsentCommand handle English/Hinglish STOP and START", () => {
  assert.equal(detectConsentCommand("STOP"), "STOP");
  assert.equal(detectConsentCommand("band karo please"), "STOP");
  assert.equal(detectConsentCommand("START"), "START");
  assert.equal(detectConsentCommand("chalu karo updates"), "START");
  assert.equal(detectConsentCommand("What is the price?"), null);

  const initial: WhatsAppComplianceStore = { policy: DEFAULT_COMPLIANCE_POLICY, optOuts: [] };
  const stopped = applyConsentCommand(initial, "+919826011122", "STOP", "WEBHOOK");
  assert.equal(stopped.changed, true);
  assert.equal(stopped.store.optOuts.length, 1);
  assert.equal(stopped.store.optOuts[0].reason, "CUSTOMER_STOP");

  const resumed = applyConsentCommand(stopped.store, "+919826011122", "START", "WEBHOOK");
  assert.equal(resumed.changed, true);
  assert.equal(resumed.store.optOuts.length, 0);
});

test("evaluateBroadcastAudience segments customers and excludes opt-outs & weekly frequency caps", () => {
  const now = new Date("2026-12-15T08:30:00.000Z"); // 14:00 IST
  const store: WhatsAppComplianceStore = {
    policy: { ...DEFAULT_COMPLIANCE_POLICY, maxMessagesPerCustomerPerWeek: 2, batchSize: 2, batchDelaySeconds: 15 },
    optOuts: [{ phone: "+919826000002", reason: "CUSTOMER_STOP", source: "WEBHOOK", optedOutAt: now.toISOString() }],
  };
  const customers = [
    { id: "c1", name: "Asha", phone: "+919826000001", tags: ["VIP"], balance: 50000, totalSpent: 350000, lastOrderAt: now, createdAt: now },
    { id: "c2", name: "Bhanu", phone: "+919826000002", tags: ["VIP"], balance: 10000, totalSpent: 400000, lastOrderAt: now, createdAt: now },
    { id: "c3", name: "Chetan", phone: "+919826000003", tags: ["VIP"], balance: 0, totalSpent: 500000, lastOrderAt: now, createdAt: now },
    { id: "c4", name: "Deepak", phone: "+919826000004", tags: ["REGULAR"], balance: 0, totalSpent: 50000, lastOrderAt: "2026-08-01T00:00:00.000Z", createdAt: "2026-07-01T00:00:00.000Z" },
  ];

  const highVal = evaluateBroadcastAudience({
    customers,
    recentMessageCountsByPhone: { "+919826000003": 2 }, // capped
    store,
    filter: { base: "HIGH_VALUE", minSpendPaise: 200000 },
    now,
  });

  assert.equal(highVal.counts.matchedSegment, 3);
  assert.equal(highVal.counts.suppressedOptOut, 1);
  assert.equal(highVal.counts.suppressedFreqCap, 1);
  assert.equal(highVal.counts.eligible, 1);
  assert.equal(highVal.sampleRecipients[0].name, "Asha");
  assert.equal(highVal.complianceScore, computeComplianceScore(store.policy));

  const inactive = evaluateBroadcastAudience({
    customers,
    recentMessageCountsByPhone: {},
    store,
    filter: { base: "INACTIVE_60D" },
    now,
  });
  assert.equal(inactive.counts.eligible, 1);
  assert.equal(inactive.sampleRecipients[0].name, "Deepak");
});

test("formatOptOutRegistryCsv neutralizes spreadsheet formulas", () => {
  const csv = formatOptOutRegistryCsv([
    {
      phone: "=+919826011122",
      reason: "CUSTOMER_STOP",
      source: "WEBHOOK",
      optedOutAt: "2026-12-15T10:00:00.000Z",
    },
  ]);
  assert.ok(csv.includes("Phone,Reason,Source,Opted Out At"));
  assert.ok(csv.includes("'=+919826011122"));
});
