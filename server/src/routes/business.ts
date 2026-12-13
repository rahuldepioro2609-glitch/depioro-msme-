import { Router } from "express";
import { z } from "zod";
import {
  WORKSPACE_ROLES,
  canAssignWorkspaceRole,
  getWorkspacePermissions,
  sanitizeFeatureOverrides,
  type WorkspaceRole,
} from "@depioro/shared";
import { Prisma } from "@prisma/client";
import { prisma } from "../db.js";
import { computeBusinessActivation } from "../lib/activation.js";
import { mergeActivityEvents, type ActivityCategory } from "../lib/activity.js";
import {
  API_KEY_SCOPE_META,
  API_KEY_SCOPES,
  computeApiKeyExpiry,
  generateApiKey,
  MAX_ACTIVE_API_KEYS_PER_WORKSPACE,
  normalizeApiKeyScopes,
} from "../lib/apiKeys.js";
import { biz, requireAdmin } from "../lib/auth.js";
import {
  assertWorkspaceQuota,
  getWorkspaceEntitlementSnapshot,
  requireWorkspaceFeature,
} from "../lib/entitlements.js";
import {
  normalizeBusinessHours,
  normalizeSocialLinks,
  validateBrandImageDataUrl,
} from "../lib/businessProfile.js";
import { workspaceInviteTemplate } from "../lib/emailTemplates.js";
import { GSTIN_REGEX, STATES } from "../lib/gst.js";
import { HttpError, notFound, param } from "../lib/http.js";
import { publicId, slugify } from "../lib/ids.js";
import {
  buildInviteUrl,
  computeInviteExpiry,
  evaluateInviteEligibility,
  generateInviteToken,
  hashInviteToken,
  INVITE_TTL_DAYS,
} from "../lib/invites.js";
import { normalizePhone } from "../lib/phone.js";
import { requireWorkspacePermission, resolveRequestWorkspaceRole } from "../lib/rbac.js";
import { publicBusiness } from "../lib/serialize.js";
import { isGoogleReviewUrl } from "../lib/reviewLink.js";
import { optional } from "../lib/validate.js";
import {
  AUDIT_CATEGORIES,
  describeAuditEvent,
  formatAuditCsv,
  parseAuditDateRange,
  type AuditCategory,
} from "../lib/workspaceAudit.js";
import {
  deliverSingleWebhook,
  generateWebhookSecret,
  MAX_WEBHOOKS_PER_WORKSPACE,
  normalizeWebhookEvents,
  validateWebhookUrl,
  WEBHOOK_EVENT_META,
  WEBHOOK_EVENTS,
} from "../lib/workspaceWebhooks.js";
import {
  computeRecoveryDaysRemaining,
  computeRecoveryDeadline,
  evaluateArchiveWorkspace,
  evaluateLeaveWorkspace,
  evaluateOwnershipTransfer,
  evaluateRestoreWorkspace,
} from "../lib/workspaceLifecycle.js";
import { email as emailProvider } from "../providers/email.js";
import { listRules } from "../services/automation.js";
import { storeImage } from "../services/images.js";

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
  description: optional(z.string().max(500)),
  websiteUrl: optional(z.string().trim().max(240)),
  branchCode: optional(z.string().trim().max(24).regex(/^[A-Za-z0-9_-]+$/, "Branch code can only use letters, numbers, - and _")),
  branchLabel: optional(z.string().trim().max(80)),
  timezone: z.string().trim().min(2).max(60).optional(),
  businessHours: z.record(z.string(), z.unknown()).nullable().optional(),
  socialLinks: z.record(z.string(), z.unknown()).nullable().optional(),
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
  const activeOwned = user.businesses.filter((b) => !b.archivedAt);
  const maxAllowed = Math.max(1, ...activeOwned.map((b) => b.subscription?.plan.maxBusinesses ?? 1));
  if (activeOwned.length >= maxAllowed) {
    throw new HttpError(402, `Your current plan allows up to ${maxAllowed} active business profile(s). Upgrade in Billing & Plans or archive an unused workspace.`);
  }
  const { ownerName, ...rest } = data;
  if (ownerName) await prisma.user.update({ where: { id: user.id }, data: { name: ownerName } });

  const phone = rest.phone ? normalizePhone(rest.phone) : user.phone;
  if (!phone) throw new HttpError(400, "Business phone number is required");

  const freePlan = await prisma.plan.findUnique({ where: { code: "FREE" } });
  const initialCredits = freePlan?.monthlyCredits ?? 50;
  const { businessHours: rawHours, socialLinks: rawSocial, ...scalarRest } = rest;
  const business = await prisma.business.create({
    data: {
      ...scalarRest,
      ...(rawHours !== undefined
        ? { businessHours: rawHours ? (normalizeBusinessHours(rawHours) as unknown as Prisma.InputJsonValue) : Prisma.JsonNull }
        : {}),
      ...(rawSocial !== undefined
        ? { socialLinks: rawSocial ? (normalizeSocialLinks(rawSocial) as unknown as Prisma.InputJsonValue) : Prisma.JsonNull }
        : {}),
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

businessRouter.get("/invites", requireWorkspacePermission("workspace.team.view"), async (req, res) => {
  const current = biz(req);
  const now = Date.now();
  const rows = await prisma.workspaceInvite.findMany({
    where: { businessId: current.id },
    include: { invitedBy: { select: { id: true, name: true, email: true } } },
    orderBy: { createdAt: "desc" },
    take: 25,
  });
  res.json({
    invites: rows.map((inv) => ({
      id: inv.id,
      email: inv.email,
      role: inv.role,
      status: inv.status === "PENDING" && inv.expiresAt.getTime() <= now ? "EXPIRED" : inv.status,
      expiresAt: inv.expiresAt,
      createdAt: inv.createdAt,
      acceptedAt: inv.acceptedAt,
      invitedBy: inv.invitedBy,
    })),
  });
});

businessRouter.post("/invites", requireWorkspacePermission("workspace.team.manage"), async (req, res) => {
  const current = biz(req);
  const actorRole = resolveRequestWorkspaceRole(req);
  const { email: rawEmail, role } = z
    .object({
      email: z.string().trim().toLowerCase().email("Enter a valid email address").max(120),
      role: z.enum(WORKSPACE_ROLES).default("STAFF"),
    })
    .parse(req.body);

  if (!canAssignWorkspaceRole(actorRole, role as WorkspaceRole)) {
    throw new HttpError(403, `Your role (${actorRole}) cannot invite someone as ${role}.`);
  }
  await assertWorkspaceQuota(current.id, "members");

  const existingUser = await prisma.user.findUnique({ where: { email: rawEmail }, select: { id: true } });
  if (existingUser) {
    if (existingUser.id === current.ownerId) {
      throw new HttpError(409, "This person is already the workspace owner.");
    }
    const existingMember = await prisma.workspaceMember.findUnique({
      where: { businessId_userId: { businessId: current.id, userId: existingUser.id } },
    });
    if (existingMember) {
      throw new HttpError(409, "This person is already a member of this workspace.");
    }
  }

  const now = new Date();
  await prisma.workspaceInvite.updateMany({
    where: { businessId: current.id, email: rawEmail, status: "PENDING" },
    data: { status: "REVOKED", revokedAt: now },
  });

  const rawToken = generateInviteToken();
  const tokenHash = hashInviteToken(rawToken);
  const expiresAt = computeInviteExpiry(now.getTime());
  const invite = await prisma.workspaceInvite.create({
    data: {
      businessId: current.id,
      email: rawEmail,
      role,
      tokenHash,
      invitedById: req.userId!,
      expiresAt,
    },
  });

  const inviteUrl = buildInviteUrl(rawToken);
  const inviter = await prisma.user.findUnique({ where: { id: req.userId! }, select: { name: true, email: true } });
  const tpl = workspaceInviteTemplate({
    businessName: current.name,
    inviterName: inviter?.name || inviter?.email || null,
    role,
    inviteUrl,
    expiresDays: INVITE_TTL_DAYS,
  });
  void emailProvider.send({
    to: rawEmail,
    ...tpl,
    tags: [{ name: "category", value: "workspace_invite" }],
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: current.id,
      action: "WORKSPACE_INVITE_CREATED",
      targetType: "WorkspaceInvite",
      targetId: invite.id,
      meta: { email: rawEmail, role, expiresAt: expiresAt.toISOString() },
      ip: req.ip,
    },
  });

  res.status(201).json({
    invite: {
      id: invite.id,
      email: invite.email,
      role: invite.role,
      status: invite.status,
      expiresAt: invite.expiresAt,
      createdAt: invite.createdAt,
    },
    inviteUrl,
  });
});

businessRouter.delete("/invites/:inviteId", requireWorkspacePermission("workspace.team.manage"), async (req, res) => {
  const current = biz(req);
  const invite = await prisma.workspaceInvite.findFirst({
    where: { id: param(req, "inviteId"), businessId: current.id },
  });
  if (!invite) throw notFound("Invitation");
  if (invite.status !== "PENDING") {
    throw new HttpError(400, "Only pending invitations can be revoked.");
  }
  await prisma.workspaceInvite.update({
    where: { id: invite.id },
    data: { status: "REVOKED", revokedAt: new Date() },
  });
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: current.id,
      action: "WORKSPACE_INVITE_REVOKED",
      targetType: "WorkspaceInvite",
      targetId: invite.id,
      meta: { email: invite.email, role: invite.role },
      ip: req.ip,
    },
  });
  res.json({ ok: true });
});

businessRouter.post("/invites/accept", async (req, res) => {
  const { token } = z.object({ token: z.string().trim().min(16) }).parse(req.body);
  const invite = await prisma.workspaceInvite.findUnique({
    where: { tokenHash: hashInviteToken(token) },
    include: { business: true },
  });
  if (!invite) throw new HttpError(404, "Invitation link is invalid.");
  if (invite.business.archivedAt) {
    throw new HttpError(400, "This workspace has been archived and can no longer accept invitations.");
  }

  const user = await prisma.user.findUniqueOrThrow({
    where: { id: req.userId! },
    select: { id: true, email: true },
  });
  const eligibility = evaluateInviteEligibility({
    status: invite.status,
    expiresAt: invite.expiresAt,
    inviteEmail: invite.email,
    userEmail: user.email,
  });
  if (!eligibility.ok) {
    if (eligibility.code === "EXPIRED" && invite.status === "PENDING") {
      await prisma.workspaceInvite.update({ where: { id: invite.id }, data: { status: "EXPIRED" } });
    }
    throw new HttpError(eligibility.code === "EMAIL_MISMATCH" ? 403 : 400, eligibility.message);
  }

  const now = new Date();
  await prisma.$transaction([
    prisma.workspaceMember.upsert({
      where: { businessId_userId: { businessId: invite.businessId, userId: user.id } },
      update: { role: invite.role },
      create: {
        businessId: invite.businessId,
        userId: user.id,
        role: invite.role,
        invitedById: invite.invitedById,
      },
    }),
    prisma.workspaceInvite.update({
      where: { id: invite.id },
      data: { status: "ACCEPTED", acceptedById: user.id, acceptedAt: now },
    }),
    prisma.user.update({
      where: { id: user.id },
      data: { activeBusinessId: invite.businessId },
    }),
    prisma.auditLog.create({
      data: {
        actorId: user.id,
        businessId: invite.businessId,
        action: "WORKSPACE_INVITE_ACCEPTED",
        targetType: "WorkspaceInvite",
        targetId: invite.id,
        meta: { role: invite.role, invitedById: invite.invitedById },
        ip: req.ip,
      },
    }),
  ]);

  res.json({
    ok: true,
    role: invite.role,
    business: publicBusiness(invite.business, invite.role as WorkspaceRole),
  });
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
  const { ownerName, businessHours: rawHours, socialLinks: rawSocial, websiteUrl: rawWebsite, ...data } = businessSchema.partial().parse(req.body);
  if (ownerName) await prisma.user.update({ where: { id: req.userId }, data: { name: ownerName } });
  if (data.storeSlug && data.storeSlug !== current.storeSlug) {
    const taken = await prisma.business.findFirst({ where: { storeSlug: data.storeSlug, NOT: { id: current.id } } });
    if (taken) throw new HttpError(409, "This store link is already taken");
  }
  let websiteUrl: string | null | undefined = rawWebsite;
  if (typeof rawWebsite === "string" && rawWebsite.trim()) {
    const withScheme = /^https?:\/\//i.test(rawWebsite.trim()) ? rawWebsite.trim() : `https://${rawWebsite.trim()}`;
    try {
      const parsed = new URL(withScheme);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        throw new HttpError(400, "Website must be an http(s) URL.");
      }
      websiteUrl = parsed.toString();
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw new HttpError(400, "Invalid website URL.");
    }
  }
  const updated = await prisma.business.update({
    where: { id: current.id },
    data: {
      ...data,
      ...(websiteUrl !== undefined ? { websiteUrl } : {}),
      ...(rawHours !== undefined
        ? { businessHours: rawHours ? (normalizeBusinessHours(rawHours) as unknown as Prisma.InputJsonValue) : Prisma.JsonNull }
        : {}),
      ...(rawSocial !== undefined
        ? { socialLinks: rawSocial ? (normalizeSocialLinks(rawSocial) as unknown as Prisma.InputJsonValue) : Prisma.JsonNull }
        : {}),
      ...(data.gstin ? { stateCode: data.gstin.slice(0, 2) } : {}),
      ...(data.phone ? { phone: normalizePhone(data.phone) } : {}),
    },
  });
  const changedFields = Object.keys(req.body ?? {}).slice(0, 20);
  void prisma.auditLog
    .create({
      data: {
        actorId: req.userId,
        businessId: current.id,
        action: "WORKSPACE_PROFILE_UPDATED",
        targetType: "Business",
        targetId: current.id,
        meta: { fields: changedFields },
        ip: req.ip,
      },
    })
    .catch(() => {});
  res.json(publicBusiness(updated, resolveRequestWorkspaceRole(req) ?? undefined));
});

businessRouter.post("/brand-asset", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const current = biz(req);
  const { kind, dataUrl } = z
    .object({
      kind: z.enum(["logo", "cover"]),
      dataUrl: z.string().min(32),
    })
    .parse(req.body);
  const { mime, ext, buffer } = validateBrandImageDataUrl(dataUrl);
  const imagePath = `/uploads/brand/${current.id}-${kind}-${publicId(8)}.${ext}`;
  const previousPath = kind === "logo" ? current.logoUrl : current.coverUrl;

  const updated = await prisma.$transaction(async (tx) => {
    if (previousPath && previousPath.startsWith("/uploads/brand/")) {
      await tx.storedImage.deleteMany({ where: { path: previousPath, businessId: current.id } });
    }
    await storeImage(tx, {
      path: imagePath,
      businessId: current.id,
      mime,
      data: buffer,
    });
    const nextBiz = await tx.business.update({
      where: { id: current.id },
      data: kind === "logo" ? { logoUrl: imagePath } : { coverUrl: imagePath },
    });
    await tx.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: current.id,
        action: "WORKSPACE_BRAND_ASSET_UPDATED",
        targetType: "Business",
        targetId: current.id,
        meta: { kind, mime, size: buffer.length },
        ip: req.ip,
      },
    });
    return nextBiz;
  });

  res.json(publicBusiness(updated, resolveRequestWorkspaceRole(req) ?? undefined));
});

businessRouter.delete("/brand-asset/:kind", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const current = biz(req);
  const kind = z.enum(["logo", "cover"]).parse(param(req, "kind"));
  const previousPath = kind === "logo" ? current.logoUrl : current.coverUrl;

  const updated = await prisma.$transaction(async (tx) => {
    if (previousPath && previousPath.startsWith("/uploads/brand/")) {
      await tx.storedImage.deleteMany({ where: { path: previousPath, businessId: current.id } });
    }
    const nextBiz = await tx.business.update({
      where: { id: current.id },
      data: kind === "logo" ? { logoUrl: null } : { coverUrl: null },
    });
    await tx.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: current.id,
        action: "WORKSPACE_BRAND_ASSET_REMOVED",
        targetType: "Business",
        targetId: current.id,
        meta: { kind },
        ip: req.ip,
      },
    });
    return nextBiz;
  });

  res.json(publicBusiness(updated, resolveRequestWorkspaceRole(req) ?? undefined));
});

// ---------- Workspace Lifecycle: Ownership Transfer, Leave, Archive & Restore ----------

businessRouter.post("/transfer-ownership", requireWorkspacePermission("workspace.delete"), async (req, res) => {
  const current = biz(req);
  const { targetUserId, confirmName } = z
    .object({
      targetUserId: z.string().min(1),
      confirmName: z.string().trim().min(1),
    })
    .parse(req.body);

  const targetMember = await prisma.workspaceMember.findUnique({
    where: { businessId_userId: { businessId: current.id, userId: targetUserId } },
    include: { user: { select: { id: true, name: true, email: true } } },
  });

  const check = evaluateOwnershipTransfer({
    currentOwnerId: current.ownerId,
    actorUserId: req.userId!,
    targetUserId,
    targetMemberExists: Boolean(targetMember),
    workspaceArchived: Boolean(current.archivedAt),
    workspaceName: current.name,
    confirmName,
  });
  if (!check.ok) throw new HttpError(check.status, check.message, undefined, { reasonCode: check.code });

  const updated = await prisma.$transaction(async (tx) => {
    const nextBiz = await tx.business.update({
      where: { id: current.id },
      data: { ownerId: targetUserId },
    });
    await tx.workspaceMember.upsert({
      where: { businessId_userId: { businessId: current.id, userId: targetUserId } },
      update: { role: "OWNER" },
      create: { businessId: current.id, userId: targetUserId, role: "OWNER" },
    });
    await tx.workspaceMember.upsert({
      where: { businessId_userId: { businessId: current.id, userId: req.userId! } },
      update: { role: "ADMIN" },
      create: { businessId: current.id, userId: req.userId!, role: "ADMIN" },
    });
    await tx.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: current.id,
        action: "WORKSPACE_OWNERSHIP_TRANSFERRED",
        targetType: "Business",
        targetId: current.id,
        meta: {
          previousOwnerId: req.userId,
          newOwnerId: targetUserId,
          newOwnerEmail: targetMember?.user.email ?? null,
        },
        ip: req.ip,
      },
    });
    return nextBiz;
  });

  res.json({
    ok: true,
    business: publicBusiness(updated, "ADMIN"),
    newOwner: targetMember?.user ?? { id: targetUserId },
  });
});

businessRouter.post("/leave", async (req, res) => {
  const current = biz(req);
  const check = evaluateLeaveWorkspace({
    ownerId: current.ownerId,
    actorUserId: req.userId!,
  });
  if (!check.ok) throw new HttpError(check.status, check.message, undefined, { reasonCode: check.code });

  const membership = await prisma.workspaceMember.findUnique({
    where: { businessId_userId: { businessId: current.id, userId: req.userId! } },
  });
  if (!membership) throw new HttpError(404, "You are not a member of this workspace.");

  const nextWorkspace = (req.businesses ?? []).find((b) => b.id !== current.id) ?? null;
  await prisma.$transaction([
    prisma.workspaceMember.delete({ where: { id: membership.id } }),
    prisma.user.update({
      where: { id: req.userId! },
      data: { activeBusinessId: nextWorkspace?.id ?? null },
    }),
    prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: current.id,
        action: "WORKSPACE_MEMBER_LEFT",
        targetType: "WorkspaceMember",
        targetId: membership.id,
        meta: { previousRole: membership.role },
        ip: req.ip,
      },
    }),
  ]);

  res.json({ ok: true, leftBusinessId: current.id, nextBusinessId: nextWorkspace?.id ?? null });
});

businessRouter.post("/archive", requireWorkspacePermission("workspace.delete"), async (req, res) => {
  const current = biz(req);
  const { confirmName, reason } = z
    .object({
      confirmName: z.string().trim().min(1),
      reason: optional(z.string().trim().max(240)),
    })
    .parse(req.body);

  const check = evaluateArchiveWorkspace({
    ownerId: current.ownerId,
    actorUserId: req.userId!,
    alreadyArchived: Boolean(current.archivedAt),
    workspaceName: current.name,
    confirmName,
  });
  if (!check.ok) throw new HttpError(check.status, check.message, undefined, { reasonCode: check.code });

  const now = new Date();
  const nextWorkspace = (req.businesses ?? []).find((b) => b.id !== current.id) ?? null;

  await prisma.$transaction([
    prisma.business.update({
      where: { id: current.id },
      data: {
        archivedAt: now,
        archivedById: req.userId!,
        archiveReason: reason ?? null,
        storeEnabled: false,
      },
    }),
    prisma.workspaceInvite.updateMany({
      where: { businessId: current.id, status: "PENDING" },
      data: { status: "REVOKED", revokedAt: now },
    }),
    prisma.user.updateMany({
      where: { activeBusinessId: current.id },
      data: { activeBusinessId: null },
    }),
    ...(nextWorkspace
      ? [prisma.user.update({ where: { id: req.userId! }, data: { activeBusinessId: nextWorkspace.id } })]
      : []),
    prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: current.id,
        action: "WORKSPACE_ARCHIVED",
        targetType: "Business",
        targetId: current.id,
        meta: { reason: reason ?? null, recoveryDeadline: computeRecoveryDeadline(now).toISOString() },
        ip: req.ip,
      },
    }),
  ]);

  res.json({
    ok: true,
    archivedBusinessId: current.id,
    archivedAt: now.toISOString(),
    recoveryDeadline: computeRecoveryDeadline(now).toISOString(),
    nextBusinessId: nextWorkspace?.id ?? null,
  });
});

businessRouter.get("/archived", async (req, res) => {
  const rows = await prisma.business.findMany({
    where: { ownerId: req.userId!, archivedAt: { not: null } },
    orderBy: { archivedAt: "desc" },
    select: {
      id: true,
      name: true,
      city: true,
      category: true,
      branchLabel: true,
      archivedAt: true,
      archiveReason: true,
    },
  });
  const nowMs = Date.now();
  res.json({
    workspaces: rows.map((b) => {
      const daysRemaining = b.archivedAt ? computeRecoveryDaysRemaining(b.archivedAt, nowMs) : 0;
      return {
        id: b.id,
        name: b.name,
        city: b.city,
        category: b.category,
        branchLabel: b.branchLabel,
        archivedAt: b.archivedAt,
        archiveReason: b.archiveReason,
        recoveryDeadline: b.archivedAt ? computeRecoveryDeadline(b.archivedAt).toISOString() : null,
        daysRemaining,
        canRestore: daysRemaining > 0,
      };
    }),
  });
});

businessRouter.post("/:id/restore", async (req, res) => {
  const id = param(req, "id");
  const target = await prisma.business.findUnique({ where: { id } });
  if (!target) throw notFound("Workspace");

  const check = evaluateRestoreWorkspace({
    ownerId: target.ownerId,
    actorUserId: req.userId!,
    archivedAt: target.archivedAt,
  });
  if (!check.ok) throw new HttpError(check.status, check.message, undefined, { reasonCode: check.code });

  const owned = await prisma.business.findMany({
    where: { ownerId: req.userId!, archivedAt: null },
    include: { subscription: { include: { plan: true } } },
  });
  const maxAllowed = Math.max(1, ...owned.map((b) => b.subscription?.plan.maxBusinesses ?? 1));
  if (owned.length >= maxAllowed) {
    throw new HttpError(402, `Your current plan allows up to ${maxAllowed} active business profile(s). Upgrade your plan or archive another workspace before restoring.`);
  }

  const restored = await prisma.$transaction(async (tx) => {
    const nextBiz = await tx.business.update({
      where: { id: target.id },
      data: { archivedAt: null, archivedById: null, archiveReason: null },
    });
    await tx.user.update({
      where: { id: req.userId! },
      data: { activeBusinessId: target.id },
    });
    await tx.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: target.id,
        action: "WORKSPACE_RESTORED",
        targetType: "Business",
        targetId: target.id,
        ip: req.ip,
      },
    });
    return nextBiz;
  });

  res.json(publicBusiness(restored, "OWNER"));
});

// ---------- Workspace Governance Audit Trail & Compliance Export ----------

businessRouter.get("/audit-logs", requireWorkspacePermission("workspace.team.view"), async (req, res) => {
  const current = biz(req);
  const limit = Math.min(Math.max(Number(req.query.limit) || 25, 1), 100);
  const rawCategory = typeof req.query.category === "string" ? req.query.category.toUpperCase() : "ALL";
  const category = (AUDIT_CATEGORIES.includes(rawCategory as AuditCategory) ? rawCategory : "ALL") as AuditCategory;
  const actorId = typeof req.query.actorId === "string" && req.query.actorId.trim() ? req.query.actorId.trim() : undefined;
  const search = typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";
  const cursor = typeof req.query.cursor === "string" && req.query.cursor.trim() ? req.query.cursor.trim() : undefined;
  const { fromDate, toDate, error } = parseAuditDateRange(
    typeof req.query.from === "string" ? req.query.from : undefined,
    typeof req.query.to === "string" ? req.query.to : undefined,
  );
  if (error) throw new HttpError(400, error);

  const where: Prisma.AuditLogWhereInput = {
    businessId: current.id,
    ...(actorId ? { actorId } : {}),
    ...(fromDate || toDate
      ? { createdAt: { ...(fromDate ? { gte: fromDate } : {}), ...(toDate ? { lte: toDate } : {}) } }
      : {}),
  };

  const fetchTake = category === "ALL" && !search ? limit + 1 : Math.min(limit * 4, 250);
  const rows = await prisma.auditLog.findMany({
    where,
    include: { actor: { select: { id: true, name: true, email: true, avatarUrl: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    take: fetchTake,
  });

  const formatted = rows.map(describeAuditEvent).filter((ev) => {
    if (category !== "ALL" && ev.category !== category) return false;
    if (search) {
      const haystack = `${ev.action} ${ev.label} ${ev.summary} ${ev.actor?.name ?? ""} ${ev.actor?.email ?? ""} ${ev.targetType ?? ""}`.toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  });

  const hasMore = formatted.length > limit;
  const items = hasMore ? formatted.slice(0, limit) : formatted;
  const nextCursor = hasMore ? items[items.length - 1]?.id ?? null : null;
  const total = await prisma.auditLog.count({ where });

  res.json({
    items,
    nextCursor,
    total,
    categories: AUDIT_CATEGORIES,
  });
});

businessRouter.get("/audit-logs/export", requireWorkspacePermission("workspace.team.manage"), requireWorkspaceFeature("workspace.audit_export"), async (req, res) => {
  const current = biz(req);
  const format = req.query.format === "json" ? "json" : "csv";
  const rawCategory = typeof req.query.category === "string" ? req.query.category.toUpperCase() : "ALL";
  const category = (AUDIT_CATEGORIES.includes(rawCategory as AuditCategory) ? rawCategory : "ALL") as AuditCategory;
  const actorId = typeof req.query.actorId === "string" && req.query.actorId.trim() ? req.query.actorId.trim() : undefined;
  const { fromDate, toDate, error } = parseAuditDateRange(
    typeof req.query.from === "string" ? req.query.from : undefined,
    typeof req.query.to === "string" ? req.query.to : undefined,
  );
  if (error) throw new HttpError(400, error);

  const rows = await prisma.auditLog.findMany({
    where: {
      businessId: current.id,
      ...(actorId ? { actorId } : {}),
      ...(fromDate || toDate
        ? { createdAt: { ...(fromDate ? { gte: fromDate } : {}), ...(toDate ? { lte: toDate } : {}) } }
        : {}),
    },
    include: { actor: { select: { id: true, name: true, email: true, avatarUrl: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 1000,
  });

  const events = rows.map(describeAuditEvent).filter((ev) => (category === "ALL" ? true : ev.category === category));

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: current.id,
      action: "WORKSPACE_AUDIT_EXPORTED",
      targetType: "AuditLog",
      targetId: current.id,
      meta: { format, category, count: events.length },
      ip: req.ip,
    },
  });

  const dateStamp = new Date().toISOString().slice(0, 10);
  const safeSlug = current.storeSlug.replace(/[^a-z0-9-]/gi, "-");
  if (format === "json") {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="depioro-audit-${safeSlug}-${dateStamp}.json"`);
    res.send(JSON.stringify({ businessId: current.id, businessName: current.name, exportedAt: new Date().toISOString(), count: events.length, events }, null, 2));
    return;
  }

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="depioro-audit-${safeSlug}-${dateStamp}.csv"`);
  res.send(formatAuditCsv(events));
});

// ---------- Workspace API Keys (Scoped Automation Tokens & Rotation) ----------

businessRouter.get("/api-keys", requireWorkspacePermission("workspace.team.view"), async (req, res) => {
  const current = biz(req);
  const now = Date.now();
  const rows = await prisma.workspaceApiKey.findMany({
    where: { businessId: current.id },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      keyPrefix: true,
      scopes: true,
      lastUsedAt: true,
      lastUsedIp: true,
      expiresAt: true,
      revokedAt: true,
      createdAt: true,
    },
  });
  res.json({
    scopes: API_KEY_SCOPES.map((scope) => ({ scope, ...API_KEY_SCOPE_META[scope] })),
    apiKeys: rows.map((k) => ({
      ...k,
      status: k.revokedAt ? "REVOKED" : k.expiresAt && k.expiresAt.getTime() <= now ? "EXPIRED" : "ACTIVE",
    })),
  });
});

businessRouter.post("/api-keys", requireWorkspacePermission("workspace.team.manage"), async (req, res) => {
  const current = biz(req);
  const body = z
    .object({
      name: z.string().trim().min(2, "Key name must be at least 2 characters").max(60),
      scopes: z.array(z.string()).min(1, "Select at least one permission scope"),
      expiresInDays: z.number().int().min(1).max(365).nullable().optional(),
    })
    .parse(req.body);

  const { scopes, invalid } = normalizeApiKeyScopes(body.scopes);
  if (invalid.length > 0 || scopes.length === 0) {
    throw new HttpError(400, `Invalid API key scope(s): ${invalid.join(", ") || "none selected"}`);
  }

  await assertWorkspaceQuota(current.id, "apiKeys");
  const activeCount = await prisma.workspaceApiKey.count({
    where: { businessId: current.id, revokedAt: null },
  });
  if (activeCount >= MAX_ACTIVE_API_KEYS_PER_WORKSPACE) {
    throw new HttpError(400, `Maximum of ${MAX_ACTIVE_API_KEYS_PER_WORKSPACE} active API keys per workspace reached. Revoke an unused key first.`);
  }

  const { rawKey, keyPrefix, keyHash } = generateApiKey();
  const expiresAt = computeApiKeyExpiry(body.expiresInDays ?? null);

  const created = await prisma.workspaceApiKey.create({
    data: {
      businessId: current.id,
      name: body.name,
      keyPrefix,
      keyHash,
      scopes,
      createdById: req.userId,
      expiresAt,
    },
    select: {
      id: true,
      name: true,
      keyPrefix: true,
      scopes: true,
      expiresAt: true,
      createdAt: true,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: current.id,
      action: "WORKSPACE_API_KEY_CREATED",
      targetType: "WorkspaceApiKey",
      targetId: created.id,
      meta: { name: created.name, keyPrefix: created.keyPrefix, scopes },
      ip: req.ip,
    },
  });

  res.status(201).json({ apiKey: { ...created, status: "ACTIVE" }, rawKey });
});

businessRouter.post("/api-keys/:keyId/rotate", requireWorkspacePermission("workspace.team.manage"), async (req, res) => {
  const current = biz(req);
  const existing = await prisma.workspaceApiKey.findFirst({
    where: { id: param(req, "keyId"), businessId: current.id },
  });
  if (!existing) throw notFound("API key");
  if (existing.revokedAt) throw new HttpError(400, "Cannot rotate a revoked API key.");

  const { rawKey, keyPrefix, keyHash } = generateApiKey();
  const now = new Date();
  const remainingMs = existing.expiresAt ? Math.max(existing.expiresAt.getTime() - now.getTime(), 30 * 86_400_000) : null;
  const nextExpiresAt = remainingMs ? new Date(now.getTime() + remainingMs) : null;

  const rotated = await prisma.$transaction(async (tx) => {
    await tx.workspaceApiKey.update({
      where: { id: existing.id },
      data: { revokedAt: now },
    });
    const nextKey = await tx.workspaceApiKey.create({
      data: {
        businessId: current.id,
        name: existing.name,
        keyPrefix,
        keyHash,
        scopes: existing.scopes,
        createdById: req.userId,
        expiresAt: nextExpiresAt,
      },
      select: {
        id: true,
        name: true,
        keyPrefix: true,
        scopes: true,
        expiresAt: true,
        createdAt: true,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: current.id,
        action: "WORKSPACE_API_KEY_ROTATED",
        targetType: "WorkspaceApiKey",
        targetId: nextKey.id,
        meta: { name: existing.name, previousKeyPrefix: existing.keyPrefix, newKeyPrefix: nextKey.keyPrefix },
        ip: req.ip,
      },
    });
    return nextKey;
  });

  res.status(201).json({ apiKey: { ...rotated, status: "ACTIVE" }, rawKey });
});

businessRouter.delete("/api-keys/:keyId", requireWorkspacePermission("workspace.team.manage"), async (req, res) => {
  const current = biz(req);
  const existing = await prisma.workspaceApiKey.findFirst({
    where: { id: param(req, "keyId"), businessId: current.id },
  });
  if (!existing) throw notFound("API key");
  if (existing.revokedAt) {
    res.json({ ok: true });
    return;
  }
  await prisma.workspaceApiKey.update({
    where: { id: existing.id },
    data: { revokedAt: new Date() },
  });
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: current.id,
      action: "WORKSPACE_API_KEY_REVOKED",
      targetType: "WorkspaceApiKey",
      targetId: existing.id,
      meta: { name: existing.name, keyPrefix: existing.keyPrefix },
      ip: req.ip,
    },
  });
  res.json({ ok: true });
});

// ---------- Workspace Outbound Webhooks, HMAC Signing & Delivery Logs ----------

businessRouter.get("/webhooks", requireWorkspacePermission("workspace.team.view"), async (req, res) => {
  const current = biz(req);
  const rows = await prisma.workspaceWebhook.findMany({
    where: { businessId: current.id },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      url: true,
      events: true,
      secretPrefix: true,
      enabled: true,
      failureCount: true,
      lastTriggeredAt: true,
      lastStatusCode: true,
      createdAt: true,
      _count: { select: { deliveries: true } },
    },
  });
  res.json({
    events: WEBHOOK_EVENTS.map((event) => ({ event, ...WEBHOOK_EVENT_META[event] })),
    webhooks: rows,
  });
});

businessRouter.post("/webhooks", requireWorkspacePermission("workspace.team.manage"), async (req, res) => {
  const current = biz(req);
  const body = z
    .object({
      name: z.string().trim().min(2, "Webhook name must be at least 2 characters").max(60),
      url: z.string().trim().min(10).max(500),
      events: z.array(z.string()).min(1, "Select at least one webhook event"),
    })
    .parse(req.body);

  const safeUrl = validateWebhookUrl(body.url);
  const { events, invalid } = normalizeWebhookEvents(body.events);
  if (invalid.length > 0 || events.length === 0) {
    throw new HttpError(400, `Invalid webhook event(s): ${invalid.join(", ") || "none selected"}`);
  }

  await assertWorkspaceQuota(current.id, "webhooks");
  const existingCount = await prisma.workspaceWebhook.count({ where: { businessId: current.id } });
  if (existingCount >= MAX_WEBHOOKS_PER_WORKSPACE) {
    throw new HttpError(400, `Maximum of ${MAX_WEBHOOKS_PER_WORKSPACE} webhooks per workspace reached.`);
  }

  const { rawSecret, secretPrefix, secretEncrypted } = generateWebhookSecret();
  const created = await prisma.workspaceWebhook.create({
    data: {
      businessId: current.id,
      name: body.name,
      url: safeUrl,
      events,
      secretEncrypted,
      secretPrefix,
      createdById: req.userId,
    },
    select: {
      id: true,
      name: true,
      url: true,
      events: true,
      secretPrefix: true,
      enabled: true,
      failureCount: true,
      createdAt: true,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: current.id,
      action: "WORKSPACE_WEBHOOK_CREATED",
      targetType: "WorkspaceWebhook",
      targetId: created.id,
      meta: { name: created.name, url: created.url, events },
      ip: req.ip,
    },
  });

  res.status(201).json({ webhook: created, signingSecret: rawSecret });
});

businessRouter.patch("/webhooks/:webhookId", requireWorkspacePermission("workspace.team.manage"), async (req, res) => {
  const current = biz(req);
  const existing = await prisma.workspaceWebhook.findFirst({
    where: { id: param(req, "webhookId"), businessId: current.id },
  });
  if (!existing) throw notFound("Webhook");

  const body = z
    .object({
      name: z.string().trim().min(2).max(60).optional(),
      url: z.string().trim().min(10).max(500).optional(),
      events: z.array(z.string()).min(1).optional(),
      enabled: z.boolean().optional(),
    })
    .parse(req.body);

  let nextUrl = existing.url;
  if (body.url !== undefined) nextUrl = validateWebhookUrl(body.url);
  let nextEvents = existing.events;
  if (body.events !== undefined) {
    const { events, invalid } = normalizeWebhookEvents(body.events);
    if (invalid.length > 0 || events.length === 0) {
      throw new HttpError(400, `Invalid webhook event(s): ${invalid.join(", ")}`);
    }
    nextEvents = events;
  }

  const updated = await prisma.workspaceWebhook.update({
    where: { id: existing.id },
    data: {
      ...(body.name !== undefined ? { name: body.name } : {}),
      url: nextUrl,
      events: nextEvents,
      ...(body.enabled !== undefined ? { enabled: body.enabled, ...(body.enabled ? { failureCount: 0 } : {}) } : {}),
    },
    select: {
      id: true,
      name: true,
      url: true,
      events: true,
      secretPrefix: true,
      enabled: true,
      failureCount: true,
      lastTriggeredAt: true,
      lastStatusCode: true,
      createdAt: true,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: current.id,
      action: "WORKSPACE_WEBHOOK_UPDATED",
      targetType: "WorkspaceWebhook",
      targetId: updated.id,
      meta: { name: updated.name, enabled: updated.enabled },
      ip: req.ip,
    },
  });

  res.json({ webhook: updated });
});

businessRouter.post("/webhooks/:webhookId/test", requireWorkspacePermission("workspace.team.manage"), async (req, res) => {
  const current = biz(req);
  const hook = await prisma.workspaceWebhook.findFirst({
    where: { id: param(req, "webhookId"), businessId: current.id },
  });
  if (!hook) throw notFound("Webhook");
  const delivery = await deliverSingleWebhook(hook, "webhook.test", {
    message: "Test event from DEPIORO AI",
    businessName: current.name,
    triggeredBy: req.userId,
  });
  res.json({ delivery });
});

businessRouter.get("/webhooks/:webhookId/deliveries", requireWorkspacePermission("workspace.team.view"), async (req, res) => {
  const current = biz(req);
  const hook = await prisma.workspaceWebhook.findFirst({
    where: { id: param(req, "webhookId"), businessId: current.id },
    select: { id: true },
  });
  if (!hook) throw notFound("Webhook");
  const deliveries = await prisma.webhookDelivery.findMany({
    where: { webhookId: hook.id, businessId: current.id },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: {
      id: true,
      event: true,
      statusCode: true,
      ok: true,
      durationMs: true,
      error: true,
      createdAt: true,
    },
  });
  res.json({ deliveries });
});

businessRouter.delete("/webhooks/:webhookId", requireWorkspacePermission("workspace.team.manage"), async (req, res) => {
  const current = biz(req);
  const existing = await prisma.workspaceWebhook.findFirst({
    where: { id: param(req, "webhookId"), businessId: current.id },
    select: { id: true, name: true, url: true },
  });
  if (!existing) throw notFound("Webhook");
  await prisma.workspaceWebhook.delete({ where: { id: existing.id } });
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: current.id,
      action: "WORKSPACE_WEBHOOK_DELETED",
      targetType: "WorkspaceWebhook",
      targetId: existing.id,
      meta: { name: existing.name, url: existing.url },
      ip: req.ip,
    },
  });
  res.json({ ok: true });
});

// ---------- Workspace Feature Flags, Plan Entitlements & Quotas ----------

businessRouter.get("/entitlements", async (req, res) => {
  const current = biz(req);
  const snapshot = await getWorkspaceEntitlementSnapshot(current.id);
  res.json(snapshot);
});

businessRouter.patch("/feature-overrides", requireAdmin, async (req, res) => {
  const current = biz(req);
  const body = z
    .object({
      overrides: z.record(z.string(), z.boolean()).nullable(),
    })
    .parse(req.body);

  const clean = body.overrides ? sanitizeFeatureOverrides(body.overrides) : {};
  await prisma.business.update({
    where: { id: current.id },
    data: {
      featureOverrides: Object.keys(clean).length > 0 ? (clean as Prisma.InputJsonValue) : Prisma.JsonNull,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: current.id,
      action: "WORKSPACE_FEATURE_FLAGS_UPDATED",
      targetType: "Business",
      targetId: current.id,
      meta: { overrides: clean },
      ip: req.ip,
    },
  });

  const snapshot = await getWorkspaceEntitlementSnapshot(current.id);
  res.json(snapshot);
});


