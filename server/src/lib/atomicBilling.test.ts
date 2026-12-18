import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  evaluateBillingIntegrity,
  formatBillingLedgerAuditCsv,
  formatPaymentPlanNote,
  parsePlanMetaFromNotes,
  settlePaymentAndGrantCreditsAtomic,
} from "./atomicBilling.js";

function createFakeTransactionalDb(opts?: { failOnLedgerCreate?: boolean }) {
  const state = {
    txCount: 0,
    businessCredits: 50,
    payment: {
      id: "pay_1",
      businessId: "biz_1",
      status: "CREATED",
      amount: 149900,
      currency: "INR",
      razorpayOrderId: "order_rzp_1",
      razorpayPaymentId: null as string | null,
      razorpaySignature: null as string | null,
      invoiceNumber: null as string | null,
      subscriptionId: null as string | null,
      paidAt: null as Date | null,
    },
    subscription: null as Record<string, unknown> | null,
    ledgers: [] as Array<Record<string, unknown>>,
    notifications: [] as Array<Record<string, unknown>>,
    auditLogs: [] as Array<Record<string, unknown>>,
  };

  const db = {
    async $transaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
      state.txCount += 1;
      const snapshot = structuredClone({
        businessCredits: state.businessCredits,
        payment: state.payment,
        subscription: state.subscription,
        ledgers: state.ledgers,
        notifications: state.notifications,
        auditLogs: state.auditLogs,
      });

      const tx = {
        payment: {
          findUnique: async ({ where }: { where: { id: string } }) =>
            where.id === state.payment.id ? { ...state.payment } : null,
          findUniqueOrThrow: async () => ({ ...state.payment }),
          updateMany: async ({
            where,
            data,
          }: {
            where: { id: string; businessId: string; status: { not: string } };
            data: Record<string, unknown>;
          }) => {
            if (
              where.id === state.payment.id &&
              where.businessId === state.payment.businessId &&
              state.payment.status !== where.status.not
            ) {
              Object.assign(state.payment, data);
              return { count: 1 };
            }
            return { count: 0 };
          },
          update: async ({ data }: { data: Record<string, unknown> }) => {
            Object.assign(state.payment, data);
            return { ...state.payment };
          },
        },
        plan: {
          findUnique: async ({ where }: { where: { code: string } }) =>
            where.code === "PROFESSIONAL"
              ? { id: "plan_pro", code: "PROFESSIONAL", name: "Professional", monthlyCredits: 500 }
              : null,
        },
        subscription: {
          findUnique: async () => state.subscription,
          upsert: async ({ create }: { create: Record<string, unknown> }) => {
            state.subscription = {
              id: "sub_1",
              ...create,
              plan: { id: "plan_pro", code: "PROFESSIONAL", name: "Professional", monthlyCredits: 500 },
            };
            return state.subscription;
          },
        },
        business: {
          update: async ({ data }: { data: { aiCredits: { increment: number } } }) => {
            state.businessCredits += data.aiCredits.increment;
            return { aiCredits: state.businessCredits };
          },
          findUniqueOrThrow: async () => ({ aiCredits: state.businessCredits }),
        },
        aiCreditLedger: {
          create: async ({ data }: { data: Record<string, unknown> }) => {
            if (opts?.failOnLedgerCreate) {
              throw new Error("Simulated ledger DB failure");
            }
            const entry = { id: `led_${state.ledgers.length + 1}`, ...data };
            state.ledgers.push(entry);
            return { id: entry.id };
          },
        },
        notification: {
          create: async ({ data }: { data: Record<string, unknown> }) => {
            state.notifications.push(data);
            return data;
          },
        },
        auditLog: {
          create: async ({ data }: { data: Record<string, unknown> }) => {
            state.auditLogs.push(data);
            return data;
          },
        },
      };

      try {
        return await fn(tx);
      } catch (err) {
        // Simulate real Postgres ROLLBACK on any error inside interactive $transaction
        state.businessCredits = snapshot.businessCredits;
        state.payment = snapshot.payment;
        state.subscription = snapshot.subscription;
        state.ledgers = snapshot.ledgers;
        state.notifications = snapshot.notifications;
        state.auditLogs = snapshot.auditLogs;
        throw err;
      }
    },
  };

  return { db, state };
}

describe("Phase 131: Atomic Payment-to-Credit $transaction Engine", () => {
  it("settles payment, activates subscription, grants credits, and prevents concurrent double-grants in one transaction", async () => {
    const { db, state } = createFakeTransactionalDb();

    const first = await settlePaymentAndGrantCreditsAtomic(db as never, {
      businessId: "biz_1",
      paymentId: "pay_1",
      actorId: "user_1",
      planCode: "PROFESSIONAL",
      billingCycle: "MONTHLY",
      razorpayOrderId: "order_rzp_1",
      razorpayPaymentId: "pay_rzp_1",
      razorpaySignature: "sig_1",
      source: "VERIFY_API",
    });

    assert.equal(first.alreadyVerified, false);
    assert.equal(first.creditsGranted, 500);
    assert.equal(first.balanceAfter, 550);
    assert.equal(state.payment.status, "PAID");
    assert.equal(state.ledgers.length, 1);
    assert.equal(state.notifications.length, 1);
    assert.equal(state.auditLogs.length, 1);

    // Concurrent retry or webhook arriving after verify must be a safe no-op
    const second = await settlePaymentAndGrantCreditsAtomic(db as never, {
      businessId: "biz_1",
      paymentId: "pay_1",
      planCode: "PROFESSIONAL",
      billingCycle: "MONTHLY",
      razorpayOrderId: "order_rzp_1",
      razorpayPaymentId: "pay_rzp_1",
      source: "RAZORPAY_WEBHOOK",
    });

    assert.equal(second.alreadyVerified, true);
    assert.equal(second.creditsGranted, 0);
    assert.equal(state.businessCredits, 550);
    assert.equal(state.ledgers.length, 1);
  });

  it("rolls back payment status, subscription, and business credits if ledger write fails inside $transaction", async () => {
    const { db, state } = createFakeTransactionalDb({ failOnLedgerCreate: true });

    await assert.rejects(
      () =>
        settlePaymentAndGrantCreditsAtomic(db as never, {
          businessId: "biz_1",
          paymentId: "pay_1",
          planCode: "PROFESSIONAL",
          billingCycle: "MONTHLY",
          razorpayOrderId: "order_rzp_1",
          razorpayPaymentId: "pay_rzp_1",
          source: "VERIFY_API",
        }),
      /Simulated ledger DB failure/,
    );

    // Full rollback verified: payment stays CREATED, subscription null, credits untouched
    assert.equal(state.payment.status, "CREATED");
    assert.equal(state.subscription, null);
    assert.equal(state.businessCredits, 50);
    assert.equal(state.ledgers.length, 0);
  });

  it("detects uncredited paid payments, duplicate grants, and balance drift in reconciliation audit", () => {
    const report = evaluateBillingIntegrity({
      businessCredits: 600,
      planCreditsByCode: { STARTER: 200, PROFESSIONAL: 500 },
      payments: [
        {
          id: "pay_ok",
          invoiceNumber: "DEP-INV-202612-AAA",
          razorpayOrderId: "ord_ok",
          razorpayPaymentId: "rzp_ok",
          amount: 149900,
          status: "PAID",
          notes: formatPaymentPlanNote("Professional", "PROFESSIONAL", "MONTHLY"),
          paidAt: "2026-12-10T10:00:00.000Z",
          createdAt: "2026-12-10T10:00:00.000Z",
        },
        {
          id: "pay_orphan",
          invoiceNumber: "DEP-INV-202612-BBB",
          razorpayOrderId: "ord_orphan",
          razorpayPaymentId: "rzp_orphan",
          amount: 49900,
          status: "PAID",
          notes: formatPaymentPlanNote("Starter", "STARTER", "MONTHLY"),
          paidAt: "2026-12-11T10:00:00.000Z",
          createdAt: "2026-12-11T10:00:00.000Z",
        },
      ],
      ledger: [
        {
          id: "led_1",
          delta: 500,
          balanceAfter: 550,
          reason: "PLAN_GRANT",
          meta: { paymentId: "pay_ok", invoiceNumber: "DEP-INV-202612-AAA" },
          createdAt: "2026-12-10T10:00:00.000Z",
        },
      ],
    });

    assert.equal(report.status, "DRIFT_DETECTED");
    assert.equal(report.matchedCount, 1);
    assert.equal(report.uncreditedCount, 1);
    assert.equal(report.balanceDrift, 50);
    assert.equal(report.integrityScore, 55);
  });

  it("parses plan metadata from payment notes and escapes CSV formula injection cells", () => {
    const formatted = formatPaymentPlanNote("Business", "BUSINESS", "ANNUAL");
    assert.deepEqual(parsePlanMetaFromNotes(formatted), { planCode: "BUSINESS", billingCycle: "ANNUAL" });
    assert.deepEqual(parsePlanMetaFromNotes("Starter (MONTHLY)"), { planCode: "STARTER", billingCycle: "MONTHLY" });

    const csv = formatBillingLedgerAuditCsv({
      integrityScore: 100,
      status: "ATOMIC_SYNCED",
      businessCredits: 550,
      latestLedgerBalance: 550,
      balanceDrift: 0,
      paidPaymentsCount: 1,
      matchedCount: 1,
      uncreditedCount: 0,
      duplicateGrantCount: 0,
      totalExpectedCredits: 500,
      totalGrantedCredits: 500,
      rows: [
        {
          paymentId: "pay_1",
          invoiceNumber: "=CMD|' /C calc'!A0",
          razorpayOrderId: "+ord_1",
          amountPaise: 149900,
          paidAt: "2026-12-18T00:00:00.000Z",
          planCode: "PROFESSIONAL",
          expectedCredits: 500,
          grantedCredits: 500,
          ledgerEntryIds: ["led_1"],
          status: "MATCHED",
        },
      ],
    });

    assert.ok(csv.includes("\"'=CMD|' /C calc'!A0\""));
    assert.ok(csv.includes("\"'+ord_1\""));
  });
});
