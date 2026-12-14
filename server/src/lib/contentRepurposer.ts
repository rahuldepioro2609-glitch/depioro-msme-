import { auditCaptionAgainstBrandDna, type ContentBrandDna, type ContentLanguage } from "./contentBrandDna.js";

export const REPURPOSE_SOURCE_TYPES = ["SOCIAL_POST", "CUSTOMER_REVIEW", "PRODUCT_LAUNCH", "RAW_TEXT"] as const;
export type RepurposeSourceType = (typeof REPURPOSE_SOURCE_TYPES)[number];

export const REPURPOSE_TARGETS = [
  "GBP_UPDATE",
  "INSTAGRAM_CAROUSEL_CAPTION",
  "WHATSAPP_BROADCAST",
  "REEL_HOOK_SCRIPT",
  "META_LOCAL_AD",
  "LINKEDIN_LOCAL_STORY",
] as const;
export type RepurposeTarget = (typeof REPURPOSE_TARGETS)[number];

export const REPURPOSE_TONES = ["BRAND_DEFAULT", "FESTIVE_WARM", "URGENT_PROMO", "PREMIUM_LUXE", "TRUST_STORY"] as const;
export type RepurposeTone = (typeof REPURPOSE_TONES)[number];

export interface RepurposeTargetSpec {
  id: RepurposeTarget;
  label: string;
  shortLabel: string;
  maxBodyChars: number;
  maxHeadlineChars: number;
  hashtagsAllowed: boolean;
  destination: "GooglePost" | "Campaign" | "SocialPost";
  guidance: string;
}

export const REPURPOSE_TARGET_SPECS: Record<RepurposeTarget, RepurposeTargetSpec> = {
  GBP_UPDATE: {
    id: "GBP_UPDATE",
    label: "Google Business Profile Update",
    shortLabel: "GBP Post",
    maxBodyChars: 1400,
    maxHeadlineChars: 70,
    hashtagsAllowed: false,
    destination: "GooglePost",
    guidance: "Plain text, local area & keyword-rich, zero hashtags, direct visit/call CTA.",
  },
  INSTAGRAM_CAROUSEL_CAPTION: {
    id: "INSTAGRAM_CAROUSEL_CAPTION",
    label: "Instagram / Facebook Caption",
    shortLabel: "IG / FB Post",
    maxBodyChars: 2000,
    maxHeadlineChars: 60,
    hashtagsAllowed: true,
    destination: "SocialPost",
    guidance: "Strong first-line hook, scannable lines, 5–8 local & branded hashtags.",
  },
  WHATSAPP_BROADCAST: {
    id: "WHATSAPP_BROADCAST",
    label: "WhatsApp Customer Broadcast",
    shortLabel: "WhatsApp",
    maxBodyChars: 850,
    maxHeadlineChars: 60,
    hashtagsAllowed: false,
    destination: "Campaign",
    guidance: "Warm personal greeting with {name}, crisp 3–5 lines, zero hashtags, reply CTA.",
  },
  REEL_HOOK_SCRIPT: {
    id: "REEL_HOOK_SCRIPT",
    label: "30-Sec Reel / Short Voiceover",
    shortLabel: "Reel Script",
    maxBodyChars: 900,
    maxHeadlineChars: 60,
    hashtagsAllowed: true,
    destination: "SocialPost",
    guidance: "3-second hook + 3 spoken beats + closing WhatsApp/visit CTA.",
  },
  META_LOCAL_AD: {
    id: "META_LOCAL_AD",
    label: "Meta / Google Local Ad",
    shortLabel: "Local Ad",
    maxBodyChars: 450,
    maxHeadlineChars: 40,
    hashtagsAllowed: false,
    destination: "SocialPost",
    guidance: "Punchy <=40 char headline, benefit-led primary text, zero hashtag clutter.",
  },
  LINKEDIN_LOCAL_STORY: {
    id: "LINKEDIN_LOCAL_STORY",
    label: "Founder / Brand Story Post",
    shortLabel: "Brand Story",
    maxBodyChars: 1800,
    maxHeadlineChars: 70,
    hashtagsAllowed: true,
    destination: "SocialPost",
    guidance: "Authentic local business craft/trust narrative with 3–4 clean hashtags.",
  },
};

export interface BusinessRepurposeContext {
  name: string;
  city?: string | null;
  category?: string | null;
  phone: string;
  storeUrl: string;
}

export interface RepurposeRequest {
  sourceType: RepurposeSourceType;
  sourceTitle?: string | null;
  sourceText: string;
  targets: RepurposeTarget[];
  tone: RepurposeTone;
  targetLanguage: ContentLanguage;
}

export interface RepurposedDraftItem {
  target: RepurposeTarget;
  headline: string;
  body: string;
  cta: string;
  hashtags: string[];
}

export interface EvaluatedRepurposedItem extends RepurposedDraftItem {
  spec: RepurposeTargetSpec;
  score: number;
  grade: "A+" | "A" | "B" | "C" | "D";
  charCount: number;
  preservedNumbers: boolean;
  warnings: string[];
  brandAudit: ReturnType<typeof auditCaptionAgainstBrandDna>;
}

const TONE_DESC: Record<RepurposeTone, string> = {
  BRAND_DEFAULT: "Match the workspace's configured Brand DNA voice tone.",
  FESTIVE_WARM: "Warm, celebratory, welcoming Indian family tone.",
  URGENT_PROMO: "High-energy, action-oriented, time-sensitive offer tone without fake scarcity.",
  PREMIUM_LUXE: "Refined, quality-first, minimalist upscale tone.",
  TRUST_STORY: "Authentic, customer-first storytelling highlighting reliability and local trust.",
};

function extractKeyNumbers(text: string): string[] {
  const matches = text.match(/(?:₹\s?\d[\d,]*|\d+\s?%)/g) ?? [];
  return Array.from(new Set(matches.map((m) => m.replace(/\s+/g, "")))).slice(0, 6);
}

export function buildRepurposePrompt(
  business: BusinessRepurposeContext,
  req: RepurposeRequest,
  brandDnaContext?: string | null,
): string {
  const targetLines = req.targets
    .map((t) => {
      const spec = REPURPOSE_TARGET_SPECS[t];
      return `- ${t} (${spec.label}): max ${spec.maxBodyChars} chars, headline <= ${spec.maxHeadlineChars} chars, hashtags: ${spec.hashtagsAllowed ? "YES" : "NONE"}. ${spec.guidance}`;
    })
    .join("\n");

  return [
    `Business: ${business.name}${business.category ? ` (${business.category})` : ""}${business.city ? ` in ${business.city}` : ""}`,
    `Phone/WhatsApp: ${business.phone} | Store: ${business.storeUrl}`,
    brandDnaContext || null,
    `Source Type: ${req.sourceType}${req.sourceTitle ? ` (${req.sourceTitle})` : ""}`,
    `Source Content to Repurpose:\n"""\n${req.sourceText.trim()}\n"""`,
    `Tone Shift: ${req.tone} — ${TONE_DESC[req.tone]}`,
    `Target Language: ${req.targetLanguage}`,
    `Generate adapted variants for ALL of these targets:\n${targetLines}`,
    "Preserve every real price (₹) and discount (%) from the source accurately; NEVER invent new discounts or false claims.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function buildFallbackRepurposedPack(
  business: BusinessRepurposeContext,
  req: RepurposeRequest,
  dna: ContentBrandDna,
): RepurposedDraftItem[] {
  const city = business.city?.trim() || "your area";
  const cleanSource = req.sourceText.trim().replace(/\s+/g, " ");
  const snippet = cleanSource.slice(0, 220);
  const title = req.sourceTitle?.trim() || (req.sourceType === "CUSTOMER_REVIEW" ? "Customer Love" : `${business.name} Update`);
  const cta = dna.callToActions[0] || `WhatsApp ${business.phone}`;
  const isHindi = req.targetLanguage === "hindi";
  const isEnglish = req.targetLanguage === "english";

  const tonePrefix =
    req.tone === "FESTIVE_WARM"
      ? isHindi ? "✨ खास शुभकामनाएं! " : "✨ Festive Warmth: "
      : req.tone === "URGENT_PROMO"
        ? isHindi ? "⚡ सीमित समय अपडेट: " : "⚡ Don't Miss Out: "
        : req.tone === "PREMIUM_LUXE"
          ? isHindi ? "✦ प्रीमियम कलेक्शन: " : "✦ Crafted with Care: "
          : req.tone === "TRUST_STORY"
            ? isHindi ? "⭐ ग्राहकों का भरोसा: " : "⭐ Customer Trust: "
            : "";

  const baseTags = Array.from(
    new Set([
      ...dna.brandHashtags.slice(0, 4),
      `#${business.name.replace(/[^A-Za-z0-9]/g, "") || "LocalBusiness"}`,
      city ? `#${city.replace(/[^A-Za-z0-9]/g, "")}` : "#India",
      "#ShopLocal",
    ]),
  ).slice(0, 7);

  return req.targets.map((target) => {
    if (target === "GBP_UPDATE") {
      return {
        target,
        headline: `${title} — ${business.name}`.slice(0, 70),
        body: isHindi
          ? `${tonePrefix}${business.name} (${city}) अपडेट: ${snippet}। अधिक जानकारी या ऑर्डर के लिए ${business.phone} पर कॉल/WhatsApp करें या विज़िट करें: ${business.storeUrl}`
          : isEnglish
            ? `${tonePrefix}Update from ${business.name} in ${city}: ${snippet}. Visit our store, browse ${business.storeUrl}, or call/WhatsApp ${business.phone}.`
            : `${tonePrefix}${business.name} (${city}) se naya update: ${snippet}. Aaj hi visit karein ya WhatsApp karein ${business.phone} par. Store: ${business.storeUrl}`,
        cta,
        hashtags: [],
      };
    }

    if (target === "WHATSAPP_BROADCAST") {
      return {
        target,
        headline: `${title}`.slice(0, 60),
        body: isHindi
          ? `नमस्ते {name} जी 🙏\n${tonePrefix}${business.name} की तरफ़ से खास अपडेट:\n${snippet}\n\n👉 ${cta}\n🛍️ ${business.storeUrl}`
          : isEnglish
            ? `Hello {name} ji 🙏\n${tonePrefix}Quick update from ${business.name}:\n${snippet}\n\n👉 ${cta}\n🛍️ ${business.storeUrl}`
            : `Namaste {name} ji 🙏\n${tonePrefix}${business.name} ki taraf se khaas update:\n${snippet}\n\n👉 ${cta}\n🛍️ ${business.storeUrl}`,
        cta,
        hashtags: [],
      };
    }

    if (target === "REEL_HOOK_SCRIPT") {
      return {
        target,
        headline: `Reel: ${title}`.slice(0, 60),
        body: isHindi
          ? `[0:00–0:03 हुक] ${city} वालों, ${business.name} का ये अपडेट देखा क्या?\n[0:04–0:18 मुख्य बात] ${snippet}\n[0:19–0:30 कॉल-टू-एक्शन] आज ही ${business.phone} पर WhatsApp करें या ${business.name} विज़िट करें!`
          : isEnglish
            ? `[0:00–0:03 Hook] ${city}, here is why everyone is talking about ${business.name}!\n[0:04–0:18 Story] ${snippet}\n[0:19–0:30 CTA] ${cta} on ${business.phone} or check ${business.storeUrl}.`
            : `[0:00–0:03 Hook] ${city} walon, ${business.name} ka ye khaas update dekha?\n[0:04–0:18 Story] ${snippet}\n[0:19–0:30 CTA] Aaj hi ${business.phone} par WhatsApp karein ya store visit karein!`,
        cta,
        hashtags: baseTags,
      };
    }

    if (target === "META_LOCAL_AD") {
      return {
        target,
        headline: `${title}`.slice(0, 40),
        body: isHindi
          ? `${tonePrefix}${snippet} — ${business.name}, ${city}। अभी ऑर्डर या बुकिंग के लिए WhatsApp करें: ${business.phone}।`
          : isEnglish
            ? `${tonePrefix}${snippet} Discover trusted quality at ${business.name} in ${city}. ${cta} via ${business.phone}.`
            : `${tonePrefix}${snippet} — ab ${business.name}, ${city} par! ${cta} · WhatsApp: ${business.phone}.`,
        cta,
        hashtags: [],
      };
    }

    if (target === "LINKEDIN_LOCAL_STORY") {
      return {
        target,
        headline: `${business.name}: ${title}`.slice(0, 70),
        body: isHindi
          ? `${tonePrefix}${city} में स्थानीय ग्राहकों की सेवा करते हुए हमें गर्व है।\n\n${snippet}\n\n${business.name} में हमारा लक्ष्य हमेशा बेहतर क्वालिटी और भरोसा देना है। जुड़ें: ${business.storeUrl}`
          : isEnglish
            ? `${tonePrefix}Building local trust in ${city} happens one great customer experience at a time.\n\n${snippet}\n\nAt ${business.name}, we stay focused on genuine quality and community service. Explore more: ${business.storeUrl}`
            : `${tonePrefix}${city} ke customers ka bharosa hi ${business.name} ki asli pehchaan hai.\n\n${snippet}\n\nHum har roz quality aur service ko behtar banane ki koshish karte hain. Visit: ${business.storeUrl}`,
        cta,
        hashtags: baseTags.slice(0, 4),
      };
    }

    // INSTAGRAM_CAROUSEL_CAPTION
    return {
      target,
      headline: `${title}`.slice(0, 60),
      body: isHindi
        ? `${tonePrefix}${snippet}\n\n📍 ${business.name}, ${city}\n👉 ${cta}\n📞 WhatsApp: ${business.phone}\n🛍️ ${business.storeUrl}`
        : isEnglish
          ? `${tonePrefix}${snippet}\n\n📍 ${business.name}, ${city}\n👉 ${cta}\n📞 WhatsApp: ${business.phone}\n🛍️ ${business.storeUrl}`
          : `${tonePrefix}${snippet}\n\n📍 ${business.name}, ${city}\n👉 ${cta}\n📞 WhatsApp: ${business.phone}\n🛍️ ${business.storeUrl}`,
      cta,
      hashtags: baseTags,
    };
  });
}

export function normalizeAndEvaluateRepurposedPack(
  items: RepurposedDraftItem[],
  sourceText: string,
  dna: ContentBrandDna,
): EvaluatedRepurposedItem[] {
  const sourceNumbers = extractKeyNumbers(sourceText);

  return items.map((item) => {
    const spec = REPURPOSE_TARGET_SPECS[item.target];
    const headline = (item.headline || "").trim().slice(0, spec.maxHeadlineChars);
    const body = (item.body || "").trim().slice(0, spec.maxBodyChars);
    const cta = (item.cta || "").trim().slice(0, 90);
    const hashtags = spec.hashtagsAllowed
      ? Array.from(
          new Set(
            (item.hashtags ?? [])
              .map((h) => h.trim())
              .filter(Boolean)
              .map((h) => (h.startsWith("#") ? h : `#${h}`).replace(/\s+/g, "")),
          ),
        ).slice(0, 10)
      : [];

    const warnings: string[] = [];
    const brandAudit = auditCaptionAgainstBrandDna(body, hashtags, dna);
    if (!brandAudit.passed) warnings.push(...brandAudit.issues);

    const combinedLower = `${headline} ${body}`.replace(/\s+/g, "");
    const preservedNumbers = sourceNumbers.every((num) => combinedLower.includes(num));
    if (sourceNumbers.length > 0 && !preservedNumbers) {
      warnings.push(`Verify source pricing/offers (${sourceNumbers.join(", ")}) appear accurately.`);
    }
    if (body.length < 30) {
      warnings.push("Copy is very short; expand with a concrete local detail.");
    }
    if (!cta) {
      warnings.push("Add a clear WhatsApp, call, or store CTA.");
    }

    let score = 95;
    if (!brandAudit.passed) score -= Math.min(25, brandAudit.issues.length * 10);
    if (!preservedNumbers) score -= 12;
    if (body.length < 30) score -= 15;
    if (!cta) score -= 8;
    score = Math.max(0, Math.min(100, score));
    const grade: EvaluatedRepurposedItem["grade"] =
      score >= 92 ? "A+" : score >= 82 ? "A" : score >= 70 ? "B" : score >= 55 ? "C" : "D";

    return {
      target: item.target,
      headline,
      body,
      cta,
      hashtags,
      spec,
      score,
      grade,
      charCount: body.length,
      preservedNumbers,
      warnings,
      brandAudit,
    };
  });
}

export function formatRepurposedPackMarkdown(
  businessName: string,
  sourceTitle: string,
  items: EvaluatedRepurposedItem[],
): string {
  const lines: string[] = [
    `# Repurposed Content Pack — ${sourceTitle || businessName}`,
    `Business: **${businessName}** · Adapted Formats: **${items.length}**`,
    "",
  ];
  for (const item of items) {
    lines.push(`## ${item.spec.label} (${item.score}/100 · ${item.grade})`);
    if (item.headline) lines.push(`**Headline:** ${item.headline}`);
    lines.push("");
    lines.push(item.body);
    if (item.hashtags.length) {
      lines.push("");
      lines.push(item.hashtags.join(" "));
    }
    if (item.cta) {
      lines.push("");
      lines.push(`**CTA:** ${item.cta}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}
