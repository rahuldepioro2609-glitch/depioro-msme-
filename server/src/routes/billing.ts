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
import {
  evaluateAnnualWebsiteAppPerk,
  type BillingCycleCode,
  type BillingPlanCode,
  type SubscriptionState,
} from "../lib/annualBundlePerk.js";
import {
  buildBillingPortalSnapshot,
  buildCheckoutParityPayload,
  formatBillingPortalSummaryCsv,
} from "../lib/billingPortal.js";
import { SCALE_GUARDRAILS_5K } from "../lib/scaleCostGuardrails.js";
import {
  REFUND_REASONS,
  evaluateRefundEligibility,
  formatRefundReconciliationCsv,
  getBillingPosture,
  processRefundAtomic,
  type RefundReason,
} from "../lib/billingPosture.js";
import { biz, requireVerifiedEmail } from "../lib/auth.js";
import {
  AI_CREDIT_ALERT_RULE_TYPE,
  AI_CREDIT_TOPUP_PACK_CODES,
  computeCreditUsageForecast,
  evaluateLowCreditAlert,
  formatCreditForecastCsv,
  getTopupPackByCode,
  listTopupPacks,
  normalizeLowCreditAlertPolicy,
  settleCreditTopupAtomic,
  type CreditTopupPackCode,
} from "../lib/creditTopups.js";
import {
  buildGstInvoiceRegister,
  buildGstTaxInvoicePayload,
  formatGstInvoiceRegisterCsv,
  renderGstTaxInvoiceHtml,
} from "../lib/gstTaxInvoice.js";
import { getWorkspaceEntitlementSnapshot } from "../lib/entitlements.js";
import {
  buildPlanComparisonMatrix,
  evaluateFeatureGateAccess,
  formatEntitlementMatrixCsv,
} from "../lib/featureGate.js";
import { HttpError, notFound, param } from "../lib/http.js";
import { publicId } from "../lib/ids.js";
import {
  RAZORPAY_SUBSCRIPTION_EVENTS,
  formatSubscriptionWebhookLogCsv,
  isRazorpaySubscriptionEvent,
  parseRazorpaySubscriptionWebhook,
  processRazorpaySubscriptionLifecycleEvent,
  summarizeSubscriptionWebhookHealth,
  verifyRazorpayWebhookSignature,
  type RazorpaySubscriptionEventType,
  type SubscriptionWebhookLogRow,
} from "../lib/razorpaySubscriptions.js";
import {
  STRIPE_SUPPORTED_EVENTS,
  buildMultiCurrencyCatalog,
  createStripeCheckoutSession,
  formatInternationalBillingCsv,
  normalizeBillingCurrency,
  parseStripeWebhookEvent,
  processStripeWebhookEventAtomic,
  resolveMultiCurrencyPlanQuote,
  verifyStripeWebhookSignature,
} from "../lib/stripeBilling.js";
import {
  COUPONS_REFERRALS_RULE_TYPE,
  REFEREE_REWARD_CREDITS,
  REFERRER_REWARD_CREDITS,
  formatCouponsReferralsCsv,
  normalizeCode,
  normalizeCouponsReferralsState,
  validateAndPriceCoupon,
  type CouponDefinition,
  type CouponsReferralsState,
} from "../lib/couponsAndReferrals.js";
import {
  DEFAULT_TRIAL_DAYS,
  SUBSCRIPTION_LIFECYCLE_RULE_TYPE,
  advanceDunningState,
  calculateProrationQuote,
  evaluateDunningCase,
  evaluateTrialEligibility,
  formatLifecycleHistoryCsv,
  normalizeLifecycleState,
  type SubscriptionLifecycleState,
} from "../lib/subscriptionLifecycleOps.js";
import { requireWorkspacePermission } from "../lib/rbac.js";
import { adjustCreditsInTx, getCreditCosts } from "../services/credits.js";

export const billingRouter = Router();
export const billingWebhookRouter = Router();

const razorpayConfigured = () => Boolean(config.razorpay.keyId && config.razorpay.keySecret);
const stripeConfigured = () => Boolean(config.stripe.secretKey);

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
  const gstInvoice = buildGstTaxInvoicePayload({
    payment,
    business: {
      name: b.name,
      email: b.email,
      phone: b.phone,
      address: b.address,
      city: b.city,
      stateCode: b.stateCode,
      gstin: b.gstin,
    },
    seller: { email: config.email.from },
  });
  res.json({
    invoiceNumber: gstInvoice.invoiceNumber,
    issuedAt: gstInvoice.issuedAt,
    business: { name: b.name, email: b.email, phone: b.phone, address: b.address, city: b.city, stateCode: b.stateCode, gstin: b.gstin },
    seller: { name: gstInvoice.seller.brandName, tagline: gstInvoice.seller.tagline, email: gstInvoice.seller.email },
    payment,
    gstInvoice,
  });
});

billingRouter.get("/payments/:id/invoice/pdf-html", async (req, res) => {
  const b = biz(req);
  const payment = await prisma.payment.findFirst({
    where: { id: param(req, "id"), businessId: b.id },
    include: { subscription: { include: { plan: true } } },
  });
  if (!payment) throw notFound("Payment");
  const gstInvoice = buildGstTaxInvoicePayload({
    payment,
    business: {
      name: b.name,
      email: b.email,
      phone: b.phone,
      address: b.address,
      city: b.city,
      stateCode: b.stateCode,
      gstin: b.gstin,
    },
    seller: { email: config.email.from },
  });
  const html = renderGstTaxInvoiceHtml(gstInvoice);
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.send(html);
});

async function loadWorkspaceGstRegister(
  businessId: string,
  b: { name: string; email: string | null; phone: string; address: string | null; city: string | null; stateCode: string; gstin: string | null },
) {
  const payments = await prisma.payment.findMany({
    where: { businessId, status: { in: ["PAID", "REFUNDED"] } },
    orderBy: { createdAt: "desc" },
    take: 250,
    include: { subscription: { include: { plan: true } } },
  });
  const invoices = payments.map((payment) =>
    buildGstTaxInvoicePayload({
      payment,
      business: {
        name: b.name,
        email: b.email,
        phone: b.phone,
        address: b.address,
        city: b.city,
        stateCode: b.stateCode,
        gstin: b.gstin,
      },
      seller: { email: config.email.from },
    }),
  );
  return buildGstInvoiceRegister(invoices);
}

billingRouter.get("/invoices/register", async (req, res) => {
  const b = biz(req);
  const summary = await loadWorkspaceGstRegister(b.id, b);
  res.json(summary);
});

billingRouter.get("/invoices/register/export", async (req, res) => {
  const b = biz(req);
  const summary = await loadWorkspaceGstRegister(b.id, b);
  const csv = formatGstInvoiceRegisterCsv(summary);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-gstr1-invoice-register.csv"');
  res.send(csv);
});

async function loadWorkspaceLifecycleState(businessId: string): Promise<SubscriptionLifecycleState> {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: SUBSCRIPTION_LIFECYCLE_RULE_TYPE } },
  });
  return normalizeLifecycleState(rule?.config);
}

async function saveWorkspaceLifecycleState(businessId: string, state: SubscriptionLifecycleState) {
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId, type: SUBSCRIPTION_LIFECYCLE_RULE_TYPE } },
    update: { enabled: true, config: state as unknown as Prisma.InputJsonValue, lastRunAt: new Date() },
    create: {
      businessId,
      type: SUBSCRIPTION_LIFECYCLE_RULE_TYPE,
      enabled: true,
      config: state as unknown as Prisma.InputJsonValue,
      lastRunAt: new Date(),
    },
  });
}

billingRouter.get("/lifecycle/status", async (req, res) => {
  const b = biz(req);
  const [sub, plans, state] = await Promise.all([
    prisma.subscription.findUnique({ where: { businessId: b.id }, include: { plan: true } }),
    prisma.plan.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } }),
    loadWorkspaceLifecycleState(b.id),
  ]);
  const currentPlanCode = sub?.plan?.code ?? "FREE";
  const trial = evaluateTrialEligibility({
    currentPlanCode,
    subscriptionStatus: sub?.status ?? null,
    state,
  });
  const dunning = evaluateDunningCase(state);
  res.json({
    currentPlanCode,
    currentPlanName: sub?.plan?.name ?? "Free",
    currentCycle: sub?.billingCycle ?? "MONTHLY",
    subscriptionStatus: sub?.status ?? "ACTIVE",
    currentPeriodStart: sub?.currentPeriodStart ?? null,
    currentPeriodEnd: sub?.currentPeriodEnd ?? null,
    plans: plans.map((p) => ({
      code: p.code,
      name: p.name,
      monthlyPrice: p.monthlyPrice,
      annualPrice: p.annualPrice,
      monthlyCredits: p.monthlyCredits,
    })),
    trial,
    dunning,
    state,
  });
});

billingRouter.post("/lifecycle/proration-preview", async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      targetPlanCode: z.enum(["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"]),
      targetCycle: z.enum(["MONTHLY", "ANNUAL"]).default("MONTHLY"),
    })
    .parse(req.body ?? {});

  const [sub, plans] = await Promise.all([
    prisma.subscription.findUnique({ where: { businessId: b.id }, include: { plan: true } }),
    prisma.plan.findMany({ where: { active: true } }),
  ]);
  const freePlan = plans.find((p) => p.code === "FREE");
  const currentPlan = sub?.plan ?? freePlan;
  const targetPlan = plans.find((p) => p.code === body.targetPlanCode);
  if (!currentPlan || !targetPlan) throw notFound("Plan");

  const now = new Date();
  const currentCycle = sub?.billingCycle ?? "MONTHLY";
  const periodStart = sub?.currentPeriodStart ?? now;
  const periodEnd =
    sub?.currentPeriodEnd ?? new Date(now.getTime() + (currentCycle === "ANNUAL" ? 365 : 30) * 86400_000);

  const quote = calculateProrationQuote({
    currentPlan: {
      code: currentPlan.code,
      name: currentPlan.name,
      monthlyPrice: currentPlan.monthlyPrice,
      annualPrice: currentPlan.annualPrice,
      monthlyCredits: currentPlan.monthlyCredits,
    },
    currentCycle,
    currentPeriodStart: periodStart,
    currentPeriodEnd: periodEnd,
    targetPlan: {
      code: targetPlan.code,
      name: targetPlan.name,
      monthlyPrice: targetPlan.monthlyPrice,
      annualPrice: targetPlan.annualPrice,
      monthlyCredits: targetPlan.monthlyCredits,
    },
    targetCycle: body.targetCycle,
    now,
  });

  res.json({ ok: true, quote });
});

billingRouter.post("/lifecycle/trial/start", requireWorkspacePermission("workspace.billing"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      planCode: z.enum(["STARTER", "PROFESSIONAL", "BUSINESS"]).default("PROFESSIONAL"),
    })
    .parse(req.body ?? {});

  const [sub, plan, state] = await Promise.all([
    prisma.subscription.findUnique({ where: { businessId: b.id }, include: { plan: true } }),
    prisma.plan.findUnique({ where: { code: body.planCode } }),
    loadWorkspaceLifecycleState(b.id),
  ]);
  if (!plan || !plan.active) throw notFound("Plan");

  const eligibility = evaluateTrialEligibility({
    currentPlanCode: sub?.plan?.code ?? "FREE",
    subscriptionStatus: sub?.status ?? null,
    state,
  });
  if (!eligibility.eligible) {
    throw new HttpError(409, eligibility.reason);
  }

  const now = new Date();
  const trialEnds = new Date(now.getTime() + DEFAULT_TRIAL_DAYS * 86400_000);
  const trialCredits = Math.min(plan.monthlyCredits, Math.max(50, Math.round(plan.monthlyCredits * 0.5)));
  const nextState: SubscriptionLifecycleState = {
    ...state,
    trialUsed: true,
    trialPlanCode: plan.code,
    trialStartedAt: now.toISOString(),
    trialEndsAt: trialEnds.toISOString(),
    history: [
      {
        id: `lc_${Date.now()}_trial`,
        timestamp: now.toISOString(),
        event: "TRIAL_STARTED",
        detail: `Started ${DEFAULT_TRIAL_DAYS}-day free trial on ${plan.name} (+${trialCredits} AI credits)`,
        amountPaise: 0,
        creditsDelta: trialCredits,
        stage: state.dunningStage,
      },
      ...state.history,
    ].slice(0, 50),
  };

  const result = await prisma.$transaction(async (tx) => {
    const updatedSub = await tx.subscription.upsert({
      where: { businessId: b.id },
      update: {
        planId: plan.id,
        billingCycle: "MONTHLY",
        status: "ACTIVE",
        cancelAtPeriodEnd: false,
        currentPeriodStart: now,
        currentPeriodEnd: trialEnds,
      },
      create: {
        businessId: b.id,
        planId: plan.id,
        billingCycle: "MONTHLY",
        status: "ACTIVE",
        cancelAtPeriodEnd: false,
        currentPeriodStart: now,
        currentPeriodEnd: trialEnds,
      },
      include: { plan: true },
    });
    const creditTx = await adjustCreditsInTx(tx, b.id, trialCredits, "PLAN_GRANT", {
      source: "FREE_TRIAL_START",
      planCode: plan.code,
      trialDays: DEFAULT_TRIAL_DAYS,
    });
    await tx.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: SUBSCRIPTION_LIFECYCLE_RULE_TYPE } },
      update: { enabled: true, config: nextState as unknown as Prisma.InputJsonValue, lastRunAt: now },
      create: {
        businessId: b.id,
        type: SUBSCRIPTION_LIFECYCLE_RULE_TYPE,
        enabled: true,
        config: nextState as unknown as Prisma.InputJsonValue,
        lastRunAt: now,
      },
    });
    await tx.notification.create({
      data: {
        businessId: b.id,
        title: `${DEFAULT_TRIAL_DAYS}-day ${plan.name} trial activated`,
        body: `Enjoy ${plan.name} features with +${trialCredits} trial AI credits until ${trialEnds.toISOString().slice(0, 10)}.`,
        type: "SUCCESS",
        link: "/billing",
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "SUBSCRIPTION_TRIAL_STARTED",
        targetType: "Subscription",
        targetId: updatedSub.id,
        meta: { planCode: plan.code, trialDays: DEFAULT_TRIAL_DAYS, trialCredits } as Prisma.InputJsonValue,
      },
    });
    return { subscription: updatedSub, balanceAfter: creditTx.balanceAfter };
  });

  res.status(201).json({
    ok: true,
    trialCreditsGranted: trialCredits,
    trialEndsAt: trialEnds.toISOString(),
    subscription: result.subscription,
    balanceAfter: result.balanceAfter,
    state: nextState,
  });
});

billingRouter.post("/lifecycle/change-plan", requireWorkspacePermission("workspace.billing"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      targetPlanCode: z.enum(["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"]),
      targetCycle: z.enum(["MONTHLY", "ANNUAL"]).default("MONTHLY"),
    })
    .parse(req.body ?? {});

  const [sub, plans, state] = await Promise.all([
    prisma.subscription.findUnique({ where: { businessId: b.id }, include: { plan: true } }),
    prisma.plan.findMany({ where: { active: true } }),
    loadWorkspaceLifecycleState(b.id),
  ]);
  const freePlan = plans.find((p) => p.code === "FREE");
  const currentPlan = sub?.plan ?? freePlan;
  const targetPlan = plans.find((p) => p.code === body.targetPlanCode);
  if (!currentPlan || !targetPlan) throw notFound("Plan");

  const now = new Date();
  const currentCycle = sub?.billingCycle ?? "MONTHLY";
  const periodStart = sub?.currentPeriodStart ?? now;
  const periodEnd =
    sub?.currentPeriodEnd ?? new Date(now.getTime() + (currentCycle === "ANNUAL" ? 365 : 30) * 86400_000);

  const quote = calculateProrationQuote({
    currentPlan: {
      code: currentPlan.code,
      name: currentPlan.name,
      monthlyPrice: currentPlan.monthlyPrice,
      annualPrice: currentPlan.annualPrice,
      monthlyCredits: currentPlan.monthlyCredits,
    },
    currentCycle,
    currentPeriodStart: periodStart,
    currentPeriodEnd: periodEnd,
    targetPlan: {
      code: targetPlan.code,
      name: targetPlan.name,
      monthlyPrice: targetPlan.monthlyPrice,
      annualPrice: targetPlan.annualPrice,
      monthlyCredits: targetPlan.monthlyCredits,
    },
    targetCycle: body.targetCycle,
    now,
  });

  if (quote.kind === "SAME_PLAN") {
    return res.json({ ok: true, quote, applied: false, message: "Already on the selected plan and cycle." });
  }

  if (quote.kind === "DOWNGRADE") {
    const nextState: SubscriptionLifecycleState = {
      ...state,
      scheduledDowngradePlanCode: targetPlan.code,
      scheduledDowngradeCycle: body.targetCycle,
      scheduledDowngradeEffectiveAt: periodEnd.toISOString(),
      history: [
        {
          id: `lc_${Date.now()}_dwn`,
          timestamp: now.toISOString(),
          event: "DOWNGRADE_SCHEDULED",
          detail: `Scheduled downgrade to ${targetPlan.name} (${body.targetCycle}) effective ${periodEnd.toISOString().slice(0, 10)}`,
          amountPaise: 0,
          creditsDelta: 0,
          stage: state.dunningStage,
        },
        ...state.history,
      ].slice(0, 50),
    };
    await saveWorkspaceLifecycleState(b.id, nextState);
    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "SUBSCRIPTION_DOWNGRADE_SCHEDULED",
        targetType: "Subscription",
        targetId: sub?.id ?? b.id,
        meta: { targetPlanCode: targetPlan.code, targetCycle: body.targetCycle, effectiveAt: periodEnd.toISOString() } as Prisma.InputJsonValue,
      },
    });
    return res.json({ ok: true, applied: true, scheduled: true, quote, state: nextState });
  }

  const nextPeriodEnd = new Date(now.getTime() + (body.targetCycle === "ANNUAL" ? 365 : 30) * 86400_000);
  const nextState: SubscriptionLifecycleState = {
    ...state,
    scheduledDowngradePlanCode: null,
    scheduledDowngradeCycle: null,
    scheduledDowngradeEffectiveAt: null,
    history: [
      {
        id: `lc_${Date.now()}_upg`,
        timestamp: now.toISOString(),
        event: quote.kind === "UPGRADE" ? "PLAN_UPGRADED_PRORATED" : "BILLING_CYCLE_SWITCHED",
        detail: quote.summary,
        amountPaise: quote.netDueNowPaise,
        creditsDelta: quote.proratedAiCreditsDelta,
        stage: "HEALTHY",
      },
      ...state.history,
    ].slice(0, 50),
  };

  const settled = await prisma.$transaction(async (tx) => {
    const updatedSub = await tx.subscription.upsert({
      where: { businessId: b.id },
      update: {
        planId: targetPlan.id,
        billingCycle: body.targetCycle,
        status: "ACTIVE",
        cancelAtPeriodEnd: false,
        currentPeriodStart: now,
        currentPeriodEnd: nextPeriodEnd,
      },
      create: {
        businessId: b.id,
        planId: targetPlan.id,
        billingCycle: body.targetCycle,
        status: "ACTIVE",
        cancelAtPeriodEnd: false,
        currentPeriodStart: now,
        currentPeriodEnd: nextPeriodEnd,
      },
      include: { plan: true },
    });
    let balanceAfter = b.aiCredits;
    if (quote.proratedAiCreditsDelta > 0) {
      const c = await adjustCreditsInTx(tx, b.id, quote.proratedAiCreditsDelta, "PLAN_GRANT", {
        source: "PRORATED_UPGRADE",
        fromPlan: currentPlan.code,
        toPlan: targetPlan.code,
        netDueNowPaise: quote.netDueNowPaise,
      });
      balanceAfter = c.balanceAfter;
    }
    await tx.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: SUBSCRIPTION_LIFECYCLE_RULE_TYPE } },
      update: { enabled: true, config: nextState as unknown as Prisma.InputJsonValue, lastRunAt: now },
      create: {
        businessId: b.id,
        type: SUBSCRIPTION_LIFECYCLE_RULE_TYPE,
        enabled: true,
        config: nextState as unknown as Prisma.InputJsonValue,
        lastRunAt: now,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: quote.kind === "UPGRADE" ? "SUBSCRIPTION_PRORATED_UPGRADE" : "SUBSCRIPTION_CYCLE_SWITCHED",
        targetType: "Subscription",
        targetId: updatedSub.id,
        meta: quote as unknown as Prisma.InputJsonValue,
      },
    });
    return { subscription: updatedSub, balanceAfter };
  });

  res.json({ ok: true, applied: true, scheduled: false, quote, subscription: settled.subscription, balanceAfter: settled.balanceAfter, state: nextState });
});

billingRouter.post("/lifecycle/dunning/simulate", requireWorkspacePermission("workspace.billing"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      action: z.enum(["TRIGGER_FAILURE", "ADVANCE_STAGE", "RECOVER"]),
      reason: z.string().trim().max(240).optional(),
    })
    .parse(req.body ?? {});

  const prev = await loadWorkspaceLifecycleState(b.id);
  const next = advanceDunningState(prev, body.action, { reason: body.reason });
  const evaluation = evaluateDunningCase(next);

  await prisma.$transaction(async (tx) => {
    await tx.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: SUBSCRIPTION_LIFECYCLE_RULE_TYPE } },
      update: { enabled: true, config: next as unknown as Prisma.InputJsonValue, lastRunAt: new Date() },
      create: {
        businessId: b.id,
        type: SUBSCRIPTION_LIFECYCLE_RULE_TYPE,
        enabled: true,
        config: next as unknown as Prisma.InputJsonValue,
        lastRunAt: new Date(),
      },
    });
    if (evaluation.notificationSeverity !== "NONE") {
      await tx.notification.create({
        data: {
          businessId: b.id,
          title: `Dunning alert: ${evaluation.stage.replace(/_/g, " ")}`,
          body: evaluation.recommendedAction,
          type: evaluation.notificationSeverity,
          link: "/billing",
        },
      });
    }
    await tx.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: `DUNNING_${body.action}`,
        targetType: "Business",
        targetId: b.id,
        meta: { stage: evaluation.stage, attempts: evaluation.attemptNumber, shouldAutoDowngrade: evaluation.shouldAutoDowngrade } as Prisma.InputJsonValue,
      },
    });
  });

  res.json({ ok: true, state: next, dunning: evaluation });
});

billingRouter.get("/lifecycle/export", async (req, res) => {
  const b = biz(req);
  const state = await loadWorkspaceLifecycleState(b.id);
  const csv = formatLifecycleHistoryCsv(state.history);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-subscription-lifecycle.csv"');
  res.send(csv);
});

async function loadWorkspacePromosState(businessId: string, businessName: string): Promise<CouponsReferralsState> {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: COUPONS_REFERRALS_RULE_TYPE } },
  });
  return normalizeCouponsReferralsState(rule?.config, businessId, businessName);
}

billingRouter.get("/promos", async (req, res) => {
  const b = biz(req);
  const [state, plans] = await Promise.all([
    loadWorkspacePromosState(b.id, b.name),
    prisma.plan.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } }),
  ]);
  res.json({
    rewardConfig: {
      referrerCredits: REFERRER_REWARD_CREDITS,
      refereeCredits: REFEREE_REWARD_CREDITS,
    },
    plans: plans.map((p) => ({
      code: p.code,
      name: p.name,
      monthlyPrice: p.monthlyPrice,
      annualPrice: p.annualPrice,
    })),
    state,
  });
});

billingRouter.post("/promos/validate", async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      code: z.string().min(1).max(40),
      planCode: z.enum(["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"]).default("PROFESSIONAL"),
      billingCycle: z.enum(["MONTHLY", "ANNUAL"]).default("MONTHLY"),
    })
    .parse(req.body ?? {});

  const [state, plan] = await Promise.all([
    loadWorkspacePromosState(b.id, b.name),
    prisma.plan.findUnique({ where: { code: body.planCode } }),
  ]);
  if (!plan) throw notFound("Plan");
  const amountPaise = body.billingCycle === "ANNUAL" ? plan.annualPrice : plan.monthlyPrice;
  const result = validateAndPriceCoupon({
    code: body.code,
    planCode: plan.code,
    billingCycle: body.billingCycle,
    amountPaise,
    state,
  });
  res.json({ ok: result.valid, result });
});

billingRouter.post("/promos/redeem", requireWorkspacePermission("workspace.billing"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      code: z.string().min(1).max(40),
      planCode: z.enum(["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"]).default("PROFESSIONAL"),
      billingCycle: z.enum(["MONTHLY", "ANNUAL"]).default("MONTHLY"),
    })
    .parse(req.body ?? {});

  const [state, plan] = await Promise.all([
    loadWorkspacePromosState(b.id, b.name),
    prisma.plan.findUnique({ where: { code: body.planCode } }),
  ]);
  if (!plan) throw notFound("Plan");

  const amountPaise = body.billingCycle === "ANNUAL" ? plan.annualPrice : plan.monthlyPrice;
  const check = validateAndPriceCoupon({
    code: body.code,
    planCode: plan.code,
    billingCycle: body.billingCycle,
    amountPaise,
    state,
  });
  if (!check.valid || !check.coupon) {
    throw new HttpError(400, check.reason);
  }

  const now = new Date();
  const nextCoupons = state.coupons.map((c) =>
    c.code === check.code ? { ...c, redemptionsCount: c.redemptionsCount + 1 } : c,
  );
  const nextState: CouponsReferralsState = {
    ...state,
    coupons: nextCoupons,
    redeemedCodes: Array.from(new Set([...state.redeemedCodes, check.code])),
    redemptions: [
      {
        id: `prm_${Date.now()}`,
        code: check.code,
        label: check.coupon.label,
        planCode: plan.code,
        billingCycle: body.billingCycle,
        originalAmountPaise: check.originalAmountPaise,
        discountPaise: check.discountPaise,
        finalAmountPaise: check.finalAmountPaise,
        bonusCreditsGranted: check.bonusCredits,
        redeemedAt: now.toISOString(),
      },
      ...state.redemptions,
    ].slice(0, 50),
  };

  const outcome = await prisma.$transaction(async (tx) => {
    let balanceAfter = b.aiCredits;
    if (check.bonusCredits > 0) {
      const c = await adjustCreditsInTx(tx, b.id, check.bonusCredits, "TOPUP", {
        source: "PROMO_CODE",
        code: check.code,
      });
      balanceAfter = c.balanceAfter;
    }
    await tx.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: COUPONS_REFERRALS_RULE_TYPE } },
      update: { enabled: true, config: nextState as unknown as Prisma.InputJsonValue, lastRunAt: now },
      create: {
        businessId: b.id,
        type: COUPONS_REFERRALS_RULE_TYPE,
        enabled: true,
        config: nextState as unknown as Prisma.InputJsonValue,
        lastRunAt: now,
      },
    });
    await tx.notification.create({
      data: {
        businessId: b.id,
        title: `Promo code ${check.code} redeemed`,
        body: check.summary,
        type: "SUCCESS",
        link: "/billing",
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "PROMO_CODE_REDEEMED",
        targetType: "Business",
        targetId: b.id,
        meta: {
          code: check.code,
          discountPaise: check.discountPaise,
          bonusCredits: check.bonusCredits,
        } as Prisma.InputJsonValue,
      },
    });
    return { balanceAfter };
  });

  res.status(201).json({ ok: true, result: check, balanceAfter: outcome.balanceAfter, state: nextState });
});

billingRouter.post("/promos/create", requireWorkspacePermission("workspace.billing"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      code: z.string().min(3).max(24),
      label: z.string().min(2).max(120),
      kind: z.enum(["PERCENT", "FLAT_PAISE", "BONUS_CREDITS"]),
      value: z.number().int().min(1).max(1_000_000),
      maxDiscountPaise: z.number().int().min(0).nullable().optional(),
      minAmountPaise: z.number().int().min(0).default(0),
      maxRedemptions: z.number().int().min(1).max(10_000).default(100),
      expiresAt: z.string().nullable().optional(),
    })
    .parse(req.body ?? {});

  const code = normalizeCode(body.code);
  const state = await loadWorkspacePromosState(b.id, b.name);
  if (state.coupons.some((c) => c.code === code)) {
    throw new HttpError(409, `Promo code "${code}" already exists.`);
  }

  const created: CouponDefinition = {
    code,
    label: body.label.trim(),
    kind: body.kind,
    value: body.kind === "PERCENT" ? Math.min(100, body.value) : body.value,
    maxDiscountPaise: body.kind === "PERCENT" ? (body.maxDiscountPaise ?? null) : body.kind === "FLAT_PAISE" ? body.value : 0,
    minAmountPaise: body.minAmountPaise,
    applicablePlans: ["STARTER", "PROFESSIONAL", "BUSINESS"],
    applicableCycles: ["MONTHLY", "ANNUAL"],
    expiresAt: body.expiresAt ?? null,
    maxRedemptions: body.maxRedemptions,
    redemptionsCount: 0,
    active: true,
    system: false,
  };

  const nextState: CouponsReferralsState = {
    ...state,
    coupons: [...state.coupons, created],
  };

  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId: b.id, type: COUPONS_REFERRALS_RULE_TYPE } },
    update: { enabled: true, config: nextState as unknown as Prisma.InputJsonValue, lastRunAt: new Date() },
    create: {
      businessId: b.id,
      type: COUPONS_REFERRALS_RULE_TYPE,
      enabled: true,
      config: nextState as unknown as Prisma.InputJsonValue,
      lastRunAt: new Date(),
    },
  });
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "PROMO_CODE_CREATED",
      targetType: "Business",
      targetId: b.id,
      meta: created as unknown as Prisma.InputJsonValue,
    },
  });

  res.status(201).json({ ok: true, coupon: created, state: nextState });
});

billingRouter.post("/referrals/apply", requireWorkspacePermission("workspace.billing"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      referralCode: z.string().min(6).max(32),
      referrerLabel: z.string().trim().max(80).optional(),
    })
    .parse(req.body ?? {});

  const code = normalizeCode(body.referralCode);
  const state = await loadWorkspacePromosState(b.id, b.name);

  if (code === state.ownReferralCode) {
    throw new HttpError(400, "You cannot apply your own workspace referral code.");
  }
  if (state.referredByCode) {
    throw new HttpError(409, `Referral code "${state.referredByCode}" was already applied to this workspace.`);
  }
  if (!code.startsWith("DEP-")) {
    throw new HttpError(400, "Referral codes must start with DEP-.");
  }

  const now = new Date();
  const nextState: CouponsReferralsState = {
    ...state,
    referredByCode: code,
    referralCreditsEarned: state.referralCreditsEarned + REFEREE_REWARD_CREDITS,
    referrals: [
      {
        id: `ref_${Date.now()}`,
        referralCode: code,
        direction: "RECEIVED" as const,
        counterpartyLabel: body.referrerLabel || "Partner workspace",
        creditsAwarded: REFEREE_REWARD_CREDITS,
        status: "CREDITED" as const,
        createdAt: now.toISOString(),
      },
      ...state.referrals,
    ].slice(0, 50),
  };

  const settled = await prisma.$transaction(async (tx) => {
    const c = await adjustCreditsInTx(tx, b.id, REFEREE_REWARD_CREDITS, "TOPUP", {
      source: "REFERRAL_WELCOME",
      referralCode: code,
    });
    await tx.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: COUPONS_REFERRALS_RULE_TYPE } },
      update: { enabled: true, config: nextState as unknown as Prisma.InputJsonValue, lastRunAt: now },
      create: {
        businessId: b.id,
        type: COUPONS_REFERRALS_RULE_TYPE,
        enabled: true,
        config: nextState as unknown as Prisma.InputJsonValue,
        lastRunAt: now,
      },
    });
    await tx.notification.create({
      data: {
        businessId: b.id,
        title: `Referral reward: +${REFEREE_REWARD_CREDITS} AI credits`,
        body: `Welcome bonus applied using referral code ${code}.`,
        type: "SUCCESS",
        link: "/billing",
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "REFERRAL_CODE_APPLIED",
        targetType: "Business",
        targetId: b.id,
        meta: { referralCode: code, creditsAwarded: REFEREE_REWARD_CREDITS } as Prisma.InputJsonValue,
      },
    });
    return { balanceAfter: c.balanceAfter };
  });

  res.status(201).json({
    ok: true,
    creditsAwarded: REFEREE_REWARD_CREDITS,
    balanceAfter: settled.balanceAfter,
    state: nextState,
  });
});

billingRouter.get("/promos/export", async (req, res) => {
  const b = biz(req);
  const state = await loadWorkspacePromosState(b.id, b.name);
  const csv = formatCouponsReferralsCsv(state.redemptions, state.referrals);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-promos-referrals.csv"');
  res.send(csv);
});

async function buildWorkspacePortalSnapshot(businessId: string, businessName: string, aiCredits: number) {
  const [sub, payments, lifecycle, promos] = await Promise.all([
    prisma.subscription.findUnique({ where: { businessId }, include: { plan: true } }),
    prisma.payment.findMany({ where: { businessId }, orderBy: { createdAt: "desc" }, take: 25 }),
    loadWorkspaceLifecycleState(businessId),
    loadWorkspacePromosState(businessId, businessName),
  ]);
  return buildBillingPortalSnapshot({
    planCode: sub?.plan?.code ?? "FREE",
    planName: sub?.plan?.name ?? "Free",
    billingCycle: sub?.billingCycle ?? "MONTHLY",
    subscriptionStatus: sub?.status ?? "ACTIVE",
    aiCredits,
    monthlyCredits: sub?.plan?.monthlyCredits ?? 50,
    payments,
    lifecycle,
    promos,
  });
}

function normalizePerkPlanCode(code?: string | null): BillingPlanCode {
  if (code === "STARTER" || code === "PROFESSIONAL" || code === "BUSINESS") return code;
  return "FREE";
}

function normalizePerkBillingCycle(cycle?: string | null): BillingCycleCode {
  return cycle === "ANNUAL" ? "ANNUAL" : "MONTHLY";
}

function normalizePerkSubscriptionState(status?: string | null): SubscriptionState {
  if (status === "TRIALING" || status === "PAST_DUE" || status === "EXPIRED") return status;
  if (status === "CANCELLED" || status === "CANCELED") return "CANCELLED";
  return "ACTIVE";
}

billingRouter.get("/portal", async (req, res) => {
  const b = biz(req);
  const snapshot = await buildWorkspacePortalSnapshot(b.id, b.name, b.aiCredits);
  const planCode = normalizePerkPlanCode(snapshot.currentPlanCode);
  const billingCycle = normalizePerkBillingCycle(snapshot.billingCycle);
  const subscriptionStatus = normalizePerkSubscriptionState(snapshot.subscriptionStatus);
  const annualWebsiteAppPerk = evaluateAnnualWebsiteAppPerk({
    planCode,
    billingCycle,
    subscriptionStatus,
    slug: b.storeSlug,
  });
  const scaleGuardrails = SCALE_GUARDRAILS_5K[planCode];
  res.json({ ok: true, snapshot, annualWebsiteAppPerk, scaleGuardrails });
});

billingRouter.get("/annual-perk", async (req, res) => {
  const b = biz(req);
  const sub = await prisma.subscription.findUnique({ where: { businessId: b.id }, include: { plan: true } });
  const planCode = normalizePerkPlanCode(sub?.plan?.code);
  const billingCycle = normalizePerkBillingCycle(sub?.billingCycle);
  const subscriptionStatus = normalizePerkSubscriptionState(sub?.status);
  const annualWebsiteAppPerk = evaluateAnnualWebsiteAppPerk({
    planCode,
    billingCycle,
    subscriptionStatus,
    slug: b.storeSlug,
  });
  res.json({
    ok: true,
    planCode,
    billingCycle,
    subscriptionStatus,
    annualWebsiteAppPerk,
    scaleGuardrails: SCALE_GUARDRAILS_5K[planCode],
  });
});

billingRouter.post("/portal/checkout-preview", async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      planCode: z.enum(["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"]),
      billingCycle: z.enum(["MONTHLY", "ANNUAL"]).default("MONTHLY"),
      currency: z.enum(["INR", "USD", "EUR"]).default("INR"),
      promoCode: z.string().max(40).optional().nullable(),
    })
    .parse(req.body ?? {});

  const [plan, promosState] = await Promise.all([
    prisma.plan.findUnique({ where: { code: body.planCode } }),
    loadWorkspacePromosState(b.id, b.name),
  ]);
  if (!plan || !plan.active) throw notFound("Plan");

  const baseAmountMinor =
    body.currency === "INR"
      ? body.billingCycle === "ANNUAL"
        ? plan.annualPrice
        : plan.monthlyPrice
      : resolveMultiCurrencyPlanQuote(plan, body.currency, body.billingCycle).amountMinor;

  const preview = buildCheckoutParityPayload({
    planCode: plan.code,
    planName: plan.name,
    billingCycle: body.billingCycle,
    currency: body.currency,
    baseAmountMinor,
    includedMonthlyCredits: plan.monthlyCredits,
    promoCode: body.promoCode ?? null,
    promosState,
    sandboxMode: body.currency === "INR" ? !razorpayConfigured() : !stripeConfigured(),
  });
  res.json({ ok: true, preview });
});

billingRouter.get("/portal/export", async (req, res) => {
  const b = biz(req);
  const snapshot = await buildWorkspacePortalSnapshot(b.id, b.name, b.aiCredits);
  const csv = formatBillingPortalSummaryCsv(snapshot);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-billing-portal-summary.csv"');
  res.send(csv);
});

billingRouter.get("/posture", async (req, res) => {
  const b = biz(req);
  const [payments, posture] = await Promise.all([
    prisma.payment.findMany({
      where: { businessId: b.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    Promise.resolve(getBillingPosture()),
  ]);
  const refundedPayments = payments.filter((p) => p.status === "REFUNDED");
  const refundablePayments = payments
    .filter((p) => p.status === "PAID")
    .map((p) => {
      const eligibility = evaluateRefundEligibility({
        paymentId: p.id,
        status: p.status,
        amountMinor: p.amount,
        currency: p.currency,
        paidAt: p.paidAt,
        createdAt: p.createdAt,
        currentBusinessCredits: b.aiCredits,
      });
      return {
        id: p.id,
        invoiceNumber: p.invoiceNumber,
        provider: p.provider,
        amount: p.amount,
        currency: p.currency,
        paidAt: p.paidAt,
        createdAt: p.createdAt,
        notes: p.notes,
        eligibility,
      };
    });
  res.json({
    ok: true,
    posture,
    refundReasons: REFUND_REASONS,
    summary: {
      totalPayments: payments.length,
      refundableCount: refundablePayments.filter((p) => p.eligibility.eligible).length,
      refundedCount: refundedPayments.length,
      refundedTotalMinor: refundedPayments.reduce((acc, p) => acc + p.amount, 0),
    },
    refundablePayments,
    refundedPayments,
  });
});

billingRouter.post("/payments/:id/refund", requireWorkspacePermission("workspace.billing"), async (req, res) => {
  const b = biz(req);
  const reasonEnum = z.enum(REFUND_REASONS as unknown as [RefundReason, ...RefundReason[]]);
  const body = z
    .object({
      reason: reasonEnum.default("CUSTOMER_REQUEST"),
      refundAmountMinor: z.number().int().positive().optional(),
      clawbackCredits: z.boolean().default(true),
      overrideWindow: z.boolean().default(false),
      note: z.string().trim().max(240).optional(),
    })
    .parse(req.body ?? {});

  const payment = await prisma.payment.findFirst({
    where: { id: param(req, "id"), businessId: b.id },
    include: { subscription: { include: { plan: true } } },
  });
  if (!payment) throw notFound("Payment");

  const grantedCredits = payment.subscription?.plan?.monthlyCredits ?? 0;
  const eligibility = evaluateRefundEligibility({
    paymentId: payment.id,
    status: payment.status,
    amountMinor: payment.amount,
    currency: payment.currency,
    paidAt: payment.paidAt,
    createdAt: payment.createdAt,
    requestedAmountMinor: body.refundAmountMinor ?? payment.amount,
    clawbackCredits: body.clawbackCredits,
    grantedCredits,
    currentBusinessCredits: b.aiCredits,
    overrideWindow: body.overrideWindow,
  });

  if (eligibility.alreadyRefunded) {
    return res.json({
      ok: true,
      alreadyRefunded: true,
      idempotent: true,
      paymentId: payment.id,
      eligibility,
    });
  }
  if (!eligibility.eligible) {
    throw new HttpError(400, eligibility.reason);
  }

  const outcome = await processRefundAtomic(prisma, {
    businessId: b.id,
    paymentId: payment.id,
    actorId: req.userId,
    reason: body.reason,
    note: body.note ?? null,
    refundAmountMinor: eligibility.refundAmountMinor,
    creditClawback: eligibility.creditClawback,
  });

  res.json({ ...outcome, eligibility });
});

billingRouter.get("/refunds/export", async (req, res) => {
  const b = biz(req);
  const refunded = await prisma.payment.findMany({
    where: { businessId: b.id, status: "REFUNDED" },
    orderBy: { createdAt: "desc" },
    take: 250,
  });
  const csv = formatRefundReconciliationCsv(
    refunded.map((p) => ({
      paymentId: p.id,
      invoiceNumber: p.invoiceNumber,
      provider: p.provider,
      currency: p.currency,
      amountMinor: p.amount,
      status: p.status,
      paidAt: p.paidAt ? p.paidAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
      notes: p.notes,
    })),
  );
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-billing-refunds.csv"');
  res.send(csv);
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

async function loadWorkspaceSubscriptionWebhookLogs(
  businessId: string,
  razorpaySubId: string | null,
): Promise<SubscriptionWebhookLogRow[]> {
  const recent = await prisma.paymentWebhookEvent.findMany({
    where: { eventType: { startsWith: "subscription." } },
    orderBy: { processedAt: "desc" },
    take: 150,
  });

  const rows: SubscriptionWebhookLogRow[] = [];
  for (const ev of recent) {
    const parsed = parseRazorpaySubscriptionWebhook(ev.payload);
    if (!parsed) continue;
    const matchesBusiness = parsed.businessId === businessId;
    const matchesSub = Boolean(razorpaySubId && parsed.razorpaySubId && parsed.razorpaySubId === razorpaySubId);
    if (!matchesBusiness && !matchesSub) continue;
    rows.push({
      id: ev.id,
      eventId: ev.eventId,
      eventType: ev.eventType,
      provider: ev.provider,
      razorpaySubId: parsed.razorpaySubId,
      razorpayPaymentId: parsed.razorpayPaymentId,
      amountPaise: parsed.amountPaise,
      processedAt: ev.processedAt.toISOString(),
    });
    if (rows.length >= 30) break;
  }
  return rows;
}

billingRouter.get("/subscriptions/webhooks", async (req, res) => {
  const b = biz(req);
  const sub = await prisma.subscription.findUnique({ where: { businessId: b.id }, include: { plan: true } });
  const events = await loadWorkspaceSubscriptionWebhookLogs(b.id, sub?.razorpaySubId ?? null);
  const summary = summarizeSubscriptionWebhookHealth(events, sub?.status ?? null);

  res.json({
    webhookConfigured: Boolean(config.razorpay.webhookSecret),
    sandboxMode: !razorpayConfigured(),
    endpointPath: "/api/billing/webhook",
    supportedEvents: RAZORPAY_SUBSCRIPTION_EVENTS,
    subscription: sub
      ? {
          id: sub.id,
          razorpaySubId: sub.razorpaySubId,
          planCode: sub.plan.code,
          planName: sub.plan.name,
          billingCycle: sub.billingCycle,
          status: sub.status,
          cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
          currentPeriodStart: sub.currentPeriodStart,
          currentPeriodEnd: sub.currentPeriodEnd,
        }
      : null,
    summary,
    events,
  });
});

billingRouter.post("/subscriptions/link", requireWorkspacePermission("workspace.billing"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      razorpaySubId: z
        .string()
        .trim()
        .regex(/^sub_[A-Za-z0-9_]{6,40}$/, "Must be a valid Razorpay subscription ID (sub_*)")
        .optional(),
      generateSandbox: z.boolean().optional(),
    })
    .parse(req.body ?? {});

  const sub = await prisma.subscription.findUnique({ where: { businessId: b.id }, include: { plan: true } });
  if (!sub) throw notFound("Subscription");

  const nextSubId = body.razorpaySubId ?? (body.generateSandbox ? `sub_sandbox_${publicId(12)}` : null);
  if (!nextSubId) throw new HttpError(400, "Provide razorpaySubId or set generateSandbox=true");

  const updated = await prisma.subscription.update({
    where: { id: sub.id },
    data: { razorpaySubId: nextSubId },
    include: { plan: true },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "RAZORPAY_SUBSCRIPTION_LINKED",
      targetType: "Subscription",
      targetId: sub.id,
      meta: { razorpaySubId: nextSubId, sandbox: Boolean(body.generateSandbox) } as Prisma.InputJsonValue,
    },
  });

  res.json({ ok: true, razorpaySubId: updated.razorpaySubId, subscription: updated });
});

billingRouter.post("/subscriptions/simulate-webhook", requireWorkspacePermission("workspace.billing"), async (req, res) => {
  const b = biz(req);
  if (config.isProd && razorpayConfigured()) {
    throw new HttpError(403, "Webhook simulator is disabled when live Razorpay credentials are active in production");
  }

  const eventEnum = z.enum(
    RAZORPAY_SUBSCRIPTION_EVENTS as unknown as [RazorpaySubscriptionEventType, ...RazorpaySubscriptionEventType[]],
  );
  const body = z
    .object({
      eventType: eventEnum,
      amountPaise: z.number().int().min(0).optional(),
    })
    .parse(req.body ?? {});

  const sub = await prisma.subscription.findUnique({ where: { businessId: b.id }, include: { plan: true } });
  if (!sub) throw notFound("Subscription");

  const rzpSubId = sub.razorpaySubId ?? `sub_sandbox_${publicId(10)}`;
  const now = new Date();
  const periodDays = sub.billingCycle === "ANNUAL" ? 365 : 30;
  const nextEnd = new Date(now.getTime() + periodDays * 86400_000);
  const payId = body.eventType === "subscription.charged" ? `pay_sim_${publicId(10)}` : undefined;
  const amount = body.amountPaise ?? (sub.billingCycle === "ANNUAL" ? sub.plan.annualPrice : sub.plan.monthlyPrice);

  const syntheticPayload = {
    event: body.eventType,
    payload: {
      subscription: {
        entity: {
          id: rzpSubId,
          status: body.eventType.replace("subscription.", ""),
          current_start: Math.floor(now.getTime() / 1000),
          current_end: Math.floor(nextEnd.getTime() / 1000),
          notes: {
            businessId: b.id,
            planCode: sub.plan.code,
            billingCycle: sub.billingCycle,
          },
        },
      },
      ...(payId
        ? {
            payment: {
              entity: {
                id: payId,
                order_id: `order_sim_${publicId(10)}`,
                amount,
                currency: "INR",
                notes: { businessId: b.id, planCode: sub.plan.code, billingCycle: sub.billingCycle },
              },
            },
          }
        : {}),
    },
  };

  const eventId = `sim_${body.eventType}_${publicId(10)}`;
  await prisma.paymentWebhookEvent.create({
    data: {
      provider: "RAZORPAY_SANDBOX",
      eventId,
      eventType: body.eventType,
      payload: syntheticPayload as unknown as Prisma.InputJsonValue,
    },
  });

  const parsed = parseRazorpaySubscriptionWebhook(syntheticPayload);
  if (!parsed) throw new HttpError(400, "Failed to parse simulated subscription webhook");

  const outcome = await processRazorpaySubscriptionLifecycleEvent(prisma, parsed, {
    actorId: req.userId,
    source: "SANDBOX_SIMULATOR",
    now,
  });

  res.status(201).json({ ok: true, eventId, outcome });
});

billingRouter.get("/subscriptions/webhooks/export", async (req, res) => {
  const b = biz(req);
  const sub = await prisma.subscription.findUnique({ where: { businessId: b.id }, select: { razorpaySubId: true } });
  const events = await loadWorkspaceSubscriptionWebhookLogs(b.id, sub?.razorpaySubId ?? null);
  const csv = formatSubscriptionWebhookLogCsv(events);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-razorpay-subscription-webhooks.csv"');
  res.send(csv);
});

billingRouter.get("/international/catalog", async (req, res) => {
  const b = biz(req);
  const currency = normalizeBillingCurrency(typeof req.query.currency === "string" ? req.query.currency : "USD");
  const [plans, intlPayments] = await Promise.all([
    prisma.plan.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } }),
    prisma.payment.findMany({
      where: {
        businessId: b.id,
        OR: [{ provider: { startsWith: "STRIPE" } }, { currency: { in: ["USD", "EUR"] } }],
      },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
  ]);

  const catalog = buildMultiCurrencyCatalog(plans, currency);
  res.json({
    stripe: {
      configured: stripeConfigured(),
      sandboxMode: !stripeConfigured(),
      webhookConfigured: Boolean(config.stripe.webhookSecret),
      webhookEndpointPath: "/api/billing/stripe/webhook",
      supportedEvents: STRIPE_SUPPORTED_EVENTS,
    },
    catalog,
    payments: intlPayments,
  });
});

billingRouter.post("/stripe/checkout", requireWorkspacePermission("workspace.billing"), requireVerifiedEmail, async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      planCode: z.enum(["STARTER", "PROFESSIONAL", "BUSINESS"]),
      billingCycle: z.enum(["MONTHLY", "ANNUAL"]).default("MONTHLY"),
      currency: z.enum(["USD", "EUR"]).default("USD"),
    })
    .parse(req.body ?? {});

  const plan = await prisma.plan.findUnique({ where: { code: body.planCode } });
  if (!plan || !plan.active) throw notFound("Plan");

  const quote = resolveMultiCurrencyPlanQuote(plan, body.currency, body.billingCycle);
  if (quote.amountMinor <= 0) throw new HttpError(400, "International checkout requires a paid plan");

  const session = await createStripeCheckoutSession({
    secretKey: config.stripe.secretKey,
    businessId: b.id,
    businessName: b.name,
    customerEmail: b.email,
    planCode: plan.code,
    planName: plan.name,
    billingCycle: body.billingCycle,
    currency: body.currency,
    amountMinor: quote.amountMinor,
    successUrl: `${config.webUrl}/billing?stripe_status=success`,
    cancelUrl: `${config.webUrl}/billing?stripe_status=cancelled`,
    idempotencyKey: `dep_cs_${b.id}_${plan.code}_${body.billingCycle}_${body.currency}_${Date.now()}`,
  });

  const payment = await prisma.payment.create({
    data: {
      businessId: b.id,
      provider: session.sandbox ? "STRIPE_SANDBOX" : "STRIPE",
      razorpayOrderId: session.sessionId,
      amount: session.amountMinor,
      currency: session.currency,
      status: "CREATED",
      notes: `${plan.name} (${body.billingCycle}) ${session.currency} [${plan.code}:${body.billingCycle}]`,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "STRIPE_CHECKOUT_CREATED",
      targetType: "Payment",
      targetId: payment.id,
      meta: {
        sessionId: session.sessionId,
        sandbox: session.sandbox,
        planCode: plan.code,
        billingCycle: body.billingCycle,
        currency: session.currency,
        amountMinor: session.amountMinor,
      } as Prisma.InputJsonValue,
    },
  });

  res.status(201).json({
    ok: true,
    sandbox: session.sandbox,
    sessionId: session.sessionId,
    checkoutUrl: session.checkoutUrl,
    paymentId: payment.id,
    quote,
  });
});

billingRouter.post("/stripe/sandbox-complete", requireWorkspacePermission("workspace.billing"), async (req, res) => {
  const b = biz(req);
  if (config.isProd && stripeConfigured()) {
    throw new HttpError(403, "Stripe sandbox completion is disabled when live Stripe keys are configured in production");
  }

  const body = z
    .object({
      sessionId: z.string().min(6),
      planCode: z.enum(["STARTER", "PROFESSIONAL", "BUSINESS"]),
      billingCycle: z.enum(["MONTHLY", "ANNUAL"]).default("MONTHLY"),
      currency: z.enum(["USD", "EUR"]).default("USD"),
    })
    .parse(req.body ?? {});

  const existingPayment = await prisma.payment.findUnique({ where: { razorpayOrderId: body.sessionId } });
  if (!existingPayment || existingPayment.businessId !== b.id) throw notFound("Stripe checkout session");

  const eventId = `evt_sandbox_${publicId(12)}`;
  const syntheticEvent = {
    id: eventId,
    type: "checkout.session.completed",
    data: {
      object: {
        id: body.sessionId,
        subscription: `sub_stripe_sbx_${publicId(10)}`,
        payment_intent: `pi_sbx_${publicId(12)}`,
        currency: body.currency.toLowerCase(),
        amount_total: existingPayment.amount,
        client_reference_id: b.id,
        metadata: {
          businessId: b.id,
          planCode: body.planCode,
          billingCycle: body.billingCycle,
          currency: body.currency,
        },
      },
    },
  };

  await prisma.paymentWebhookEvent.create({
    data: {
      provider: "STRIPE_SANDBOX",
      eventId,
      eventType: "checkout.session.completed",
      payload: syntheticEvent as unknown as Prisma.InputJsonValue,
    },
  });

  const parsed = parseStripeWebhookEvent(syntheticEvent);
  if (!parsed) throw new HttpError(400, "Could not parse Stripe sandbox event");

  const outcome = await processStripeWebhookEventAtomic(prisma, parsed, {
    actorId: req.userId,
    sandbox: true,
  });

  res.status(201).json({ ok: true, eventId, outcome });
});

billingRouter.get("/international/export", async (req, res) => {
  const b = biz(req);
  const intlPayments = await prisma.payment.findMany({
    where: {
      businessId: b.id,
      OR: [{ provider: { startsWith: "STRIPE" } }, { currency: { in: ["USD", "EUR"] } }],
    },
    orderBy: { createdAt: "desc" },
    take: 250,
  });
  const csv = formatInternationalBillingCsv(intlPayments);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-international-payments.csv"');
  res.send(csv);
});

async function loadWorkspaceCreditForecastContext(businessId: string, currentCredits: number) {
  const since30d = new Date(Date.now() - 30 * 86400_000);
  const [sub, ledger, rule, recentTopups] = await Promise.all([
    prisma.subscription.findUnique({ where: { businessId }, include: { plan: true } }),
    prisma.aiCreditLedger.findMany({
      where: { businessId, createdAt: { gte: since30d } },
      orderBy: { createdAt: "desc" },
      take: 1000,
      select: { delta: true, reason: true, createdAt: true },
    }),
    prisma.automationRule.findUnique({
      where: { businessId_type: { businessId, type: AI_CREDIT_ALERT_RULE_TYPE } },
    }),
    prisma.aiCreditLedger.findMany({
      where: { businessId, reason: "TOPUP" },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
  ]);

  const forecast = computeCreditUsageForecast({
    currentCredits,
    monthlyAllowance: sub?.plan?.monthlyCredits ?? 50,
    currentPeriodEnd: sub?.currentPeriodEnd ?? null,
    ledger,
  });
  const alertPolicy = normalizeLowCreditAlertPolicy(rule?.config);
  const alertEvaluation = evaluateLowCreditAlert(currentCredits, forecast, alertPolicy);
  return { sub, forecast, alertPolicy, alertEvaluation, recentTopups };
}

billingRouter.get("/credits/forecast", async (req, res) => {
  const b = biz(req);
  const currency = normalizeBillingCurrency(typeof req.query.currency === "string" ? req.query.currency : "INR");
  const ctx = await loadWorkspaceCreditForecastContext(b.id, b.aiCredits);
  res.json({
    currency,
    packs: listTopupPacks(currency),
    forecast: ctx.forecast,
    alertPolicy: ctx.alertPolicy,
    alertEvaluation: ctx.alertEvaluation,
    recentTopups: ctx.recentTopups,
    razorpaySandbox: !razorpayConfigured(),
    stripeSandbox: !stripeConfigured(),
  });
});

billingRouter.put("/credits/alert-policy", requireWorkspacePermission("workspace.billing"), async (req, res) => {
  const b = biz(req);
  const existingRule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: AI_CREDIT_ALERT_RULE_TYPE } },
  });
  const prev = normalizeLowCreditAlertPolicy(existingRule?.config);
  const next = normalizeLowCreditAlertPolicy({ ...prev, ...(req.body ?? {}) });

  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId: b.id, type: AI_CREDIT_ALERT_RULE_TYPE } },
    update: { enabled: next.enabled, config: next as unknown as Prisma.InputJsonValue },
    create: {
      businessId: b.id,
      type: AI_CREDIT_ALERT_RULE_TYPE,
      enabled: next.enabled,
      config: next as unknown as Prisma.InputJsonValue,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "AI_CREDIT_ALERT_POLICY_UPDATED",
      targetType: "AutomationRule",
      targetId: AI_CREDIT_ALERT_RULE_TYPE,
      meta: next as unknown as Prisma.InputJsonValue,
    },
  });

  const ctx = await loadWorkspaceCreditForecastContext(b.id, b.aiCredits);
  res.json({ ok: true, alertPolicy: ctx.alertPolicy, alertEvaluation: ctx.alertEvaluation });
});

billingRouter.post("/credits/check-alerts", requireWorkspacePermission("workspace.billing"), async (req, res) => {
  const b = biz(req);
  const force = Boolean(req.body?.force);
  const ctx = await loadWorkspaceCreditForecastContext(b.id, b.aiCredits);
  const { alertPolicy, alertEvaluation } = ctx;

  let notified = false;
  if (alertEvaluation.severity !== "OK" && (alertEvaluation.shouldNotify || force)) {
    const nowIso = new Date().toISOString();
    await prisma.$transaction(async (tx) => {
      if (alertPolicy.notifyInApp) {
        await tx.notification.create({
          data: {
            businessId: b.id,
            title: alertEvaluation.severity === "CRITICAL" ? "Critical: AI Credits Nearly Exhausted" : "Low AI Credits Alert",
            body: alertEvaluation.reasons.join(" ") || `Remaining balance: ${b.aiCredits} AI credits.`,
            type: alertEvaluation.severity === "CRITICAL" ? "ERROR" : "WARNING",
            link: "/billing",
          },
        });
      }
      const updatedPolicy = { ...alertPolicy, lastAlertedAt: nowIso, lastAlertLevel: alertEvaluation.severity };
      await tx.automationRule.upsert({
        where: { businessId_type: { businessId: b.id, type: AI_CREDIT_ALERT_RULE_TYPE } },
        update: { config: updatedPolicy as unknown as Prisma.InputJsonValue, lastRunAt: new Date() },
        create: {
          businessId: b.id,
          type: AI_CREDIT_ALERT_RULE_TYPE,
          enabled: updatedPolicy.enabled,
          config: updatedPolicy as unknown as Prisma.InputJsonValue,
          lastRunAt: new Date(),
        },
      });
    });
    notified = true;
  }

  res.json({ ok: true, notified, alertEvaluation });
});

billingRouter.post("/credits/topup/order", requireWorkspacePermission("workspace.billing"), requireVerifiedEmail, async (req, res) => {
  const b = biz(req);
  const packEnum = z.enum(AI_CREDIT_TOPUP_PACK_CODES as unknown as [CreditTopupPackCode, ...CreditTopupPackCode[]]);
  const body = z
    .object({
      packCode: packEnum,
      currency: z.enum(["INR", "USD", "EUR"]).default("INR"),
    })
    .parse(req.body ?? {});

  const pack = getTopupPackByCode(body.packCode);
  if (!pack) throw notFound("Top-up pack");

  const amountMinor = pack.pricesMinor[body.currency];
  const useRazorpay = body.currency === "INR";
  const isSandbox = useRazorpay ? !razorpayConfigured() : !stripeConfigured();

  const orderId = isSandbox
    ? `topup_sbx_${publicId(12)}`
    : useRazorpay
      ? (await createRazorpayOrder(amountMinor, `top_${b.id.slice(-8)}_${Date.now()}`, { businessId: b.id, packCode: pack.code, kind: "TOPUP" })).id
      : `topup_stripe_${publicId(12)}`;

  const payment = await prisma.payment.create({
    data: {
      businessId: b.id,
      provider: useRazorpay ? (isSandbox ? "RAZORPAY_SANDBOX" : "RAZORPAY") : isSandbox ? "STRIPE_SANDBOX" : "STRIPE",
      razorpayOrderId: orderId,
      amount: amountMinor,
      currency: body.currency,
      status: "CREATED",
      notes: `AI Credit Top-Up: ${pack.name} (+${pack.totalCredits} credits) [TOPUP:${pack.code}]`,
    },
  });

  res.status(201).json({
    ok: true,
    sandbox: isSandbox,
    gateway: useRazorpay ? "RAZORPAY" : "STRIPE",
    keyId: config.razorpay.keyId || "rzp_test_sandbox",
    orderId,
    paymentId: payment.id,
    amountMinor,
    currency: body.currency,
    pack,
  });
});

billingRouter.post("/credits/topup/verify", requireWorkspacePermission("workspace.billing"), async (req, res) => {
  const b = biz(req);
  const packEnum = z.enum(AI_CREDIT_TOPUP_PACK_CODES as unknown as [CreditTopupPackCode, ...CreditTopupPackCode[]]);
  const body = z
    .object({
      orderId: z.string().min(4),
      gatewayPaymentId: z.string().min(4),
      gatewaySignature: z.string().optional(),
      packCode: packEnum,
    })
    .parse(req.body ?? {});

  const payment = await prisma.payment.findUnique({ where: { razorpayOrderId: body.orderId } });
  if (!payment || payment.businessId !== b.id) throw notFound("Top-up order");

  if (payment.provider === "RAZORPAY" && razorpayConfigured()) {
    const expected = crypto
      .createHmac("sha256", config.razorpay.keySecret)
      .update(`${body.orderId}|${body.gatewayPaymentId}`)
      .digest("hex");
    if (!body.gatewaySignature || !timingSafeEqualHex(expected, body.gatewaySignature)) {
      await prisma.payment.update({ where: { id: payment.id }, data: { status: "FAILED", notes: "Top-up signature verification failed" } });
      throw new HttpError(400, "Top-up signature verification failed");
    }
  }

  const settled = await settleCreditTopupAtomic(prisma, {
    businessId: b.id,
    paymentId: payment.id,
    packCode: body.packCode,
    currency: normalizeBillingCurrency(payment.currency),
    gatewayPaymentId: body.gatewayPaymentId,
    gatewaySignature: body.gatewaySignature ?? null,
    actorId: req.userId,
    source: payment.provider.includes("SANDBOX") ? "SANDBOX_TOPUP" : "TOPUP_VERIFY_API",
  });

  res.json({ ok: true, ...settled });
});

billingRouter.get("/credits/forecast/export", async (req, res) => {
  const b = biz(req);
  const ctx = await loadWorkspaceCreditForecastContext(b.id, b.aiCredits);
  const csv = formatCreditForecastCsv(ctx.forecast);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-ai-credit-forecast.csv"');
  res.send(csv);
});

// Razorpay Webhook (idempotent + atomic payment & recurring subscription lifecycle settlement)
billingWebhookRouter.post("/webhook", async (req, res) => {
  const signature = String(req.headers["x-razorpay-signature"] ?? "");
  const rawBody = (req as typeof req & { rawBody?: Buffer }).rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));

  if (config.razorpay.webhookSecret) {
    if (!verifyRazorpayWebhookSignature(rawBody, signature, config.razorpay.webhookSecret)) {
      throw new HttpError(400, "Invalid Razorpay webhook signature");
    }
  } else if (config.isProd) {
    throw new HttpError(503, "RAZORPAY_WEBHOOK_SECRET is not configured");
  }

  const eventType = String(req.body?.event ?? "unknown");
  const entity =
    req.body?.payload?.payment?.entity ??
    req.body?.payload?.subscription?.entity ??
    req.body?.payload?.refund?.entity ??
    {};
  const eventId = String(req.headers["x-razorpay-event-id"] ?? `${eventType}:${entity?.id ?? Date.now()}`);

  const existing = await prisma.paymentWebhookEvent.findUnique({ where: { eventId } });
  if (existing) return res.json({ ok: true, duplicate: true });

  await prisma.paymentWebhookEvent.create({
    data: { provider: "RAZORPAY", eventId, eventType, payload: req.body ?? {} },
  });

  // Recurring Subscription lifecycle events (subscription.*)
  if (isRazorpaySubscriptionEvent(eventType)) {
    const parsed = parseRazorpaySubscriptionWebhook(req.body);
    if (parsed) {
      const lifecycle = await processRazorpaySubscriptionLifecycleEvent(prisma, parsed, {
        source: "RAZORPAY_WEBHOOK",
      });
      return res.json({ ok: true, lifecycle });
    }
    return res.json({ ok: true, lifecycle: { handled: false } });
  }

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

// Stripe International Webhook (constant-time Stripe-Signature + 300s replay tolerance + atomic settlement)
billingWebhookRouter.post("/stripe/webhook", async (req, res) => {
  const signature = String(req.headers["stripe-signature"] ?? "");
  const rawBody = (req as typeof req & { rawBody?: Buffer }).rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));

  if (config.stripe.webhookSecret) {
    const verified = verifyStripeWebhookSignature(rawBody, signature, config.stripe.webhookSecret);
    if (!verified.valid) {
      throw new HttpError(400, verified.reason ?? "Invalid Stripe webhook signature");
    }
  } else if (config.isProd) {
    throw new HttpError(503, "STRIPE_WEBHOOK_SECRET is not configured");
  }

  const parsed = parseStripeWebhookEvent(req.body);
  if (!parsed) {
    return res.json({ ok: true, ignored: true });
  }

  const existing = await prisma.paymentWebhookEvent.findUnique({ where: { eventId: parsed.eventId } });
  if (existing) return res.json({ ok: true, duplicate: true });

  await prisma.paymentWebhookEvent.create({
    data: {
      provider: "STRIPE",
      eventId: parsed.eventId,
      eventType: parsed.eventType,
      payload: (req.body ?? {}) as Prisma.InputJsonValue,
    },
  });

  const outcome = await processStripeWebhookEventAtomic(prisma, parsed, { sandbox: !stripeConfigured() });
  res.json({ ok: true, outcome });
});
