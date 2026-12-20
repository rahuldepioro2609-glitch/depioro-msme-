import type { Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { SUPPORT_SLA_POLICY_KEY, normalizeSlaPolicy } from "../lib/adminSupportDesk.js";
import { HttpError, notFound, param } from "../lib/http.js";
import { publicId } from "../lib/ids.js";
import {
  KB_ARTICLES_SETTING_KEY,
  KB_CATEGORIES,
  KB_CATEGORY_LABELS,
  KB_WALKTHROUGHS_SETTING_KEY,
  applyKbFeedback,
  computeKbSummary,
  filterKbArticles,
  normalizeKbArticles,
  normalizeWalkthroughs,
} from "../lib/knowledgeBase.js";
import {
  PLATFORM_ANNOUNCEMENTS_KEY,
  PLATFORM_CHANGELOG_KEY,
  PLATFORM_MAINTENANCE_KEY,
  getActivePublicNotices,
  normalizeAnnouncements,
  normalizeChangelog,
  normalizeMaintenanceBanner,
} from "../lib/platformAnnouncements.js";
import {
  enrichCustomerTicketSummary,
  filterCustomerTickets,
  sanitizeCustomerThreadView,
  validateCustomerStatusTransition,
} from "../lib/supportThreads.js";

export const supportRouter = Router();

const safeAttachmentUrl = z
  .string()
  .max(2_000_000)
  .refine(
    (v) => /^https?:\/\//i.test(v) || /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(v),
    "Attachment must be an http(s) URL or PNG/JPEG/WEBP image",
  );

async function loadSlaPolicy() {
  const row = await prisma.systemSetting.findUnique({ where: { key: SUPPORT_SLA_POLICY_KEY } });
  return normalizeSlaPolicy(row?.value);
}

supportRouter.get("/tickets", async (req, res) => {
  const statusFilter = typeof req.query.status === "string" ? req.query.status : "ALL";
  const q = typeof req.query.q === "string" ? req.query.q : "";
  const [policy, tickets] = await Promise.all([
    loadSlaPolicy(),
    prisma.supportTicket.findMany({
      where: { userId: req.userId },
      orderBy: { updatedAt: "desc" },
      include: {
        business: { select: { id: true, name: true } },
        _count: { select: { messages: { where: { isInternal: false } } } },
        messages: {
          where: { isInternal: false },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { isAdmin: true, isInternal: true, body: true, createdAt: true },
        },
      },
    }),
  ]);

  const enriched = tickets.map((t) => enrichCustomerTicketSummary(t, policy));
  res.json(filterCustomerTickets(enriched, { status: statusFilter, q }));
});

supportRouter.post("/tickets", async (req, res) => {
  const body = z
    .object({
      subject: z.string().trim().min(3).max(160),
      category: z.enum(["GENERAL", "BILLING", "INTEGRATIONS", "BUG", "FEATURE"]).default("GENERAL"),
      priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).default("MEDIUM"),
      description: z.string().trim().min(5).max(4000),
      attachmentName: z.string().trim().max(120).optional(),
      attachmentUrl: safeAttachmentUrl.optional(),
    })
    .parse(req.body);

  const ticketNumber = `DEP-${publicId(6).toUpperCase()}`;
  const ticket = await prisma.$transaction(async (tx) => {
    const created = await tx.supportTicket.create({
      data: {
        ticketNumber,
        userId: req.userId!,
        businessId: req.business?.id ?? null,
        subject: body.subject,
        category: body.category,
        priority: body.priority,
        status: "OPEN",
      },
    });
    await tx.supportMessage.create({
      data: {
        ticketId: created.id,
        senderId: req.userId!,
        isAdmin: false,
        isInternal: false,
        body: body.description,
        attachmentName: body.attachmentName,
        attachmentUrl: body.attachmentUrl,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: req.business?.id ?? null,
        action: "SUPPORT_TICKET_CREATED",
        targetType: "SupportTicket",
        targetId: created.id,
        meta: { ticketNumber, category: body.category, priority: body.priority },
      },
    });
    return created;
  });

  res.status(201).json(ticket);
});

supportRouter.get("/tickets/:id", async (req, res) => {
  const [policy, ticket] = await Promise.all([
    loadSlaPolicy(),
    prisma.supportTicket.findFirst({
      where: { id: param(req, "id"), userId: req.userId },
      include: {
        business: { select: { id: true, name: true } },
        messages: {
          where: { isInternal: false },
          orderBy: { createdAt: "asc" },
        },
      },
    }),
  ]);
  if (!ticket) throw notFound("Support ticket");
  res.json(sanitizeCustomerThreadView(ticket, policy));
});

supportRouter.post("/tickets/:id/messages", async (req, res) => {
  const ticket = await prisma.supportTicket.findFirst({ where: { id: param(req, "id"), userId: req.userId } });
  if (!ticket) throw notFound("Support ticket");

  const body = z
    .object({
      body: z.string().trim().min(1).max(4000),
      attachmentName: z.string().trim().max(120).optional(),
      attachmentUrl: safeAttachmentUrl.optional(),
    })
    .parse(req.body);

  const shouldReopen =
    ticket.status === "RESOLVED" || ticket.status === "CLOSED" || ticket.status === "WAITING_FOR_CUSTOMER";
  const nextStatus = shouldReopen ? "OPEN" : ticket.status;

  const msg = await prisma.$transaction(async (tx) => {
    const created = await tx.supportMessage.create({
      data: {
        ticketId: ticket.id,
        senderId: req.userId!,
        isAdmin: false,
        isInternal: false,
        body: body.body,
        attachmentName: body.attachmentName,
        attachmentUrl: body.attachmentUrl,
      },
    });
    await tx.supportTicket.update({
      where: { id: ticket.id },
      data: {
        status: nextStatus,
        resolvedAt: nextStatus === "OPEN" ? null : ticket.resolvedAt,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: ticket.businessId ?? req.business?.id ?? null,
        action: "SUPPORT_TICKET_REPLIED",
        targetType: "SupportTicket",
        targetId: ticket.id,
        meta: { ticketNumber: ticket.ticketNumber, reopened: shouldReopen, hasAttachment: Boolean(body.attachmentUrl) },
      },
    });
    return created;
  });

  res.status(201).json(msg);
});

supportRouter.patch("/tickets/:id/status", async (req, res) => {
  const ticket = await prisma.supportTicket.findFirst({ where: { id: param(req, "id"), userId: req.userId } });
  if (!ticket) throw notFound("Support ticket");
  const { status } = z.object({ status: z.enum(["OPEN", "CLOSED"]) }).parse(req.body);
  const check = validateCustomerStatusTransition(ticket.status, status);
  if (!check.valid) throw new HttpError(400, check.reason);

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.supportTicket.update({
      where: { id: ticket.id },
      data: { status, resolvedAt: status === "CLOSED" ? new Date() : null },
    });
    if (check.changed) {
      await tx.auditLog.create({
        data: {
          actorId: req.userId,
          businessId: ticket.businessId ?? req.business?.id ?? null,
          action: "SUPPORT_TICKET_STATUS_UPDATED",
          targetType: "SupportTicket",
          targetId: ticket.id,
          meta: { ticketNumber: ticket.ticketNumber, from: ticket.status, to: status, reopened: check.reopened },
        },
      });
    }
    return row;
  });

  res.json(updated);
});

// P158 — In-App Knowledge Base & Guided Walkthroughs
async function loadKbData() {
  const rows = await prisma.systemSetting.findMany({
    where: { key: { in: [KB_ARTICLES_SETTING_KEY, KB_WALKTHROUGHS_SETTING_KEY] } },
  });
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    articles: normalizeKbArticles(map.get(KB_ARTICLES_SETTING_KEY)),
    walkthroughs: normalizeWalkthroughs(map.get(KB_WALKTHROUGHS_SETTING_KEY)),
  };
}

supportRouter.get("/kb", async (req, res) => {
  const category = typeof req.query.category === "string" ? req.query.category : "ALL";
  const q = typeof req.query.q === "string" ? req.query.q : "";
  const { articles, walkthroughs } = await loadKbData();
  const summary = computeKbSummary(articles, walkthroughs, { publishedOnly: true });
  const filtered = filterKbArticles(articles, { category, q, includeDrafts: false });
  const categories = KB_CATEGORIES.map((id) => ({
    id,
    label: KB_CATEGORY_LABELS[id],
    count: summary.categoryCounts[id],
  }));
  res.json({ articles: filtered, walkthroughs, categories, summary });
});

supportRouter.post("/kb/:slug/feedback", async (req, res) => {
  const slug = z.string().trim().toLowerCase().max(80).parse(param(req, "slug"));
  const { helpful } = z.object({ helpful: z.boolean() }).parse(req.body);
  const { articles } = await loadKbData();
  const result = applyKbFeedback(articles, slug, helpful);
  if (!result) throw notFound("Knowledge base article");

  await prisma.systemSetting.upsert({
    where: { key: KB_ARTICLES_SETTING_KEY },
    update: { value: result.articles as unknown as Prisma.InputJsonValue, updatedById: req.userId },
    create: { key: KB_ARTICLES_SETTING_KEY, value: result.articles as unknown as Prisma.InputJsonValue, updatedById: req.userId },
  });

  res.json({ ok: true, article: result.updated });
});

// P159 — Platform Announcements, Maintenance Banners & Changelog
supportRouter.get("/announcements", async (req, res) => {
  const [rows, sub] = await Promise.all([
    prisma.systemSetting.findMany({
      where: {
        key: {
          in: [
            PLATFORM_MAINTENANCE_KEY,
            PLATFORM_ANNOUNCEMENTS_KEY,
            PLATFORM_CHANGELOG_KEY,
          ],
        },
      },
    }),
    req.business?.id
      ? prisma.subscription.findUnique({
          where: { businessId: req.business.id },
          include: { plan: { select: { code: true } } },
        })
      : Promise.resolve(null),
  ]);
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const maintenance = normalizeMaintenanceBanner(map.get(PLATFORM_MAINTENANCE_KEY));
  const announcements = normalizeAnnouncements(map.get(PLATFORM_ANNOUNCEMENTS_KEY));
  const changelog = normalizeChangelog(map.get(PLATFORM_CHANGELOG_KEY));
  const planCode = sub?.plan?.code ?? "FREE";

  res.json(
    getActivePublicNotices({
      maintenance,
      announcements,
      changelog,
      planCode,
    }),
  );
});
