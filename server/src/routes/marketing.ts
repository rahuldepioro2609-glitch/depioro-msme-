import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { biz } from "../lib/auth.js";
import { HttpError, notFound, param } from "../lib/http.js";
import { dateInput } from "../lib/validate.js";
import { waLink } from "../providers/whatsapp.js";
import { RULE_TYPES, listRules, resolveAudience, runPaymentReminders, sendCampaign } from "../services/automation.js";
import { providers } from "../services/notify.js";
import { CAMPAIGN_TEMPLATES, links, personalize } from "../services/templates.js";

// ---------- Campaigns (WhatsApp broadcast / voice call blasts) ----------

export const campaignsRouter = Router();

const campaignSchema = z.object({
  name: z.string().trim().min(2).max(80),
  channel: z.enum(["WHATSAPP", "CALL"]).default("WHATSAPP"),
  message: z.string().trim().min(5).max(1000),
  audience: z.enum(["ALL", "DUE", "TAG", "SELECTED"]).default("ALL"),
  tag: z.string().optional().nullable(),
  customerIds: z.array(z.string()).max(1000).default([]),
  scheduledAt: dateInput.optional().nullable(),
});

campaignsRouter.get("/templates", (req, res) => {
  res.json(CAMPAIGN_TEMPLATES);
});

campaignsRouter.get("/", async (req, res) => {
  const b = biz(req);
  res.json(await prisma.campaign.findMany({ where: { businessId: b.id }, orderBy: { createdAt: "desc" }, take: 100 }));
});

/** Preview who will receive a campaign and how the first message looks. */
campaignsRouter.post("/preview", async (req, res) => {
  const b = biz(req);
  const data = campaignSchema.partial({ name: true }).parse(req.body);
  const audience = await resolveAudience({ businessId: b.id, audience: data.audience, tag: data.tag ?? null, customerIds: data.customerIds });
  const sample = audience[0];
  res.json({
    count: audience.length,
    sample: sample ? personalize(data.message, b, sample) : null,
    recipients: audience.slice(0, 200).map((c) => {
      const text = personalize(data.message, b, c);
      return { id: c.id, name: c.name, phone: c.phone, waLink: waLink(c.phone!, text) };
    }),
  });
});

campaignsRouter.post("/", async (req, res) => {
  const b = biz(req);
  const { sendNow, ...data } = campaignSchema.extend({ sendNow: z.boolean().default(false) }).parse(req.body);
  if (data.audience === "TAG" && !data.tag) throw new HttpError(400, "Pick a tag for this campaign");
  if (data.audience === "SELECTED" && data.customerIds.length === 0) throw new HttpError(400, "Pick at least one customer");
  if (data.scheduledAt && data.scheduledAt.getTime() < Date.now() - 60_000) throw new HttpError(400, "Schedule time is in the past");
  const campaign = await prisma.campaign.create({
    data: { ...data, businessId: b.id, status: data.scheduledAt && !sendNow ? "SCHEDULED" : "DRAFT" },
  });
  if (sendNow) return res.status(201).json(await sendCampaign(campaign.id));
  res.status(201).json(campaign);
});

campaignsRouter.post("/:id/send", async (req, res) => {
  const b = biz(req);
  const c = await prisma.campaign.findFirst({ where: { id: param(req, "id"), businessId: b.id } });
  if (!c) throw notFound("Campaign");
  if (c.status === "SENDING") throw new HttpError(409, "Campaign is already being sent");
  res.json(await sendCampaign(c.id));
});

campaignsRouter.delete("/:id", async (req, res) => {
  const b = biz(req);
  const c = await prisma.campaign.findFirst({ where: { id: param(req, "id"), businessId: b.id } });
  if (!c) throw notFound("Campaign");
  await prisma.campaign.delete({ where: { id: c.id } });
  res.json({ ok: true });
});

// ---------- Automation rules ----------

export const automationsRouter = Router();

automationsRouter.get("/", async (req, res) => {
  const b = biz(req);
  res.json({ rules: await listRules(b.id), providers });
});

automationsRouter.put("/:type", async (req, res) => {
  const b = biz(req);
  const type = z.enum(RULE_TYPES as [string, ...string[]]).parse(param(req, "type"));
  const body = z
    .object({
      enabled: z.boolean().optional(),
      config: z
        .object({
          minDue: z.number().int().min(0).max(1_000_000_000).optional(),
          everyDays: z.number().int().min(1).max(60).optional(),
          channel: z.enum(["WHATSAPP", "CALL"]).optional(),
          callAfter: z.number().int().min(0).max(10).optional(),
          notifyOwner: z.boolean().optional(),
          hour: z.number().int().min(5).max(22).optional(),
          daysAhead: z.number().int().min(1).max(7).optional(),
          minStars: z.number().int().min(1).max(5).optional(),
          autoPost: z.boolean().optional(),
          channels: z.array(z.enum(["FACEBOOK", "INSTAGRAM"])).max(2).optional(),
        })
        .optional(),
    })
    .parse(req.body);
  const rules = await listRules(b.id);
  const rule = rules.find((r) => r.type === type)!;
  await prisma.automationRule.update({
    where: { id: rule.id },
    data: { enabled: body.enabled ?? rule.enabled, config: { ...(rule.config as object), ...(body.config ?? {}) } },
  });
  res.json((await listRules(b.id)).find((r) => r.type === type));
});

/** Run the payment reminder rule immediately for this business (ignores quiet hours and schedule). */
automationsRouter.post("/PAYMENT_REMINDER/run", async (req, res) => {
  const b = biz(req);
  res.json(await runPaymentReminders(b, { ignoreSchedule: true }));
});

// ---------- Message log ----------

export const messagesRouter = Router();

messagesRouter.get("/", async (req, res) => {
  const b = biz(req);
  const { channel, kind } = z
    .object({ channel: z.enum(["WHATSAPP", "CALL", "SMS"]).optional(), kind: z.string().optional() })
    .parse(req.query);
  res.json(
    await prisma.messageLog.findMany({
      where: { businessId: b.id, ...(channel ? { channel } : {}), ...(kind ? { kind } : {}) },
      include: { customer: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
  );
});

// ---------- Store settings helper ----------

export const storeRouter = Router();

storeRouter.get("/", async (req, res) => {
  const b = biz(req);
  const [products, newOrders] = await Promise.all([
    prisma.product.count({ where: { businessId: b.id, active: true, showInStore: true } }),
    prisma.order.count({ where: { businessId: b.id, status: "NEW" } }),
  ]);
  const shareText = `${b.name} ab online hai! 🛍️\nGhar baithe order karein: ${links.store(b)}`;
  res.json({ link: links.store(b), enabled: b.storeEnabled, products, newOrders, shareText, waShare: `https://wa.me/?text=${encodeURIComponent(shareText)}` });
});
