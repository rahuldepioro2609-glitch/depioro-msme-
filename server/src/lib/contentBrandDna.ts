/**
 * Phase 71: Brand Kit & Content DNA Engine
 *
 * Canonical workspace Brand DNA (voice tone, visual palette, target audience,
 * USPs, signature offers, brand hashtags, CTAs, emoji density, and banned-word guardrails)
 * with deterministic completeness scoring, AI prompt-memory compilation, and copy auditing.
 */

export const BRAND_VOICE_TONES = [
  "warm",
  "professional",
  "playful",
  "luxury",
  "bold",
  "community",
] as const;

export type BrandVoiceTone = (typeof BRAND_VOICE_TONES)[number];

export const CONTENT_LANGUAGES = ["hinglish", "hindi", "english"] as const;
export type ContentLanguage = (typeof CONTENT_LANGUAGES)[number];

export const POSTER_THEMES = ["festive", "royal", "fresh", "night"] as const;
export type ContentPosterTheme = (typeof POSTER_THEMES)[number];

export const EMOJI_DENSITIES = ["NONE", "LIGHT", "EXPRESSIVE"] as const;
export type EmojiDensity = (typeof EMOJI_DENSITIES)[number];

export interface ContentBrandDna {
  voiceTone: BrandVoiceTone;
  preferredLanguage: ContentLanguage;
  primaryColor: string;
  secondaryColor: string;
  posterTheme: ContentPosterTheme;
  tagline: string;
  targetAudience: string;
  uspPoints: string[];
  signatureOffers: string[];
  brandHashtags: string[];
  callToActions: string[];
  bannedWords: string[];
  emojiDensity: EmojiDensity;
}

export interface BusinessBrandDefaults {
  name: string;
  category?: string | null;
  city?: string | null;
  brandColor?: string | null;
  storeTagline?: string | null;
  aiLanguage?: string | null;
  phone?: string | null;
}

export interface BrandDnaCompleteness {
  score: number;
  grade: "A+" | "A" | "B" | "C" | "D";
  completedFields: number;
  totalFields: number;
  missingTips: string[];
}

export interface BrandCopyAuditResult {
  passed: boolean;
  score: number;
  bannedViolations: string[];
  matchedBrandHashtags: string[];
  issues: string[];
  suggestions: string[];
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu;

function cleanStringList(raw: unknown, maxItems: number, maxLen: number): string[] {
  const arr = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(/[\n,]+/)
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of arr) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim().slice(0, maxLen);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
    if (out.length >= maxItems) break;
  }
  return out;
}

function cleanHashtags(raw: unknown, maxItems = 12): string[] {
  const items = cleanStringList(raw, maxItems * 2, 40);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const rawTag of items) {
    const stripped = rawTag.replace(/^#+/, "").replace(/[^a-zA-Z0-9_\u0900-\u097F]/g, "");
    if (!stripped) continue;
    const tag = `#${stripped}`;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function normalizeContentBrandDna(
  raw: unknown,
  defaults?: Partial<BusinessBrandDefaults> | null,
): ContentBrandDna {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;

  const voiceTone: BrandVoiceTone =
    typeof src.voiceTone === "string" && (BRAND_VOICE_TONES as readonly string[]).includes(src.voiceTone)
      ? (src.voiceTone as BrandVoiceTone)
      : "warm";

  const fallbackLang =
    defaults?.aiLanguage && (CONTENT_LANGUAGES as readonly string[]).includes(defaults.aiLanguage)
      ? (defaults.aiLanguage as ContentLanguage)
      : "hinglish";
  const preferredLanguage: ContentLanguage =
    typeof src.preferredLanguage === "string" &&
    (CONTENT_LANGUAGES as readonly string[]).includes(src.preferredLanguage)
      ? (src.preferredLanguage as ContentLanguage)
      : fallbackLang;

  const rawPrimary = typeof src.primaryColor === "string" ? src.primaryColor.trim() : "";
  const fallbackPrimary =
    defaults?.brandColor && HEX_COLOR_RE.test(defaults.brandColor.trim())
      ? defaults.brandColor.trim().toUpperCase()
      : "#4F46E5";
  const primaryColor = HEX_COLOR_RE.test(rawPrimary) ? rawPrimary.toUpperCase() : fallbackPrimary;

  const rawSecondary = typeof src.secondaryColor === "string" ? src.secondaryColor.trim() : "";
  const secondaryColor = HEX_COLOR_RE.test(rawSecondary) ? rawSecondary.toUpperCase() : "#0EA5E9";

  const posterTheme: ContentPosterTheme =
    typeof src.posterTheme === "string" && (POSTER_THEMES as readonly string[]).includes(src.posterTheme)
      ? (src.posterTheme as ContentPosterTheme)
      : "festive";

  const emojiDensity: EmojiDensity =
    typeof src.emojiDensity === "string" && (EMOJI_DENSITIES as readonly string[]).includes(src.emojiDensity)
      ? (src.emojiDensity as EmojiDensity)
      : "LIGHT";

  const tagline =
    typeof src.tagline === "string"
      ? src.tagline.trim().slice(0, 120)
      : (defaults?.storeTagline ?? "").trim().slice(0, 120);

  const targetAudience =
    typeof src.targetAudience === "string" ? src.targetAudience.trim().slice(0, 240) : "";

  return {
    voiceTone,
    preferredLanguage,
    primaryColor,
    secondaryColor,
    posterTheme,
    tagline,
    targetAudience,
    uspPoints: cleanStringList(src.uspPoints, 6, 90),
    signatureOffers: cleanStringList(src.signatureOffers, 5, 110),
    brandHashtags: cleanHashtags(src.brandHashtags, 12),
    callToActions: cleanStringList(src.callToActions, 5, 70),
    bannedWords: cleanStringList(src.bannedWords, 12, 40),
    emojiDensity,
  };
}

export function deriveStarterBrandDna(b: BusinessBrandDefaults): ContentBrandDna {
  const cleanName = b.name.replace(/[^a-zA-Z0-9]/g, "");
  const cleanCity = (b.city ?? "").replace(/[^a-zA-Z0-9]/g, "");
  const cleanCat = (b.category ?? "LocalBusiness").replace(/[^a-zA-Z0-9]/g, "");

  const hashtags = cleanHashtags([
    cleanName,
    cleanCity ? `${cleanCity}Local` : "ShopLocal",
    cleanCat,
    cleanCity ? `BestIn${cleanCity}` : "TrustedQuality",
  ]);

  const cityLabel = b.city?.trim() ? `in ${b.city.trim()}` : "nearby";
  const categoryLabel = b.category?.trim() || "local business";

  return normalizeContentBrandDna(
    {
      voiceTone: "warm",
      preferredLanguage: b.aiLanguage ?? "hinglish",
      primaryColor: b.brandColor ?? "#4F46E5",
      secondaryColor: "#0EA5E9",
      posterTheme: "festive",
      tagline: b.storeTagline?.trim() || `Trusted ${categoryLabel} ${cityLabel}`,
      targetAudience: `Local families, repeat buyers & neighborhood shoppers ${cityLabel}`,
      uspPoints: [
        "Trusted local quality & honest pricing",
        "Fast WhatsApp ordering & personal support",
        "Fresh stock & verified customer satisfaction",
      ],
      signatureOffers: ["Ask on WhatsApp for today's special bundle"],
      brandHashtags: hashtags,
      callToActions: [
        b.phone ? `Call or WhatsApp ${b.phone}` : "Message us on WhatsApp",
        "Visit our store today",
      ],
      bannedWords: ["guaranteed #1", "cheapest", "free forever"],
      emojiDensity: "LIGHT",
    },
    b,
  );
}

export function evaluateBrandDnaCompleteness(dna: ContentBrandDna): BrandDnaCompleteness {
  const checks: Array<{ ok: boolean; weight: number; tip: string }> = [
    { ok: dna.tagline.trim().length >= 5, weight: 15, tip: "Add a crisp brand tagline for poster footers and captions." },
    { ok: dna.targetAudience.trim().length >= 10, weight: 15, tip: "Define your target local audience so AI tailors hooks accurately." },
    { ok: dna.uspPoints.length >= 2, weight: 20, tip: "List at least 2 Unique Selling Points (USPs) that differentiate your shop." },
    { ok: dna.brandHashtags.length >= 2, weight: 15, tip: "Add at least 2 branded or city hashtags for consistent reach." },
    { ok: dna.callToActions.length >= 1, weight: 15, tip: "Add a preferred Call-to-Action (e.g., WhatsApp order or store visit)." },
    { ok: dna.signatureOffers.length >= 1, weight: 10, tip: "Add 1–2 real evergreen offers so AI never invents fake discounts." },
    { ok: dna.bannedWords.length >= 1, weight: 10, tip: "Set banned words or claims to keep AI copy brand-safe." },
  ];

  let score = 0;
  let completedFields = 0;
  const missingTips: string[] = [];

  for (const c of checks) {
    if (c.ok) {
      score += c.weight;
      completedFields++;
    } else {
      missingTips.push(c.tip);
    }
  }

  const grade: BrandDnaCompleteness["grade"] =
    score >= 90 ? "A+" : score >= 80 ? "A" : score >= 65 ? "B" : score >= 50 ? "C" : "D";

  return {
    score,
    grade,
    completedFields,
    totalFields: checks.length,
    missingTips,
  };
}

export function buildBrandDnaPromptContext(
  business: { name: string; city?: string | null; category?: string | null },
  dna: ContentBrandDna,
): string {
  const lines: string[] = [
    `BRAND DNA FOR ${business.name.toUpperCase()}${business.city ? ` (${business.city})` : ""}:`,
    `- Voice tone: ${dna.voiceTone} | Preferred language: ${dna.preferredLanguage} | Emoji density: ${dna.emojiDensity}`,
  ];
  if (dna.tagline) lines.push(`- Brand tagline: ${dna.tagline}`);
  if (dna.targetAudience) lines.push(`- Target audience: ${dna.targetAudience}`);
  if (dna.uspPoints.length) lines.push(`- Key USPs: ${dna.uspPoints.join("; ")}`);
  if (dna.signatureOffers.length) {
    lines.push(`- Approved real offers (never invent unapproved discounts): ${dna.signatureOffers.join("; ")}`);
  }
  if (dna.callToActions.length) lines.push(`- Preferred CTAs: ${dna.callToActions.join(" | ")}`);
  if (dna.brandHashtags.length) lines.push(`- Brand hashtags to include: ${dna.brandHashtags.join(" ")}`);
  if (dna.bannedWords.length) lines.push(`- STRICTLY AVOID these words/claims: ${dna.bannedWords.join(", ")}`);
  return lines.join("\n");
}

export function auditCaptionAgainstBrandDna(
  caption: string,
  hashtags: string[],
  dna: ContentBrandDna,
): BrandCopyAuditResult {
  const combinedLower = `${caption} ${hashtags.join(" ")}`.toLowerCase();
  const bannedViolations = dna.bannedWords.filter((word) => {
    const w = word.trim().toLowerCase();
    return w.length > 0 && combinedLower.includes(w);
  });

  const normalizedIncomingTags = new Set(
    hashtags.map((t) => (t.startsWith("#") ? t.toLowerCase() : `#${t.toLowerCase()}`)),
  );
  const matchedBrandHashtags = dna.brandHashtags.filter(
    (t) => normalizedIncomingTags.has(t.toLowerCase()) || combinedLower.includes(t.toLowerCase()),
  );

  const emojiMatches = caption.match(EMOJI_RE) ?? [];
  const issues: string[] = [];
  const suggestions: string[] = [];
  let score = 100;

  if (bannedViolations.length > 0) {
    score -= Math.min(50, bannedViolations.length * 25);
    issues.push(`Contains banned word(s): ${bannedViolations.join(", ")}.`);
  }

  if (dna.emojiDensity === "NONE" && emojiMatches.length > 0) {
    score -= 15;
    issues.push(`Emoji density is set to NONE, but caption contains ${emojiMatches.length} emoji(s).`);
  } else if (dna.emojiDensity === "LIGHT" && emojiMatches.length > 6) {
    score -= 10;
    suggestions.push("Trim emojis slightly to match your LIGHT emoji density guideline.");
  }

  if (dna.brandHashtags.length > 0 && matchedBrandHashtags.length === 0) {
    score -= 15;
    suggestions.push(`Include at least one brand hashtag (e.g. ${dna.brandHashtags[0]}).`);
  }

  if (caption.trim().length < 25) {
    score -= 15;
    suggestions.push("Caption is very short — add a clear benefit or local call-to-action.");
  }

  const finalScore = Math.max(0, Math.min(100, score));
  return {
    passed: bannedViolations.length === 0 && finalScore >= 70,
    score: finalScore,
    bannedViolations,
    matchedBrandHashtags,
    issues,
    suggestions,
  };
}
