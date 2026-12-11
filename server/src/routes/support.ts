import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { notFound, param } from "../lib/http.js";
import { publicId } from "../lib/ids.js";

export const supportRouter = Router();

const safeAttachmentUrl = z
  .string()
  .max(2_000_000)
  .refine(
    (v) => /^https?:\/\//i.test(v) || /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(v),
    "Attachment must be an http(s) URL or PNG/JPEG/WEBP image",
  );

supportRouter.get("/tickets", async (req, res) => {
  const tickets = await prisma.supportTicket.findMany({
    where: { userId: req.userId },
    orderBy: { updatedAt: "desc" },
    include: {
      business: { select: { id: true, name: true } },
      _count: { select: { messages: { where: { isInternal: false } } } },
    },
  });
  res.json(tickets);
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
  const ticket = await prisma.supportTicket.findFirst({
    where: { id: param(req, "id"), userId: req.userId },
    include: {
      business: { select: { id: true, name: true } },
      messages: {
        where: { isInternal: false },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!ticket) throw notFound("Support ticket");
  res.json(ticket);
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
        status: ticket.status === "RESOLVED" || ticket.status === "CLOSED" || ticket.status === "WAITING_FOR_CUSTOMER" ? "OPEN" : ticket.status,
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
  const updated = await prisma.supportTicket.update({
    where: { id: ticket.id },
    data: { status, resolvedAt: status === "CLOSED" ? new Date() : null },
  });
  res.json(updated);
});
