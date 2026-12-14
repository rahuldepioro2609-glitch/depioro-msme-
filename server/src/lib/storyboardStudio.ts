import { auditCaptionAgainstBrandDna, type ContentBrandDna, type ContentLanguage } from "./contentBrandDna.js";

export const STORYBOARD_FORMATS = ["IG_CAROUSEL", "REEL_SHORT", "WHATSAPP_STATUS_SERIES"] as const;
export type StoryboardFormat = (typeof STORYBOARD_FORMATS)[number];

export const HOOK_ANGLES = ["CURIOSITY", "PROBLEM_SOLUTION", "LOCAL_PRIDE", "OFFER_URGENCY", "SOCIAL_PROOF"] as const;
export type HookAngle = (typeof HOOK_ANGLES)[number];

export const REEL_DURATIONS = [15, 30, 45, 60] as const;
export type ReelDurationSec = (typeof REEL_DURATIONS)[number];

export interface StoryboardFormatMeta {
  id: StoryboardFormat;
  label: string;
  shortLabel: string;
  description: string;
  aspectRatio: string;
  defaultCount: number;
  minCount: number;
  maxCount: number;
  isVideo: boolean;
}

export const STORYBOARD_FORMAT_META: Record<StoryboardFormat, StoryboardFormatMeta> = {
  IG_CAROUSEL: {
    id: "IG_CAROUSEL",
    label: "Instagram / LinkedIn Carousel",
    shortLabel: "Carousel",
    description: "Swipeable multi-slide visual deck with a scroll-stopping cover and final CTA slide.",
    aspectRatio: "4:5",
    defaultCount: 5,
    minCount: 4,
    maxCount: 8,
    isVideo: false,
  },
  REEL_SHORT: {
    id: "REEL_SHORT",
    label: "Instagram Reel / YouTube Short Script",
    shortLabel: "Reel / Short",
    description: "Timecoded vertical video script with 3-second hook, camera directions, on-screen text & voiceover.",
    aspectRatio: "9:16",
    defaultCount: 5,
    minCount: 4,
    maxCount: 8,
    isVideo: true,
  },
  WHATSAPP_STATUS_SERIES: {
    id: "WHATSAPP_STATUS_SERIES",
    label: "WhatsApp Status Story Series",
    shortLabel: "WA Status",
    description: "3–5 rapid vertical frames built for daily customer broadcasts and quick replies.",
    aspectRatio: "9:16",
    defaultCount: 4,
    minCount: 3,
    maxCount: 5,
    isVideo: false,
  },
};

export interface HookTemplate {
  id: string;
  angle: HookAngle;
  label: string;
  templates: Record<ContentLanguage, string>;
}

export const HOOK_LIBRARY: HookTemplate[] = [
  {
    id: "curiosity-local-secret",
    angle: "CURIOSITY",
    label: "Local Secret Reveal",
    templates: {
      hinglish: "{city} ke log {topic} ke liye ye 1 galti roz karte hain — dekhiye sahi tarika!",
      hindi: "{city} के लोग {topic} में यह 1 गलती रोज़ करते हैं — जानिए सही तरीका!",
      english: "Most shoppers in {city} make this 1 mistake with {topic} — here is the smarter way.",
    },
  },
  {
    id: "problem-solution-fast",
    angle: "PROBLEM_SOLUTION",
    label: "Pain → Instant Fix",
    templates: {
      hinglish: "{topic} dhundhte-dhundhte thak gaye? {business} par milega guaranteed quality, bina extra cost!",
      hindi: "{topic} ढूंढते-ढूंढते थक गए? {business} पर मिलेगा भरोसेमंद क्वालिटी और सही दाम!",
      english: "Tired of overpaying for {topic}? See how {business} solves it in under 60 seconds.",
    },
  },
  {
    id: "local-pride-spotlight",
    angle: "LOCAL_PRIDE",
    label: "Neighborhood Pride",
    templates: {
      hinglish: "{city} walon, jab best {topic} chahiye ho toh kahan jaate ho? {business} ka naya collection dekho!",
      hindi: "{city} वालों, जब सबसे अच्छा {topic} चाहिए तो {business} का नया कलेक्शन ज़रूर देखें!",
      english: "{city}'s favorite destination for {topic} just dropped something fresh at {business}.",
    },
  },
  {
    id: "offer-urgency-clock",
    angle: "OFFER_URGENCY",
    label: "Limited-Time Alert",
    templates: {
      hinglish: "Rukiye! {topic} par {business} ka limited-time deal miss mat karna — aaj hi check karein!",
      hindi: "रुकिए! {topic} पर {business} का खास ऑफर मिस न करें — आज ही विज़िट करें!",
      english: "Stop scrolling: {business} has a limited-time spotlight on {topic} this week.",
    },
  },
  {
    id: "social-proof-repeat",
    angle: "SOCIAL_PROOF",
    label: "Customer Trust Proof",
    templates: {
      hinglish: "Kyun {city} ke hundreds of families {topic} ke liye sirf {business} par bharosa karte hain?",
      hindi: "क्यों {city} के सैकड़ों परिवार {topic} के लिए सिर्फ़ {business} पर भरोसा करते हैं?",
      english: "Why hundreds of local families in {city} trust {business} for {topic} every single time.",
    },
  },
];

export interface BusinessStoryboardContext {
  name: string;
  city?: string | null;
  category?: string | null;
  phone: string;
  storeUrl: string;
}

export interface StoryboardProductInput {
  name: string;
  price: number;
  mrp: number | null;
}

export interface StoryboardRequest {
  format: StoryboardFormat;
  topic: string;
  hookAngle?: HookAngle;
  customHook?: string | null;
  slideCount?: number;
  durationSec?: ReelDurationSec;
  language: ContentLanguage;
  products?: StoryboardProductInput[];
}

export interface StoryboardFrame {
  index: number;
  role: "HOOK" | "VALUE" | "PROOF" | "PRODUCT" | "CTA";
  headline: string;
  bodyText: string;
  visualDirection: string;
  onScreenText: string;
  voiceover: string;
  durationSec: number;
  startSec: number;
  endSec: number;
  wordCount: number;
}

export interface StoryboardDraft {
  format: StoryboardFormat;
  title: string;
  hook: string;
  audioMood: string;
  caption: string;
  cta: string;
  hashtags: string[];
  frames: Omit<StoryboardFrame, "startSec" | "endSec" | "wordCount">[];
}

export interface StoryboardPacingReport {
  isVideo: boolean;
  targetDurationSec: number | null;
  estimatedVoiceoverSec: number;
  totalFrameSec: number;
  totalWords: number;
  status: "ON_TARGET" | "TOO_FAST" | "TOO_SLOW" | "STATIC";
  note: string;
}

export interface StoryboardQualityReport {
  score: number;
  grade: "A+" | "A" | "B" | "C" | "D";
  checks: { key: string; label: string; passed: boolean; note: string }[];
  brandAudit: ReturnType<typeof auditCaptionAgainstBrandDna>;
}

export interface EvaluatedStoryboard {
  format: StoryboardFormat;
  formatMeta: StoryboardFormatMeta;
  title: string;
  hook: string;
  audioMood: string;
  caption: string;
  cta: string;
  hashtags: string[];
  frames: StoryboardFrame[];
  pacing: StoryboardPacingReport;
  quality: StoryboardQualityReport;
}

const rs = (paise: number) => `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function estimateVoiceoverSeconds(text: string, language: ContentLanguage): number {
  const words = countWords(text);
  if (words === 0) return 0;
  const wpm = language === "hindi" ? 115 : 135;
  return Math.max(2, Math.round((words / wpm) * 60));
}

export function renderHookTemplates(
  business: Pick<BusinessStoryboardContext, "name" | "city" | "category">,
  topic: string,
  language: ContentLanguage,
): { id: string; angle: HookAngle; label: string; text: string }[] {
  const cleanTopic = topic.trim() || business.category || "local shopping";
  const city = business.city?.trim() || "aapke sheher";
  return HOOK_LIBRARY.map((h) => ({
    id: h.id,
    angle: h.angle,
    label: h.label,
    text: h.templates[language]
      .replace(/\{business\}/g, business.name)
      .replace(/\{city\}/g, city)
      .replace(/\{topic\}/g, cleanTopic),
  }));
}

export function buildStoryboardPrompt(
  business: BusinessStoryboardContext,
  req: StoryboardRequest,
  brandDnaContext?: string | null,
): string {
  const meta = STORYBOARD_FORMAT_META[req.format];
  const count = Math.min(meta.maxCount, Math.max(meta.minCount, req.slideCount ?? meta.defaultCount));
  const durationLine = meta.isVideo ? `Target video duration: ${req.durationSec ?? 30} seconds.` : `Slide/frame count: ${count} (${meta.aspectRatio}).`;
  const productLines = req.products?.length
    ? "Featured products (use exact prices only):\n" +
      req.products.map((p) => `- ${p.name}: ${rs(p.price)}${p.mrp && p.mrp > p.price ? ` (MRP ${rs(p.mrp)})` : ""}`).join("\n")
    : "";

  return [
    `Business: ${business.name}${business.category ? ` (${business.category})` : ""}${business.city ? ` in ${business.city}` : ""}`,
    `Phone/WhatsApp: ${business.phone} | Store: ${business.storeUrl}`,
    brandDnaContext || null,
    `Format: ${meta.label} (${req.format})`,
    durationLine,
    `Topic / Campaign Brief: ${req.topic}`,
    req.hookAngle ? `Hook angle: ${req.hookAngle}` : null,
    req.customHook ? `Must open with or adapt this hook: ${req.customHook}` : null,
    productLines || null,
    `Language: ${req.language}. Write practical, authentic copy for Indian local customers.`,
    `Return exactly ${count} frames. Frame 1 MUST be role "HOOK" (scroll-stopping, punchy). Final frame MUST be role "CTA" with WhatsApp/store call to action.`,
    meta.isVideo
      ? "For every frame include concise spoken voiceover, onScreenText (<= 8 words), visualDirection (camera/B-roll), and realistic durationSec summing close to target duration."
      : "For every frame include crisp slide headline (<= 45 chars), bodyText (1-2 short lines), onScreenText, visualDirection (layout/photo cue), and short voiceover summary.",
    "Never invent discounts, prices, or false claims not present in the brief.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildFallbackStoryboard(
  business: BusinessStoryboardContext,
  req: StoryboardRequest,
  dna: ContentBrandDna,
): StoryboardDraft {
  const meta = STORYBOARD_FORMAT_META[req.format];
  const count = Math.min(meta.maxCount, Math.max(meta.minCount, req.slideCount ?? meta.defaultCount));
  const targetSec = meta.isVideo ? (req.durationSec ?? 30) : count * 5;
  const hooks = renderHookTemplates(business, req.topic, req.language);
  const chosenHook =
    req.customHook?.trim() ||
    hooks.find((h) => h.angle === (req.hookAngle ?? "CURIOSITY"))?.text ||
    hooks[0].text;
  const product = req.products?.[0];
  const city = business.city?.trim() || "local area";
  const primaryCta = dna.callToActions[0] || `WhatsApp ${business.phone}`;
  const usp1 = dna.uspPoints[0] || "Trusted quality & transparent pricing";
  const usp2 = dna.uspPoints[1] || `Fast service right in ${city}`;
  const isHindi = req.language === "hindi";
  const isEnglish = req.language === "english";

  const frames: Omit<StoryboardFrame, "startSec" | "endSec" | "wordCount">[] = [];
  const baseDur = Math.max(3, Math.round(targetSec / count));

  // Frame 1: Hook
  frames.push({
    index: 1,
    role: "HOOK",
    headline: chosenHook.slice(0, 56),
    bodyText: isHindi
      ? `${business.name} की तरफ़ से ${req.topic} पर खास जानकारी।`
      : isEnglish
        ? `Quick guide from ${business.name} on ${req.topic}.`
        : `${business.name} ki taraf se ${req.topic} par quick guide!`,
    visualDirection: meta.isVideo
      ? `Close-up storefront / product reveal in bright lighting; fast zoom-in within first 2 seconds.`
      : `Bold ${dna.posterTheme} cover card with ${dna.primaryColor} accent badge and high-contrast headline.`,
    onScreenText: isHindi ? `${req.topic.slice(0, 28)} 👀` : `${req.topic.slice(0, 28)} 👀`,
    voiceover: chosenHook,
    durationSec: meta.isVideo ? Math.min(4, baseDur) : 5,
  });

  // Middle value/product/proof frames
  const middleCount = Math.max(1, count - 2);
  for (let i = 0; i < middleCount; i++) {
    const idx = i + 2;
    if (i === 0 && product) {
      const priceStr = `${rs(product.price)}${product.mrp && product.mrp > product.price ? ` (MRP ${rs(product.mrp)})` : ""}`;
      frames.push({
        index: idx,
        role: "PRODUCT",
        headline: product.name.slice(0, 48),
        bodyText: isHindi
          ? `अब सिर्फ़ ${priceStr} में उपलब्ध। ताज़ा स्टॉक तैयार है।`
          : isEnglish
            ? `Available now at ${priceStr}. Fresh stock ready in store.`
            : `Ab sirf ${priceStr} mein available! Fresh stock ready hai.`,
        visualDirection: meta.isVideo
          ? `Slow 45-degree product pan showing texture/packaging with price tag overlay.`
          : `Split product spotlight layout with price pill (${rs(product.price)}) and crisp photo.`,
        onScreenText: `${product.name.slice(0, 20)} · ${rs(product.price)}`,
        voiceover: isHindi
          ? `देखिए हमारा ${product.name}, सिर्फ़ ${priceStr} में।`
          : isEnglish
            ? `Check out ${product.name}, available right now for ${priceStr}.`
            : `Dekhiye hamara ${product.name}, ab sirf ${priceStr} mein.`,
        durationSec: baseDur,
      });
    } else if (i % 2 === 0) {
      const point = i === 0 ? usp1 : usp2;
      frames.push({
        index: idx,
        role: "VALUE",
        headline: isHindi ? `खास बात #${i + 1}` : isEnglish ? `Key Highlight #${i + 1}` : `Sabse Badi Baat #${i + 1}`,
        bodyText: `${point}. ${req.topic.slice(0, 90)}`,
        visualDirection: meta.isVideo
          ? `Owner or staff demonstrating the product/service in action; natural daylight shot.`
          : `Clean numbered benefit card with icon and 2-line takeaway.`,
        onScreenText: point.slice(0, 34),
        voiceover: isHindi
          ? `पहली खास बात: ${point}। हर ग्राहक को मिलता है पूरा भरोसा।`
          : isEnglish
            ? `Here is why customers love this: ${point}.`
            : `Sabse khaas baat: ${point}. Har customer ko milta hai best experience.`,
        durationSec: baseDur,
      });
    } else {
      frames.push({
        index: idx,
        role: "PROOF",
        headline: isHindi ? `${city} का भरोसा` : isEnglish ? `Trusted Across ${city}` : `${city} Ka Bharosa`,
        bodyText: isHindi
          ? `${business.name} पर रोज़ाना सैकड़ों स्थानीय ग्राहक आते हैं — ${usp2}।`
          : isEnglish
            ? `Local families across ${city} choose ${business.name} for ${usp2.toLowerCase()}.`
            : `${city} ke local customers ${business.name} ko choose karte hain — ${usp2}.`,
        visualDirection: meta.isVideo
          ? `Happy customer / counter handover B-roll with 5-star review overlay.`
          : `Testimonial / trust badge slide with 5-star rating graphic and city callout.`,
        onScreenText: `★★★★★ ${business.name.slice(0, 22)}`,
        voiceover: isHindi
          ? `${city} के सैकड़ों ग्राहक हर हफ्ते ${business.name} पर भरोसा करते हैं।`
          : isEnglish
            ? `Local customers across ${city} count on ${business.name} every single week.`
            : `${city} ke customers har hafte ${business.name} par bharosa karte hain.`,
        durationSec: baseDur,
      });
    }
  }

  // Final CTA frame
  const usedSec = frames.reduce((s, f) => s + f.durationSec, 0);
  const finalDur = meta.isVideo ? Math.max(4, targetSec - usedSec) : 5;
  frames.push({
    index: count,
    role: "CTA",
    headline: isHindi ? `आज ही ऑर्डर करें!` : isEnglish ? `Visit or Order Today!` : `Aaj Hi Order Karein!`,
    bodyText: `${primaryCta} · WhatsApp ${business.phone} · ${business.storeUrl}`,
    visualDirection: meta.isVideo
      ? `Storefront sign + QR/WhatsApp number card on screen with upbeat music outro.`
      : `High-contrast CTA end slide with ${dna.secondaryColor} button bar, phone & store URL.`,
    onScreenText: `📲 ${business.phone}`,
    voiceover: isHindi
      ? `देर न करें! अभी ${business.name} आएं या ${business.phone} पर WhatsApp करें।`
      : isEnglish
        ? `Ready to check it out? Visit ${business.name} or WhatsApp us at ${business.phone} today.`
        : `Der mat kijiye! Aaj hi ${business.name} aaiye ya ${business.phone} par WhatsApp karein.`,
    durationSec: finalDur,
  });

  const hashtags = Array.from(
    new Set([
      ...dna.brandHashtags.slice(0, 4),
      `#${business.name.replace(/[^A-Za-z0-9]/g, "") || "LocalBrand"}`,
      meta.isVideo ? "#ReelsIndia" : "#CarouselPost",
      "#ShopLocal",
    ]),
  ).slice(0, 8);

  const caption = isHindi
    ? `${chosenHook}\n\n${business.name} (${city}) में ${req.topic} के बारे में पूरी जानकारी इस ${meta.shortLabel} में देखें।\n👉 ${primaryCta} | 📞 ${business.phone}\n🛍️ ${business.storeUrl}`
    : isEnglish
      ? `${chosenHook}\n\nSave & share this ${meta.shortLabel} from ${business.name} (${city}) on ${req.topic}.\n👉 ${primaryCta} | 📞 ${business.phone}\n🛍️ ${business.storeUrl}`
      : `${chosenHook}\n\n${business.name} (${city}) ka ye ${meta.shortLabel} save aur share zaroor karein!\n👉 ${primaryCta} | 📞 ${business.phone}\n🛍️ ${business.storeUrl}`;

  return {
    format: req.format,
    title: `${meta.shortLabel}: ${req.topic.slice(0, 52)}`,
    hook: chosenHook,
    audioMood: meta.isVideo ? "Upbeat Indian acoustic / trending lo-fi beat (105–115 BPM)" : "Optional soft background chime for Story/Status",
    caption,
    cta: primaryCta,
    hashtags,
    frames,
  };
}

export function normalizeAndEvaluateStoryboard(
  draft: StoryboardDraft,
  dna: ContentBrandDna,
  language: ContentLanguage,
  targetDurationSec?: ReelDurationSec | null,
): EvaluatedStoryboard {
  const meta = STORYBOARD_FORMAT_META[draft.format];
  let cursor = 0;
  let totalVoiceSec = 0;
  let totalWords = 0;

  const frames: StoryboardFrame[] = draft.frames.slice(0, meta.maxCount).map((f, idx) => {
    const cleanVoice = (f.voiceover || f.bodyText || "").trim();
    const wc = countWords(cleanVoice);
    const estVoice = estimateVoiceoverSeconds(cleanVoice, language);
    const dur = Math.max(2, Math.min(30, Math.round(f.durationSec || estVoice || 5)));
    const startSec = cursor;
    const endSec = cursor + dur;
    cursor = endSec;
    totalVoiceSec += estVoice;
    totalWords += wc;
    return {
      index: idx + 1,
      role: idx === 0 ? "HOOK" : idx === draft.frames.length - 1 ? "CTA" : f.role,
      headline: (f.headline || `Slide ${idx + 1}`).trim().slice(0, 70),
      bodyText: (f.bodyText || "").trim().slice(0, 260),
      visualDirection: (f.visualDirection || "Clean branded visual layout").trim().slice(0, 220),
      onScreenText: (f.onScreenText || f.headline || "").trim().slice(0, 70),
      voiceover: cleanVoice.slice(0, 320),
      durationSec: dur,
      startSec,
      endSec,
      wordCount: wc,
    };
  });

  const resolvedTarget = meta.isVideo ? (targetDurationSec ?? 30) : null;
  let pacingStatus: StoryboardPacingReport["status"] = "STATIC";
  let pacingNote = `${frames.length} swipeable frames ready for design & publishing.`;

  if (meta.isVideo && resolvedTarget) {
    const diff = totalVoiceSec - resolvedTarget;
    if (diff > 6) {
      pacingStatus = "TOO_SLOW";
      pacingNote = `Voiceover (~${totalVoiceSec}s, ${totalWords} words) exceeds your ${resolvedTarget}s target by ~${diff}s. Trim 1–2 lines for crisp retention.`;
    } else if (diff < -8) {
      pacingStatus = "TOO_FAST";
      pacingNote = `Voiceover (~${totalVoiceSec}s, ${totalWords} words) is shorter than ${resolvedTarget}s. Add breathing room or a quick product B-roll shot.`;
    } else {
      pacingStatus = "ON_TARGET";
      pacingNote = `Pacing is on target: ~${totalVoiceSec}s spoken (${totalWords} words) fits comfortably inside a ${resolvedTarget}s Reel.`;
    }
  }

  const cleanTags = Array.from(
    new Set(
      (draft.hashtags ?? [])
        .map((h) => h.trim())
        .filter(Boolean)
        .map((h) => (h.startsWith("#") ? h : `#${h}`).replace(/\s+/g, "")),
    ),
  ).slice(0, 12);

  const brandAudit = auditCaptionAgainstBrandDna(draft.caption, cleanTags, dna);
  const firstFrameWords = countWords(frames[0]?.onScreenText || frames[0]?.headline || "");
  const hasCta = Boolean(draft.cta.trim()) && frames[frames.length - 1]?.role === "CTA";
  const allVisuals = frames.every((f) => f.visualDirection.length >= 12);
  const pacingOk = !meta.isVideo || pacingStatus === "ON_TARGET";

  const checks = [
    {
      key: "hook_punch",
      label: "Scroll-stopping opening hook",
      passed: firstFrameWords > 0 && firstFrameWords <= 14,
      note: firstFrameWords <= 14 ? `${firstFrameWords} words on opening frame` : `Opening text is ${firstFrameWords} words — shorten under 14 words`,
    },
    {
      key: "visual_direction",
      label: "Every frame has visual/camera direction",
      passed: allVisuals,
      note: allVisuals ? `All ${frames.length} frames include shoot/layout notes` : "Add visual cues to empty frames",
    },
    {
      key: "closing_cta",
      label: "Clear final-frame CTA",
      passed: hasCta,
      note: hasCta ? `Ends with "${draft.cta.slice(0, 36)}"` : "Add a WhatsApp or store visit CTA on the last frame",
    },
    {
      key: "pacing_fit",
      label: meta.isVideo ? "Voiceover fits target duration" : "Optimal slide count",
      passed: pacingOk && frames.length >= meta.minCount,
      note: pacingNote,
    },
    {
      key: "brand_safety",
      label: "Brand DNA compliance",
      passed: brandAudit.passed,
      note: brandAudit.passed ? `Brand score ${brandAudit.score}/100` : `${brandAudit.issues.length} Brand DNA issue(s) flagged`,
    },
  ];

  const score = Math.round(
    checks.reduce((s, c) => s + (c.passed ? 18 : 6), 0) + Math.round(brandAudit.score * 0.1),
  );
  const clampedScore = Math.min(100, Math.max(0, score));
  const grade: StoryboardQualityReport["grade"] =
    clampedScore >= 92 ? "A+" : clampedScore >= 82 ? "A" : clampedScore >= 70 ? "B" : clampedScore >= 55 ? "C" : "D";

  return {
    format: draft.format,
    formatMeta: meta,
    title: draft.title.trim().slice(0, 90),
    hook: draft.hook.trim().slice(0, 180),
    audioMood: draft.audioMood.trim().slice(0, 140),
    caption: draft.caption.trim().slice(0, 2200),
    cta: draft.cta.trim().slice(0, 90),
    hashtags: cleanTags,
    frames,
    pacing: {
      isVideo: meta.isVideo,
      targetDurationSec: resolvedTarget,
      estimatedVoiceoverSec: totalVoiceSec,
      totalFrameSec: cursor,
      totalWords,
      status: pacingStatus,
      note: pacingNote,
    },
    quality: {
      score: clampedScore,
      grade,
      checks,
      brandAudit,
    },
  };
}

export function formatTimecode(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function formatStoryboardMarkdown(businessName: string, sb: EvaluatedStoryboard): string {
  const lines: string[] = [
    `# ${sb.title}`,
    `Business: **${businessName}** · Format: **${sb.formatMeta.label}** (${sb.formatMeta.aspectRatio}) · Readiness: **${sb.quality.score}/100 (${sb.quality.grade})**`,
    "",
    `> **Opening Hook:** ${sb.hook}`,
    "",
    `- **Audio / Vibe:** ${sb.audioMood}`,
    `- **Pacing:** ${sb.pacing.note}`,
    `- **Primary CTA:** ${sb.cta}`,
    "",
    sb.formatMeta.isVideo ? "## Timecoded Reel / Short Shot List" : "## Slide-by-Slide Storyboard",
    "",
  ];

  for (const f of sb.frames) {
    const header = sb.formatMeta.isVideo
      ? `### Scene ${f.index} [${formatTimecode(f.startSec)}–${formatTimecode(f.endSec)}] · ${f.role} — ${f.headline}`
      : `### Slide ${f.index} (${f.role}) — ${f.headline}`;
    lines.push(header);
    lines.push(`- **On-Screen Text:** ${f.onScreenText}`);
    lines.push(`- **Visual / Camera Direction:** ${f.visualDirection}`);
    if (sb.formatMeta.isVideo) {
      lines.push(`- **Voiceover (${f.wordCount} words):** "${f.voiceover}"`);
    } else {
      lines.push(`- **Slide Copy:** ${f.bodyText}`);
    }
    lines.push("");
  }

  lines.push("## Ready-to-Post Caption");
  lines.push("");
  lines.push(sb.caption);
  if (sb.hashtags.length) {
    lines.push("");
    lines.push(sb.hashtags.join(" "));
  }
  return lines.join("\n");
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderStoryboardPrintHtml(
  businessName: string,
  sb: EvaluatedStoryboard,
  dna: Pick<ContentBrandDna, "primaryColor" | "secondaryColor">,
): string {
  const primary = /^#[0-9A-Fa-f]{6}$/.test(dna.primaryColor) ? dna.primaryColor : "#7657F6";
  const secondary = /^#[0-9A-Fa-f]{6}$/.test(dna.secondaryColor) ? dna.secondaryColor : "#19C8D8";

  const frameRows = sb.frames
    .map(
      (f) => `
      <div class="frame">
        <div class="frame-head">
          <span class="badge">${escapeHtml(sb.formatMeta.isVideo ? `Scene ${f.index} · ${formatTimecode(f.startSec)}–${formatTimecode(f.endSec)}` : `Slide ${f.index}`)}</span>
          <span class="role">${escapeHtml(f.role)}</span>
        </div>
        <h3>${escapeHtml(f.headline)}</h3>
        <p class="row"><strong>On-Screen:</strong> ${escapeHtml(f.onScreenText)}</p>
        <p class="row"><strong>Visual:</strong> ${escapeHtml(f.visualDirection)}</p>
        <p class="row"><strong>${sb.formatMeta.isVideo ? `Voiceover (${f.wordCount}w)` : "Copy"}:</strong> ${escapeHtml(sb.formatMeta.isVideo ? f.voiceover : f.bodyText)}</p>
      </div>`,
    )
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(sb.title)} — ${escapeHtml(businessName)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; padding: 28px; background: #f8fafc; }
  .sheet { max-width: 860px; margin: 0 auto; background: #fff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; }
  .hero { background: linear-gradient(135deg, ${primary}, ${secondary}); color: #fff; padding: 24px 28px; }
  .hero h1 { margin: 6px 0 4px; font-size: 22px; }
  .hero p { margin: 0; opacity: 0.92; font-size: 13px; }
  .meta { display: flex; flex-wrap: wrap; gap: 12px; padding: 14px 28px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; font-size: 12px; color: #334155; }
  .hook-box { margin: 18px 28px 0; padding: 14px 16px; border-left: 4px solid ${primary}; background: #f5f3ff; border-radius: 8px; font-size: 14px; }
  .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; padding: 20px 28px; }
  .frame { border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px; break-inside: avoid; }
  .frame-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
  .badge { background: ${primary}; color: #fff; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; }
  .role { font-size: 11px; font-weight: 700; color: #64748b; }
  .frame h3 { margin: 0 0 8px; font-size: 15px; }
  .row { margin: 4px 0; font-size: 12px; line-height: 1.45; color: #334155; }
  .caption { margin: 0 28px 24px; padding: 14px 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; font-size: 12px; white-space: pre-wrap; }
  @media print { body { background: #fff; padding: 0; } .sheet { border: none; } }
</style>
</head>
<body>
  <div class="sheet">
    <div class="hero">
      <p>${escapeHtml(businessName)} · ${escapeHtml(sb.formatMeta.label)} (${escapeHtml(sb.formatMeta.aspectRatio)})</p>
      <h1>${escapeHtml(sb.title)}</h1>
      <p>Readiness Score: ${sb.quality.score}/100 (${escapeHtml(sb.quality.grade)}) · Audio: ${escapeHtml(sb.audioMood)}</p>
    </div>
    <div class="meta">
      <span><strong>Frames:</strong> ${sb.frames.length}</span>
      <span><strong>Pacing:</strong> ${escapeHtml(sb.pacing.note)}</span>
      <span><strong>CTA:</strong> ${escapeHtml(sb.cta)}</span>
    </div>
    <div class="hook-box"><strong>Opening Hook:</strong> ${escapeHtml(sb.hook)}</div>
    <div class="grid">${frameRows}</div>
    <div class="caption"><strong>Ready-to-Post Caption:</strong>\n${escapeHtml(sb.caption)}\n\n${escapeHtml(sb.hashtags.join(" "))}</div>
  </div>
</body>
</html>`;
}
