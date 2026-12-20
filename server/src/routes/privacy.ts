import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { prisma } from "../db.js";
import {
  buildConsentLogEntry,
  buildPrivacyExportEnvelope,
  CONSENT_PURPOSES,
  evaluateDeletionCascadePlan,
} from "../lib/dataPrivacy.js";
import { HttpError } from "../lib/http.js";

export const privacyRouter = Router();

const consentSchema = z.object({
  purpose: z.enum(CONSENT_PURPOSES),
  granted: z.boolean(),
  policyVersion: z.string().min(1).max(32).default("1.0"),
  source: z.enum(["WEB", "MOBILE", "API", "ONBOARDING"]).default("WEB"),
  businessId: z.string().min(1).max(64).optional(),
});

privacyRouter.get("/export", async (req, res) => {
  const userId = req.userId!;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      role: true,
      emailVerified: true,
      twoFactorEnabled: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  if (!user) throw new HttpError(404, "User not found");

  const memberships = await prisma.workspaceMember.findMany({
    where: { userId },
    select: {
      businessId: true,
      role: true,
      business: { select: { name: true, city: true, category: true } },
    },
  });

  const consents = await prisma.auditLog.findMany({
    where: { actorId: userId, action: "PRIVACY_CONSENT_RECORDED" },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { action: true, meta: true, createdAt: true },
  });

  const envelope = buildPrivacyExportEnvelope({
    userId,
    businessId: req.business?.id,
    sections: { user, memberships, consents },
  });

  await prisma.auditLog.create({
    data: {
      businessId: req.business?.id ?? null,
      actorId: userId,
      action: "PRIVACY_DATA_EXPORTED",
      meta: { checksumPrefix: envelope.checksumSha256.slice(0, 12) },
    },
  });

  res.setHeader("Content-Disposition", `attachment; filename="depioro-data-export-${userId.slice(0, 8)}.json"`);
  res.setHeader("Cache-Control", "no-store");
  res.json(envelope);
});

privacyRouter.get("/consents", async (req, res) => {
  const userId = req.userId!;
  const logs = await prisma.auditLog.findMany({
    where: { actorId: userId, action: "PRIVACY_CONSENT_RECORDED" },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { id: true, meta: true, createdAt: true },
  });
  res.json({ consents: logs });
});

privacyRouter.post("/consents", async (req, res) => {
  const body = consentSchema.parse(req.body);
  const userId = req.userId!;
  const entry = buildConsentLogEntry({
    userId,
    businessId: body.businessId ?? req.business?.id,
    purpose: body.purpose,
    granted: body.granted,
    policyVersion: body.policyVersion,
    source: body.source,
    ip: req.ip,
  });
  const record = await prisma.auditLog.create({
    data: {
      businessId: entry.businessId ?? null,
      actorId: userId,
      action: "PRIVACY_CONSENT_RECORDED",
      meta: entry as unknown as Record<string, string | boolean>,
    },
    select: { id: true, meta: true, createdAt: true },
  });
  res.status(201).json({ consent: record });
});

privacyRouter.post("/deletion-plan", async (req, res) => {
  const userId = req.userId!;
  const owned = await prisma.business.findMany({
    where: { ownerId: userId, archivedAt: null },
    select: {
      id: true,
      _count: {
        select: {
          members: true,
          invoices: true,
        },
      },
    },
  });
  const ownedActiveWorkspaces = owned.length;
  const ownedWorkspacesWithOtherMembers = owned.filter((b) => b._count.members > 1).length;
  const hasTaxInvoices = owned.some((b) => b._count.invoices > 0);
  const plan = evaluateDeletionCascadePlan({
    ownedActiveWorkspaces,
    ownedWorkspacesWithOtherMembers,
    hasTaxInvoices,
  });
  res.json({
    plan,
    retentionNote: config.isProd ? "Production statutory retention applies." : "Non-production environment.",
  });
});
