import type { Business, Campaign, Customer, Invoice, Order, Product } from "@prisma/client";
import { prisma } from "../db.js";
import { DEFAULT_RANK_SCHEDULE, isRankScheduleDue, normalizeRankSchedule } from "../lib/rankAlerts.js";
import { istDate, istHour, sendDailyReport } from "./dailyReport.js";
import { send, sendWhatsApp } from "./notify.js";
import { runKeywordRankCheck } from "./rankTracker.js";
import {
  invoiceText,
  lowStockText,
  newOrderOwnerText,
  orderStatusText,
  personalize,
  receiptText,
  reminderCallScript,
  reminderText,
} from "./templates.js";

export type RuleType =
  | "PAYMENT_REMINDER"
  | "INVOICE_WHATSAPP"
  | "PAYMENT_RECEIPT"
  | "ORDER_UPDATES"
  | "LOW_STOCK_ALERT"
  | "DAILY_REPORT"
  | "CONTENT_AGENT"
  | "GOOGLE_POSTS"
  | "REVIEW_AUTO_REPLY"
  | "RANK_TRACKING";

export interface ReminderConfig {
  minDue: number; // paise
  everyDays: number;
  channel: "WHATSAPP" | "CALL";
  callAfter: number; // escalate to an automated call after N unanswered WhatsApp reminders (0 = never)
}

export const RULES: Record<RuleType, { title: string; description: string; defaults: Record<string, unknown> }> = {
  PAYMENT_REMINDER: {
    title: "Automatic payment reminders",
    description:
      "Customers with dues get a WhatsApp reminder with a UPI pay link on a schedule. If they still don't pay, an automated Hindi voice call is placed.",
    defaults: { minDue: 50000, everyDays: 3, channel: "WHATSAPP", callAfter: 2 } satisfies ReminderConfig,
  },
  INVOICE_WHATSAPP: {
    title: "Send bill on WhatsApp",
    description: "Every new GST bill is sent to the customer on WhatsApp with a link to view and download it.",
    defaults: {},
  },
  PAYMENT_RECEIPT: {
    title: "Payment thank-you receipt",
    description: "When you record a payment, the customer gets a thank-you message with their remaining balance.",
    defaults: {},
  },
  ORDER_UPDATES: {
    title: "Online order updates",
    description: "Customers get WhatsApp updates when their online order is received, confirmed, ready and delivered. You get an alert for every new order.",
    defaults: { notifyOwner: true },
  },
  LOW_STOCK_ALERT: {
    title: "Low stock alert",
    description: "You get a WhatsApp alert when a product's stock falls below its alert level.",
    defaults: {},
  },
  DAILY_REPORT: {
    title: "Daily report on WhatsApp",
    description: "Every morning you get yesterday's sales, payments, dues, new orders, Google reviews to reply and upcoming festivals on WhatsApp.",
    defaults: { hour: 9 },
  },
  CONTENT_AGENT: {
    title: "AI content agent",
    description:
      "AI plans one social post for each of the next few days (festivals, products, greetings, tips). Approve or reject them; approved posts go to Facebook/Instagram automatically at the set time.",
    defaults: { hour: 11, daysAhead: 3, autoPost: true, channels: ["FACEBOOK", "INSTAGRAM"] },
  },
  REVIEW_AUTO_REPLY: {
    title: "Auto-reply to Google reviews",
    description: "When your Google Business Profile is connected, AI replies to new reviews with good ratings automatically. Lower ratings wait for you.",
    defaults: { minStars: 4 },
  },
  GOOGLE_POSTS: {
    title: "Google profile updates",
    description: "AI writes keyword-rich updates for your Google Business Profile on a schedule, so Google sees your business as active.",
    defaults: { hour: 10, everyDays: 2 },
  },
  RANK_TRACKING: {
    title: "Automated keyword rank tracking",
    description: "Checks your tracked local keywords on a daily or weekly schedule, records history snapshots, and alerts you on rank drops or Top-3 exits.",
    defaults: { ...DEFAULT_RANK_SCHEDULE },
  },
};

export const RULE_TYPES = Object.keys(RULES) as RuleType[];

/** Make sure every rule exists for the business and return them with metadata. */
export async function listRules(businessId: string) {
  const existing = await prisma.automationRule.findMany({ where: { businessId } });
  const missing = RULE_TYPES.filter((t) => !existing.some((r) => r.type === t));
  if (missing.length) {
    await prisma.automationRule.createMany({
      data: missing.map((type) => ({
        businessId,
        type,
        enabled: type !== "PAYMENT_REMINDER" && type !== "REVIEW_AUTO_REPLY" && type !== "RANK_TRACKING", // reminders, auto-replies, and rank tracking are opt-in
        config: RULES[type].defaults as object,
      })),
      skipDuplicates: true,
    });
  }
  const rules = await prisma.automationRule.findMany({ where: { businessId } });
  return RULE_TYPES.map((type) => {
    const rule = rules.find((r) => r.type === type)!;
    return { ...rule, config: { ...RULES[type].defaults, ...(rule.config as object) }, ...RULES[type] };
  });
}

async function getRule(businessId: string, type: RuleType) {
  const rules = await listRules(businessId);
  const rule = rules.find((r) => r.type === type);
  return rule?.enabled ? rule : null;
}

/** Run an event hook without failing the request that triggered it. */
function background(task: () => Promise<unknown>) {
  task().catch((err) => console.error("[automation]", err));
}

// ---------- Payment reminders (scheduled) ----------

export async function sendReminder(b: Business, c: Customer, channel: "WHATSAPP" | "CALL", automated: boolean) {
  if (!c.phone) throw new Error(`${c.name} has no phone number`);
  const body = channel === "CALL" ? reminderCallScript(b, c) : reminderText(b, c);
  const msg = await send(channel, { business: b, to: c.phone, body, kind: "REMINDER", customerId: c.id, automated });
  if (msg.status === "SENT") {
    await prisma.customer.update({
      where: { id: c.id },
      data: { lastReminderAt: new Date(), remindersSent: { increment: 1 } },
    });
  }
  return msg;
}

export async function runPaymentReminders(b: Business, opts: { ignoreSchedule?: boolean } = {}) {
  const rules = await listRules(b.id);
  const rule = rules.find((r) => r.type === "PAYMENT_REMINDER")!;
  const cfg = rule.config as unknown as ReminderConfig;
  const cutoff = new Date(Date.now() - cfg.everyDays * 24 * 60 * 60 * 1000);
  const customers = await prisma.customer.findMany({
    where: {
      businessId: b.id,
      balance: { gte: Math.max(cfg.minDue, 1) },
      phone: { not: null },
      ...(opts.ignoreSchedule ? {} : { OR: [{ lastReminderAt: null }, { lastReminderAt: { lt: cutoff } }] }),
    },
  });
  let whatsappCount = 0;
  let callCount = 0;
  let failed = 0;
  for (const c of customers) {
    const escalate = cfg.channel === "CALL" || (cfg.callAfter > 0 && c.remindersSent >= cfg.callAfter);
    const channel = escalate ? "CALL" : "WHATSAPP";
    // a call is always paired with a WhatsApp pay link so the customer can pay right away
    if (channel === "CALL") {
      const wa = await sendReminder(b, c, "WHATSAPP", true);
      if (wa.status !== "SENT") failed++;
    }
    const msg = await sendReminder(b, c, channel, true);
    if (msg.status !== "SENT") failed++;
    else if (channel === "CALL") callCount++;
    else whatsappCount++;
  }
  await prisma.automationRule.update({ where: { id: rule.id }, data: { lastRunAt: new Date() } });
  return { checked: customers.length, whatsapp: whatsappCount, calls: callCount, failed };
}

// ---------- Campaigns ----------

export async function resolveAudience(c: Pick<Campaign, "businessId" | "audience" | "tag" | "customerIds">) {
  const base = { businessId: c.businessId, phone: { not: null } };
  switch (c.audience) {
    case "DUE":
      return prisma.customer.findMany({ where: { ...base, balance: { gt: 0 } } });
    case "TAG":
      return prisma.customer.findMany({ where: { ...base, tags: { has: c.tag ?? "" } } });
    case "SELECTED":
      return prisma.customer.findMany({ where: { ...base, id: { in: c.customerIds } } });
    default:
      return prisma.customer.findMany({ where: base });
  }
}

export async function sendCampaign(campaignId: string) {
  const campaign = await prisma.campaign.update({
    where: { id: campaignId },
    data: { status: "SENDING" },
    include: { business: true },
  });
  const audience = await resolveAudience(campaign);
  let sent = 0;
  let failed = 0;
  for (const c of audience) {
    const msg = await send(campaign.channel === "CALL" ? "CALL" : "WHATSAPP", {
      business: campaign.business,
      to: c.phone!,
      body: personalize(campaign.message, campaign.business, c),
      kind: "CAMPAIGN",
      customerId: c.id,
      campaignId: campaign.id,
      automated: true,
    });
    if (msg.status === "SENT") sent++;
    else failed++;
  }
  return prisma.campaign.update({
    where: { id: campaign.id },
    data: {
      status: sent === 0 && failed > 0 ? "FAILED" : "SENT",
      sentAt: new Date(),
      sentCount: sent,
      failedCount: failed,
    },
  });
}

// ---------- Event hooks ----------

export function onInvoiceCreated(b: Business, inv: Invoice) {
  background(async () => {
    if (!inv.customerPhone || !(await getRule(b.id, "INVOICE_WHATSAPP"))) return;
    await sendWhatsApp({
      business: b,
      to: inv.customerPhone,
      body: invoiceText(b, inv),
      kind: "INVOICE",
      customerId: inv.customerId,
      automated: true,
    });
  });
}

export function onPaymentReceived(b: Business, c: Customer, amount: number) {
  background(async () => {
    if (!c.phone || !(await getRule(b.id, "PAYMENT_RECEIPT"))) return;
    await sendWhatsApp({ business: b, to: c.phone, body: receiptText(b, c, amount), kind: "RECEIPT", customerId: c.id, automated: true });
  });
}

export function onOrderPlaced(b: Business, o: Order) {
  background(async () => {
    const rule = await getRule(b.id, "ORDER_UPDATES");
    if (!rule) return;
    await sendWhatsApp({ business: b, to: o.customerPhone, body: orderStatusText(b, o), kind: "ORDER", automated: true });
    if ((rule.config as { notifyOwner?: boolean }).notifyOwner !== false) {
      await sendWhatsApp({ business: b, to: b.phone, body: newOrderOwnerText(o), kind: "ORDER", automated: true });
    }
  });
}

export function onOrderStatusChanged(b: Business, o: Order) {
  background(async () => {
    if (!(await getRule(b.id, "ORDER_UPDATES"))) return;
    await sendWhatsApp({ business: b, to: o.customerPhone, body: orderStatusText(b, o), kind: "ORDER", automated: true });
  });
}

export function onStockChanged(b: Business, before: Product, after: Product) {
  background(async () => {
    if (after.stock == null || after.lowStockAt == null) return;
    const crossed = after.stock <= after.lowStockAt && (before.stock == null || before.stock > after.lowStockAt);
    if (!crossed || !(await getRule(b.id, "LOW_STOCK_ALERT"))) return;
    await sendWhatsApp({ business: b, to: b.phone, body: lowStockText(after), kind: "STOCK_ALERT", automated: true });
  });
}

// ---------- Scheduler entry point ----------

/** Indian business hours guard so nobody gets reminder calls at night. */
export function isBusinessHoursIST(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }).format(now));
  return hour >= 9 && hour < 20;
}

export async function runScheduledAutomations() {
  const due = await prisma.campaign.findMany({ where: { status: "SCHEDULED", scheduledAt: { lte: new Date() } } });
  for (const c of due) await sendCampaign(c.id);

  // morning WhatsApp report: once per IST day, at or after the owner's chosen hour
  const reportRules = await prisma.automationRule.findMany({ where: { type: "DAILY_REPORT", enabled: true }, include: { business: true } });
  let reports = 0;
  for (const r of reportRules) {
    const hour = Number((r.config as { hour?: number }).hour ?? 9);
    if (istHour() < hour || (r.lastRunAt && istDate(r.lastRunAt) === istDate())) continue;
    await sendDailyReport(r.business, true);
    await prisma.automationRule.update({ where: { id: r.id }, data: { lastRunAt: new Date() } });
    reports++;
  }

  // automated keyword rank tracking: runs on configured DAILY/WEEKLY IST cadence
  const rankRules = await prisma.automationRule.findMany({ where: { type: "RANK_TRACKING", enabled: true }, include: { business: true } });
  let rankChecks = 0;
  for (const r of rankRules) {
    const cfg = normalizeRankSchedule(r.config);
    if (!isRankScheduleDue(cfg, r.lastRunAt)) continue;
    try {
      await runKeywordRankCheck(r.business, { dropThreshold: cfg.dropThreshold, notifyInApp: cfg.notifyInApp });
      await prisma.automationRule.update({ where: { id: r.id }, data: { lastRunAt: new Date() } });
      rankChecks++;
    } catch (err) {
      console.error("[automation:rank-tracking]", r.businessId, err);
    }
  }

  if (!isBusinessHoursIST()) return { campaigns: due.length, dailyReports: reports, rankChecks, reminders: "skipped (outside 9am–8pm IST)" };

  const rules = await prisma.automationRule.findMany({
    where: { type: "PAYMENT_REMINDER", enabled: true },
    include: { business: true },
  });
  const results = [];
  for (const r of rules) results.push({ business: r.business.name, ...(await runPaymentReminders(r.business)) });
  return { campaigns: due.length, dailyReports: reports, rankChecks, reminders: results };
}
