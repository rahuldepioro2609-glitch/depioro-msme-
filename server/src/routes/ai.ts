import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { biz } from "../lib/auth.js";
import {
  auditCaptionAgainstBrandDna,
  BRAND_VOICE_TONES,
  buildBrandDnaPromptContext,
  CONTENT_LANGUAGES,
  deriveStarterBrandDna,
  EMOJI_DENSITIES,
  evaluateBrandDnaCompleteness,
  normalizeContentBrandDna,
  POSTER_THEMES,
} from "../lib/contentBrandDna.js";
import { upcomingFestivals } from "../lib/festivals.js";
import { HttpError, notFound, param } from "../lib/http.js";
import { publicId } from "../lib/ids.js";
import {
  CHANNEL_SPECS,
  COPY_CHANNELS,
  COPY_GOALS,
  formatCopyPackMarkdown,
} from "../lib/multiChannelCopy.js";
import {
  buildProductPosterPreset,
  normalizePosterSpec,
  POSTER_FORMAT_IDS,
  POSTER_FORMATS,
  POSTER_TEMPLATE_IDS,
  POSTER_TEMPLATES,
  renderPosterPrintHtml,
  renderPosterSvg,
} from "../lib/posterStudio.js";
import { requireWorkspacePermission } from "../lib/rbac.js";
import { publicBusiness } from "../lib/serialize.js";
import { dateInput, optional } from "../lib/validate.js";
import { placesEnabled, searchPlaces } from "../providers/places.js";
import { replyRate, syncGoogle } from "../services/reviews.js";
import { socialLive } from "../providers/social.js";
import { aiStatus, chatReply, generateMultiChannelCopy, generatePosts, googleAdvice, reviewReplies, rewritePost, type Lang } from "../services/ai.js";
import { scoreProfile, type ProfileFacts } from "../services/googleScore.js";
import { businessSnapshot } from "../services/insights.js";
import { withAiCredits } from "../services/credits.js";
import { storeImage } from "../services/images.js";
import { publishSocialPost } from "../services/posts.js";
import { links } from "../services/templates.js";

export const aiRouter = Router();

const lang = z.enum(["hinglish", "hindi", "english"]);
const langOf = (b: { aiLanguage: string }, v?: string): Lang => (lang.safeParse(v).success ? (v as Lang) : (lang.safeParse(b.aiLanguage).success ? (b.aiLanguage as Lang) : "hinglish"));

const BRAND_DNA_RULE_TYPE = "CONTENT_BRAND_DNA";

async function loadWorkspaceBrandDna(b: ReturnType<typeof biz>) {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: BRAND_DNA_RULE_TYPE } },
  });
  const configured = Boolean(rule && rule.config && typeof rule.config === "object");
  const dna = configured
    ? normalizeContentBrandDna(rule!.config, b)
    : deriveStarterBrandDna(b);
  return {
    dna,
    starterDna: deriveStarterBrandDna(b),
    configured,
    updatedAt: rule?.updatedAt ?? null,
    completeness: evaluateBrandDnaCompleteness(dna),
    promptContext: buildBrandDnaPromptContext(b, dna),
  };
}

aiRouter.get("/status", (req, res) => {
  const b = biz(req);
  res.json({
    ...aiStatus(),
    googlePlaces: placesEnabled(),
    social: { provider: config.social.provider, live: socialLive(b), connected: publicBusiness(b).metaConnected, pageId: b.metaPageId, igUserId: b.metaIgUserId },
    language: b.aiLanguage,
  });
});

aiRouter.get("/festivals", (_req, res) => {
  res.json(upcomingFestivals(150));
});

// ---------------------------------------------------------------- brand kit & content DNA (Phase 71)

const brandDnaSchema = z.object({
  voiceTone: z.enum(BRAND_VOICE_TONES).optional(),
  preferredLanguage: z.enum(CONTENT_LANGUAGES).optional(),
  primaryColor: z.string().trim().max(16).optional(),
  secondaryColor: z.string().trim().max(16).optional(),
  posterTheme: z.enum(POSTER_THEMES).optional(),
  tagline: z.string().max(120).optional(),
  targetAudience: z.string().max(240).optional(),
  uspPoints: z.union([z.array(z.string().max(90)).max(6), z.string().max(800)]).optional(),
  signatureOffers: z.union([z.array(z.string().max(110)).max(5), z.string().max(800)]).optional(),
  brandHashtags: z.union([z.array(z.string().max(40)).max(12), z.string().max(600)]).optional(),
  callToActions: z.union([z.array(z.string().max(70)).max(5), z.string().max(500)]).optional(),
  bannedWords: z.union([z.array(z.string().max(40)).max(12), z.string().max(600)]).optional(),
  emojiDensity: z.enum(EMOJI_DENSITIES).optional(),
});

aiRouter.get("/brand-dna", async (req, res) => {
  const b = biz(req);
  const loaded = await loadWorkspaceBrandDna(b);
  res.json({
    ...loaded,
    options: {
      voiceTones: BRAND_VOICE_TONES,
      languages: CONTENT_LANGUAGES,
      posterThemes: POSTER_THEMES,
      emojiDensities: EMOJI_DENSITIES,
    },
  });
});

aiRouter.put("/brand-dna", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const parsed = brandDnaSchema.parse(req.body ?? {});
  const dna = normalizeContentBrandDna(parsed, b);
  const saved = await prisma.automationRule.upsert({
    where: { businessId_type: { businessId: b.id, type: BRAND_DNA_RULE_TYPE } },
    create: {
      businessId: b.id,
      type: BRAND_DNA_RULE_TYPE,
      enabled: true,
      config: dna as unknown as object,
    },
    update: {
      enabled: true,
      config: dna as unknown as object,
    },
  });

  const completeness = evaluateBrandDnaCompleteness(dna);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "CONTENT_BRAND_DNA_UPDATED",
      targetType: "Business",
      targetId: b.id,
      meta: {
        voiceTone: dna.voiceTone,
        preferredLanguage: dna.preferredLanguage,
        posterTheme: dna.posterTheme,
        completenessScore: completeness.score,
        grade: completeness.grade,
      },
      ip: req.ip ?? null,
    },
  });

  res.json({
    dna,
    starterDna: deriveStarterBrandDna(b),
    configured: true,
    updatedAt: saved.updatedAt,
    completeness,
    promptContext: buildBrandDnaPromptContext(b, dna),
    options: {
      voiceTones: BRAND_VOICE_TONES,
      languages: CONTENT_LANGUAGES,
      posterThemes: POSTER_THEMES,
      emojiDensities: EMOJI_DENSITIES,
    },
  });
});

aiRouter.post("/brand-dna/audit-copy", async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      caption: z.string().trim().min(1).max(2200),
      hashtags: z.array(z.string().max(60)).max(30).default([]),
    })
    .parse(req.body ?? {});
  const { dna, completeness } = await loadWorkspaceBrandDna(b);
  const audit = auditCaptionAgainstBrandDna(body.caption, body.hashtags, dna);
  res.json({ audit, completeness });
});

// ---------------------------------------------------------------- multi-channel copywriting studio (Phase 72)

aiRouter.get("/copy-studio/meta", async (req, res) => {
  const b = biz(req);
  const brandState = await loadWorkspaceBrandDna(b);
  res.json({
    channels: COPY_CHANNELS.map((id) => CHANNEL_SPECS[id]),
    goals: COPY_GOALS,
    languages: CONTENT_LANGUAGES,
    brandDna: {
      configured: brandState.configured,
      voiceTone: brandState.dna.voiceTone,
      preferredLanguage: brandState.dna.preferredLanguage,
      completeness: brandState.completeness,
    },
  });
});

aiRouter.post("/copy-studio/generate", async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      channels: z.array(z.enum(COPY_CHANNELS)).min(1).max(5).default(["GBP_UPDATE", "INSTAGRAM_FACEBOOK", "WHATSAPP_BROADCAST"]),
      goal: z.enum(COPY_GOALS).default("OFFER"),
      topic: z.string().trim().min(4).max(600),
      occasion: optional(z.string().max(80)),
      productIds: z.array(z.string()).max(5).default([]),
      language: lang.optional(),
      useBrandDna: z.boolean().default(true),
    })
    .parse(req.body ?? {});

  const [products, brandState] = await Promise.all([
    body.productIds.length
      ? prisma.product.findMany({
          where: { businessId: b.id, id: { in: body.productIds } },
          select: { name: true, price: true, mrp: true, gstRate: true },
        })
      : Promise.resolve([]),
    loadWorkspaceBrandDna(b),
  ]);

  const resolvedLang = langOf(b, body.language ?? brandState.dna.preferredLanguage);
  const variants = await withAiCredits(b.id, "AI_POST", () =>
    generateMultiChannelCopy(
      b,
      {
        channels: [...new Set(body.channels)],
        goal: body.goal,
        topic: body.topic,
        occasion: body.occasion,
        language: resolvedLang,
        products: products.map((p) => ({
          name: p.name,
          price: b.gstin ? Math.round(p.price * (1 + p.gstRate / 100)) : p.price,
          mrp: p.mrp,
        })),
      },
      brandState.dna,
      body.useBrandDna ? brandState.promptContext : null,
    ),
  );

  res.json({
    packId: publicId(8),
    variants,
    mode: aiStatus().mode,
    brandDnaApplied: body.useBrandDna,
    markdown: formatCopyPackMarkdown(b.name, body.topic, variants),
  });
});

aiRouter.post("/copy-studio/save-draft", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      channel: z.enum(COPY_CHANNELS),
      headline: z.string().trim().max(90).default(""),
      body: z.string().trim().min(5).max(3000),
      cta: z.string().trim().max(80).default(""),
      hashtags: z.array(z.string().max(60)).max(20).default([]),
      occasion: optional(z.string().max(80)),
      language: lang.default("hinglish"),
    })
    .parse(req.body ?? {});

  let targetType = "SocialPost";
  let targetId = "";
  let destinationLabel = "Post Library";

  if (body.channel === "GBP_UPDATE") {
    const created = await prisma.googlePost.create({
      data: {
        businessId: b.id,
        summary: body.body.slice(0, 1500),
        keyword: body.occasion || null,
        topicType: "STANDARD",
        source: "MANUAL",
        scheduledAt: new Date(Date.now() + 30 * 60_000),
      },
    });
    targetType = "GooglePost";
    targetId = created.id;
    destinationLabel = "Google Business Profile Queue";
  } else if (body.channel === "WHATSAPP_BROADCAST") {
    const created = await prisma.campaign.create({
      data: {
        businessId: b.id,
        name: (body.headline || body.occasion || "AI WhatsApp Broadcast").slice(0, 80),
        channel: "WHATSAPP",
        message: body.body.slice(0, 1000),
        audience: "ALL",
        status: "DRAFT",
      },
    });
    targetType = "Campaign";
    targetId = created.id;
    destinationLabel = "WhatsApp Campaigns (Draft)";
  } else {
    const created = await prisma.socialPost.create({
      data: {
        businessId: b.id,
        kind: body.channel === "LOCAL_MICRO_BLOG" ? "TIP" : body.channel === "META_GOOGLE_AD" ? "OFFER" : "OTHER",
        occasion: body.occasion || body.channel,
        language: body.language,
        caption: body.body.slice(0, 2200),
        hashtags: body.hashtags,
        headline: (body.headline || body.occasion || b.name).slice(0, 60),
        subtext: body.cta.slice(0, 140),
        theme: "festive",
        aiGenerated: true,
      },
    });
    targetType = "SocialPost";
    targetId = created.id;
    destinationLabel = "Post Library (Draft)";
  }

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "COPY_STUDIO_DRAFT_SAVED",
      targetType,
      targetId,
      meta: { channel: body.channel, destinationLabel },
      ip: req.ip ?? null,
    },
  });

  res.status(201).json({ ok: true, targetType, targetId, destinationLabel });
});

// ---------------------------------------------------------------- visual poster & banner studio (Phase 73)

const posterSpecSchema = z.object({
  templateId: z.enum(POSTER_TEMPLATE_IDS).optional(),
  formatId: z.enum(POSTER_FORMAT_IDS).optional(),
  primaryColor: z.string().trim().max(16).optional(),
  secondaryColor: z.string().trim().max(16).optional(),
  businessName: z.string().max(60).optional(),
  city: z.string().max(40).optional(),
  headline: z.string().max(70).optional(),
  subtext: z.string().max(140).optional(),
  badge: z.string().max(28).optional(),
  ctaText: z.string().max(48).optional(),
  phone: z.string().max(24).optional(),
  storeUrl: z.string().max(80).optional(),
  pricePaise: z.number().int().min(0).max(1_000_000_000).nullable().optional(),
  mrpPaise: z.number().int().min(0).max(1_000_000_000).nullable().optional(),
  productId: z.string().optional(),
});

aiRouter.get("/poster-studio/catalog", async (req, res) => {
  const b = biz(req);
  const [brandState, products] = await Promise.all([
    loadWorkspaceBrandDna(b),
    prisma.product.findMany({
      where: { businessId: b.id, active: true },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, name: true, price: true, mrp: true, gstRate: true },
    }),
  ]);
  const businessDefaults = { name: b.name, city: b.city, phone: b.phone, storeUrl: links.store(b) };
  const defaultSpec = normalizePosterSpec({}, businessDefaults, brandState.dna);
  res.json({
    formats: POSTER_FORMAT_IDS.map((id) => POSTER_FORMATS[id]),
    templates: POSTER_TEMPLATE_IDS.map((id) => POSTER_TEMPLATES[id]),
    brandColors: { primaryColor: brandState.dna.primaryColor, secondaryColor: brandState.dna.secondaryColor },
    defaultSpec,
    defaultSvg: renderPosterSvg(defaultSpec),
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      price: b.gstin ? Math.round(p.price * (1 + p.gstRate / 100)) : p.price,
      mrp: p.mrp,
    })),
  });
});

aiRouter.post("/poster-studio/render", async (req, res) => {
  const b = biz(req);
  const body = posterSpecSchema.parse(req.body ?? {});
  const brandState = await loadWorkspaceBrandDna(b);
  const businessDefaults = { name: b.name, city: b.city, phone: b.phone, storeUrl: links.store(b) };

  let spec = normalizePosterSpec(body, businessDefaults, brandState.dna);
  if (body.productId) {
    const p = await prisma.product.findFirst({
      where: { id: body.productId, businessId: b.id },
      select: { name: true, price: true, mrp: true, gstRate: true },
    });
    if (p) {
      const price = b.gstin ? Math.round(p.price * (1 + p.gstRate / 100)) : p.price;
      spec = buildProductPosterPreset({ name: p.name, price, mrp: p.mrp }, businessDefaults, brandState.dna);
      if (body.formatId) spec = { ...spec, formatId: body.formatId };
    }
  }

  res.json({
    spec,
    svg: renderPosterSvg(spec),
    format: POSTER_FORMATS[spec.formatId],
    template: POSTER_TEMPLATES[spec.templateId],
  });
});

aiRouter.post("/poster-studio/export", async (req, res) => {
  const b = biz(req);
  const body = posterSpecSchema
    .extend({ output: z.enum(["svg", "print-html"]).default("svg") })
    .parse(req.body ?? {});
  const brandState = await loadWorkspaceBrandDna(b);
  const spec = normalizePosterSpec(
    body,
    { name: b.name, city: b.city, phone: b.phone, storeUrl: links.store(b) },
    brandState.dna,
  );

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "POSTER_STUDIO_EXPORTED",
      targetType: "Business",
      targetId: b.id,
      meta: { templateId: spec.templateId, formatId: spec.formatId, output: body.output },
      ip: req.ip ?? null,
    },
  });

  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:");
  if (body.output === "print-html") {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="depioro-poster-${spec.formatId.toLowerCase()}.html"`);
    return res.send(renderPosterPrintHtml(spec));
  }
  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="depioro-poster-${spec.formatId.toLowerCase()}.svg"`);
  return res.send(renderPosterSvg(spec));
});

// ---------------------------------------------------------------- posts

const kind = z.enum(["FESTIVAL", "OFFER", "PRODUCT", "GREETING", "TIP", "OTHER"]);

aiRouter.post("/posts/generate", async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      kind: kind.default("FESTIVAL"),
      occasion: optional(z.string().max(80)),
      topic: optional(z.string().max(400)),
      productIds: z.array(z.string()).max(5).default([]),
      language: lang.optional(),
      count: z.number().int().min(1).max(4).default(3),
      useBrandDna: z.boolean().default(true),
    })
    .parse(req.body);
  const [products, brandState] = await Promise.all([
    body.productIds.length
      ? prisma.product.findMany({ where: { businessId: b.id, id: { in: body.productIds } }, select: { name: true, price: true, mrp: true, gstRate: true } })
      : Promise.resolve([]),
    body.useBrandDna ? loadWorkspaceBrandDna(b) : Promise.resolve(null),
  ]);
  const ideas = await withAiCredits(b.id, "AI_POST", () =>
    generatePosts(b, {
      kind: body.kind,
      occasion: body.occasion,
      topic: body.topic,
      // customers see GST-inclusive prices
      products: products.map((p) => ({ name: p.name, price: b.gstin ? Math.round(p.price * (1 + p.gstRate / 100)) : p.price, mrp: p.mrp })),
      language: langOf(b, body.language ?? brandState?.dna.preferredLanguage),
      count: body.count,
      brandDnaContext: brandState?.promptContext ?? null,
    }),
  );
  res.json({
    ideas,
    mode: aiStatus().mode,
    brandDnaApplied: Boolean(brandState),
    brandAudits: brandState ? ideas.map((i) => auditCaptionAgainstBrandDna(i.caption, i.hashtags, brandState.dna)) : [],
  });
});

aiRouter.post("/posts/rewrite", async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      caption: z.string().trim().min(1).max(2200),
      headline: z.string().trim().max(60).default(""),
      subtext: z.string().trim().max(140).default(""),
      hashtags: z.array(z.string().max(60)).max(30).default([]),
      instruction: z.string().trim().min(2).max(200),
      language: lang.optional(),
      useBrandDna: z.boolean().default(true),
    })
    .parse(req.body);
  const brandState = body.useBrandDna ? await loadWorkspaceBrandDna(b) : null;
  const rewritten = await withAiCredits(b.id, "AI_REWRITE", () =>
    rewritePost(b, {
      ...body,
      language: langOf(b, body.language ?? brandState?.dna.preferredLanguage),
      brandDnaContext: brandState?.promptContext ?? null,
    }),
  );
  res.json({
    idea: rewritten,
    mode: aiStatus().mode,
    brandDnaApplied: Boolean(brandState),
    brandAudit: brandState ? auditCaptionAgainstBrandDna(rewritten.caption, rewritten.hashtags, brandState.dna) : null,
  });
});

const postSchema = z.object({
  kind: kind.default("OTHER"),
  occasion: optional(z.string().max(80)),
  language: lang.default("hinglish"),
  caption: z.string().trim().min(1).max(2200),
  hashtags: z.array(z.string().max(60)).max(30).default([]),
  headline: z.string().trim().min(1).max(60),
  subtext: z.string().trim().max(140).default(""),
  badge: optional(z.string().max(24)),
  theme: z.enum(["festive", "royal", "fresh", "night"]).default("festive"),
  aiGenerated: z.boolean().default(true),
});

aiRouter.get("/posts", async (req, res) => {
  const b = biz(req);
  res.json(await prisma.socialPost.findMany({ where: { businessId: b.id }, orderBy: { createdAt: "desc" }, take: 100 }));
});

aiRouter.post("/posts", async (req, res) => {
  const b = biz(req);
  const data = postSchema.parse(req.body);
  res.status(201).json(await prisma.socialPost.create({ data: { ...data, businessId: b.id } }));
});

async function findPost(businessId: string, id: string) {
  const p = await prisma.socialPost.findFirst({ where: { id, businessId } });
  if (!p) throw notFound("Post");
  return p;
}

aiRouter.put("/posts/:id", async (req, res) => {
  const b = biz(req);
  const p = await findPost(b.id, param(req, "id"));
  const data = postSchema.partial().parse(req.body);
  res.json(await prisma.socialPost.update({ where: { id: p.id }, data }));
});

aiRouter.delete("/posts/:id", async (req, res) => {
  const b = biz(req);
  const p = await findPost(b.id, param(req, "id"));
  await prisma.socialPost.delete({ where: { id: p.id } });
  res.json({ ok: true });
});

/** Save the poster PNG rendered in the app (data URL) so it can be posted to Instagram/Facebook. */
aiRouter.post("/posts/:id/image", async (req, res) => {
  const b = biz(req);
  const p = await findPost(b.id, param(req, "id"));
  const { dataUrl } = z.object({ dataUrl: z.string().max(6_000_000) }).parse(req.body);
  const m = dataUrl.match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw new HttpError(400, "Poster must be a PNG or JPEG image");
  const buf = Buffer.from(m[2], "base64");
  if (buf.length > 4_000_000) throw new HttpError(400, "Poster image is too large (max 4 MB)");
  const imagePath = `/uploads/posts/${p.id}-${publicId(6)}.${m[1] === "jpeg" ? "jpg" : "png"}`;
  res.json(
    await prisma.$transaction(async (tx) => {
      await storeImage(tx, { path: imagePath, businessId: b.id, postId: p.id, mime: `image/${m[1]}`, data: buf });
      return tx.socialPost.update({ where: { id: p.id }, data: { imagePath } });
    }),
  );
});

aiRouter.post("/posts/:id/publish", async (req, res) => {
  const b = biz(req);
  const p = await findPost(b.id, param(req, "id"));
  const body = z
    .object({ channels: z.array(z.enum(["FACEBOOK", "INSTAGRAM"])).min(1, "Pick Facebook and/or Instagram"), scheduledAt: dateInput.optional().nullable() })
    .parse(req.body);
  if (body.channels.includes("INSTAGRAM") && !p.imagePath) throw new HttpError(400, "Instagram needs a poster image. Save the poster first.");
  if (body.scheduledAt && body.scheduledAt.getTime() > Date.now() + 60_000) {
    return res.json(await prisma.socialPost.update({ where: { id: p.id }, data: { channels: body.channels, status: "SCHEDULED", scheduledAt: body.scheduledAt } }));
  }
  await prisma.socialPost.update({ where: { id: p.id }, data: { channels: body.channels } });
  res.json(await publishSocialPost(p.id));
});

aiRouter.put("/social", async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      metaPageId: optional(z.string().regex(/^\d{5,25}$/, "Page ID is a number")),
      metaIgUserId: optional(z.string().regex(/^\d{5,25}$/, "Instagram account ID is a number")),
      metaAccessToken: optional(z.string().min(20).max(1000)),
      aiLanguage: lang.optional(),
    })
    .parse(req.body);
  const updated = await prisma.business.update({ where: { id: b.id }, data: body });
  res.json(publicBusiness(updated));
});

// ---------------------------------------------------------------- Google profile score

aiRouter.get("/google", async (req, res) => {
  const b = biz(req);
  const audits = await prisma.googleAudit.findMany({ where: { businessId: b.id }, orderBy: { createdAt: "desc" }, take: 12 });
  res.json({ latest: audits[0] ?? null, history: audits.map((a) => ({ id: a.id, score: a.score, createdAt: a.createdAt })).reverse(), placesEnabled: placesEnabled(), placeId: b.googlePlaceId });
});

aiRouter.post("/google/search", async (req, res) => {
  const { query } = z.object({ query: z.string().trim().min(3).max(120) }).parse(req.body);
  res.json(await searchPlaces(query));
});

const manualSchema = z.object({
  name: z.string().trim().min(1).max(100),
  rating: z.number().min(0).max(5).nullable(),
  reviewCount: z.number().int().min(0).max(100000),
  photoCount: z.number().int().min(0).max(10000),
  hasHours: z.boolean(),
  hasPhone: z.boolean(),
  hasWebsite: z.boolean(),
  hasDescription: z.boolean(),
  latestReviewDays: z.number().int().min(0).max(5000).nullable(),
});

aiRouter.post("/google/audit", async (req, res) => {
  const b = biz(req);
  const body = z.object({ placeId: z.string().min(5).max(300).optional(), manual: manualSchema.optional(), language: lang.optional() }).parse(req.body);
  if (!body.placeId && !body.manual) throw new HttpError(400, "Pick your business on Google or fill the checklist");

  const postsLast30Days = await prisma.socialPost.count({ where: { businessId: b.id, status: "PUBLISHED", publishedAt: { gte: new Date(Date.now() - 30 * 86400_000) } } });
  let facts: ProfileFacts;
  let reviews: { author: string; rating: number; text: string; when?: string }[] = [];
  if (body.placeId) {
    // remember the listing, then pull its details + latest reviews into the inbox
    const linked = await prisma.business.update({ where: { id: b.id }, data: { googlePlaceId: body.placeId } });
    const { details } = await syncGoogle(linked);
    facts = { ...details.facts, postsLast30Days, replyRate: await replyRate(b.id) };
    reviews = details.reviews;
  } else {
    facts = { ...body.manual!, postsLast30Days, replyRate: await replyRate(b.id) };
  }
  const language = langOf(b, body.language);
  const { score, breakdown } = scoreProfile(facts);
  const { plan, replies } = await withAiCredits(b.id, "AI_AUDIT", async () => {
    const plan = await googleAdvice(b, facts as unknown as Record<string, unknown>, breakdown, language);
    const replies = await reviewReplies(b, reviews.slice(0, 5), language);
    return { plan, replies };
  });
  const audit = await prisma.googleAudit.create({
    data: {
      businessId: b.id,
      source: body.placeId ? "PLACES" : "MANUAL",
      placeId: body.placeId ?? null,
      profile: facts as object,
      score,
      breakdown: breakdown as object[],
      actions: plan as object,
      reviews: reviews.slice(0, 5).map((r, i) => ({ ...r, reply: replies[i] ?? "" })) as object[],
    },
  });
  res.status(201).json(audit);
});

/** AI reply drafts for reviews the owner pastes in. */
aiRouter.post("/google/replies", async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      reviews: z.array(z.object({ author: z.string().trim().min(1).max(60), rating: z.number().int().min(1).max(5), text: z.string().max(2000) })).min(1).max(10),
      language: lang.optional(),
      tone: z.enum(["professional", "friendly", "concise"]).default("friendly"),
    })
    .parse(req.body);
  res.json({ replies: await withAiCredits(b.id, "AI_REPLY", () => reviewReplies(b, body.reviews, langOf(b, body.language), body.tone)) });
});

// ---------------------------------------------------------------- AI assistant chat

aiRouter.get("/chat", async (req, res) => {
  const b = biz(req);
  const rows = await prisma.aiChatMessage.findMany({ where: { businessId: b.id }, orderBy: { createdAt: "desc" }, take: 50 });
  res.json(rows.reverse());
});

aiRouter.post("/chat", async (req, res) => {
  const b = biz(req);
  const { message, language } = z.object({ message: z.string().trim().min(1).max(1000), language: lang.optional() }).parse(req.body);
  const recent = (await prisma.aiChatMessage.findMany({ where: { businessId: b.id }, orderBy: { createdAt: "desc" }, take: 12 })).reverse();
  // the conversation sent to Claude must start with a user turn
  while (recent.length && recent[0].role !== "user") recent.shift();
  const snapshot = await businessSnapshot(b);
  const answer = await withAiCredits(b.id, "AI_CHAT", () =>
    chatReply(
      b,
      snapshot,
      recent.map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content })),
      message,
      langOf(b, language),
    ),
  );
  const asked = new Date();
  const [, saved] = await prisma.$transaction([
    prisma.aiChatMessage.create({ data: { businessId: b.id, role: "user", content: message, createdAt: asked } }),
    prisma.aiChatMessage.create({ data: { businessId: b.id, role: "assistant", content: answer.reply, createdAt: new Date(asked.getTime() + 1) } }),
  ]);
  res.json({ message: saved, campaign: answer.campaign, post: answer.post, mode: aiStatus().mode });
});

aiRouter.delete("/chat", async (req, res) => {
  const b = biz(req);
  await prisma.aiChatMessage.deleteMany({ where: { businessId: b.id } });
  res.json({ ok: true });
});
