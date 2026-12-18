import crypto from "node:crypto";
import { WORKSPACE_FEATURES, type WorkspaceFeatureKey } from "@depioro/shared";
import type { Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { prisma } from "../db.js";
import {
  evaluateBillingIntegrity,
  formatBillingLedgerAuditCsv,
  formatPaymentPlanNote,
  parsePlanMetaFromNotes,
  settlePaymentAndGrantCreditsAtomic,
  switchFreePlanAtomic,
} from "../lib/atomicBilling.js";
import { biz, requireVerifiedEmail } from "../lib/auth.js";
import { getWorkspaceEntitlementSnapshot } from "../lib/entitlements.js";
import {
  buildPlanComparisonMatrix,
  evaluateFeatureGateAccess,
  formatEntitlementMatrixCsv,
} from "../lib/featureGate.js";
import { HttpError, notFound, param } from "../lib/http.js";
import { publicId } from "../lib/ids.js";
import { requireWorkspacePermission } from "../lib/rbac.js";
import { adjustCreditsInTx, getCreditCosts } from "../services/credits.js";

export const billingRouter = Router();
export const billingWebhookRouter = Router();

const razorpayConfigured = () => Boolean(config.razorpay.keyId && config.razorpay.keySecret);

function timingSafeEqualHex(expectedHex: string, providedHex: string): boolean {
  try {
    const a = Buffer.from(expectedHex, "utf8");
    const b = Buffer.from(providedHex, "utf8");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

async function createRazorpayOrder(amountPaise: number, receipt: string, notes: Record<string, string>) {
  const auth = Buffer.from(`${config.razorpay.keyId}:${config.razorpay.keySecret}`).toString("base64");
  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: "INR",
      receipt,
      notes,
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    console.error("[razorpay] order error", res.status, errText);
    throw new HttpError(502, "Could not create Razorpay order. Please check Razorpay credentials.");
  }
  return (await res.json()) as { id: string; amount: number; currency: string };
}

async function buildWorkspaceIntegrityReport(businessId: string, businessCredits: number) {
  const [payments, ledger, plans] = await Promise.all([
    prisma.payment.findMany({
      where: { businessId },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { subscription: { include: { plan: true } } },
    }),
    prisma.aiCreditLedger.findMany({
      where: { businessId },
      orderBy: { createdAt: "desc" },
      take: 250,
    }),
    prisma.plan.findMany({ select: { code: true, monthlyCredits: true } }),
  ]);

  const planCreditsByCode: Record<string, number> = {};
  for (const p of plans) planCreditsByCode[p.code] = p.monthlyCredits;

  return evaluateBillingIntegrity({
    businessCredits,
    payments,
    ledger,
    planCreditsByCode,
  });
}

billingRouter.get("/plans", async (_req, res) => {
  const plans = await prisma.plan.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } });
  res.json(plans);
});

billingRouter.get("/overview", async (req, res) => {
  const b = biz(req);
  const [subscription, payments, ledger, creditCosts] = await Promise.all([
    prisma.subscription.findUnique({ where: { businessId: b.id }, include: { plan: true } }),
    prisma.payment.findMany({ where: { businessId: b.id }, orderBy: { createdAt: "desc" }, take: 25 }),
    prisma.aiCreditLedger.findMany({ where: { businessId: b.id }, orderBy: { createdAt: "desc" }, take: 30 }),
    getCreditCosts(),
  ]);
  res.json({
    aiCredits: b.aiCredits,
    subscription,
    payments,
    ledger,
    creditCosts,
    razorpay: {
      configured: razorpayConfigured(),
      keyId: config.razorpay.keyId || "rzp_test_sandbox",
      sandbox: !razorpayConfigured(),
    },
  });
});

billingRouter.post("/subscribe", requireWorkspacePermission("workspace.billing"), requireVerifiedEmail, async (req, res) => {
  const b = biz(req);
  const { planCode, billingCycle } = z
    .object({
      planCode: z.enum(["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"]),
      billingCycle: z.enum(["MONTHLY", "ANNUAL"]).default("MONTHLY"),
    })
    .parse(req.body);

  const plan = await prisma.plan.findUnique({ where: { code: planCode } });
  if (!plan || !plan.active) throw notFound("Plan");

  const amount = billingCycle === "ANNUAL" ? plan.annualPrice : plan.monthlyPrice;

  // Free plan or ₹0 switch happens atomically in one $transaction
  if (amount <= 0) {
    const result = await switchFreePlanAtomic(prisma, {
      businessId: b.id,
      actorId: req.userId,
      planId: plan.id,
      planCode: plan.code,
      monthlyCredits: plan.monthlyCredits,
      billingCycle,
    });
    return res.json({
      free: true,
      subscription: result.subscription,
      creditsGranted: result.creditsGranted,
      balanceAfter: result.balanceAfter,
    });
  }

  const receipt = `dep_${b.id.slice(-8)}_${Date.now()}`;
  const isSandbox = !razorpayConfigured();
  const order = isSandbox
    ? { id: `order_sandbox_${publicId(12)}`, amount, currency: "INR" }
    : await createRazorpayOrder(amount, receipt, { businessId: b.id, planCode, billingCycle });

  const payment = await prisma.payment.create({
    data: {
      businessId: b.id,
      provider: isSandbox ? "RAZORPAY_SANDBOX" : "RAZORPAY",
      razorpayOrderId: order.id,
      amount: order.amount,
      currency: order.currency,
      status: "CREATED",
      notes: formatPaymentPlanNote(plan.name, plan.code, billingCycle),
    },
  });

  res.json({
    free: false,
    sandbox: isSandbox,
    keyId: config.razorpay.keyId || "rzp_test_sandbox",
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    paymentId: payment.id,
    plan,
    billingCycle,
  });
});

billingRouter.post("/verify", requireWorkspacePermission("workspace.billing"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      razorpay_order_id: z.string().min(4),
      razorpay_payment_id: z.string().min(4),
      razorpay_signature: z.string().min(4),
      planCode: z.enum(["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"]),
      billingCycle: z.enum(["MONTHLY", "ANNUAL"]).default("MONTHLY"),
    })
    .parse(req.body);

  const payment = await prisma.payment.findUnique({ where: { razorpayOrderId: body.razorpay_order_id } });
  if (!payment || payment.businessId !== b.id) throw notFound("Payment order");
  if (payment.status === "PAID") {
    return res.json({ ok: true, alreadyVerified: true, payment });
  }

  if (razorpayConfigured()) {
    const expected = crypto
      .createHmac("sha256", config.razorpay.keySecret)
      .update(`${body.razorpay_order_id}|${body.razorpay_payment_id}`)
      .digest("hex");
    if (!timingSafeEqualHex(expected, body.razorpay_signature)) {
      await prisma.payment.update({ where: { id: payment.id }, data: { status: "FAILED", notes: "Signature verification failed" } });
      throw new HttpError(400, "Payment signature verification failed");
    }
  } else if (config.isProd) {
    throw new HttpError(503, "Razorpay is not configured on the server");
  }

  const plan = await prisma.plan.findUnique({ where: { code: body.planCode } });
  if (!plan) throw notFound("Plan");

  // Single atomic $transaction: conditional claim -> PAID + subscription upsert + credit grant + ledger + notification + audit log
  const settled = await settlePaymentAndGrantCreditsAtomic(prisma, {
    businessId: b.id,
    paymentId: payment.id,
    actorId: req.userId,
    planCode: plan.code,
    billingCycle: body.billingCycle,
    razorpayOrderId: body.razorpay_order_id,
    razorpayPaymentId: body.razorpay_payment_id,
    razorpaySignature: body.razorpay_signature,
    source: "VERIFY_API",
  });

  if (settled.alreadyVerified) {
    return res.json({ ok: true, alreadyVerified: true, payment: settled.payment, subscription: settled.subscription });
  }

  res.json({
    ok: true,
    alreadyVerified: false,
    subscription: settled.subscription,
    payment: settled.payment,
    creditsGranted: settled.creditsGranted,
    balanceAfter: settled.balanceAfter,
    ledgerId: settled.ledgerId,
    atomicTx: true,
  });
});

billingRouter.post("/cancel", requireWorkspacePermission("workspace.billing"), requireVerifiedEmail, async (req, res) => {
  const b = biz(req);
  const sub = await prisma.subscription.findUnique({ where: { businessId: b.id }, include: { plan: true } });
  if (!sub) throw notFound("Subscription");
  if (sub.plan.code === "FREE") throw new HttpError(400, "You are already on the Free plan");

  const updated = await prisma.subscription.update({
    where: { id: sub.id },
    data: { cancelAtPeriodEnd: true },
    include: { plan: true },
  });
  await prisma.auditLog.create({
    data: { actorId: req.userId, businessId: b.id, action: "SUBSCRIPTION_CANCEL_SCHEDULED", targetType: "Subscription", targetId: sub.id },
  });
  res.json(updated);
});

billingRouter.get("/payments/:id/invoice", async (req, res) => {
  const b = biz(req);
  const payment = await prisma.payment.findFirst({
    where: { id: param(req, "id"), businessId: b.id },
    include: { subscription: { include: { plan: true } } },
  });
  if (!payment) throw notFound("Payment");
  res.json({
    invoiceNumber: payment.invoiceNumber ?? `DEP-RCP-${payment.id.slice(-6).toUpperCase()}`,
    issuedAt: payment.paidAt ?? payment.createdAt,
    business: { name: b.name, email: b.email, phone: b.phone, address: b.address, city: b.city, gstin: b.gstin },
    seller: { name: "DEPIORO AI", tagline: "Grow Smarter. Market Better.", email: config.email.from },
    payment,
  });
});

billingRouter.get("/reconcile", async (req, res) => {
  const b = biz(req);
  const report = await buildWorkspaceIntegrityReport(b.id, b.aiCredits);
  res.json(report);
});

billingRouter.post("/reconcile", requireWorkspacePermission("workspace.billing"), async (req, res) => {
  const b = biz(req);
  const before = await buildWorkspaceIntegrityReport(b.id, b.aiCredits);
  const uncredited = before.rows.filter((r) => r.status === "UNCREDITED" && r.expectedCredits > 0);

  let repairedPayments = 0;
  let totalCreditsRepaired = 0;

  if (uncredited.length > 0) {
    await prisma.$transaction(async (tx) => {
      for (const row of uncredited) {
        await adjustCreditsInTx(tx, b.id, row.expectedCredits, "PLAN_GRANT", {
          paymentId: row.paymentId,
          razorpayOrderId: row.razorpayOrderId,
          invoiceNumber: row.invoiceNumber,
          planCode: row.planCode,
          source: "RECONCILE_JOB",
          atomicTx: true,
        });
        repairedPayments += 1;
        totalCreditsRepaired += row.expectedCredits;
      }
      await tx.notification.create({
        data: {
          businessId: b.id,
          title: "Billing ledger reconciled",
          body: `Atomically credited ${totalCreditsRepaired} AI credits across ${repairedPayments} previously uncredited payment(s).`,
          type: "SUCCESS",
          link: "/billing",
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: req.userId,
          businessId: b.id,
          action: "BILLING_LEDGER_RECONCILED",
          targetType: "Business",
          targetId: b.id,
          meta: {
            repairedPayments,
            totalCreditsRepaired,
            paymentIds: uncredited.map((r) => r.paymentId),
          } as Prisma.InputJsonValue,
        },
      });
    });
  }

  const freshBiz = await prisma.business.findUniqueOrThrow({ where: { id: b.id }, select: { aiCredits: true } });
  const after = await buildWorkspaceIntegrityReport(b.id, freshBiz.aiCredits);
  res.json({
    ok: true,
    repairedPayments,
    totalCreditsRepaired,
    report: after,
  });
});

billingRouter.get("/reconcile/export", async (req, res) => {
  const b = biz(req);
  const report = await buildWorkspaceIntegrityReport(b.id, b.aiCredits);
  const csv = formatBillingLedgerAuditCsv(report);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-billing-integrity-audit.csv"');
  res.send(csv);
});

billingRouter.get("/entitlements/matrix", async (req, res) => {
  const b = biz(req);
  const [snapshot, matrix] = await Promise.all([
    getWorkspaceEntitlementSnapshot(b.id),
    Promise.resolve(buildPlanComparisonMatrix()),
  ]);
  res.json({
    currentPlan: snapshot.planCode,
    effectivePlan: snapshot.effectivePlanCode,
    subscriptionStatus: snapshot.subscriptionStatus,
    matrix,
  });
});

billingRouter.post("/entitlements/check", async (req, res) => {
  const b = biz(req);
  const featureEnum = z.enum(WORKSPACE_FEATURES as unknown as [WorkspaceFeatureKey, ...WorkspaceFeatureKey[]]);
  const body = z
    .object({
      features: z.array(featureEnum).min(1).max(WORKSPACE_FEATURES.length),
    })
    .parse(req.body ?? {});

  const snapshot = await getWorkspaceEntitlementSnapshot(b.id);
  const results = body.features.map((f) => evaluateFeatureGateAccess(snapshot, f));
  res.json({
    currentPlan: snapshot.planCode,
    effectivePlan: snapshot.effectivePlanCode,
    subscriptionStatus: snapshot.subscriptionStatus,
    results,
  });
});

billingRouter.get("/entitlements/export", async (req, res) => {
  const b = biz(req);
  const snapshot = await getWorkspaceEntitlementSnapshot(b.id);
  const csv = formatEntitlementMatrixCsv(snapshot);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-plan-entitlements.csv"');
  res.send(csv);
});

// Razorpay Webhook (idempotent + atomic payment-to-credit settlement)
billingWebhookRouter.post("/webhook", async (req, res) => {
  const signature = String(req.headers["x-razorpay-signature"] ?? "");
  const rawBody = (req as typeof req & { rawBody?: Buffer }).rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));

  if (config.razorpay.webhookSecret) {
    const expected = crypto.createHmac("sha256", config.razorpay.webhookSecret).update(rawBody).digest("hex");
    if (!timingSafeEqualHex(expected, signature)) {
      throw new HttpError(400, "Invalid Razorpay webhook signature");
    }
  } else if (config.isProd) {
    throw new HttpError(503, "RAZORPAY_WEBHOOK_SECRET is not configured");
  }

  const eventType = String(req.body?.event ?? "unknown");
  const entity = req.body?.payload?.payment?.entity ?? req.body?.payload?.refund?.entity ?? {};
  const eventId = String(req.headers["x-razorpay-event-id"] ?? `${eventType}:${entity?.id ?? Date.now()}`);

  const existing = await prisma.paymentWebhookEvent.findUnique({ where: { eventId } });
  if (existing) return res.json({ ok: true, duplicate: true });

  await prisma.paymentWebhookEvent.create({
    data: { provider: "RAZORPAY", eventId, eventType, payload: req.body ?? {} },
  });

  const orderId = entity?.order_id ? String(entity.order_id) : null;
  if (orderId) {
    const payment = await prisma.payment.findUnique({ where: { razorpayOrderId: orderId } });
    if (payment) {
      if (eventType === "payment.captured" && payment.status !== "PAID") {
        const metaFromNotes = parsePlanMetaFromNotes(payment.notes);
        const rawNotesPlan = entity?.notes?.planCode ? String(entity.notes.planCode).toUpperCase() : null;
        const planCode =
          rawNotesPlan === "FREE" || rawNotesPlan === "STARTER" || rawNotesPlan === "PROFESSIONAL" || rawNotesPlan === "BUSINESS"
            ? rawNotesPlan
            : metaFromNotes.planCode;
        const rawCycle = entity?.notes?.billingCycle ? String(entity.notes.billingCycle).toUpperCase() : null;
        const billingCycle = rawCycle === "ANNUAL" || rawCycle === "MONTHLY" ? rawCycle : metaFromNotes.billingCycle;

        if (planCode) {
          await settlePaymentAndGrantCreditsAtomic(prisma, {
            businessId: payment.businessId,
            paymentId: payment.id,
            planCode,
            billingCycle,
            razorpayOrderId: orderId,
            razorpayPaymentId: String(entity.id ?? ""),
            source: "RAZORPAY_WEBHOOK",
          });
        } else {
          await prisma.payment.updateMany({
            where: { id: payment.id, status: { not: "PAID" } },
            data: { status: "PAID", razorpayPaymentId: String(entity.id ?? ""), paidAt: new Date() },
          });
        }
      } else if (eventType === "payment.failed" && payment.status === "CREATED") {
        await prisma.payment.update({
          where: { id: payment.id },
          data: { status: "FAILED", notes: String(entity.error_description ?? "Payment failed") },
        });
      } else if (eventType === "refund.processed") {
        await prisma.payment.update({
          where: { id: payment.id },
          data: { status: "REFUNDED" },
        });
      }
    }
  }

  res.json({ ok: true });
});
