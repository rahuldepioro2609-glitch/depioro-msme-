import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import {
  buildMultiCurrencyCatalog,
  formatInternationalBillingCsv,
  formatMinorCurrency,
  parseStripeWebhookEvent,
  processStripeWebhookEventAtomic,
  verifyStripeWebhookSignature,
} from "./stripeBilling.js";

test("buildMultiCurrencyCatalog and formatMinorCurrency compute clean INR, USD, and EUR plan quotes", () => {
  const plans = [
    { id: "p1", code: "FREE" as const, name: "Free", tagline: "Start", monthlyPrice: 0, annualPrice: 0, monthlyCredits: 50, maxBusinesses: 1 },
    { id: "p2", code: "PROFESSIONAL" as const, name: "Professional", tagline: "Grow", monthlyPrice: 149900, annualPrice: 1499000, monthlyCredits: 500, maxBusinesses: 3 },
  ];

  const usd = buildMultiCurrencyCatalog(plans, "USD");
  assert.equal(usd.meta.gateway, "STRIPE");
  assert.equal(usd.monthly[1].amountMinor, 4900);
  assert.equal(usd.monthly[1].formattedAmount, "$49.00");
  assert.equal(usd.annual[1].amountMinor, 49000);

  const eur = buildMultiCurrencyCatalog(plans, "EUR");
  assert.equal(eur.monthly[1].amountMinor, 4500);
  assert.equal(eur.monthly[1].formattedAmount, "€45.00");

  assert.equal(formatMinorCurrency(149900, "INR"), "₹1,499");
});

test("verifyStripeWebhookSignature validates v1 HMAC, supports secret rotation, and rejects expired replays", () => {
  const raw = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
  const secret = "whsec_stripe_test_123";
  const nowSec = 1766000000;
  const sig = crypto.createHmac("sha256", secret).update(`${nowSec}.${raw}`).digest("hex");

  // Valid single signature
  assert.equal(verifyStripeWebhookSignature(raw, `t=${nowSec},v1=${sig}`, secret, 300, nowSec + 10).valid, true);

  // Rolling secret rotation (multiple v1 values)
  assert.equal(
    verifyStripeWebhookSignature(raw, `t=${nowSec},v1=${"a".repeat(64)},v1=${sig}`, secret, 300, nowSec + 20).valid,
    true,
  );

  // Tampered payload rejected
  assert.equal(verifyStripeWebhookSignature(`${raw} `, `t=${nowSec},v1=${sig}`, secret, 300, nowSec).valid, false);

  // Replay outside 300s tolerance rejected
  const expired = verifyStripeWebhookSignature(raw, `t=${nowSec - 400},v1=${sig}`, secret, 300, nowSec);
  assert.equal(expired.valid, false);
  assert.match(expired.reason ?? "", /tolerance/i);
});

test("processStripeWebhookEventAtomic settles USD checkout atomically, deduplicates replays, and handles failures", async () => {
  let subState: Record<string, unknown> | null = null;
  let credits = 50;
  const payments: Array<Record<string, unknown>> = [];
  const ledger: Array<Record<string, unknown>> = [];
  const notifications: Array<Record<string, unknown>> = [];
  const audits: Array<Record<string, unknown>> = [];

  const proPlan = {
    id: "plan_pro",
    code: "PROFESSIONAL" as const,
    name: "Professional",
    monthlyPrice: 149900,
    annualPrice: 1499000,
    monthlyCredits: 500,
  };

  const mockDb = {
    async $transaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
      const tx = {
        subscription: {
          findFirst: async ({ where }: { where: { razorpaySubId?: string } }) =>
            subState && subState.razorpaySubId === where.razorpaySubId ? { ...subState, plan: proPlan } : null,
          findUnique: async ({ where }: { where: { businessId?: string } }) =>
            subState && subState.businessId === where.businessId ? { ...subState, plan: proPlan } : null,
          upsert: async ({ create, update }: { create: Record<string, unknown>; update: Record<string, unknown> }) => {
            subState = subState ? { ...subState, ...update } : { id: "sub_intl_1", ...create };
            return { ...subState, plan: proPlan };
          },
          update: async ({ data }: { data: Record<string, unknown> }) => {
            subState = { ...(subState ?? {}), ...data };
            return { ...subState, plan: proPlan };
          },
        },
        plan: {
          findUnique: async () => proPlan,
        },
        payment: {
          findFirst: async ({ where }: { where: { status?: string; OR?: Array<Record<string, string>> } }) =>
            payments.find(
              (p) =>
                p.status === where.status &&
                (where.OR ?? []).some(
                  (cond) =>
                    (cond.razorpayPaymentId && p.razorpayPaymentId === cond.razorpayPaymentId) ||
                    (cond.razorpayOrderId && p.razorpayOrderId === cond.razorpayOrderId),
                ),
            ) ?? null,
          findUnique: async ({ where }: { where: { razorpayOrderId?: string } }) =>
            payments.find((p) => p.razorpayOrderId === where.razorpayOrderId) ?? null,
          create: async ({ data }: { data: Record<string, unknown> }) => {
            const row = { id: `pay_stripe_${payments.length + 1}`, ...data };
            payments.push(row);
            return row;
          },
          update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
            const idx = payments.findIndex((p) => p.id === where.id);
            payments[idx] = { ...payments[idx], ...data };
            return payments[idx];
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

  const checkoutParsed = parseStripeWebhookEvent({
    id: "evt_cs_1",
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_live_abc123",
        subscription: "sub_stripe_001",
        payment_intent: "pi_stripe_999",
        currency: "usd",
        amount_total: 4900,
        client_reference_id: "biz_intl_1",
        metadata: { businessId: "biz_intl_1", planCode: "PROFESSIONAL", billingCycle: "MONTHLY", currency: "USD" },
      },
    },
  });
  assert.ok(checkoutParsed);

  const first = await processStripeWebhookEventAtomic(mockDb as never, checkoutParsed);
  assert.equal(first.handled, true);
  assert.equal(first.alreadyProcessed, false);
  assert.equal(first.currency, "USD");
  assert.equal(first.creditsGranted, 500);
  assert.equal(first.balanceAfter, 550);
  assert.equal(payments.length, 1);

  // Replay with same payment_intent must not double-grant credits
  const replay = await processStripeWebhookEventAtomic(mockDb as never, checkoutParsed);
  assert.equal(replay.alreadyProcessed, true);
  assert.equal(replay.creditsGranted, 0);
  assert.equal(credits, 550);

  // Payment failure transitions subscription to PAST_DUE
  const failParsed = parseStripeWebhookEvent({
    id: "evt_fail_1",
    type: "invoice.payment_failed",
    data: { object: { id: "in_1", subscription: "sub_stripe_001", currency: "usd", amount_due: 4900 } },
  });
  assert.ok(failParsed);
  const failed = await processStripeWebhookEventAtomic(mockDb as never, failParsed);
  assert.equal(failed.nextStatus, "PAST_DUE");
});

test("formatInternationalBillingCsv neutralizes OWASP CSV formula injection payloads", () => {
  const csv = formatInternationalBillingCsv([
    {
      id: "pay_1",
      invoiceNumber: "=HYPERLINK(\"bad\")",
      provider: "STRIPE",
      currency: "EUR",
      amount: 4500,
      status: "PAID",
      notes: "+Professional EUR",
      paidAt: "2026-12-18T12:00:00.000Z",
      createdAt: "2026-12-18T12:00:00.000Z",
    },
  ]);

  assert.ok(csv.includes('"\'=HYPERLINK(""bad"")"'));
  assert.ok(csv.includes('"\'+Professional EUR"'));
  assert.ok(csv.includes('"45.00"'));
  assert.ok(csv.includes('"EUR"'));
});
