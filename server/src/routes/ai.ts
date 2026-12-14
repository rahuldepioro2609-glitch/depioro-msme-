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
  CALENDAR_CADENCES,
  formatCampaignPlanCsv,
  formatCampaignPlanMarkdown,
  generate30DayCampaignPlan,
  normalizeLocalEvents,
} from "../lib/campaignCalendar.js";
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
import {
  formatStoryboardMarkdown,
  HOOK_ANGLES,
  normalizeAndEvaluateStoryboard,
  REEL_DURATIONS,
  renderHookTemplates,
  renderStoryboardPrintHtml,
  STORYBOARD_FORMAT_META,
  STORYBOARD_FORMATS,
  type ReelDurationSec,
} from "../lib/storyboardStudio.js";
import {
  auditReachReadiness,
  CHANNEL_HASHTAG_POLICIES,
  computeBestPostingSlots,
  formatOptimizerCsv,
  generateHashtagMix,
  normalizeHashtagSets,
  normalizeTag,
  OPTIMIZER_CHANNELS,
} from "../lib/hashtagTimingOptimizer.js";
import {
  formatRepurposedPackMarkdown,
  REPURPOSE_SOURCE_TYPES,
  REPURPOSE_TARGET_SPECS,
  REPURPOSE_TARGETS,
  REPURPOSE_TONES,
} from "../lib/contentRepurposer.js";
import {
  appendContentVersion,
  APPROVAL_STAGES,
  APPROVER_MIN_ROLES,
  buildApprovalQueueSummary,
  canApproveWithRole,
  canTransitionApprovalStage,
  formatApprovalQueueCsv,
  normalizeApprovalPolicy,
  normalizeWorkflowStore,
  type ApprovalStage,
  type ApprovalWorkflowStore,
} from "../lib/contentApproval.js";
import {
  buildStudioExecutiveReport,
  formatStudioReportCsv,
  formatStudioReportMarkdown,
  renderStudioReportPrintHtml,
  REPORT_WINDOWS,
  type ReportWindowDays,
} from "../lib/contentAnalytics.js";
import { encryptMetaToken } from "../lib/metaLifecycle.js";
import { validateSocialPostPreflight } from "../lib/socialPublishQueue.js";
import { requireWorkspacePermission } from "../lib/rbac.js";
import { publicBusiness } from "../lib/serialize.js";
import { dateInput, optional } from "../lib/validate.js";
import { placesEnabled, searchPlaces } from "../providers/places.js";
import { replyRate, syncGoogle } from "../services/reviews.js";
import { socialLive } from "../providers/social.js";
import { aiStatus, chatReply, generateMultiChannelCopy, generatePosts, generateStoryboard, googleAdvice, repurposeContent, reviewReplies, rewritePost, type Lang } from "../services/ai.js";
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

// ---------------------------------------------------------------- festival & 30-day campaign calendar (Phase 74)

const LOCAL_EVENTS_RULE_TYPE = "CONTENT_LOCAL_EVENTS";

async function loadWorkspaceLocalEvents(businessId: string) {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: LOCAL_EVENTS_RULE_TYPE } },
  });
  const raw = rule?.config && typeof rule.config === "object" ? (rule.config as Record<string, unknown>).events : [];
  return normalizeLocalEvents(raw);
}

aiRouter.get("/campaign-calendar/events", async (req, res) => {
  const b = biz(req);
  const customEvents = await loadWorkspaceLocalEvents(b.id);
  res.json({
    customEvents,
    upcomingFestivals: upcomingFestivals(90),
    cadences: CALENDAR_CADENCES,
  });
});

aiRouter.post("/campaign-calendar/events", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date"),
      name: z.string().trim().min(2).max(80),
      idea: z.string().trim().max(160).optional(),
      theme: z.enum(POSTER_THEMES).default("festive"),
    })
    .parse(req.body ?? {});

  const existing = await loadWorkspaceLocalEvents(b.id);
  const nextEvent = {
    id: publicId(8),
    date: body.date,
    name: body.name,
    idea: body.idea?.trim() || `Local promotion for ${body.name}`,
    theme: body.theme,
  };
  const merged = normalizeLocalEvents([...existing, nextEvent]);

  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId: b.id, type: LOCAL_EVENTS_RULE_TYPE } },
    create: { businessId: b.id, type: LOCAL_EVENTS_RULE_TYPE, enabled: true, config: { events: merged } as unknown as object },
    update: { enabled: true, config: { events: merged } as unknown as object },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "CAMPAIGN_LOCAL_EVENT_ADDED",
      targetType: "Business",
      targetId: b.id,
      meta: { date: nextEvent.date, name: nextEvent.name },
      ip: req.ip ?? null,
    },
  });

  res.status(201).json({ event: nextEvent, customEvents: merged });
});

aiRouter.delete("/campaign-calendar/events/:eventId", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const eventId = param(req, "eventId");
  const existing = await loadWorkspaceLocalEvents(b.id);
  const filtered = existing.filter((e) => e.id !== eventId);
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId: b.id, type: LOCAL_EVENTS_RULE_TYPE } },
    create: { businessId: b.id, type: LOCAL_EVENTS_RULE_TYPE, enabled: true, config: { events: filtered } as unknown as object },
    update: { enabled: true, config: { events: filtered } as unknown as object },
  });
  res.json({ ok: true, customEvents: filtered });
});

aiRouter.post("/campaign-calendar/plan", async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      days: z.number().int().min(14).max(60).default(30),
      cadence: z.enum(CALENDAR_CADENCES).default("STANDARD"),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    })
    .parse(req.body ?? {});

  const [brandState, customEvents, products] = await Promise.all([
    loadWorkspaceBrandDna(b),
    loadWorkspaceLocalEvents(b.id),
    prisma.product.findMany({
      where: { businessId: b.id, active: true },
      orderBy: { createdAt: "desc" },
      take: 12,
      select: { name: true, price: true, mrp: true, gstRate: true },
    }),
  ]);

  const plan = generate30DayCampaignPlan({
    business: { name: b.name, city: b.city, category: b.category, phone: b.phone, storeUrl: links.store(b) },
    brandDna: brandState.dna,
    days: body.days,
    cadence: body.cadence,
    startDate: body.startDate,
    customEvents,
    products: products.map((p) => ({
      name: p.name,
      price: b.gstin ? Math.round(p.price * (1 + p.gstRate / 100)) : p.price,
      mrp: p.mrp,
    })),
  });

  res.json({
    plan,
    csv: formatCampaignPlanCsv(plan),
    markdown: formatCampaignPlanMarkdown(b.name, plan),
  });
});

aiRouter.post("/campaign-calendar/queue-batch", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      items: z
        .array(
          z.object({
            date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            pillar: z.string().max(40),
            title: z.string().trim().min(2).max(90),
            occasion: z.string().trim().max(80),
            recommendedChannel: z.enum(["INSTAGRAM_FACEBOOK", "GBP_UPDATE", "WHATSAPP_BROADCAST"]),
            posterTheme: z.enum(POSTER_THEMES).default("festive"),
            headline: z.string().trim().min(2).max(60),
            captionBrief: z.string().trim().min(5).max(1500),
            cta: z.string().trim().max(80).default(""),
            hashtags: z.array(z.string().max(60)).max(12).default([]),
          }),
        )
        .min(1)
        .max(15),
    })
    .parse(req.body ?? {});

  const brandState = await loadWorkspaceBrandDna(b);
  const counts = { socialPosts: 0, googlePosts: 0, whatsappCampaigns: 0 };

  await prisma.$transaction(async (tx) => {
    for (const item of body.items) {
      const scheduledAt = new Date(`${item.date}T10:00:00+05:30`);
      if (item.recommendedChannel === "GBP_UPDATE") {
        await tx.googlePost.create({
          data: {
            businessId: b.id,
            summary: `${item.captionBrief}${item.cta ? ` ${item.cta}` : ""}`.slice(0, 1500),
            keyword: item.occasion || null,
            topicType: "STANDARD",
            source: "MANUAL",
            scheduledAt,
          },
        });
        counts.googlePosts++;
      } else if (item.recommendedChannel === "WHATSAPP_BROADCAST") {
        await tx.campaign.create({
          data: {
            businessId: b.id,
            name: item.title.slice(0, 80),
            channel: "WHATSAPP",
            message: `Namaste {name} ji,\n${item.captionBrief}${item.cta ? `\n${item.cta}` : ""}`.slice(0, 1000),
            audience: "ALL",
            status: "DRAFT",
          },
        });
        counts.whatsappCampaigns++;
      } else {
        const socialKind = item.pillar === "FESTIVAL" ? "FESTIVAL" : item.pillar === "OFFER" ? "OFFER" : item.pillar === "PRODUCT_SPOTLIGHT" ? "PRODUCT" : "TIP";
        await tx.socialPost.create({
          data: {
            businessId: b.id,
            kind: socialKind,
            occasion: item.occasion || item.title,
            language: brandState.dna.preferredLanguage,
            caption: `${item.captionBrief}${item.cta ? `\n\n${item.cta}` : ""}`.slice(0, 2200),
            hashtags: item.hashtags,
            headline: item.headline.slice(0, 60),
            subtext: item.cta.slice(0, 140),
            theme: item.posterTheme,
            aiGenerated: true,
            forDate: item.date,
          },
        });
        counts.socialPosts++;
      }
    }
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "CAMPAIGN_CALENDAR_QUEUED",
      targetType: "Business",
      targetId: b.id,
      meta: { total: body.items.length, ...counts },
      ip: req.ip ?? null,
    },
  });

  res.status(201).json({ ok: true, totalQueued: body.items.length, counts });
});

// ---------------------------------------------------------------- carousel & reel storyboard studio (Phase 75)

aiRouter.get("/storyboard/meta", async (req, res) => {
  const b = biz(req);
  const [brandState, products] = await Promise.all([
    loadWorkspaceBrandDna(b),
    prisma.product.findMany({
      where: { businessId: b.id, active: true },
      orderBy: { createdAt: "desc" },
      take: 15,
      select: { id: true, name: true, price: true, mrp: true, gstRate: true },
    }),
  ]);
  const topic = typeof req.query.topic === "string" ? req.query.topic : b.category ?? "local offers";
  const resolvedLang = langOf(b, typeof req.query.language === "string" ? req.query.language : brandState.dna.preferredLanguage);
  res.json({
    formats: STORYBOARD_FORMATS.map((id) => STORYBOARD_FORMAT_META[id]),
    hookAngles: HOOK_ANGLES,
    durations: REEL_DURATIONS,
    languages: CONTENT_LANGUAGES,
    hooks: renderHookTemplates({ name: b.name, city: b.city, category: b.category }, topic, resolvedLang),
    brandDna: {
      configured: brandState.configured,
      voiceTone: brandState.dna.voiceTone,
      preferredLanguage: brandState.dna.preferredLanguage,
      completeness: brandState.completeness,
    },
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      price: b.gstin ? Math.round(p.price * (1 + p.gstRate / 100)) : p.price,
      mrp: p.mrp,
    })),
  });
});

aiRouter.post("/storyboard/generate", async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      format: z.enum(STORYBOARD_FORMATS).default("IG_CAROUSEL"),
      topic: z.string().trim().min(3).max(400),
      hookAngle: z.enum(HOOK_ANGLES).optional(),
      customHook: optional(z.string().max(180)),
      slideCount: z.number().int().min(3).max(8).optional(),
      durationSec: z.number().int().refine((v): v is ReelDurationSec => (REEL_DURATIONS as readonly number[]).includes(v), "Invalid duration").optional(),
      language: lang.optional(),
      productIds: z.array(z.string()).max(4).default([]),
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
  const storyboard = await withAiCredits(b.id, "AI_POST", () =>
    generateStoryboard(
      b,
      {
        format: body.format,
        topic: body.topic,
        hookAngle: body.hookAngle,
        customHook: body.customHook,
        slideCount: body.slideCount,
        durationSec: body.durationSec,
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
    storyboardId: publicId(8),
    storyboard,
    mode: aiStatus().mode,
    brandDnaApplied: body.useBrandDna,
    markdown: formatStoryboardMarkdown(b.name, storyboard),
  });
});

const storyboardExportSchema = z.object({
  output: z.enum(["print-html", "markdown"]).default("print-html"),
  language: lang.default("hinglish"),
  targetDurationSec: z.number().int().nullable().optional(),
  storyboard: z.object({
    format: z.enum(STORYBOARD_FORMATS),
    title: z.string().trim().min(1).max(120),
    hook: z.string().trim().min(1).max(220),
    audioMood: z.string().max(160).default(""),
    caption: z.string().trim().min(1).max(2400),
    cta: z.string().max(120).default(""),
    hashtags: z.array(z.string().max(60)).max(15).default([]),
    frames: z
      .array(
        z.object({
          index: z.number().int().min(1).max(12),
          role: z.enum(["HOOK", "VALUE", "PROOF", "PRODUCT", "CTA"]),
          headline: z.string().max(90),
          bodyText: z.string().max(320),
          visualDirection: z.string().max(260),
          onScreenText: z.string().max(90),
          voiceover: z.string().max(360),
          durationSec: z.number().int().min(2).max(30),
        }),
      )
      .min(1)
      .max(8),
  }),
});

aiRouter.post("/storyboard/export", async (req, res) => {
  const b = biz(req);
  const body = storyboardExportSchema.parse(req.body ?? {});
  const brandState = await loadWorkspaceBrandDna(b);
  const targetDur = body.targetDurationSec && (REEL_DURATIONS as readonly number[]).includes(body.targetDurationSec)
    ? (body.targetDurationSec as ReelDurationSec)
    : null;
  const evaluated = normalizeAndEvaluateStoryboard(body.storyboard, brandState.dna, body.language, targetDur);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "STORYBOARD_EXPORTED",
      targetType: "Business",
      targetId: b.id,
      meta: { format: evaluated.format, frames: evaluated.frames.length, output: body.output },
      ip: req.ip ?? null,
    },
  });

  if (body.output === "markdown") {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="depioro-storyboard-${evaluated.format.toLowerCase()}.md"`);
    return res.send(formatStoryboardMarkdown(b.name, evaluated));
  }
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="depioro-storyboard-${evaluated.format.toLowerCase()}.html"`);
  return res.send(renderStoryboardPrintHtml(b.name, evaluated, brandState.dna));
});

aiRouter.post("/storyboard/save-draft", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      format: z.enum(STORYBOARD_FORMATS),
      title: z.string().trim().min(2).max(90),
      hook: z.string().trim().min(2).max(180),
      caption: z.string().trim().min(5).max(2200),
      cta: z.string().trim().max(120).default(""),
      hashtags: z.array(z.string().max(60)).max(15).default([]),
      language: lang.default("hinglish"),
      frameSummary: z.string().trim().max(600).optional(),
    })
    .parse(req.body ?? {});

  const brandState = await loadWorkspaceBrandDna(b);
  const fullCaption = body.frameSummary
    ? `${body.caption}\n\n---\n${body.frameSummary}`.slice(0, 2200)
    : body.caption;

  const created = await prisma.socialPost.create({
    data: {
      businessId: b.id,
      kind: body.format === "REEL_SHORT" ? "PRODUCT" : "TIP",
      occasion: body.title.slice(0, 80),
      language: body.language,
      caption: fullCaption,
      hashtags: body.hashtags,
      headline: body.hook.slice(0, 60),
      subtext: body.cta.slice(0, 140),
      theme: brandState.dna.posterTheme,
      aiGenerated: true,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "STORYBOARD_DRAFT_SAVED",
      targetType: "SocialPost",
      targetId: created.id,
      meta: { format: body.format, title: body.title },
      ip: req.ip ?? null,
    },
  });

  res.status(201).json({ ok: true, postId: created.id, destinationLabel: "Post Library (Draft)" });
});

// ---------------------------------------------------------------- hashtag, keyword & IST timing optimizer (Phase 76)

const HASHTAG_SETS_RULE_TYPE = "CONTENT_HASHTAG_SETS";

async function loadWorkspaceHashtagSets(businessId: string) {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: HASHTAG_SETS_RULE_TYPE } },
  });
  const raw = rule?.config && typeof rule.config === "object" ? (rule.config as Record<string, unknown>).sets : [];
  return normalizeHashtagSets(raw);
}

aiRouter.get("/reach-optimizer/sets", async (req, res) => {
  const b = biz(req);
  const sets = await loadWorkspaceHashtagSets(b.id);
  res.json({
    sets,
    policies: OPTIMIZER_CHANNELS.map((ch) => CHANNEL_HASHTAG_POLICIES[ch]),
  });
});

aiRouter.post("/reach-optimizer/sets", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      name: z.string().trim().min(2).max(60),
      channel: z.enum(OPTIMIZER_CHANNELS).default("INSTAGRAM"),
      tags: z.array(z.string().max(40)).min(1).max(20),
    })
    .parse(req.body ?? {});

  const cleanTags = Array.from(new Set(body.tags.map(normalizeTag).filter(Boolean))).slice(0, 20);
  if (!cleanTags.length) throw new HttpError(400, "Provide at least one valid hashtag");

  const existing = await loadWorkspaceHashtagSets(b.id);
  const nextSet = {
    id: publicId(8),
    name: body.name,
    channel: body.channel,
    tags: cleanTags,
    updatedAt: new Date().toISOString(),
  };
  const merged = normalizeHashtagSets([nextSet, ...existing]);

  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId: b.id, type: HASHTAG_SETS_RULE_TYPE } },
    create: { businessId: b.id, type: HASHTAG_SETS_RULE_TYPE, enabled: true, config: { sets: merged } as unknown as object },
    update: { enabled: true, config: { sets: merged } as unknown as object },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "HASHTAG_SET_SAVED",
      targetType: "Business",
      targetId: b.id,
      meta: { name: nextSet.name, channel: nextSet.channel, count: cleanTags.length },
      ip: req.ip ?? null,
    },
  });

  res.status(201).json({ set: nextSet, sets: merged });
});

aiRouter.delete("/reach-optimizer/sets/:setId", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const setId = param(req, "setId");
  const existing = await loadWorkspaceHashtagSets(b.id);
  const filtered = existing.filter((s) => s.id !== setId);
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId: b.id, type: HASHTAG_SETS_RULE_TYPE } },
    create: { businessId: b.id, type: HASHTAG_SETS_RULE_TYPE, enabled: true, config: { sets: filtered } as unknown as object },
    update: { enabled: true, config: { sets: filtered } as unknown as object },
  });
  res.json({ ok: true, sets: filtered });
});

aiRouter.post("/reach-optimizer/analyze", async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      channel: z.enum(OPTIMIZER_CHANNELS).default("INSTAGRAM"),
      topic: optional(z.string().max(300)),
      occasion: optional(z.string().max(80)),
      caption: optional(z.string().max(2200)),
      hashtags: z.array(z.string().max(40)).max(25).optional(),
    })
    .parse(req.body ?? {});

  const since30d = new Date(Date.now() - 30 * 86_400_000);
  const [brandState, keywords, recentSocial, recentGbp] = await Promise.all([
    loadWorkspaceBrandDna(b),
    prisma.keywordRank.findMany({
      where: { businessId: b.id },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { keyword: true },
    }),
    prisma.socialPost.findMany({
      where: { businessId: b.id, status: "PUBLISHED", publishedAt: { gte: since30d } },
      select: { publishedAt: true },
    }),
    prisma.googlePost.findMany({
      where: { businessId: b.id, status: "POSTED", postedAt: { gte: since30d } },
      select: { postedAt: true },
    }),
  ]);

  const mix = generateHashtagMix({
    business: { name: b.name, city: b.city, category: b.category },
    brandDna: brandState.dna,
    channel: body.channel,
    topic: body.topic,
    occasion: body.occasion,
    trackedKeywords: keywords.map((k) => k.keyword),
  });

  const audit = body.caption
    ? auditReachReadiness({
        caption: body.caption,
        hashtags: body.hashtags ?? mix.recommendedTags,
        channel: body.channel,
        businessCity: b.city,
        brandDna: brandState.dna,
      })
    : null;

  const recentDates: Date[] = [
    ...recentSocial.map((p) => p.publishedAt).filter((d): d is Date => Boolean(d)),
    ...recentGbp.map((p) => p.postedAt).filter((d): d is Date => Boolean(d)),
  ];

  const timing = computeBestPostingSlots({
    channel: body.channel,
    category: b.category,
    topic: body.topic,
    recentPublishedDates: recentDates,
  });

  res.json({
    mix,
    audit,
    timing,
    csv: formatOptimizerCsv(mix, timing),
  });
});

// ---------------------------------------------------------------- 1-to-many content repurposing engine (Phase 77)

aiRouter.get("/repurpose/sources", async (req, res) => {
  const b = biz(req);
  const [recentPosts, topReviews, products] = await Promise.all([
    prisma.socialPost.findMany({
      where: { businessId: b.id },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { id: true, occasion: true, headline: true, caption: true },
    }),
    prisma.googleReview.findMany({
      where: { businessId: b.id, rating: { gte: 4 }, text: { not: "" } },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { id: true, author: true, rating: true, text: true },
    }),
    prisma.product.findMany({
      where: { businessId: b.id, active: true },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, name: true, price: true, mrp: true, gstRate: true },
    }),
  ]);

  res.json({
    sourceTypes: REPURPOSE_SOURCE_TYPES,
    targets: REPURPOSE_TARGETS.map((id) => REPURPOSE_TARGET_SPECS[id]),
    tones: REPURPOSE_TONES,
    languages: CONTENT_LANGUAGES,
    recentPosts: recentPosts.map((p) => ({ id: p.id, title: p.occasion || p.headline, caption: p.caption })),
    topReviews: topReviews.map((r) => ({ id: r.id, author: r.author, rating: r.rating, text: r.text })),
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      price: b.gstin ? Math.round(p.price * (1 + p.gstRate / 100)) : p.price,
      mrp: p.mrp,
    })),
  });
});

aiRouter.post("/repurpose/generate", async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      sourceType: z.enum(REPURPOSE_SOURCE_TYPES).default("RAW_TEXT"),
      sourceTitle: optional(z.string().max(100)),
      sourceText: z.string().trim().min(10).max(3000),
      targets: z.array(z.enum(REPURPOSE_TARGETS)).min(1).max(6).default(["GBP_UPDATE", "INSTAGRAM_CAROUSEL_CAPTION", "WHATSAPP_BROADCAST"]),
      tone: z.enum(REPURPOSE_TONES).default("BRAND_DEFAULT"),
      targetLanguage: lang.optional(),
      useBrandDna: z.boolean().default(true),
    })
    .parse(req.body ?? {});

  const brandState = await loadWorkspaceBrandDna(b);
  const resolvedLang = langOf(b, body.targetLanguage ?? brandState.dna.preferredLanguage);
  const uniqueTargets = [...new Set(body.targets)];

  const items = await withAiCredits(b.id, "AI_POST", () =>
    repurposeContent(
      b,
      {
        sourceType: body.sourceType,
        sourceTitle: body.sourceTitle,
        sourceText: body.sourceText,
        targets: uniqueTargets,
        tone: body.tone,
        targetLanguage: resolvedLang,
      },
      brandState.dna,
      body.useBrandDna ? brandState.promptContext : null,
    ),
  );

  res.json({
    packId: publicId(8),
    items,
    mode: aiStatus().mode,
    brandDnaApplied: body.useBrandDna,
    markdown: formatRepurposedPackMarkdown(b.name, body.sourceTitle || body.sourceType, items),
  });
});

aiRouter.post("/repurpose/save-batch", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      language: lang.default("hinglish"),
      items: z
        .array(
          z.object({
            target: z.enum(REPURPOSE_TARGETS),
            headline: z.string().trim().max(90).default(""),
            body: z.string().trim().min(5).max(2400),
            cta: z.string().trim().max(90).default(""),
            hashtags: z.array(z.string().max(60)).max(15).default([]),
          }),
        )
        .min(1)
        .max(6),
    })
    .parse(req.body ?? {});

  const brandState = await loadWorkspaceBrandDna(b);
  const counts = { socialPosts: 0, googlePosts: 0, whatsappCampaigns: 0 };

  await prisma.$transaction(async (tx) => {
    for (const item of body.items) {
      if (item.target === "GBP_UPDATE") {
        await tx.googlePost.create({
          data: {
            businessId: b.id,
            summary: item.body.slice(0, 1500),
            keyword: item.headline || null,
            topicType: "STANDARD",
            source: "MANUAL",
            scheduledAt: new Date(Date.now() + 30 * 60_000),
          },
        });
        counts.googlePosts++;
      } else if (item.target === "WHATSAPP_BROADCAST") {
        await tx.campaign.create({
          data: {
            businessId: b.id,
            name: (item.headline || "Repurposed WhatsApp Broadcast").slice(0, 80),
            channel: "WHATSAPP",
            message: item.body.slice(0, 1000),
            audience: "ALL",
            status: "DRAFT",
          },
        });
        counts.whatsappCampaigns++;
      } else {
        await tx.socialPost.create({
          data: {
            businessId: b.id,
            kind: item.target === "META_LOCAL_AD" ? "OFFER" : "TIP",
            occasion: (item.headline || item.target).slice(0, 80),
            language: body.language,
            caption: item.body.slice(0, 2200),
            hashtags: item.hashtags,
            headline: (item.headline || b.name).slice(0, 60),
            subtext: item.cta.slice(0, 140),
            theme: brandState.dna.posterTheme,
            aiGenerated: true,
          },
        });
        counts.socialPosts++;
      }
    }
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "CONTENT_REPURPOSED_SAVED",
      targetType: "Business",
      targetId: b.id,
      meta: { total: body.items.length, ...counts },
      ip: req.ip ?? null,
    },
  });

  res.status(201).json({ ok: true, totalSaved: body.items.length, counts });
});

// ---------------------------------------------------------------- content approval workflow & version history (Phase 78)

const APPROVAL_WORKFLOW_RULE_TYPE = "CONTENT_APPROVAL_WORKFLOW";

async function loadApprovalWorkflowStore(businessId: string): Promise<ApprovalWorkflowStore> {
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId, type: APPROVAL_WORKFLOW_RULE_TYPE } },
  });
  return normalizeWorkflowStore(rule?.config);
}

async function saveApprovalWorkflowStore(businessId: string, store: ApprovalWorkflowStore) {
  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId, type: APPROVAL_WORKFLOW_RULE_TYPE } },
    create: { businessId, type: APPROVAL_WORKFLOW_RULE_TYPE, enabled: true, config: store as unknown as object },
    update: { enabled: true, config: store as unknown as object },
  });
}

aiRouter.get("/approval-queue", async (req, res) => {
  const b = biz(req);
  const [store, posts] = await Promise.all([
    loadApprovalWorkflowStore(b.id),
    prisma.socialPost.findMany({
      where: { businessId: b.id },
      orderBy: { createdAt: "desc" },
      take: 60,
      select: {
        id: true,
        headline: true,
        subtext: true,
        caption: true,
        hashtags: true,
        occasion: true,
        status: true,
        language: true,
        scheduledAt: true,
        publishedAt: true,
        createdAt: true,
      },
    }),
  ]);
  const summary = buildApprovalQueueSummary(posts, store);
  res.json({ policy: store.policy, summary });
});

aiRouter.put("/approval-queue/policy", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      enabled: z.boolean().optional(),
      requireApprovalBeforePublish: z.boolean().optional(),
      approverMinRole: z.enum(APPROVER_MIN_ROLES).optional(),
      slaHours: z.number().int().min(4).max(168).optional(),
    })
    .parse(req.body ?? {});

  const store = await loadApprovalWorkflowStore(b.id);
  const nextPolicy = normalizeApprovalPolicy({ ...store.policy, ...body });
  store.policy = nextPolicy;
  await saveApprovalWorkflowStore(b.id, store);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "CONTENT_APPROVAL_POLICY_UPDATED",
      targetType: "Business",
      targetId: b.id,
      meta: nextPolicy as unknown as object,
      ip: req.ip ?? null,
    },
  });

  res.json({ policy: nextPolicy });
});

aiRouter.post("/approval-queue/:postId/transition", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const postId = param(req, "postId");
  const body = z
    .object({
      stage: z.enum(APPROVAL_STAGES),
      comment: optional(z.string().max(400)),
    })
    .parse(req.body ?? {});

  const postRow = await prisma.socialPost.findFirst({ where: { id: postId, businessId: b.id } });
  if (!postRow) throw notFound("Post");
  if (postRow.status === "PUBLISHED") throw new HttpError(400, "Published posts cannot change approval stage");

  const store = await loadApprovalWorkflowStore(b.id);
  const existing = store.records[postId] ?? {
    postId,
    stage: (postRow.status === "SCHEDULED" ? "SCHEDULED" : "DRAFT") as ApprovalStage,
    submittedAt: null,
    reviewedAt: null,
    reviewedBy: null,
    comments: [],
    versions: [],
  };

  if (!canTransitionApprovalStage(existing.stage, body.stage)) {
    throw new HttpError(400, `Cannot move post directly from ${existing.stage} to ${body.stage}`);
  }

  const actorRole = (req as { workspaceRole?: string }).workspaceRole ?? "OWNER";
  if ((body.stage === "APPROVED" || body.stage === "CHANGES_REQUESTED") && !canApproveWithRole(actorRole, store.policy.approverMinRole)) {
    throw new HttpError(403, `Requires ${store.policy.approverMinRole} role or higher to approve or request changes`);
  }

  const nowIso = new Date().toISOString();
  const actorLabel = actorRole ? `${actorRole.charAt(0)}${actorRole.slice(1).toLowerCase()}` : "Team";
  const nextVersions = appendContentVersion(existing.versions, {
    headline: postRow.headline,
    subtext: postRow.subtext ?? "",
    caption: postRow.caption,
    hashtags: postRow.hashtags,
    savedAt: nowIso,
    savedBy: actorLabel,
    note: body.comment?.trim() || `Stage moved to ${body.stage}`,
  });

  const nextComments = body.comment?.trim()
    ? [
        ...existing.comments,
        { id: publicId(8), author: actorLabel, stage: body.stage, message: body.comment.trim(), createdAt: nowIso },
      ].slice(-20)
    : existing.comments;

  const updatedRecord = {
    postId,
    stage: body.stage,
    submittedAt: body.stage === "IN_REVIEW" ? nowIso : existing.submittedAt,
    reviewedAt: body.stage === "APPROVED" || body.stage === "CHANGES_REQUESTED" ? nowIso : existing.reviewedAt,
    reviewedBy: body.stage === "APPROVED" || body.stage === "CHANGES_REQUESTED" ? actorLabel : existing.reviewedBy,
    comments: nextComments,
    versions: nextVersions,
  };

  store.records[postId] = updatedRecord;
  await saveApprovalWorkflowStore(b.id, store);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "CONTENT_APPROVAL_TRANSITION",
      targetType: "SocialPost",
      targetId: postId,
      meta: { from: existing.stage, to: body.stage, version: nextVersions[nextVersions.length - 1]?.version ?? 1 },
      ip: req.ip ?? null,
    },
  });

  res.json({ ok: true, record: updatedRecord });
});

aiRouter.post("/approval-queue/:postId/restore/:version", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const postId = param(req, "postId");
  const versionNum = Number(param(req, "version"));
  if (!Number.isInteger(versionNum) || versionNum < 1) throw new HttpError(400, "Invalid version number");

  const postRow = await prisma.socialPost.findFirst({ where: { id: postId, businessId: b.id } });
  if (!postRow) throw notFound("Post");

  const store = await loadApprovalWorkflowStore(b.id);
  const existing = store.records[postId];
  const target = existing?.versions.find((v) => v.version === versionNum);
  if (!existing || !target) throw notFound("Content version");

  const updatedPost = await prisma.socialPost.update({
    where: { id: postId },
    data: {
      headline: target.headline,
      subtext: target.subtext,
      caption: target.caption,
      hashtags: target.hashtags,
    },
  });

  const actorRole = (req as { workspaceRole?: string }).workspaceRole ?? "OWNER";
  const actorLabel = `${actorRole.charAt(0)}${actorRole.slice(1).toLowerCase()}`;
  const nowIso = new Date().toISOString();
  existing.versions = appendContentVersion(existing.versions, {
    headline: target.headline,
    subtext: target.subtext,
    caption: target.caption,
    hashtags: target.hashtags,
    savedAt: nowIso,
    savedBy: actorLabel,
    note: `Restored from v${versionNum}`,
  });
  existing.stage = "DRAFT";
  store.records[postId] = existing;
  await saveApprovalWorkflowStore(b.id, store);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "CONTENT_VERSION_RESTORED",
      targetType: "SocialPost",
      targetId: postId,
      meta: { restoredVersion: versionNum, newVersion: existing.versions[existing.versions.length - 1]?.version },
      ip: req.ip ?? null,
    },
  });

  res.json({ ok: true, post: updatedPost, record: existing });
});

aiRouter.get("/approval-queue/export", async (req, res) => {
  const b = biz(req);
  const [store, posts] = await Promise.all([
    loadApprovalWorkflowStore(b.id),
    prisma.socialPost.findMany({
      where: { businessId: b.id },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        headline: true,
        subtext: true,
        caption: true,
        hashtags: true,
        occasion: true,
        status: true,
        language: true,
        scheduledAt: true,
        publishedAt: true,
        createdAt: true,
      },
    }),
  ]);
  const summary = buildApprovalQueueSummary(posts, store);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="depioro-content-approval-queue.csv"`);
  return res.send(formatApprovalQueueCsv(summary));
});

// ---------------------------------------------------------------- content performance & studio executive report (Phase 79)

const STUDIO_AUDIT_ACTIONS = [
  "CONTENT_BRAND_DNA_UPDATED",
  "COPY_STUDIO_DRAFT_SAVED",
  "POSTER_STUDIO_EXPORTED",
  "CAMPAIGN_LOCAL_EVENT_ADDED",
  "CAMPAIGN_CALENDAR_QUEUED",
  "STORYBOARD_EXPORTED",
  "STORYBOARD_DRAFT_SAVED",
  "HASHTAG_SET_SAVED",
  "CONTENT_REPURPOSED_SAVED",
  "CONTENT_APPROVAL_TRANSITION",
  "CONTENT_VERSION_RESTORED",
];

function parseReportWindow(raw: unknown): ReportWindowDays {
  const n = Number(raw);
  return (REPORT_WINDOWS as readonly number[]).includes(n) ? (n as ReportWindowDays) : 30;
}

async function computeStudioReportForBusiness(b: ReturnType<typeof biz>, windowDays: ReportWindowDays) {
  const since = new Date(Date.now() - windowDays * 86_400_000);
  const [brandState, workflowStore, socialPosts, googlePosts, whatsappCampaigns, auditEvents] = await Promise.all([
    loadWorkspaceBrandDna(b),
    loadApprovalWorkflowStore(b.id),
    prisma.socialPost.findMany({
      where: { businessId: b.id, createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
      take: 250,
      select: {
        id: true,
        kind: true,
        language: true,
        caption: true,
        hashtags: true,
        headline: true,
        subtext: true,
        occasion: true,
        status: true,
        channels: true,
        aiGenerated: true,
        scheduledAt: true,
        publishedAt: true,
        createdAt: true,
      },
    }),
    prisma.googlePost.findMany({
      where: { businessId: b.id, createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, status: true, topicType: true, createdAt: true, postedAt: true },
    }),
    prisma.campaign.findMany({
      where: { businessId: b.id, channel: "WHATSAPP", createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
      take: 150,
      select: { id: true, status: true, sentCount: true, failedCount: true, createdAt: true, sentAt: true },
    }),
    prisma.auditLog.findMany({
      where: { businessId: b.id, action: { in: STUDIO_AUDIT_ACTIONS }, createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
      take: 300,
      select: { action: true, createdAt: true },
    }),
  ]);

  const approvalSummary = buildApprovalQueueSummary(socialPosts, workflowStore);
  const report = buildStudioExecutiveReport({
    business: { name: b.name, city: b.city, category: b.category },
    windowDays,
    socialPosts,
    googlePosts,
    whatsappCampaigns,
    auditEvents,
    brandDna: brandState.dna,
    brandCompleteness: { score: brandState.completeness.score, grade: brandState.completeness.grade },
    approvalSummary,
    approvalSlaHours: workflowStore.policy.slaHours,
  });

  return { report, brandDna: brandState.dna };
}

aiRouter.get("/studio-report", async (req, res) => {
  const b = biz(req);
  const windowDays = parseReportWindow(req.query.days);
  const { report } = await computeStudioReportForBusiness(b, windowDays);
  res.json({
    report,
    windows: REPORT_WINDOWS,
    markdown: formatStudioReportMarkdown(report),
  });
});

aiRouter.post("/studio-report/export", async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      days: z.number().int().optional(),
      output: z.enum(["print-html", "csv", "markdown"]).default("print-html"),
      agencyName: optional(z.string().max(80)),
      preparedFor: optional(z.string().max(80)),
      notes: optional(z.string().max(600)),
    })
    .parse(req.body ?? {});

  const windowDays = parseReportWindow(body.days);
  const { report, brandDna } = await computeStudioReportForBusiness(b, windowDays);
  const opts = {
    agencyName: body.agencyName,
    preparedFor: body.preparedFor,
    accentColor: brandDna.primaryColor,
    notes: body.notes,
  };

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "STUDIO_REPORT_EXPORTED",
      targetType: "Business",
      targetId: b.id,
      meta: { windowDays, output: body.output, healthScore: report.health.score, whiteLabel: Boolean(body.agencyName) },
      ip: req.ip ?? null,
    },
  });

  if (body.output === "csv") {
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="depioro-studio-report-${windowDays}d.csv"`);
    return res.send(formatStudioReportCsv(report));
  }
  if (body.output === "markdown") {
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="depioro-studio-report-${windowDays}d.md"`);
    return res.send(formatStudioReportMarkdown(report, opts));
  }
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="depioro-studio-report-${windowDays}d.html"`);
  return res.send(renderStudioReportPrintHtml(report, opts));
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

aiRouter.post("/posts/:id/publish", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const p = await findPost(b.id, param(req, "id"));
  const body = z
    .object({ channels: z.array(z.enum(["FACEBOOK", "INSTAGRAM"])).min(1, "Pick Facebook and/or Instagram"), scheduledAt: dateInput.optional().nullable() })
    .parse(req.body);
  const preflight = validateSocialPostPreflight({
    channels: body.channels,
    caption: p.caption,
    hashtags: p.hashtags,
    hasImage: Boolean(p.imagePath),
    provider: config.social.provider,
    hasMetaToken: Boolean(b.metaAccessToken),
    hasPageId: Boolean(b.metaPageId),
    hasIgUserId: Boolean(b.metaIgUserId),
  });
  if (!preflight.ok) {
    throw new HttpError(400, preflight.errors[0] ?? "Post failed pre-flight channel validation");
  }
  if (body.scheduledAt && body.scheduledAt.getTime() > Date.now() + 60_000) {
    return res.json(await prisma.socialPost.update({ where: { id: p.id }, data: { channels: body.channels, status: "SCHEDULED", scheduledAt: body.scheduledAt } }));
  }
  await prisma.socialPost.update({ where: { id: p.id }, data: { channels: body.channels } });
  res.json(await publishSocialPost(p.id));
});

aiRouter.put("/social", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      metaPageId: optional(z.string().regex(/^\d{5,25}$/, "Page ID is a number")),
      metaIgUserId: optional(z.string().regex(/^\d{5,25}$/, "Instagram account ID is a number")),
      metaAccessToken: optional(z.string().min(20).max(1000)),
      aiLanguage: lang.optional(),
    })
    .parse(req.body);

  const data: Record<string, unknown> = { ...body };
  let tokenEncrypted = false;
  if (typeof body.metaAccessToken === "string" && body.metaAccessToken.trim()) {
    data.metaAccessToken = encryptMetaToken(body.metaAccessToken);
    tokenEncrypted = true;
  }

  const updated = await prisma.business.update({ where: { id: b.id }, data });
  if (tokenEncrypted || body.metaPageId !== undefined || body.metaIgUserId !== undefined) {
    await prisma.auditLog.create({
      data: {
        actorId: req.userId ?? null,
        businessId: b.id,
        action: "META_CONNECTION_UPDATED",
        targetType: "Business",
        targetId: b.id,
        meta: {
          tokenEncrypted,
          hasPageId: Boolean(updated.metaPageId),
          hasIgUserId: Boolean(updated.metaIgUserId),
        },
        ip: req.ip ?? null,
      },
    });
  }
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
