/**
 * Phase 72: Multi-Channel AI Copywriting Studio Engine
 *
 * Generates, validates, scores, and exports Brand-DNA-aligned copy across 5 local-business channels:
 * - GBP_UPDATE (Google Business Profile Update)
 * - INSTAGRAM_FACEBOOK (Instagram & Facebook Caption)
 * - WHATSAPP_BROADCAST (WhatsApp Broadcast Message)
 * - META_GOOGLE_AD (Local Ad Copy: Headline, Primary Text, Description, CTA)
 * - LOCAL_MICRO_BLOG (Local SEO Micro-Blog / Storefront Story)
 */

import {
  auditCaptionAgainstBrandDna,
  type BrandCopyAuditResult,
  type ContentBrandDna,
  type ContentLanguage,
} from "./contentBrandDna.js";

export const COPY_CHANNELS = [
  "GBP_UPDATE",
  "INSTAGRAM_FACEBOOK",
  "WHATSAPP_BROADCAST",
  "META_GOOGLE_AD",
  "LOCAL_MICRO_BLOG",
] as const;

export type CopyChannel = (typeof COPY_CHANNELS)[number];

export const COPY_GOALS = [
  "OFFER",
  "FESTIVAL",
  "NEW_ARRIVAL",
  "TRUST_STORY",
  "LOCAL_SEO",
  "REMINDER",
] as const;

export type CopyGoal = (typeof COPY_GOALS)[number];

export interface ChannelSpec {
  id: CopyChannel;
  label: string;
  shortLabel: string;
  maxChars: number;
  idealMinChars: number;
  allowHashtags: boolean;
  requiresHeadline: boolean;
  description: string;
  bestFor: string;
}

export const CHANNEL_SPECS: Record<CopyChannel, ChannelSpec> = {
  GBP_UPDATE: {
    id: "GBP_UPDATE",
    label: "Google Business Profile Update",
    shortLabel: "GBP Update",
    maxChars: 1500,
    idealMinChars: 180,
    allowHashtags: false,
    requiresHeadline: false,
    description: "Plain-text local search update for Google Maps with natural city/category keywords and zero hashtags.",
    bestFor: "Google Maps visibility & local search ranking",
  },
  INSTAGRAM_FACEBOOK: {
    id: "INSTAGRAM_FACEBOOK",
    label: "Instagram & Facebook Caption",
    shortLabel: "IG / FB",
    maxChars: 2200,
    idealMinChars: 80,
    allowHashtags: true,
    requiresHeadline: true,
    description: "Scroll-stopping social hook, concise benefits, clear CTA, and local + brand hashtags.",
    bestFor: "Social engagement, reels & festive posters",
  },
  WHATSAPP_BROADCAST: {
    id: "WHATSAPP_BROADCAST",
    label: "WhatsApp Broadcast",
    shortLabel: "WhatsApp",
    maxChars: 1024,
    idealMinChars: 60,
    allowHashtags: false,
    requiresHeadline: false,
    description: "Personal, scannable customer message supporting {name} placeholder with instant order CTA.",
    bestFor: "Repeat orders from existing customers",
  },
  META_GOOGLE_AD: {
    id: "META_GOOGLE_AD",
    label: "Local Ad Copy (Meta / Google Ads)",
    shortLabel: "Local Ad",
    maxChars: 320,
    idealMinChars: 50,
    allowHashtags: false,
    requiresHeadline: true,
    description: "High-converting punchy ad headline (<=40 chars), primary text, description, and CTA button label.",
    bestFor: "Paid local reach, lead generation & offers",
  },
  LOCAL_MICRO_BLOG: {
    id: "LOCAL_MICRO_BLOG",
    label: "Local SEO Micro-Blog",
    shortLabel: "Micro-Blog",
    maxChars: 2800,
    idealMinChars: 350,
    allowHashtags: false,
    requiresHeadline: true,
    description: "Structured 250–450 word neighborhood guide with SEO title, subheadings, and local CTA.",
    bestFor: "Storefront SEO, WhatsApp catalog notes & website updates",
  },
};

export interface CopyDraftVariant {
  channel: CopyChannel;
  headline: string;
  body: string;
  cta: string;
  hashtags: string[];
  metaDescription?: string;
}

export interface ChannelCopyEvaluation {
  score: number;
  passed: boolean;
  charCount: number;
  maxChars: number;
  warnings: string[];
  suggestions: string[];
  brandAudit: BrandCopyAuditResult;
}

export interface EvaluatedCopyVariant extends CopyDraftVariant {
  evaluation: ChannelCopyEvaluation;
}

export interface MultiChannelCopyRequest {
  channels: CopyChannel[];
  goal: CopyGoal;
  topic: string;
  occasion?: string | null;
  language: ContentLanguage;
  products?: Array<{ name: string; price: number; mrp?: number | null }>;
}

export interface BusinessCopyContext {
  name: string;
  city?: string | null;
  category?: string | null;
  phone: string;
  storeUrl: string;
}

const formatInr = (paise: number) => `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;

export function evaluateChannelCopy(
  variant: CopyDraftVariant,
  dna: ContentBrandDna,
): ChannelCopyEvaluation {
  const spec = CHANNEL_SPECS[variant.channel];
  const body = variant.body.trim();
  const headline = variant.headline.trim();
  const charCount = body.length;
  const warnings: string[] = [];
  const suggestions: string[] = [];

  // For non-hashtag channels, don't penalize missing brand hashtags inside brandAudit
  const effectiveDna: ContentBrandDna = spec.allowHashtags
    ? dna
    : { ...dna, brandHashtags: [] };
  const brandAudit = auditCaptionAgainstBrandDna(
    `${headline ? `${headline}\n` : ""}${body}`,
    variant.hashtags,
    effectiveDna,
  );

  let score = brandAudit.score;

  if (charCount > spec.maxChars) {
    score -= 20;
    warnings.push(`Exceeds ${spec.shortLabel} limit (${charCount}/${spec.maxChars} chars).`);
  } else if (charCount < spec.idealMinChars) {
    score -= 10;
    suggestions.push(`Consider adding a bit more local detail (${charCount} chars; ideal ${spec.idealMinChars}+).`);
  }

  const inlineHashtags = body.match(/#[a-zA-Z0-9_\u0900-\u097F]+/g) ?? [];
  if (!spec.allowHashtags && (variant.hashtags.length > 0 || inlineHashtags.length > 0)) {
    score -= 15;
    warnings.push(`${spec.shortLabel} performs best without hashtags — remove them for cleaner reach.`);
  }

  if (spec.requiresHeadline && headline.length < 4) {
    score -= 12;
    warnings.push(`${spec.shortLabel} needs a punchy headline.`);
  }

  if (variant.channel === "META_GOOGLE_AD" && headline.length > 40) {
    score -= 10;
    warnings.push(`Ad headline is ${headline.length} chars (keep <= 40 chars to prevent truncation).`);
  }

  if (!variant.cta.trim()) {
    score -= 8;
    suggestions.push("Add a clear Call-to-Action (e.g. WhatsApp order, Call Now, or Visit Store).");
  }

  const finalScore = Math.max(0, Math.min(100, score));
  const passed =
    brandAudit.bannedViolations.length === 0 &&
    charCount <= spec.maxChars &&
    finalScore >= 70;

  return {
    score: finalScore,
    passed,
    charCount,
    maxChars: spec.maxChars,
    warnings: [...brandAudit.issues, ...warnings],
    suggestions: [...brandAudit.suggestions, ...suggestions],
    brandAudit,
  };
}

export function buildMultiChannelPrompt(
  business: BusinessCopyContext,
  req: MultiChannelCopyRequest,
  brandDnaContext?: string | null,
): string {
  const productLines = req.products?.length
    ? "Featured products:\n" +
      req.products
        .map((p) => `- ${p.name}: ${formatInr(p.price)}${p.mrp && p.mrp > p.price ? ` (MRP ${formatInr(p.mrp)})` : ""}`)
        .join("\n")
    : null;

  const channelGuide = req.channels
    .map((ch) => {
      const s = CHANNEL_SPECS[ch];
      return `- ${ch} (${s.label}): max ${s.maxChars} chars, hashtags=${s.allowHashtags ? "5-8" : "NONE"}, headline=${s.requiresHeadline ? "REQUIRED" : "optional"}. ${s.description}`;
    })
    .join("\n");

  return [
    `Business: ${business.name}${business.category ? ` (${business.category})` : ""}${business.city ? ` in ${business.city}` : ""}`,
    `Phone/WhatsApp: ${business.phone} | Store URL: ${business.storeUrl}`,
    brandDnaContext || null,
    `Campaign Goal: ${req.goal}`,
    req.occasion ? `Occasion: ${req.occasion}` : null,
    `Brief / Topic: ${req.topic}`,
    productLines,
    `Requested Language: ${req.language}`,
    "Generate EXACTLY one tailored variant for each requested channel:",
    channelGuide,
    "Never invent discounts, prices, or claims not stated in the brief or approved offers.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildFallbackMultiChannelPack(
  business: BusinessCopyContext,
  req: MultiChannelCopyRequest,
  dna: ContentBrandDna,
): CopyDraftVariant[] {
  const city = business.city?.trim() || "your area";
  const category = business.category?.trim() || "local store";
  const occ = req.occasion?.trim() || (req.goal === "FESTIVAL" ? "Festive Special" : req.goal === "OFFER" ? "Special Offer" : "Fresh Update");
  const topic = req.topic.trim();
  const firstProduct = req.products?.[0];
  const productBit = firstProduct
    ? `${firstProduct.name} at ${formatInr(firstProduct.price)}${firstProduct.mrp && firstProduct.mrp > firstProduct.price ? ` (MRP ${formatInr(firstProduct.mrp)})` : ""}`
    : "";
  const primaryCta = dna.callToActions[0] || `WhatsApp ${business.phone}`;
  const defaultTags =
    dna.brandHashtags.length > 0
      ? dna.brandHashtags.slice(0, 6)
      : [`#${business.name.replace(/[^a-zA-Z0-9]/g, "") || "LocalShop"}`, "#ShopLocal", `#${city.replace(/[^a-zA-Z0-9]/g, "") || "India"}`];

  const isHindi = req.language === "hindi";
  const isEnglish = req.language === "english";

  return req.channels.map((channel): CopyDraftVariant => {
    switch (channel) {
      case "GBP_UPDATE": {
        const body = isHindi
          ? `${occ} — ${business.name} (${city}) में आपका स्वागत है। ${topic}${productBit ? ` खास आकर्षण: ${productBit}।` : ""} ${dna.tagline ? `${dna.tagline}। ` : ""}भरोसेमंद क्वालिटी और सही दाम के लिए आज ही पधारें या WhatsApp करें: ${business.phone}। ऑनलाइन स्टोर देखें: ${business.storeUrl}`
          : isEnglish
            ? `${occ} at ${business.name} in ${city}. ${topic}${productBit ? ` Featured: ${productBit}.` : ""} Looking for a trusted ${category.toLowerCase()} in ${city}? ${dna.uspPoints[0] ? `${dna.uspPoints[0]}. ` : ""}Visit our store today, order online at ${business.storeUrl}, or message us on WhatsApp at ${business.phone}.`
            : `${occ} at ${business.name}, ${city}! ${topic}${productBit ? ` Featured: ${productBit}.` : ""} Agar aap ${city} mein best ${category.toLowerCase()} dhoondh rahe hain, toh aaj hi visit karein. ${dna.uspPoints[0] ? `${dna.uspPoints[0]}. ` : ""}${primaryCta} ya online order karein: ${business.storeUrl}`;
        return {
          channel,
          headline: `${occ} — ${business.name}`.slice(0, 50),
          body: body.slice(0, CHANNEL_SPECS.GBP_UPDATE.maxChars),
          cta: primaryCta,
          hashtags: [],
        };
      }
      case "INSTAGRAM_FACEBOOK": {
        const emoji = dna.emojiDensity === "NONE" ? "" : "✨ ";
        const body = isHindi
          ? `${emoji}${occ} का खास अपडेट — ${business.name}!\n\n${topic}${productBit ? `\n• ${productBit}` : ""}\n${dna.uspPoints[0] ? `• ${dna.uspPoints[0]}\n` : ""}\n${primaryCta}\nऑर्डर लिंक: ${business.storeUrl}`
          : isEnglish
            ? `${emoji}${occ} at ${business.name}!\n\n${topic}${productBit ? `\n• ${productBit}` : ""}\n${dna.uspPoints[0] ? `• ${dna.uspPoints[0]}\n` : ""}\n${primaryCta}\nShop online: ${business.storeUrl}`
            : `${emoji}${occ} special at ${business.name}!\n\n${topic}${productBit ? `\n• ${productBit}` : ""}\n${dna.uspPoints[0] ? `• ${dna.uspPoints[0]}\n` : ""}\n${primaryCta}\nOnline store: ${business.storeUrl}`;
        return {
          channel,
          headline: `${occ} at ${business.name}`.slice(0, 45),
          body,
          cta: primaryCta,
          hashtags: defaultTags,
        };
      }
      case "WHATSAPP_BROADCAST": {
        const body = isHindi
          ? `नमस्ते {name} जी,\n${business.name} की तरफ से ${occ} अपडेट!\n\n${topic}${productBit ? `\nखास प्रोडक्ट: ${productBit}` : ""}\n\nऑर्डर या जानकारी के लिए इसी मैसेज पर रिप्लाई करें या देखें: ${business.storeUrl}`
          : isEnglish
            ? `Hi {name},\nQuick ${occ} update from ${business.name}!\n\n${topic}${productBit ? `\nFeatured: ${productBit}` : ""}\n\nReply to this message to order or browse online: ${business.storeUrl}`
            : `Namaste {name} ji,\n${business.name} ki taraf se ${occ} update!\n\n${topic}${productBit ? `\nFeatured: ${productBit}` : ""}\n\nOrder karne ke liye isi message par reply karein ya online dekhein: ${business.storeUrl}`;
        return {
          channel,
          headline: `${occ} WhatsApp Update`,
          body: body.slice(0, CHANNEL_SPECS.WHATSAPP_BROADCAST.maxChars),
          cta: `Reply on WhatsApp (${business.phone})`,
          hashtags: [],
        };
      }
      case "META_GOOGLE_AD": {
        const headline = `${occ} | ${business.name}`.slice(0, 38);
        const body = isEnglish
          ? `${topic}${productBit ? ` — ${productBit}.` : ""} Trusted ${category.toLowerCase()} in ${city}. ${primaryCta}.`
          : `${topic}${productBit ? ` — ${productBit}.` : ""} ${city} ka trusted ${category.toLowerCase()}. ${primaryCta}.`;
        return {
          channel,
          headline,
          body: body.slice(0, CHANNEL_SPECS.META_GOOGLE_AD.maxChars),
          cta: req.goal === "OFFER" ? "Claim Offer" : "Order on WhatsApp",
          hashtags: [],
          metaDescription: `${business.name} in ${city} — ${dna.tagline || primaryCta}`.slice(0, 90),
        };
      }
      case "LOCAL_MICRO_BLOG": {
        const title = `${occ}: Why ${city} Shoppers Choose ${business.name}`;
        const uspList = dna.uspPoints.length
          ? dna.uspPoints.map((u) => `- ${u}`).join("\n")
          : `- Quality products curated for ${city}\n- Friendly service and fast WhatsApp support`;
        const body = [
          `## ${title}`,
          "",
          `${topic}${productBit ? ` Right now, customers are loving **${productBit}**.` : ""}`,
          "",
          `### What Makes ${business.name} Different in ${city}`,
          uspList,
          "",
          `### How to Order or Visit`,
          `Whether you prefer visiting us in ${city} or ordering from home, ${business.name} makes it effortless. ${primaryCta} or explore our live catalog at ${business.storeUrl}.`,
        ].join("\n");
        return {
          channel,
          headline: title.slice(0, 75),
          body,
          cta: primaryCta,
          hashtags: [],
          metaDescription: `${occ} at ${business.name} in ${city}. ${topic}`.slice(0, 155),
        };
      }
    }
  });
}

export function normalizeAndEvaluateCopyPack(
  variants: CopyDraftVariant[],
  dna: ContentBrandDna,
): EvaluatedCopyVariant[] {
  return variants.map((v) => {
    const spec = CHANNEL_SPECS[v.channel];
    const cleanTags = spec.allowHashtags
      ? v.hashtags
          .map((h) => h.trim().replace(/\s+/g, ""))
          .filter(Boolean)
          .map((h) => (h.startsWith("#") ? h : `#${h}`))
          .slice(0, 10)
      : [];
    const normalized: CopyDraftVariant = {
      channel: v.channel,
      headline: v.headline.trim().slice(0, 90),
      body: v.body.trim(),
      cta: v.cta.trim().slice(0, 80),
      hashtags: cleanTags,
      ...(v.metaDescription ? { metaDescription: v.metaDescription.trim().slice(0, 160) } : {}),
    };
    return {
      ...normalized,
      evaluation: evaluateChannelCopy(normalized, dna),
    };
  });
}

export function formatCopyPackMarkdown(
  businessName: string,
  topic: string,
  variants: EvaluatedCopyVariant[],
): string {
  const lines: string[] = [
    `# Multi-Channel Copy Pack — ${businessName}`,
    "",
    `**Brief:** ${topic}`,
    "",
  ];
  for (const v of variants) {
    const spec = CHANNEL_SPECS[v.channel];
    lines.push(`## ${spec.label} (Score: ${v.evaluation.score}/100)`);
    if (v.headline) lines.push(`**Headline:** ${v.headline}`);
    lines.push("", v.body, "");
    if (v.cta) lines.push(`**CTA:** ${v.cta}`);
    if (v.hashtags.length) lines.push(`**Hashtags:** ${v.hashtags.join(" ")}`);
    if (v.metaDescription) lines.push(`**Meta Description:** ${v.metaDescription}`);
    lines.push("");
  }
  return lines.join("\n").trim() + "\n";
}
