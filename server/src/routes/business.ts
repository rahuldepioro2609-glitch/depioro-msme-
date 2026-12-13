import { Router } from "express";
import { z } from "zod";
import {
  WORKSPACE_ROLES,
  canAssignWorkspaceRole,
  getWorkspacePermissions,
  type WorkspaceRole,
} from "@depioro/shared";
import { prisma } from "../db.js";
import { computeBusinessActivation } from "../lib/activation.js";
import { mergeActivityEvents, type ActivityCategory } from "../lib/activity.js";
import { biz } from "../lib/auth.js";
import { GSTIN_REGEX, STATES } from "../lib/gst.js";
import { HttpError, notFound, param } from "../lib/http.js";
import { publicId, slugify } from "../lib/ids.js";
import { normalizePhone } from "../lib/phone.js";
import { requireWorkspacePermission, resolveRequestWorkspaceRole } from "../lib/rbac.js";
import { publicBusiness } from "../lib/serialize.js";
import { isGoogleReviewUrl } from "../lib/reviewLink.js";
import { optional } from "../lib/validate.js";
import { listRules } from "../services/automation.js";

export const businessRouter = Router();

const stateCode = z.string().refine((c) => STATES.some((s) => s.code === c), "Invalid state");

const businessSchema = z.object({
  name: z.string().trim().min(2).max(80),
  ownerName: z.string().trim().max(60).optional(),
  category: optional(z.string().max(60)),
  phone: z.string().optional(),
  email: optional(z.string().email().max(120)),
  address: optional(z.string().max(300)),
  city: optional(z.string().max(60)),
  stateCode: stateCode.default("08"),
  pincode: optional(z.string().regex(/^\d{6}$/, "Pincode must be 6 digits")),
  gstin: z.preprocess(
    (v) => (typeof v === "string" ? v.trim().toUpperCase() || null : v),
    z.string().regex(GSTIN_REGEX, "Invalid GSTIN (15 characters, e.g. 08ABCDE1234F1Z5)").nullable().optional(),
  ),
  upiId: optional(z.string().regex(/^[\w.\-]{2,}@[a-zA-Z]{2,}$/, "Invalid UPI ID (example: name@okaxis)")),
  invoicePrefix: z.string().trim().min(1).max(10).optional(),
  invoiceTerms: optional(z.string().max(500)),
  storeSlug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]{3,40}$/, "Store link can use a-z, 0-9 and -")
    .optional(),
  storeEnabled: z.boolean().optional(),
  storeTagline: optional(z.string().max(120)),
  storeDeliveryNote: optional(z.string().max(300)),
  googleReviewUrl: optional(z.string().trim().max(500).refine(isGoogleReviewUrl, "Paste your Google review link (it starts with https://g.page/ or https://search.google.com/)")),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

async function uniqueSlug(base: string, excludeId?: string) {
  let slug = slugify(base);
  for (let i = 0; i < 5; i++) {
    const taken = await prisma.business.findFirst({ where: { storeSlug: slug, NOT: excludeId ? { id: excludeId } : undefined } });
    if (!taken) return slug;
    slug = `${slugify(base)}-${publicId(4)}`;
  }
  return `${slugify(base)}-${publicId(8)}`;
}

/** Create a business profile (onboarding or adding another business) and switch to it. */
businessRouter.post("/", async (req, res) => {
  const data = businessSchema.parse(req.body);
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: req.userId },
    include: { businesses: { include: { subscription: { include: { plan: true } } } } },
  });
  const maxAllowed = Math.max(1, ...user.businesses.map((b) => b.subscription?.plan.maxBusinesses ?? 1));
  if (user.businesses.length >= maxAllowed) {
    throw new HttpError(402, `Your current plan allows up to ${maxAllowed} business profile(s). Upgrade in Billing & Plans to add more.`);
  }
  const { ownerName, ...rest } = data;
  if (ownerName) await prisma.user.update({ where: { id: user.id }, data: { name: ownerName } });

  const phone = rest.phone ? normalizePhone(rest.phone) : user.phone;
  if (!phone) throw new HttpError(400, "Business phone number is required");

  const freePlan = await prisma.plan.findUnique({ where: { code: "FREE" } });
  const initialCredits = freePlan?.monthlyCredits ?? 50;
  const business = await prisma.business.create({
    data: {
      ...rest,
      // GSTIN's first two digits are the state code
      stateCode: rest.gstin ? rest.gstin.slice(0, 2) : rest.stateCode,
      phone,
      ownerId: user.id,
      aiCredits: initialCredits,
      storeSlug: await uniqueSlug(rest.storeSlug ?? rest.name),
      invoicePrefix: rest.invoicePrefix ?? (rest.name.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() || "INV"),
    },
  });
  if (freePlan) {
    const now = new Date();
    await prisma.subscription.create({
      data: {
        businessId: business.id,
        planId: freePlan.id,
        billingCycle: "MONTHLY",
        status: "ACTIVE",
        currentPeriodStart: now,
        currentPeriodEnd: new Date(now.getTime() + 30 * 86400_000),
      },
    });
    await prisma.aiCreditLedger.create({
      data: { businessId: business.id, delta: initialCredits, balanceAfter: initialCredits, reason: "PLAN_GRANT", meta: { planCode: "FREE" } },
    });
  }
  await prisma.workspaceMember.upsert({
    where: { businessId_userId: { businessId: business.id, userId: user.id } },
    update: { role: "OWNER" },
    create: { businessId: business.id, userId: user.id, role: "OWNER" },
  });
  await prisma.user.update({ where: { id: user.id }, data: { activeBusinessId: business.id } });
  await listRules(business.id); // create default automation rules
  res.status(201).json(publicBusiness(business, "OWNER"));
});

businessRouter.get("/list", (req, res) => {
  const roles = req.workspaceRoles ?? {};
  res.json((req.businesses ?? []).map((b) => publicBusiness(b, roles[b.id] ?? (b.ownerId === req.userId ? "OWNER" : undefined))));
});

businessRouter.post("/switch", async (req, res) => {
  const { businessId } = z.object({ businessId: z.string().min(1) }).parse(req.body);
  const target = (req.businesses ?? []).find((b) => b.id === businessId);
  if (!target) throw new HttpError(404, "Business not found");
  await prisma.user.update({ where: { id: req.userId }, data: { activeBusinessId: target.id } });
  const role = req.workspaceRoles?.[target.id] ?? (target.ownerId === req.userId ? "OWNER" : undefined);
  res.json(publicBusiness(target, role));
});

businessRouter.get("/", (req, res) => {
  const current = biz(req);
  res.json(publicBusiness(current, resolveRequestWorkspaceRole(req) ?? undefined));
});

businessRouter.get("/permissions", (req, res) => {
  const current = biz(req);
  const role = resolveRequestWorkspaceRole(req) ?? "VIEWER";
  res.json({
    businessId: current.id,
    role,
    permissions: getWorkspacePermissions(role),
  });
});

businessRouter.get("/members", requireWorkspacePermission("workspace.team.view"), async (req, res) => {
  const current = biz(req);
  const myRole = resolveRequestWorkspaceRole(req) ?? "VIEWER";
  await prisma.workspaceMember.upsert({
    where: { businessId_userId: { businessId: current.id, userId: current.ownerId } },
    update: { role: "OWNER" },
    create: { businessId: current.id, userId: current.ownerId, role: "OWNER" },
  });
  const rows = await prisma.workspaceMember.findMany({
    where: { businessId: current.id },
    include: {
      user: {
        select: { id: true, name: true, email: true, phone: true, avatarUrl: true, twoFactorEnabled: true },
      },
    },
    orderBy: { joinedAt: "asc" },
  });
  res.json({
    myRole,
    permissions: getWorkspacePermissions(myRole),
    members: rows.map((m) => ({
      id: m.id,
      userId: m.userId,
      role: m.role,
      isOwner: m.userId === current.ownerId,
      isCurrentUser: m.userId === req.userId,
      joinedAt: m.joinedAt,
      user: m.user,
    })),
  });
});

businessRouter.patch("/members/:memberId", requireWorkspacePermission("workspace.team.manage"), async (req, res) => {
  const current = biz(req);
  const actorRole = resolveRequestWorkspaceRole(req);
  const { role } = z.object({ role: z.enum(WORKSPACE_ROLES) }).parse(req.body);
  const member = await prisma.workspaceMember.findFirst({
    where: { id: param(req, "memberId"), businessId: current.id },
  });
  if (!member) throw notFound("Workspace member");
  if (member.userId === current.ownerId) {
    throw new HttpError(400, "The workspace owner's role cannot be changed here.");
  }
  if (!canAssignWorkspaceRole(actorRole, role as WorkspaceRole)) {
    throw new HttpError(403, `Your role (${actorRole}) cannot assign the ${role} role.`);
  }
  if (actorRole === "ADMIN" && member.role === "ADMIN") {
    throw new HttpError(403, "Only the workspace owner can modify another Admin.");
  }
  const updated = await prisma.workspaceMember.update({
    where: { id: member.id },
    data: { role },
  });
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: current.id,
      action: "WORKSPACE_MEMBER_ROLE_UPDATED",
      targetType: "WorkspaceMember",
      targetId: member.id,
      meta: { targetUserId: member.userId, fromRole: member.role, toRole: role },
      ip: req.ip,
    },
  });
  res.json({ id: updated.id, userId: updated.userId, role: updated.role });
});

businessRouter.delete("/members/:memberId", requireWorkspacePermission("workspace.team.manage"), async (req, res) => {
  const current = biz(req);
  const actorRole = resolveRequestWorkspaceRole(req);
  const member = await prisma.workspaceMember.findFirst({
    where: { id: param(req, "memberId"), businessId: current.id },
  });
  if (!member) throw notFound("Workspace member");
  if (member.userId === current.ownerId) {
    throw new HttpError(400, "The workspace owner cannot be removed.");
  }
  if (actorRole === "ADMIN" && member.role === "ADMIN") {
    throw new HttpError(403, "Only the workspace owner can remove another Admin.");
  }
  await prisma.workspaceMember.delete({ where: { id: member.id } });
  await prisma.user.updateMany({
    where: { id: member.userId, activeBusinessId: current.id },
    data: { activeBusinessId: null },
  });
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: current.id,
      action: "WORKSPACE_MEMBER_REMOVED",
      targetType: "WorkspaceMember",
      targetId: member.id,
      meta: { targetUserId: member.userId, removedRole: member.role },
      ip: req.ip,
    },
  });
  res.json({ ok: true });
});

businessRouter.get("/activation", async (req, res) => {
  const current = biz(req);
  const pub = publicBusiness(current);
  const [customerCount, productCount, socialPostCount, campaignCount] = await Promise.all([
    prisma.customer.count({ where: { businessId: current.id } }),
    prisma.product.count({ where: { businessId: current.id } }),
    prisma.socialPost.count({ where: { businessId: current.id } }),
    prisma.campaign.count({ where: { businessId: current.id } }),
  ]);
  const snapshot = computeBusinessActivation({
    hasProfileBasics: Boolean(current.name && current.category && current.city && (current.phone || current.address)),
    hasGoogleConnected: Boolean(pub.gbpConnected || current.googleReviewUrl),
    customerCount,
    productCount,
    socialPostCount,
    campaignCount,
    storeEnabled: Boolean(current.storeEnabled),
    hasStoreSlug: Boolean(current.storeSlug),
  });
  res.json(snapshot);
});

businessRouter.get("/activity", async (req, res) => {
  const current = biz(req);
  const limit = Math.min(Math.max(Number(req.query.limit) || 25, 1), 50);
  const rawType = typeof req.query.type === "string" ? req.query.type.toUpperCase() : "ALL";
  const allowed = new Set(["ALL", "ORDER", "CUSTOMER", "POST", "CAMPAIGN", "REVIEW", "CREDIT"]);
  const category = (allowed.has(rawType) ? rawType : "ALL") as ActivityCategory | "ALL";

  const [orders, customers, posts, campaigns, reviews, credits] = await Promise.all([
    prisma.order.findMany({
      where: { businessId: current.id },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, number: true, customerName: true, total: true, status: true, createdAt: true },
    }),
    prisma.customer.findMany({
      where: { businessId: current.id },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, name: true, phone: true, createdAt: true },
    }),
    prisma.socialPost.findMany({
      where: { businessId: current.id },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, headline: true, kind: true, status: true, createdAt: true },
    }),
    prisma.campaign.findMany({
      where: { businessId: current.id },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, name: true, status: true, sentCount: true, createdAt: true },
    }),
    prisma.googleReview.findMany({
      where: { businessId: current.id },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, author: true, rating: true, replyStatus: true, createdAt: true },
    }),
    prisma.aiCreditLedger.findMany({
      where: { businessId: current.id },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, delta: true, balanceAfter: true, reason: true, createdAt: true },
    }),
  ]);

  const events = mergeActivityEvents({ orders, customers, posts, campaigns, reviews, credits }, { category, limit });
  res.json({ events });
});

businessRouter.put("/", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const current = biz(req);
  const { ownerName, ...data } = businessSchema.partial().parse(req.body);
  if (ownerName) await prisma.user.update({ where: { id: req.userId }, data: { name: ownerName } });
  if (data.storeSlug && data.storeSlug !== current.storeSlug) {
    const taken = await prisma.business.findFirst({ where: { storeSlug: data.storeSlug, NOT: { id: current.id } } });
    if (taken) throw new HttpError(409, "This store link is already taken");
  }
  const updated = await prisma.business.update({
    where: { id: current.id },
    data: {
      ...data,
      ...(data.gstin ? { stateCode: data.gstin.slice(0, 2) } : {}),
      ...(data.phone ? { phone: normalizePhone(data.phone) } : {}),
    },
  });
  res.json(publicBusiness(updated, resolveRequestWorkspaceRole(req) ?? undefined));
});
