import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  evaluateRefundEligibility,
  formatRefundReconciliationCsv,
  getBillingPosture,
  processRefundAtomic,
} from "./billingPosture.js";

describe("Phase 140 — Billing Reconciliation, Refund Workflow & Idempotency", () => {
  it("evaluates refund eligibility, window bounds, partial math, and safe credit clawback", () => {
    const now = new Date("2026-12-18T12:00:00Z");

    const okFull = evaluateRefundEligibility({
      paymentId: "pay_1",
      status: "PAID",
      amountMinor: 99900,
      currency: "INR",
      paidAt: "2026-12-10T12:00:00Z",
      createdAt: "2026-12-10T12:00:00Z",
      grantedCredits: 500,
      currentBusinessCredits: 320,
      now,
    });
    assert.equal(okFull.eligible, true);
    assert.equal(okFull.isPartial, false);
    assert.equal(okFull.refundAmountMinor, 99900);
    // Clamped to currentBusinessCredits so balance never drops below zero
    assert.equal(okFull.creditClawback, 320);

    const okPartial = evaluateRefundEligibility({
      paymentId: "pay_1",
      status: "PAID",
      amountMinor: 100000,
      currency: "INR",
      paidAt: "2026-12-15T12:00:00Z",
      createdAt: "2026-12-15T12:00:00Z",
      requestedAmountMinor: 50000,
      grantedCredits: 400,
      currentBusinessCredits: 600,
      now,
    });
    assert.equal(okPartial.eligible, true);
    assert.equal(okPartial.isPartial, true);
    assert.equal(okPartial.creditClawback, 200);

    const expired = evaluateRefundEligibility({
      paymentId: "pay_old",
      status: "PAID",
      amountMinor: 49900,
      currency: "INR",
      paidAt: "2026-10-01T12:00:00Z",
      createdAt: "2026-10-01T12:00:00Z",
      now,
    });
    assert.equal(expired.eligible, false);
    assert.equal(expired.code, "OUTSIDE_REFUND_WINDOW");

    const already = evaluateRefundEligibility({
      paymentId: "pay_done",
      status: "REFUNDED",
      amountMinor: 49900,
      currency: "INR",
      paidAt: "2026-12-15T12:00:00Z",
      createdAt: "2026-12-15T12:00:00Z",
      now,
    });
    assert.equal(already.eligible, false);
    assert.equal(already.alreadyRefunded, true);
    assert.equal(already.code, "ALREADY_REFUNDED");
  });

  it("executes atomic refund with conditional claim and prevents duplicate clawback on retry", async () => {
    const state = {
      paymentStatus: "PAID",
      paymentNotes: "Starter Monthly",
      credits: 250,
      ledgerCount: 0,
      notifCount: 0,
      auditCount: 0,
    };

    const mockDb = {
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
        const tx = {
          payment: {
            findFirst: async () => ({
              id: "pay_atomic_1",
              businessId: "biz_1",
              status: state.paymentStatus,
              currency: "INR",
              notes: state.paymentNotes,
            }),
            updateMany: async (args: { where: { status: string }; data: { status: string; notes: string } }) => {
              if (state.paymentStatus !== args.where.status) {
                return { count: 0 };
              }
              state.paymentStatus = args.data.status;
              state.paymentNotes = args.data.notes;
              return { count: 1 };
            },
          },
          business: {
            findUniqueOrThrow: async () => ({ aiCredits: state.credits }),
            updateMany: async (args: {
              where: { aiCredits?: { gte: number } };
              data: { aiCredits: { decrement: number } };
            }) => {
              const dec = args.data.aiCredits.decrement;
              if (args.where.aiCredits && state.credits < args.where.aiCredits.gte) {
                return { count: 0 };
              }
              state.credits -= dec;
              return { count: 1 };
            },
            update: async (args: { data: { aiCredits: { increment: number } } }) => {
              state.credits += args.data.aiCredits.increment;
              return { aiCredits: state.credits };
            },
          },
          aiCreditLedger: {
            create: async () => {
              state.ledgerCount += 1;
              return { id: `led_${state.ledgerCount}` };
            },
          },
          notification: {
            create: async () => {
              state.notifCount += 1;
              return { id: `ntf_${state.notifCount}` };
            },
          },
          auditLog: {
            create: async () => {
              state.auditCount += 1;
              return { id: `aud_${state.auditCount}` };
            },
          },
        };
        return fn(tx);
      },
    };

    const first = await processRefundAtomic(mockDb as never, {
      businessId: "biz_1",
      paymentId: "pay_atomic_1",
      actorId: "usr_1",
      reason: "CUSTOMER_REQUEST",
      refundAmountMinor: 49900,
      creditClawback: 100,
      refundReference: "rfnd_test_001",
    });

    assert.equal(first.ok, true);
    assert.equal(first.alreadyRefunded, false);
    assert.equal(first.idempotent, false);
    assert.equal(first.balanceAfter, 150);
    assert.equal(state.credits, 150);
    assert.equal(state.ledgerCount, 1);
    assert.equal(state.notifCount, 1);
    assert.equal(state.auditCount, 1);

    // Retry must be idempotent with zero duplicate clawback or duplicate audit rows
    const retry = await processRefundAtomic(mockDb as never, {
      businessId: "biz_1",
      paymentId: "pay_atomic_1",
      actorId: "usr_1",
      reason: "CUSTOMER_REQUEST",
      refundAmountMinor: 49900,
      creditClawback: 100,
      refundReference: "rfnd_test_001",
    });

    assert.equal(retry.ok, true);
    assert.equal(retry.alreadyRefunded, true);
    assert.equal(retry.idempotent, true);
    assert.equal(retry.creditClawback, 0);
    assert.equal(state.credits, 150);
    assert.equal(state.ledgerCount, 1);
    assert.equal(state.auditCount, 1);
  });

  it("neutralizes OWASP CSV formula injection in refund reconciliation export", () => {
    const csv = formatRefundReconciliationCsv([
      {
        paymentId: "pay_csv_1",
        invoiceNumber: "=CMD|' /C calc'!A0",
        provider: "RAZORPAY",
        currency: "INR",
        amountMinor: 99900,
        status: "REFUNDED",
        paidAt: "2026-12-10T10:00:00Z",
        createdAt: "2026-12-10T09:59:00Z",
        notes: "+malicious, \"quoted\" note",
      },
    ]);
    assert.ok(csv.includes("'=CMD|' /C calc'!A0"));
    assert.ok(csv.includes("\"'+" + "malicious, \"\"quoted\"\" note\""));
    assert.ok(csv.includes("999.00"));
  });

  it("reports 100/100 Stage 14 billing posture with all 10 controls verified", () => {
    const posture = getBillingPosture();
    assert.equal(posture.score, 100);
    assert.equal(posture.maxScore, 100);
    assert.equal(posture.warnings.length, 0);
    assert.equal(Object.values(posture.controls).every(Boolean), true);
    assert.ok(posture.summary.razorpayEventsCount >= 6);
    assert.ok(posture.summary.stripeEventsCount >= 4);
    assert.ok(posture.summary.topupPacksCount >= 3);
    assert.equal(posture.summary.refundWindowDays, 30);
  });
});
