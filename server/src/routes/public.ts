import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { getOpenStatus } from "../lib/businessProfile.js";
import { buildLocalSeoSchemaBundle } from "../lib/localSchema.js";
import { HttpError, notFound, param } from "../lib/http.js";
import { evaluateInviteEligibility, hashInviteToken, maskInviteEmail } from "../lib/invites.js";
import { normalizePhone } from "../lib/phone.js";
import { evaluateFunnelRating } from "../lib/reviewFunnel.js";
import { reviewLinkOf } from "../lib/reviewLink.js";
import {
  buildReviewWidgetPayload,
  normalizeReviewWidgetConfig,
  renderReviewWidgetHtml,
  renderTrustBadgeSvg,
} from "../lib/reviewWidget.js";
import {
  buildLinkInBioPayload,
  normalizeEvergreenPolicy,
  SOCIAL_EVERGREEN_RULE_TYPE,
} from "../lib/socialEvergreen.js";
import { CRM_CAPTURE_CHANNELS, verifyCaptureWebhookSecret } from "../lib/crmLeadCapture.js";
import {
  CRM_TASKS_RULE_TYPE,
  buildFollowUpIcsCalendar,
  normalizeTasksStore,
  verifyCalendarFeedToken,
} from "../lib/crmFollowUpTasks.js";
import { captureLeadIntoCrm, getOrCreateCaptureConfig } from "../services/crmCapture.js";
import { onOrderPlaced } from "../services/automation.js";
import {
  AGENCY_CUSTOM_DOMAIN_RULE_TYPE,
  DEFAULT_CNAME_TARGET,
  normalizeCustomDomainState,
  resolveTenantByHost,
} from "../lib/agencyCustomDomain.js";
import type { Prisma } from "@prisma/client";
import {
  AGENCY_WHITE_LABEL_RULE_TYPE,
  normalizeWhiteLabelConfig,
} from "../lib/agencyWhiteLabel.js";
import {
  AGENCY_CLIENT_PORTAL_RULE_TYPE,
  PORTAL_APPROVAL_DECISIONS,
  evaluatePortalLinkAccess,
  normalizeClientPortalStore,
} from "../lib/agencyClientPortal.js";
import {
  AGENCY_PROSPECT_AUDITS_RULE_TYPE,
  normalizeProspectAuditStore,
  verifyProspectAuditToken,
} from "../lib/agencyProspectAudit.js";

/** Unauthenticated endpoints used by customers: online store, shared bills and pay pages. */
export const publicRouter = Router();

const publicBusiness = {
  id: true,
  name: true,
  category: true,
  phone: true,
  address: true,
  city: true,
  stateCode: true,
  pincode: true,
  gstin: true,
  upiId: true,
  storeSlug: true,
  storeTagline: true,
  storeDeliveryNote: true,
  brandColor: true,
  logoUrl: true,
  coverUrl: true,
  description: true,
  websiteUrl: true,
  branchLabel: true,
  timezone: true,
  businessHours: true,
  socialLinks: true,
  invoiceTerms: true,
} as const;

publicRouter.get("/store/:slug", async (req, res) => {
  const b = await prisma.business.findUnique({
    where: { storeSlug: param(req, "slug") },
    select: {
      ...publicBusiness,
      googleLat: true,
      googleLng: true,
      googleMapsUrl: true,
      googleCategory: true,
      storeEnabled: true,
      archivedAt: true,
    },
  });
  if (!b || !b.storeEnabled || b.archivedAt) throw notFound("Store");
  // count a store view for the performance chart (fire and forget)
  const day = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  prisma.storeStat
    .upsert({ where: { businessId_date: { businessId: b.id, date: day } }, update: { views: { increment: 1 } }, create: { businessId: b.id, date: day, views: 1 } })
    .catch(() => {});
  const [products, faqs, reviewAgg, widgetRule, recentReviews, activeCampaign] = await Promise.all([
    prisma.product.findMany({
      where: { businessId: b.id, active: true, showInStore: true },
      select: { id: true, name: true, description: true, category: true, unit: true, price: true, mrp: true, gstRate: true, imageUrl: true, stock: true },
      orderBy: [{ category: "asc" }, { name: "asc" }],
    }),
    prisma.googleQuestion.findMany({
      where: { businessId: b.id, status: "PUBLISHED", answer: { not: null } },
      select: { question: true, answer: true },
      take: 8,
      orderBy: { answeredAt: "desc" },
    }),
    prisma.googleReview.aggregate({ where: { businessId: b.id }, _count: { _all: true }, _avg: { rating: true } }),
    prisma.automationRule.findUnique({ where: { businessId_type: { businessId: b.id, type: "REVIEW_WIDGET_CONFIG" } } }),
    prisma.googleReview.findMany({
      where: { businessId: b.id },
      orderBy: [{ reviewedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      take: 50,
      select: { id: true, author: true, rating: true, text: true, reply: true, replyStatus: true, reviewedAt: true, createdAt: true },
    }),
    prisma.reviewCampaign.findFirst({
      where: { businessId: b.id, status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
      select: { slug: true },
    }),
  ]);
  const pricedProducts = products.map((p) => ({
    ...p,
    price: b.gstin ? Math.round(p.price * (1 + p.gstRate / 100)) : p.price,
    inStock: p.stock == null || p.stock > 0,
    stock: undefined,
  }));
  const widgetConfig = normalizeReviewWidgetConfig(
    widgetRule ? { ...(widgetRule.config as object), enabled: widgetRule.enabled } : null,
    b.brandColor,
  );
  const reviewCtaUrl = activeCampaign ? `${config.webUrl}/r/${activeCampaign.slug}` : b.googleMapsUrl ?? null;
  const socialProof =
    widgetConfig.showOnStorefront && recentReviews.length > 0
      ? buildReviewWidgetPayload({
          business: { name: b.name, city: b.city, category: b.category, slug: b.storeSlug },
          reviews: recentReviews,
          config: widgetConfig,
          ctaUrl: reviewCtaUrl,
        })
      : null;
  const schemaBundle = buildLocalSeoSchemaBundle({
    name: b.name,
    category: b.googleCategory ?? b.category,
    phone: b.phone,
    address: b.address,
    city: b.city,
    pincode: b.pincode,
    description: b.description,
    storeTagline: b.storeTagline,
    storeUrl: `${config.webUrl}/s/${b.storeSlug}`,
    websiteUrl: b.websiteUrl,
    logoUrl: b.logoUrl,
    coverUrl: b.coverUrl,
    lat: b.googleLat,
    lng: b.googleLng,
    googleMapsUrl: b.googleMapsUrl,
    businessHours: b.businessHours,
    socialLinks: (b.socialLinks as { instagram?: string | null; facebook?: string | null; youtube?: string | null } | null) ?? null,
    rating: reviewAgg._avg.rating,
    reviewCount: reviewAgg._count._all,
    products: pricedProducts.slice(0, 12).map((p) => ({
      name: p.name,
      description: p.description,
      pricePaise: p.price,
      inStock: p.inStock,
      imageUrl: p.imageUrl,
    })),
    faqs: faqs
      .filter((f): f is { question: string; answer: string } => Boolean(f.answer))
      .map((f) => ({ question: f.question, answer: f.answer })),
  });
  res.json({
    business: {
      ...b,
      openStatus: getOpenStatus(b.businessHours, new Date(), b.timezone),
    },
    // the store shows final prices including GST
    products: pricedProducts,
    reviews: socialProof
      ? {
          summary: socialProof.summary,
          items: socialProof.reviews,
          ctaUrl: socialProof.ctaUrl,
          ctaText: socialProof.config.ctaText,
          showDate: socialProof.config.showDate,
          showWriteReviewCta: socialProof.config.showWriteReviewCta,
        }
      : null,
    seo: {
      meta: schemaBundle.meta,
      jsonLd: schemaBundle.jsonLd,
    },
  });
});

const orderSchema = z.object({
  customerName: z.string().trim().min(2).max(80),
  customerPhone: z.string().min(10).max(16),
  address: z.string().trim().max(300).optional(),
  note: z.string().trim().max(300).optional(),
  items: z
    .array(z.object({ productId: z.string(), qty: z.number().int().min(1).max(999) }))
    .min(1)
    .max(50),
});

publicRouter.post("/store/:slug/orders", async (req, res) => {
  const b = await prisma.business.findUnique({ where: { storeSlug: param(req, "slug") } });
  if (!b || !b.storeEnabled || b.archivedAt) throw notFound("Store");
  const data = orderSchema.parse(req.body);
  const phone = normalizePhone(data.customerPhone);

  // simple abuse guard: max 5 orders per phone per hour per store
  const recent = await prisma.order.count({ where: { businessId: b.id, customerPhone: phone, createdAt: { gt: new Date(Date.now() - 3600_000) } } });
  if (recent >= 5) throw new HttpError(429, "Too many orders, please call the shop");

  const products = await prisma.product.findMany({
    where: { businessId: b.id, id: { in: data.items.map((i) => i.productId) }, active: true, showInStore: true },
  });
  const items = data.items.map((i) => {
    const p = products.find((x) => x.id === i.productId);
    if (!p) throw new HttpError(400, "A product in your cart is no longer available");
    if (p.stock != null && p.stock < i.qty) throw new HttpError(400, `Only ${Math.max(p.stock, 0)} ${p.unit} of ${p.name} left`);
    const price = b.gstin ? Math.round(p.price * (1 + p.gstRate / 100)) : p.price;
    return { productId: p.id, name: p.name, qty: i.qty, price, total: price * i.qty };
  });

  const order = await prisma.$transaction(async (tx) => {
    const last = await tx.order.findFirst({ where: { businessId: b.id }, orderBy: { number: "desc" }, select: { number: true } });
    return tx.order.create({
      data: {
        businessId: b.id,
        number: (last?.number ?? 1000) + 1,
        customerName: data.customerName,
        customerPhone: phone,
        address: data.address || null,
        note: data.note || null,
        total: items.reduce((s, i) => s + i.total, 0),
        items: { create: items },
      },
      include: { items: true },
    });
  });
  onOrderPlaced(b, order);
  res.status(201).json({ id: order.id, number: order.number, total: order.total, whatsapp: b.phone });
});

publicRouter.get("/invoices/:publicId", async (req, res) => {
  const inv = await prisma.invoice.findUnique({
    where: { publicId: param(req, "publicId") },
    include: { items: true, business: { select: publicBusiness } },
  });
  if (!inv) throw notFound("Bill");
  const { businessId: _b, customerId: _c, ...rest } = inv;
  res.json(rest);
});

publicRouter.get("/pay/:publicId", async (req, res) => {
  const c = await prisma.customer.findUnique({
    where: { publicId: param(req, "publicId") },
    include: { business: { select: publicBusiness } },
  });
  if (!c) throw notFound("Page");
  res.json({ name: c.name, balance: Math.max(c.balance, 0), business: c.business });
});

publicRouter.get("/invites/:token", async (req, res) => {
  const rawToken = param(req, "token");
  const invite = await prisma.workspaceInvite.findUnique({
    where: { tokenHash: hashInviteToken(rawToken) },
    include: {
      business: { select: { name: true, city: true, category: true, archivedAt: true } },
      invitedBy: { select: { name: true } },
    },
  });
  if (!invite) throw notFound("Invitation");
  if (invite.business.archivedAt) {
    res.json({
      businessName: invite.business.name,
      city: invite.business.city,
      category: invite.business.category,
      role: invite.role,
      inviterName: invite.invitedBy.name || "Workspace Admin",
      maskedEmail: maskInviteEmail(invite.email),
      status: "REVOKED",
      expiresAt: invite.expiresAt,
      valid: false,
      message: "This workspace has been archived.",
    });
    return;
  }
  const check = evaluateInviteEligibility({
    status: invite.status,
    expiresAt: invite.expiresAt,
    inviteEmail: invite.email,
  });
  res.json({
    businessName: invite.business.name,
    city: invite.business.city,
    category: invite.business.category,
    role: invite.role,
    inviterName: invite.invitedBy.name || "Workspace Admin",
    maskedEmail: maskInviteEmail(invite.email),
    status: !check.ok && check.code === "EXPIRED" ? "EXPIRED" : invite.status,
    expiresAt: invite.expiresAt,
    valid: check.ok,
    message: check.ok ? null : check.message,
  });
});

// ---------------------------------------------------------------- public smart review funnel

publicRouter.get("/review-funnel/:slug", async (req, res) => {
  const slug = param(req, "slug");
  const campaign = await prisma.reviewCampaign.findUnique({
    where: { slug },
    include: {
      business: {
        select: {
          id: true,
          name: true,
          category: true,
          city: true,
          logoUrl: true,
          brandColor: true,
          archivedAt: true,
        },
      },
    },
  });
  if (!campaign || campaign.business.archivedAt) throw notFound("Review link");

  if (campaign.status === "ACTIVE" && req.query.track !== "0") {
    prisma.reviewCampaign
      .update({ where: { id: campaign.id }, data: { clicksCount: { increment: 1 } } })
      .catch(() => {});
  }

  res.json({
    campaignId: campaign.id,
    campaignName: campaign.name,
    status: campaign.status,
    minHappyStars: campaign.minHappyStars,
    customPrompt: campaign.customPrompt,
    thankYouMessage: campaign.thankYouMessage,
    business: {
      name: campaign.business.name,
      category: campaign.business.category,
      city: campaign.business.city,
      logoUrl: campaign.business.logoUrl,
      brandColor: campaign.business.brandColor,
    },
  });
});

const funnelSubmitSchema = z.object({
  rating: z.number().int().min(1).max(5),
  customerName: z.string().trim().max(80).optional(),
  customerPhone: z.string().trim().max(20).optional(),
  feedbackText: z.string().trim().max(1500).optional(),
});

publicRouter.post("/review-funnel/:slug/submit", async (req, res) => {
  const slug = param(req, "slug");
  const campaign = await prisma.reviewCampaign.findUnique({
    where: { slug },
    include: { business: true },
  });
  if (!campaign || campaign.business.archivedAt) throw notFound("Review link");
  if (campaign.status !== "ACTIVE") {
    throw new HttpError(400, "This feedback campaign is currently paused.");
  }

  const body = funnelSubmitSchema.parse(req.body ?? {});
  const fallbackSearch = `https://www.google.com/search?q=${encodeURIComponent(`${campaign.business.name} ${campaign.business.city ?? ""}`.trim())}`;
  const googleUrl = reviewLinkOf(campaign.business) ?? campaign.business.googleMapsUrl ?? fallbackSearch;
  const evaluation = evaluateFunnelRating(body.rating, campaign.minHappyStars, googleUrl);

  if (evaluation.requiresFeedback && (!body.feedbackText || body.feedbackText.trim().length < 4)) {
    throw new HttpError(400, "Please share a short note so we can improve and follow up with you.");
  }

  const response = await prisma.$transaction(async (tx) => {
    const created = await tx.reviewFunnelResponse.create({
      data: {
        businessId: campaign.businessId,
        campaignId: campaign.id,
        customerName: body.customerName || null,
        customerPhone: body.customerPhone || null,
        rating: evaluation.rating,
        routeTaken: evaluation.routeTaken,
        feedbackText: body.feedbackText || null,
      },
    });
    await tx.reviewCampaign.update({
      where: { id: campaign.id },
      data:
        evaluation.routeTaken === "GOOGLE_REDIRECT"
          ? { positiveCount: { increment: 1 } }
          : { privateFeedbackCount: { increment: 1 } },
    });
    return created;
  });

  if (evaluation.routeTaken === "PRIVATE_FEEDBACK") {
    prisma.notification
      .create({
        data: {
          businessId: campaign.businessId,
          type: "WARNING",
          title: `Private recovery feedback (${evaluation.rating}★) from ${body.customerName || "Customer"}`,
          body: (body.feedbackText || "").slice(0, 160),
          link: "/ai?tab=reviews",
        },
      })
      .catch(() => {});
  }

  res.status(201).json({
    id: response.id,
    routeTaken: evaluation.routeTaken,
    redirectUrl: evaluation.redirectUrl,
    thankYouMessage:
      campaign.thankYouMessage ||
      (evaluation.routeTaken === "GOOGLE_REDIRECT"
        ? "Thank you! Please tap below to share your rating on Google."
        : "Thank you for your honest feedback. Our team will review this and reach out shortly."),
  });
});

// ---------------------------------------------------------------- public embeddable review widgets & trust badges

async function loadPublicWidgetPayload(slug: string, overrides?: { layout?: string; theme?: string }) {
  const b = await prisma.business.findUnique({
    where: { storeSlug: slug },
    select: {
      id: true,
      name: true,
      city: true,
      category: true,
      storeSlug: true,
      brandColor: true,
      googlePlaceId: true,
      googleReviewUrl: true,
      googleMapsUrl: true,
      archivedAt: true,
    },
  });
  if (!b || b.archivedAt) throw notFound("Review widget");

  const [widgetRule, reviews, activeCampaign] = await Promise.all([
    prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: "REVIEW_WIDGET_CONFIG" } },
    }),
    prisma.googleReview.findMany({
      where: { businessId: b.id },
      orderBy: [{ reviewedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      take: 100,
      select: {
        id: true,
        author: true,
        rating: true,
        text: true,
        reply: true,
        replyStatus: true,
        reviewedAt: true,
        createdAt: true,
      },
    }),
    prisma.reviewCampaign.findFirst({
      where: { businessId: b.id, status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
      select: { slug: true },
    }),
  ]);

  const mergedConfig = normalizeReviewWidgetConfig(
    {
      ...(widgetRule?.config as object | undefined),
      enabled: widgetRule ? widgetRule.enabled : true,
      ...(overrides?.layout ? { layout: overrides.layout } : {}),
      ...(overrides?.theme ? { theme: overrides.theme } : {}),
    },
    b.brandColor,
  );
  if (!mergedConfig.enabled) throw notFound("Review widget");

  const ctaUrl = activeCampaign
    ? `${config.webUrl}/r/${activeCampaign.slug}`
    : reviewLinkOf(b) ?? b.googleMapsUrl ?? null;

  return buildReviewWidgetPayload({
    business: { name: b.name, city: b.city, category: b.category, slug: b.storeSlug },
    reviews,
    config: mergedConfig,
    ctaUrl,
  });
}

publicRouter.get("/review-widget/:slug", async (req, res) => {
  const payload = await loadPublicWidgetPayload(param(req, "slug"), {
    layout: typeof req.query.layout === "string" ? req.query.layout.toUpperCase() : undefined,
    theme: typeof req.query.theme === "string" ? req.query.theme.toUpperCase() : undefined,
  });
  res.setHeader("Cache-Control", "public, max-age=180");
  res.json(payload);
});

publicRouter.get("/review-widget/:slug/embed", async (req, res) => {
  const payload = await loadPublicWidgetPayload(param(req, "slug"), {
    layout: typeof req.query.layout === "string" ? req.query.layout.toUpperCase() : undefined,
    theme: typeof req.query.theme === "string" ? req.query.theme.toUpperCase() : undefined,
  });
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; frame-ancestors *;",
  );
  res.setHeader("Cache-Control", "public, max-age=180");
  res.send(renderReviewWidgetHtml(payload));
});

publicRouter.get("/review-widget/:slug/badge.svg", async (req, res) => {
  const payload = await loadPublicWidgetPayload(param(req, "slug"), {
    theme: typeof req.query.theme === "string" ? req.query.theme.toUpperCase() : undefined,
  });
  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=300");
  res.send(renderTrustBadgeSvg(payload));
});

// ---------------------------------------------------------------- public link-in-bio storefront feed (Phase 87)

publicRouter.get("/bio/:slug", async (req, res) => {
  const b = await prisma.business.findUnique({
    where: { storeSlug: param(req, "slug") },
    select: {
      id: true,
      storeSlug: true,
      name: true,
      category: true,
      city: true,
      phone: true,
      brandColor: true,
      logoUrl: true,
      googleMapsUrl: true,
      googleReviewUrl: true,
      storeEnabled: true,
      archivedAt: true,
    },
  });
  if (!b || !b.storeEnabled || b.archivedAt) throw notFound("Bio storefront");

  const [rule, products, recentPosts] = await Promise.all([
    prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: SOCIAL_EVERGREEN_RULE_TYPE } },
      select: { enabled: true, config: true },
    }),
    prisma.product.findMany({
      where: { businessId: b.id, active: true, showInStore: true },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { id: true, name: true, price: true, imageUrl: true },
    }),
    prisma.socialPost.findMany({
      where: { businessId: b.id, status: "PUBLISHED" },
      orderBy: { publishedAt: "desc" },
      take: 6,
      select: { id: true, headline: true, imagePath: true, publishedAt: true },
    }),
  ]);

  const policy = normalizeEvergreenPolicy(
    rule ? { ...(rule.config as Record<string, unknown>), enabled: rule.enabled } : null,
  );

  const payload = buildLinkInBioPayload({
    business: b,
    policy,
    webUrl: config.webUrl,
    products,
    recentPosts,
  });

  res.setHeader("Cache-Control", "public, max-age=180");
  res.json(payload);
});

// ---------------------------------------------------------------- public multi-channel lead capture (Phase 104)

const publicInquireSchema = z.object({
  channel: z.enum(["MICROSITE", "WEB_FORM"]).default("MICROSITE"),
  name: z.string().trim().min(1).max(100),
  phone: z.string().trim().max(30).optional().nullable(),
  email: z.string().trim().email().max(120).optional().nullable().or(z.literal("")),
  company: z.string().trim().max(100).optional().nullable(),
  productInterest: z.string().trim().max(160).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  utmSource: z.string().trim().max(60).optional().nullable(),
  utmMedium: z.string().trim().max(60).optional().nullable(),
  utmCampaign: z.string().trim().max(60).optional().nullable(),
});

publicRouter.post("/store/:slug/inquire", async (req, res) => {
  const b = await prisma.business.findUnique({
    where: { storeSlug: param(req, "slug") },
    select: { id: true, name: true, storeEnabled: true, archivedAt: true },
  });
  if (!b || !b.storeEnabled || b.archivedAt) throw notFound("Store");

  const data = publicInquireSchema.parse(req.body ?? {});
  try {
    const result = await captureLeadIntoCrm(
      b.id,
      {
        channel: data.channel,
        name: data.name,
        phone: data.phone,
        email: data.email,
        company: data.company,
        productInterest: data.productInterest,
        notes: data.notes,
        utmSource: data.utmSource,
        utmMedium: data.utmMedium,
        utmCampaign: data.utmCampaign,
      },
      { ip: req.ip },
    );
    if (!result.captured) {
      throw new HttpError(403, "Lead capture is currently paused for this channel");
    }
    res.status(201).json({
      ok: true,
      leadId: result.lead.id,
      deduplicated: result.deduplicated,
      message: `Thank you! ${b.name} has received your enquiry.`,
    });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, err instanceof Error ? err.message : "Invalid enquiry details");
  }
});

const webhookCaptureSchema = z.object({
  channel: z.enum(CRM_CAPTURE_CHANNELS).default("LEAD_ADS"),
  name: z.string().trim().min(1).max(100),
  phone: z.string().trim().max(30).optional().nullable(),
  email: z.string().trim().email().max(120).optional().nullable().or(z.literal("")),
  company: z.string().trim().max(100).optional().nullable(),
  productInterest: z.string().trim().max(160).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  estimatedValuePaise: z.number().int().min(0).max(1_000_000_000).optional(),
  tags: z.array(z.string()).max(10).optional(),
  utmSource: z.string().trim().max(60).optional().nullable(),
  utmMedium: z.string().trim().max(60).optional().nullable(),
  utmCampaign: z.string().trim().max(60).optional().nullable(),
  externalRef: z.string().trim().max(120).optional().nullable(),
});

publicRouter.post("/crm/capture/:slug", async (req, res) => {
  const b = await prisma.business.findUnique({
    where: { storeSlug: param(req, "slug") },
    select: { id: true, name: true, archivedAt: true },
  });
  if (!b || b.archivedAt) throw notFound("Workspace");

  const cfg = await getOrCreateCaptureConfig(b.id);
  const providedKey = String(req.headers["x-depioro-capture-key"] ?? "");
  if (!verifyCaptureWebhookSecret(cfg.webhookSecret, providedKey)) {
    throw new HttpError(401, "Invalid capture webhook key");
  }

  const data = webhookCaptureSchema.parse(req.body ?? {});
  try {
    const result = await captureLeadIntoCrm(b.id, data, { ip: req.ip });
    if (!result.captured) {
      throw new HttpError(403, `Capture channel ${data.channel} is disabled`);
    }
    res.status(201).json({
      ok: true,
      leadId: result.lead.id,
      deduplicated: result.deduplicated,
    });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, err instanceof Error ? err.message : "Invalid capture payload");
  }
});

// ---------------------------------------------------------------- public CRM calendar subscription feed (Phase 107)

publicRouter.get("/crm/calendar/:slug.ics", async (req, res) => {
  const slug = param(req, "slug");
  const token = String(req.query.token ?? "");
  const b = await prisma.business.findUnique({
    where: { storeSlug: slug },
    select: { id: true, name: true, archivedAt: true },
  });
  if (!b || b.archivedAt) throw notFound("Calendar feed");

  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: CRM_TASKS_RULE_TYPE } },
  });
  if (!rule) throw new HttpError(401, "Invalid calendar feed token");

  const store = normalizeTasksStore(rule.config);
  if (!verifyCalendarFeedToken(store.calendarFeedToken, token)) {
    throw new HttpError(401, "Invalid calendar feed token");
  }

  const ics = buildFollowUpIcsCalendar(b.name, store.tasks);
  res.setHeader("Content-Type", "text/calendar; charset=utf-8");
  res.setHeader("Cache-Control", "private, max-age=120");
  res.send(ics);
});

// ---------------------------------------------------------------- public custom agency domain tenant resolution (Phase 144)

publicRouter.get("/tenant-resolve", async (req, res) => {
  const rawHost = String(
    req.query.host ?? req.headers["x-forwarded-host"] ?? req.headers.host ?? "",
  ).split(",")[0];

  const domainRules = await prisma.automationRule.findMany({
    where: { type: AGENCY_CUSTOM_DOMAIN_RULE_TYPE, enabled: true },
    include: { business: { select: { id: true, name: true, email: true, archivedAt: true } } },
    take: 200,
  });

  const activeRules = domainRules.filter((r) => !r.business.archivedAt);
  const bizIds = activeRules.map((r) => r.businessId);
  const wlRules = bizIds.length
    ? await prisma.automationRule.findMany({
        where: { businessId: { in: bizIds }, type: AGENCY_WHITE_LABEL_RULE_TYPE },
      })
    : [];
  const wlMap = new Map(wlRules.map((w) => [w.businessId, w.config]));

  const records = activeRules.map((r) => {
    const wl = normalizeWhiteLabelConfig(wlMap.get(r.businessId), {
      agencyName: r.business.name,
      email: r.business.email,
    });
    return {
      businessId: r.businessId,
      domainState: normalizeCustomDomainState(r.config, DEFAULT_CNAME_TARGET),
      branding: {
        brandName: wl.brandName,
        tagline: wl.tagline,
        logoUrl: wl.logoUrl,
        primaryColor: wl.primaryColor,
        secondaryColor: wl.secondaryColor,
        accentColor: wl.accentColor,
        hideDepioroBranding: wl.hideDepioroBranding,
        supportUrl: wl.supportUrl,
      },
    };
  });

  const result = resolveTenantByHost({ hostHeader: rawHost, records });
  res.setHeader("Cache-Control", "public, max-age=60");
  res.json({ ok: true, ...result });
});

// ---------------------------------------------------------------- public white-label client portal (Phase 145)

async function resolveClientPortalSession(slug: string, rawToken: string) {
  const cleanSlug = slug.trim();
  const cleanToken = rawToken.trim();
  if (!cleanSlug || !cleanToken) {
    throw new HttpError(401, "Invalid or missing client portal access token.");
  }

  const portalRules = await prisma.automationRule.findMany({
    where: { type: AGENCY_CLIENT_PORTAL_RULE_TYPE, enabled: true },
    include: { business: { select: { id: true, name: true, email: true, archivedAt: true } } },
    take: 200,
  });

  for (const rule of portalRules) {
    if (rule.business.archivedAt) continue;
    const store = normalizeClientPortalStore(rule.config);
    if (!store.enabled) continue;
    const matchingLinks = store.links.filter((l) => l.slug === cleanSlug);
    for (const link of matchingLinks) {
      const check = evaluatePortalLinkAccess(link, cleanToken);
      if (check.allowed) {
        return { rule, agencyBusiness: rule.business, store, link };
      }
      if (check.code === "DISABLED" || check.code === "EXPIRED") {
        throw new HttpError(403, check.reason);
      }
    }
  }

  throw new HttpError(401, "Invalid or missing client portal access token.");
}

publicRouter.get("/portal/:slug", async (req, res) => {
  const slug = param(req, "slug");
  const rawToken = String(req.query.token ?? req.headers["x-portal-token"] ?? "");
  const session = await resolveClientPortalSession(slug, rawToken);
  const { agencyBusiness, store, link } = session;

  const clientWorkspace = await prisma.business.findUnique({
    where: { id: link.businessId },
    select: { id: true, name: true, city: true, category: true, archivedAt: true },
  });
  if (!clientWorkspace || clientWorkspace.archivedAt) {
    throw notFound("Client workspace");
  }

  // Record lastAccessedAt best-effort without blocking response
  const nowIso = new Date().toISOString();
  const updatedLinks = store.links.map((l) => (l.id === link.id ? { ...l, lastAccessedAt: nowIso } : l));
  prisma.automationRule
    .update({
      where: { businessId_type: { businessId: agencyBusiness.id, type: AGENCY_CLIENT_PORTAL_RULE_TYPE } },
      data: { config: { ...store, links: updatedLinks, updatedAt: nowIso } as unknown as Prisma.InputJsonValue },
    })
    .catch(() => {});

  const since30d = new Date(Date.now() - 30 * 86_400_000);
  const [wlRule, orderAgg, openLeads, wonLeads30d, reviewAgg, posts, reviews] = await Promise.all([
    prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: agencyBusiness.id, type: AGENCY_WHITE_LABEL_RULE_TYPE } },
    }),
    link.allowReports
      ? prisma.order.aggregate({
          where: { businessId: clientWorkspace.id, createdAt: { gte: since30d }, status: { not: "CANCELLED" } },
          _sum: { total: true },
          _count: { _all: true },
        })
      : Promise.resolve(null),
    link.allowReports
      ? prisma.crmLead.count({
          where: { businessId: clientWorkspace.id, status: "OPEN" },
        })
      : Promise.resolve(0),
    link.allowReports
      ? prisma.crmLead.count({
          where: { businessId: clientWorkspace.id, status: "WON", updatedAt: { gte: since30d } },
        })
      : Promise.resolve(0),
    link.allowReports
      ? prisma.googleReview.aggregate({
          where: { businessId: clientWorkspace.id },
          _avg: { rating: true },
          _count: { _all: true },
        })
      : Promise.resolve(null),
    link.allowApprovals
      ? prisma.socialPost.findMany({
          where: { businessId: clientWorkspace.id, status: { in: ["DRAFT", "SCHEDULED"] } },
          orderBy: [{ scheduledAt: "asc" }, { createdAt: "desc" }],
          take: 25,
          select: { id: true, headline: true, caption: true, status: true, scheduledAt: true },
        })
      : Promise.resolve([]),
    link.allowReviews
      ? prisma.googleReview.findMany({
          where: { businessId: clientWorkspace.id },
          orderBy: [{ reviewedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
          take: 15,
          select: { id: true, author: true, rating: true, text: true, replyStatus: true, reply: true, createdAt: true },
        })
      : Promise.resolve([]),
  ]);

  const wl = normalizeWhiteLabelConfig(wlRule?.config, {
    agencyName: agencyBusiness.name,
    email: agencyBusiness.email,
  });

  const approvals = posts.map((post) => {
    const latest = store.decisions.find((d) => d.businessId === clientWorkspace.id && d.postId === post.id) ?? null;
    return {
      id: post.id,
      headline: post.headline,
      caption: post.caption,
      status: post.status,
      scheduledAt: post.scheduledAt ? post.scheduledAt.toISOString() : null,
      latestDecision: latest
        ? {
            decision: latest.decision,
            clientName: latest.clientName,
            comment: latest.comment,
            timestamp: latest.timestamp,
          }
        : null,
    };
  });

  res.setHeader("Cache-Control", "private, no-store");
  res.json({
    ok: true,
    welcomeMessage: store.welcomeMessage,
    branding: {
      brandName: wl.brandName,
      tagline: wl.tagline,
      logoUrl: wl.logoUrl,
      primaryColor: wl.primaryColor,
      secondaryColor: wl.secondaryColor,
      accentColor: wl.accentColor,
      hideDepioroBranding: wl.hideDepioroBranding,
    },
    workspace: {
      name: clientWorkspace.name,
      city: clientWorkspace.city,
      category: clientWorkspace.category,
    },
    permissions: {
      allowReports: link.allowReports,
      allowApprovals: link.allowApprovals,
      allowReviews: link.allowReviews,
    },
    report: link.allowReports
      ? {
          revenuePaise30d: orderAgg?._sum.total ?? 0,
          ordersCount30d: orderAgg?._count._all ?? 0,
          openLeads,
          wonLeads30d,
          avgRating: reviewAgg?._avg.rating != null ? Number(reviewAgg._avg.rating.toFixed(2)) : null,
          totalReviews: reviewAgg?._count._all ?? 0,
        }
      : null,
    approvals,
    reviews: reviews.map((r) => ({
      id: r.id,
      author: r.author,
      rating: r.rating,
      text: r.text,
      replyStatus: r.replyStatus,
      reply: r.reply,
      createdAt: r.createdAt.toISOString(),
    })),
  });
});

const portalApprovalDecisionSchema = z.object({
  decision: z.enum(PORTAL_APPROVAL_DECISIONS),
  clientName: z.string().trim().min(1).max(80).default("Client Stakeholder"),
  comment: z.string().trim().max(400).optional().default(""),
});

publicRouter.post("/portal/:slug/approvals/:postId", async (req, res) => {
  const slug = param(req, "slug");
  const postId = param(req, "postId");
  const rawToken = String(req.query.token ?? req.headers["x-portal-token"] ?? "");
  const session = await resolveClientPortalSession(slug, rawToken);
  const { agencyBusiness, store, link } = session;

  if (!link.allowApprovals) {
    throw new HttpError(403, "Content approvals are not enabled for this client portal link.");
  }

  const body = portalApprovalDecisionSchema.parse(req.body ?? {});
  const post = await prisma.socialPost.findFirst({
    where: { id: postId, businessId: link.businessId },
    select: { id: true, headline: true, status: true },
  });
  if (!post) throw notFound("Social post");

  const nowIso = new Date().toISOString();
  const decisionEntry = {
    id: `dec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: nowIso,
    businessId: link.businessId,
    postId: post.id,
    postHeadline: (post.headline || "Social Post").slice(0, 140),
    decision: body.decision,
    clientName: body.clientName,
    comment: body.comment,
  };

  const nextStore = {
    ...store,
    decisions: [decisionEntry, ...store.decisions].slice(0, 100),
    updatedAt: nowIso,
  };

  await prisma.automationRule.update({
    where: { businessId_type: { businessId: agencyBusiness.id, type: AGENCY_CLIENT_PORTAL_RULE_TYPE } },
    data: { config: nextStore as unknown as Prisma.InputJsonValue },
  });

  if (body.decision === "CHANGES_REQUESTED" && post.status === "SCHEDULED") {
    await prisma.socialPost
      .update({ where: { id: post.id }, data: { status: "DRAFT" } })
      .catch(() => {});
  }

  await Promise.all([
    prisma.notification
      .create({
        data: {
          businessId: agencyBusiness.id,
          type: body.decision === "APPROVED" ? "INFO" : "WARNING",
          title: `Client Portal: ${body.clientName} ${body.decision === "APPROVED" ? "approved" : "requested changes on"} "${decisionEntry.postHeadline}"`,
          body: body.comment || `Workspace: ${link.businessName}`,
          link: "/agency",
        },
      })
      .catch(() => {}),
    prisma.auditLog
      .create({
        data: {
          businessId: agencyBusiness.id,
          action: "CLIENT_PORTAL_APPROVAL_DECISION",
          targetType: "SocialPost",
          targetId: post.id,
          meta: {
            clientBusinessId: link.businessId,
            decision: body.decision,
            clientName: body.clientName,
            comment: body.comment,
          },
        },
      })
      .catch(() => {}),
  ]);

  res.status(201).json({ ok: true, decision: decisionEntry });
});

// ---------------------------------------------------------------- public shareable prospecting audit report (Phase 148)

publicRouter.get("/audit/:slug", async (req, res) => {
  const slug = param(req, "slug").trim();
  const rawToken = String(req.query.token ?? req.headers["x-audit-token"] ?? "").trim();
  if (!slug || !rawToken) {
    throw new HttpError(401, "Invalid or missing audit report access token.");
  }

  const auditRules = await prisma.automationRule.findMany({
    where: { type: AGENCY_PROSPECT_AUDITS_RULE_TYPE, enabled: true },
    include: { business: { select: { id: true, name: true, email: true, phone: true, archivedAt: true } } },
    take: 200,
  });

  for (const rule of auditRules) {
    if (rule.business.archivedAt) continue;
    const store = normalizeProspectAuditStore(rule.config);
    const match = store.audits.find((a) => a.slug === slug);
    if (!match) continue;

    if (!verifyProspectAuditToken(rawToken, match.tokenHash)) {
      throw new HttpError(401, "Invalid or missing audit report access token.");
    }
    if (match.status === "ARCHIVED" || Date.parse(match.expiresAt) < Date.now()) {
      throw new HttpError(403, "This prospecting audit report link has expired or been archived.");
    }

    const nowIso = new Date().toISOString();
    const updatedStore = {
      ...store,
      audits: store.audits.map((a) =>
        a.id === match.id
          ? { ...a, viewCount: a.viewCount + 1, lastViewedAt: nowIso }
          : a,
      ),
      updatedAt: nowIso,
    };
    prisma.automationRule
      .update({
        where: { businessId_type: { businessId: rule.businessId, type: AGENCY_PROSPECT_AUDITS_RULE_TYPE } },
        data: { config: updatedStore as unknown as Prisma.InputJsonValue },
      })
      .catch(() => {});

    const wlRule = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: rule.businessId, type: AGENCY_WHITE_LABEL_RULE_TYPE } },
    });
    const wl = normalizeWhiteLabelConfig(wlRule?.config, {
      agencyName: rule.business.name,
      email: rule.business.email,
    });

    const { tokenHash: _hidden, ...safeAudit } = match;
    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      ok: true,
      audit: { ...safeAudit, viewCount: match.viewCount + 1, lastViewedAt: nowIso },
      branding: {
        brandName: wl.brandName,
        tagline: wl.tagline,
        logoUrl: wl.logoUrl,
        primaryColor: wl.primaryColor,
        secondaryColor: wl.secondaryColor,
        accentColor: wl.accentColor,
        supportEmail: wl.emailReplyTo || wl.emailSenderAddress || rule.business.email || "",
        supportPhone: rule.business.phone || "",
        hideDepioroBranding: wl.hideDepioroBranding,
      },
    });
    return;
  }

  throw new HttpError(401, "Invalid or missing audit report access token.");
});
