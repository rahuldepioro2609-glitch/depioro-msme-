import assert from "node:assert/strict";
import test from "node:test";
import {
  computeCreditUsageForecast,
  evaluateLowCreditAlert,
  formatCreditForecastCsv,
  listTopupPacks,
  normalizeLowCreditAlertPolicy,
  settleCreditTopupAtomic,
} from "./creditTopups.js";

test("listTopupPacks returns priced INR, USD, and EUR credit packs with bonus totals", () => {
  const inr = listTopupPacks("INR");
  assert.equal(inr.length, 4);
  const growth = inr.find((p) => p.code === "PACK_300");
  assert.ok(growth);
  assert.equal(growth.totalCredits, 325);
  assert.equal(growth.amountMinor, 79900);
  assert.equal(growth.formattedPrice, "₹799");

  const usd = listTopupPacks("USD");
  const proUsd = usd.find((p) => p.code === "PACK_750");
  assert.ok(proUsd);
  assert.equal(proUsd.totalCredits, 850);
  assert.equal(proUsd.formattedPrice, "$25.00");
});

test("computeCreditUsageForecast calculates blended burn rate, exhaustion runway, and recommended pack", () => {
  const now = new Date("2026-12-18T12:00:00.000Z");
  const ledger = [
    { delta: -35, reason: "AI_POST", createdAt: new Date(now.getTime() - 1 * 86400_000) },
    { delta: -35, reason: "AI_AUDIT", createdAt: new Date(now.getTime() - 2 * 86400_000) },
    { delta: -70, reason: "AI_POST", createdAt: new Date(now.getTime() - 15 * 86400_000) },
    { delta: 5, reason: "AI_REFUND", createdAt: new Date(now.getTime() - 3 * 86400_000) },
  ];

  const forecast = computeCreditUsageForecast({
    currentCredits: 20,
    monthlyAllowance: 100,
    currentPeriodEnd: new Date(now.getTime() + 15 * 86400_000),
    ledger,
    now,
  });

  // 7d burn = 70 / 7 = 10/day; 30d burn = 140 / 30 = 4.67/day; blended = 10*0.6 + 4.67*0.4 = 7.87/day
  assert.equal(forecast.consumed7d, 70);
  assert.equal(forecast.consumed30d, 140);
  assert.equal(forecast.refunded30d, 5);
  assert.equal(forecast.blendedDailyBurnRate, 7.87);
  assert.equal(forecast.daysUntilExhaustion, 2);
  assert.equal(forecast.willExhaustBeforeRenewal, true);
  assert.equal(forecast.recommendedPackCode, "PACK_100");
  assert.equal(forecast.topConsumers[0].reason, "AI_POST");
  assert.equal(forecast.dailySeries.length, 14);
});

test("evaluateLowCreditAlert enforces thresholds, runway warnings, cooldowns, and critical escalation", () => {
  const now = new Date("2026-12-18T12:00:00.000Z");
  const policy = normalizeLowCreditAlertPolicy({
    enabled: true,
    lowCreditThreshold: 30,
    criticalCreditThreshold: 10,
    warnDaysRunway: 5,
    cooldownHours: 24,
    lastAlertedAt: new Date(now.getTime() - 2 * 3600_000).toISOString(),
    lastAlertLevel: "LOW",
  });

  // Still LOW within 24h cooldown -> suppressed
  const lowSuppressed = evaluateLowCreditAlert(
    22,
    { daysUntilExhaustion: 4, willExhaustBeforeRenewal: true, blendedDailyBurnRate: 5 },
    policy,
    now,
  );
  assert.equal(lowSuppressed.severity, "LOW");
  assert.equal(lowSuppressed.cooldownActive, true);
  assert.equal(lowSuppressed.shouldNotify, false);

  // Escalated to CRITICAL -> bypasses LOW cooldown
  const critEscalated = evaluateLowCreditAlert(
    8,
    { daysUntilExhaustion: 1, willExhaustBeforeRenewal: true, blendedDailyBurnRate: 8 },
    policy,
    now,
  );
  assert.equal(critEscalated.severity, "CRITICAL");
  assert.equal(critEscalated.shouldNotify, true);
});

test("settleCreditTopupAtomic grants base + bonus credits once atomically and formatCreditForecastCsv escapes formulas", async () => {
  let paymentStatus = "CREATED";
  let credits = 15;
  const ledger: Array<Record<string, unknown>> = [];
  const notifications: Array<Record<string, unknown>> = [];
  const audits: Array<Record<string, unknown>> = [];

  const mockDb = {
    async $transaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
      const tx = {
        payment: {
          findUnique: async () => ({
            id: "pay_top_1",
            businessId: "biz_1",
            amount: 79900,
            status: paymentStatus,
            invoiceNumber: null,
            paidAt: null,
          }),
          updateMany: async ({ where }: { where: { status: { not: string } } }) => {
            if (paymentStatus === where.status.not) return { count: 0 };
            paymentStatus = "PAID";
            return { count: 1 };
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

  const first = await settleCreditTopupAtomic(mockDb as never, {
    businessId: "biz_1",
    paymentId: "pay_top_1",
    packCode: "PACK_300",
    currency: "INR",
    gatewayPaymentId: "pay_rzp_top_1",
    source: "TOPUP_VERIFY_API",
  });
  assert.equal(first.alreadySettled, false);
  assert.equal(first.creditsGranted, 325);
  assert.equal(first.balanceAfter, 340);
  assert.equal(ledger.length, 1);
  assert.equal(notifications.length, 1);
  assert.equal(audits.length, 1);

  const replay = await settleCreditTopupAtomic(mockDb as never, {
    businessId: "biz_1",
    paymentId: "pay_top_1",
    packCode: "PACK_300",
    currency: "INR",
    gatewayPaymentId: "pay_rzp_top_1",
    source: "TOPUP_VERIFY_API",
  });
  assert.equal(replay.alreadySettled, true);
  assert.equal(replay.creditsGranted, 0);
  assert.equal(credits, 340);

  const csv = formatCreditForecastCsv({
    currentCredits: 340,
    monthlyAllowance: 500,
    consumed7d: 10,
    consumed30d: 40,
    added30d: 325,
    refunded30d: 0,
    dailyBurnRate7d: 1.43,
    dailyBurnRate30d: 1.33,
    blendedDailyBurnRate: 1.39,
    projectedMonthlyBurn: 42,
    daysUntilExhaustion: 244,
    projectedExhaustionDate: "2027-08-19T00:00:00.000Z",
    daysUntilRenewal: 15,
    willExhaustBeforeRenewal: false,
    projectedShortfallCredits: 0,
    recommendedPackCode: null,
    topConsumers: [{ reason: "=AI_EVIL", operations: 3, creditsSpent: 12, sharePct: 30 }],
    dailySeries: [{ date: "2026-12-18", spent: 4, added: 325 }],
  });
  assert.ok(csv.includes('"\'=AI_EVIL"'));
});
