import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { biz, requireVerifiedEmail } from "../lib/auth.js";
import { HttpError, notFound, param } from "../lib/http.js";
import { requireWorkspacePermission } from "../lib/rbac.js";
import { publicId } from "../lib/ids.js";
import { adjustCredits, getCreditCosts } from "../services/credits.js";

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
  const now = new Date();
  const periodEnd = new Date(now.getTime() + (billingCycle === "ANNUAL" ? 365 : 30) * 86400_000);

  // Free plan or ₹0 switch happens immediately without Razorpay
  if (amount <= 0) {
    const sub = await prisma.subscription.upsert({
      where: { businessId: b.id },
      update: { planId: plan.id, billingCycle, status: "ACTIVE", currentPeriodStart: now, currentPeriodEnd: periodEnd, cancelAtPeriodEnd: false },
      create: { businessId: b.id, planId: plan.id, billingCycle, status: "ACTIVE", currentPeriodStart: now, currentPeriodEnd: periodEnd },
      include: { plan: true },
    });
    if (b.aiCredits < plan.monthlyCredits) {
      await adjustCredits(b.id, plan.monthlyCredits - b.aiCredits, "PLAN_GRANT", { planCode: plan.code });
    }
    await prisma.auditLog.create({
      data: { actorId: req.userId, businessId: b.id, action: "SUBSCRIPTION_SWITCH_FREE", targetType: "Subscription", targetId: sub.id, meta: { planCode } },
    });
    return res.json({ free: true, subscription: sub });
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
      notes: `${plan.name} (${billingCycle})`,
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
  if (payment.status === "PAID") return res.json({ ok: true, alreadyVerified: true, payment });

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

  const now = new Date();
  const periodEnd = new Date(now.getTime() + (body.billingCycle === "ANNUAL" ? 365 : 30) * 86400_000);
  const invoiceNumber = `DEP-INV-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}-${publicId(5).toUpperCase()}`;

  const result = await prisma.$transaction(async (tx) => {
    const sub = await tx.subscription.upsert({
      where: { businessId: b.id },
      update: { planId: plan.id, billingCycle: body.billingCycle, status: "ACTIVE", currentPeriodStart: now, currentPeriodEnd: periodEnd, cancelAtPeriodEnd: false },
      create: { businessId: b.id, planId: plan.id, billingCycle: body.billingCycle, status: "ACTIVE", currentPeriodStart: now, currentPeriodEnd: periodEnd },
      include: { plan: true },
    });
    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: {
        subscriptionId: sub.id,
        razorpayPaymentId: body.razorpay_payment_id,
        razorpaySignature: body.razorpay_signature,
        status: "PAID",
        invoiceNumber,
        paidAt: now,
      },
    });
    await tx.notification.create({
      data: {
        businessId: b.id,
        title: `${plan.name} plan activated`,
        body: `Your ${plan.name} (${body.billingCycle.toLowerCase()}) subscription is active. ${plan.monthlyCredits} AI credits added.`,
        type: "SUCCESS",
        link: "/billing",
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "SUBSCRIPTION_PAYMENT_VERIFIED",
        targetType: "Payment",
        targetId: updatedPayment.id,
        meta: { planCode: plan.code, billingCycle: body.billingCycle, amount: updatedPayment.amount, invoiceNumber },
      },
    });
    return { sub, payment: updatedPayment };
  });

  await adjustCredits(b.id, plan.monthlyCredits, "PLAN_GRANT", { planCode: plan.code, invoiceNumber });
  res.json({ ok: true, subscription: result.sub, payment: result.payment });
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

// Razorpay Webhook (idempotent)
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
        await prisma.payment.update({
          where: { id: payment.id },
          data: { status: "PAID", razorpayPaymentId: String(entity.id ?? ""), paidAt: new Date() },
        });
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
