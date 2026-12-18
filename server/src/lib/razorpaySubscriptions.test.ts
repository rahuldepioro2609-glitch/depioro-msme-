import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import {
  formatSubscriptionWebhookLogCsv,
  isRazorpaySubscriptionEvent,
  parseRazorpaySubscriptionWebhook,
  processRazorpaySubscriptionLifecycleEvent,
  resolveSubscriptionTransition,
  summarizeSubscriptionWebhookHealth,
  verifyRazorpayWebhookSignature,
} from "./razorpaySubscriptions.js";

test("verifyRazorpayWebhookSignature and parseRazorpaySubscriptionWebhook validate HMAC and extract entities", () => {
  const payload = {
    event: "subscription.charged",
    payload: {
      subscription: {
        entity: {
          id: "sub_Test123456",
          status: "active",
          current_start: 1735689600,
          current_end: 1738368000,
          paid_count: 2,
          remaining_count: 10,
          notes: { businessId: "biz_1", planCode: "PROFESSIONAL", billingCycle: "MONTHLY" },
        },
      },
      payment: {
        entity: {
          id: "pay_Ren987654",
          order_id: "order_Ren111",
          amount: 149900,
          currency: "INR",
        },
      },
    },
  };

  const raw = JSON.stringify(payload);
  const secret = "whsec_razorpay_test_secret";
  const sig = crypto.createHmac("sha256", secret).update(raw).digest("hex");

  assert.equal(verifyRazorpayWebhookSignature(raw, sig, secret), true);
  assert.equal(verifyRazorpayWebhookSignature(raw, "0".repeat(64), secret), false);
  assert.equal(isRazorpaySubscriptionEvent("subscription.charged"), true);
  assert.equal(isRazorpaySubscriptionEvent("payment.captured"), false);

  const parsed = parseRazorpaySubscriptionWebhook(payload);
  assert.ok(parsed);
  assert.equal(parsed.eventType, "subscription.charged");
  assert.equal(parsed.razorpaySubId, "sub_Test123456");
  assert.equal(parsed.razorpayPaymentId, "pay_Ren987654");
  assert.equal(parsed.businessId, "biz_1");
  assert.equal(parsed.planCode, "PROFESSIONAL");
  assert.equal(parsed.billingCycle, "MONTHLY");
  assert.equal(parsed.amountPaise, 149900);
  assert.equal(parsed.periodStart?.toISOString(), "2025-01-01T00:00:00.000Z");
  assert.equal(parsed.periodEnd?.toISOString(), "2025-02-01T00:00:00.000Z");
});

test("resolveSubscriptionTransition enforces canonical lifecycle state machine across all events", () => {
  const charged = resolveSubscriptionTransition("subscription.charged");
  assert.equal(charged.nextStatus, "ACTIVE");
  assert.equal(charged.grantsCredits, true);
  assert.equal(charged.cancelAtPeriodEnd, false);

  const halted = resolveSubscriptionTransition("subscription.halted");
  assert.equal(halted.nextStatus, "PAST_DUE");
  assert.equal(halted.grantsCredits, false);
  assert.equal(halted.notificationType, "ERROR");

  const resumed = resolveSubscriptionTransition("subscription.resumed");
  assert.equal(resumed.nextStatus, "ACTIVE");
  assert.equal(resumed.cancelAtPeriodEnd, false);

  const cancelled = resolveSubscriptionTransition("subscription.cancelled");
  assert.equal(cancelled.nextStatus, "CANCELLED");
  assert.equal(cancelled.cancelAtPeriodEnd, true);
});

test("processRazorpaySubscriptionLifecycleEvent settles recurring charge atomically and deduplicates replays", async () => {
  let subState = {
    id: "sub_db_1",
    businessId: "biz_1",
    planId: "plan_pro",
    billingCycle: "MONTHLY" as const,
    status: "PAST_DUE" as const,
    razorpaySubId: "sub_Rzp001",
    currentPeriodStart: new Date("2025-01-01T00:00:00.000Z"),
    currentPeriodEnd: new Date("2025-02-01T00:00:00.000Z"),
    cancelAtPeriodEnd: false,
    plan: { id: "plan_pro", code: "PROFESSIONAL" as const, name: "Professional", monthlyPrice: 149900, annualPrice: 1499000, monthlyCredits: 500 },
  };
  let credits = 40;
  const payments: Array<Record<string, unknown>> = [];
  const ledger: Array<Record<string, unknown>> = [];
  const notifications: Array<Record<string, unknown>> = [];
  const audits: Array<Record<string, unknown>> = [];

  const mockDb = {
    async $transaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
      const tx = {
        subscription: {
          findFirst: async ({ where }: { where: { razorpaySubId?: string } }) =>
            where.razorpaySubId === subState.razorpaySubId ? { ...subState } : null,
          findUnique: async ({ where }: { where: { businessId?: string } }) =>
            where.businessId === subState.businessId ? { ...subState } : null,
          update: async ({ data }: { data: Record<string, unknown> }) => {
            subState = { ...subState, ...(data as Partial<typeof subState>) };
            return { ...subState };
          },
        },
        plan: {
          findUnique: async () => subState.plan,
        },
        payment: {
          findFirst: async ({ where }: { where: { razorpayPaymentId?: string; status?: string } }) =>
            payments.find((p) => p.razorpayPaymentId === where.razorpayPaymentId && p.status === where.status) ?? null,
          create: async ({ data }: { data: Record<string, unknown> }) => {
            const row = { id: `pay_db_${payments.length + 1}`, ...data };
            payments.push(row);
            return row;
          },
        },
        business: {
          findUniqueOrThrow: async () => ({ aiCredits: credits }),
          update: async ({ data }: { data: { aiCredits: { increment: number } } }) => {
            credits += data.aiCredits.increment;
            return { aiCredits: credits };
          },
        },
        aiCreditLedger: {
          create: async ({ data }: { data: Record<string, unknown> }) => {
            const row = { id: `led_${ledger.length + 1}`, ...data };
            ledger.push(row);
            return row;
          },
        },
        notification: {
          create: async ({ data }: { data: Record<string, unknown> }) => {
            notifications.push(data);
            return data;
          },
        },
        auditLog: {
          create: async ({ data }: { data: Record<string, unknown> }) => {
            audits.push(data);
            return data;
          },
        },
      };
      return fn(tx);
    },
  };

  const parsed = parseRazorpaySubscriptionWebhook({
    event: "subscription.charged",
    payload: {
      subscription: { entity: { id: "sub_Rzp001", current_start: 1738368000, current_end: 1740787200 } },
      payment: { entity: { id: "pay_RzpUnique01", amount: 149900, currency: "INR" } },
    },
  });
  assert.ok(parsed);

  const first = await processRazorpaySubscriptionLifecycleEvent(mockDb as never, parsed);
  assert.equal(first.handled, true);
  assert.equal(first.alreadyProcessed, false);
  assert.equal(first.previousStatus, "PAST_DUE");
  assert.equal(first.nextStatus, "ACTIVE");
  assert.equal(first.creditsGranted, 500);
  assert.equal(first.balanceAfter, 540);
  assert.equal(payments.length, 1);
  assert.equal(ledger.length, 1);
  assert.equal(notifications.length, 1);
  assert.equal(audits.length, 1);

  // Replay with the exact same razorpayPaymentId must be a no-op
  const replay = await processRazorpaySubscriptionLifecycleEvent(mockDb as never, parsed);
  assert.equal(replay.handled, true);
  assert.equal(replay.alreadyProcessed, true);
  assert.equal(replay.creditsGranted, 0);
  assert.equal(credits, 540);
  assert.equal(payments.length, 1);
  assert.equal(ledger.length, 1);
});

test("summarizeSubscriptionWebhookHealth and formatSubscriptionWebhookLogCsv compute health and neutralize CSV formulas", () => {
  const rows = [
    {
      id: "w1",
      eventId: "=cmd|' /C calc'!A0",
      eventType: "subscription.charged",
      provider: "RAZORPAY",
      razorpaySubId: "+sub_123",
      razorpayPaymentId: "pay_123",
      amountPaise: 149900,
      processedAt: "2026-12-18T10:00:00.000Z",
    },
    {
      id: "w2",
      eventId: "evt_halted_1",
      eventType: "subscription.halted",
      provider: "RAZORPAY",
      razorpaySubId: "sub_123",
      razorpayPaymentId: null,
      amountPaise: 0,
      processedAt: "2026-12-18T11:00:00.000Z",
    },
  ];

  const summary = summarizeSubscriptionWebhookHealth(rows, "PAST_DUE");
  assert.equal(summary.healthStatus, "ATTENTION");
  assert.equal(summary.totalEvents, 2);
  assert.equal(summary.chargedCount, 1);
  assert.equal(summary.alertCount, 1);
  assert.equal(summary.lastEventType, "subscription.halted");

  const csv = formatSubscriptionWebhookLogCsv(rows);
  assert.ok(csv.includes('"\'=cmd|\' /C calc\'!A0"'));
  assert.ok(csv.includes('"\'+sub_123"'));
  assert.ok(csv.includes('"1499.00"'));
});
