import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  evaluateTriggerDispatch,
  formatInrFromPaise,
  formatTransactionalLogsCsv,
  normalizeTransactionalStore,
  renderTransactionalMessage,
  summarizeTransactionalStore,
  TRANSACTIONAL_TRIGGER_KEYS,
} from "./whatsappTransactional.js";

describe("Phase 95 — WhatsApp Transactional Automation Triggers", () => {
  it("normalizes all 6 Indian MSME triggers with safe defaults and clamps invalid thresholds", () => {
    const store = normalizeTransactionalStore({
      triggers: {
        KHATA_DUE_REMINDER: {
          enabled: true,
          cooldownHours: 9999,
          minAmountPaise: -500,
          sentCount: 14,
        },
        LOW_STOCK_OWNER_ALERT: {
          enabled: true,
          respectOptOut: true, // owner alerts must ignore customer opt-out
          ownerPhone: "9876543210",
        },
      },
    });

    assert.equal(Object.keys(store.triggers).length, TRANSACTIONAL_TRIGGER_KEYS.length);
    assert.equal(store.triggers.KHATA_DUE_REMINDER.enabled, true);
    assert.equal(store.triggers.KHATA_DUE_REMINDER.cooldownHours, 720);
    assert.equal(store.triggers.KHATA_DUE_REMINDER.minAmountPaise, 0);
    assert.equal(store.triggers.KHATA_DUE_REMINDER.sentCount, 14);
    assert.equal(store.triggers.LOW_STOCK_OWNER_ALERT.respectOptOut, false);
    assert.equal(store.triggers.LOW_STOCK_OWNER_ALERT.ownerPhone, "9876543210");
  });

  it("renders dynamic tokens and formats Indian Rupee paise cleanly", () => {
    assert.equal(formatInrFromPaise(125_000), "₹1,250");
    assert.equal(formatInrFromPaise(125_050), "₹1,250.50");

    const msg = renderTransactionalMessage(
      "Namaste {name} ji! Your order #{order_no} of {amount} at {business} is {status}. Link: {link}",
      {
        name: "Ramesh",
        order_no: "ORD-402",
        amountPaise: 85_000,
        business: "Sharma Kirana",
        status: "READY",
        link: "/s/sharma-kirana",
      },
    );
    assert.equal(
      msg,
      "Namaste Ramesh ji! Your order #ORD-402 of ₹850 at Sharma Kirana is READY. Link: /s/sharma-kirana",
    );
  });

  it("enforces enabled state, opt-out suppression, IST quiet hours, min amount, and cooldown windows", () => {
    const store = normalizeTransactionalStore({
      triggers: {
        KHATA_DUE_REMINDER: {
          enabled: true,
          respectQuietHours: true,
          respectOptOut: true,
          cooldownHours: 72,
          minAmountPaise: 50_000,
        },
        LOW_STOCK_OWNER_ALERT: {
          enabled: true,
          cooldownHours: 24,
        },
      },
    });

    const khata = store.triggers.KHATA_DUE_REMINDER;
    const now = new Date("2026-06-01T10:00:00.000Z");

    assert.equal(
      evaluateTriggerDispatch({ trigger: khata, isOptedOut: true, inQuietHours: false, amountPaise: 80_000, now }).reason,
      "OPTED_OUT",
    );
    assert.equal(
      evaluateTriggerDispatch({ trigger: khata, isOptedOut: false, inQuietHours: true, amountPaise: 80_000, now }).reason,
      "QUIET_HOURS_IST",
    );
    assert.equal(
      evaluateTriggerDispatch({ trigger: khata, isOptedOut: false, inQuietHours: false, amountPaise: 20_000, now }).reason,
      "BELOW_MIN_AMOUNT",
    );
    assert.equal(
      evaluateTriggerDispatch({
        trigger: khata,
        isOptedOut: false,
        inQuietHours: false,
        amountPaise: 80_000,
        lastSentAt: new Date("2026-05-31T10:00:00.000Z"), // 24h ago < 72h
        now,
      }).reason,
      "COOLDOWN_ACTIVE",
    );
    assert.equal(
      evaluateTriggerDispatch({
        trigger: khata,
        isOptedOut: false,
        inQuietHours: false,
        amountPaise: 80_000,
        lastSentAt: new Date("2026-05-28T00:00:00.000Z"), // > 72h ago
        now,
      }).allowed,
      true,
    );

    // Owner alerts bypass customer opt-out
    assert.equal(
      evaluateTriggerDispatch({
        trigger: store.triggers.LOW_STOCK_OWNER_ALERT,
        isOptedOut: true,
        inQuietHours: true,
        now,
      }).allowed,
      true,
    );
  });

  it("computes KPI summary and neutralizes OWASP CSV formula injection", () => {
    const store = normalizeTransactionalStore({
      triggers: {
        ORDER_CONFIRMED: { enabled: true, sentCount: 10 },
        LOW_STOCK_OWNER_ALERT: { enabled: true, sentCount: 3 },
      },
    });
    const summary = summarizeTransactionalStore(store);
    assert.equal(summary.totalTriggers, 6);
    assert.equal(summary.enabledCount, 5); // 4 defaults + LOW_STOCK_OWNER_ALERT
    assert.equal(summary.totalSentCount, 13);
    assert.equal(summary.ownerTriggersEnabled, 1);

    const csv = formatTransactionalLogsCsv([
      {
        createdAt: "2026-06-01T10:00:00.000Z",
        kind: "TRANSACTIONAL_ORDER_CONFIRMED",
        to: "+919876543210",
        status: "SENT",
        provider: "mock",
        body: "=SUM(A1:A5) order confirmed",
        error: null,
      },
    ]);
    assert.ok(csv.includes("\"'=SUM(A1:A5) order confirmed\""));
  });
});
