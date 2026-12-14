import { auditCaptionAgainstBrandDna, type ContentBrandDna } from "./contentBrandDna.js";

export const OPTIMIZER_CHANNELS = ["INSTAGRAM", "FACEBOOK", "GBP_UPDATE", "WHATSAPP"] as const;
export type OptimizerChannel = (typeof OPTIMIZER_CHANNELS)[number];

export interface ChannelHashtagPolicy {
  channel: OptimizerChannel;
  label: string;
  minTags: number;
  maxTags: number;
  recommendedTags: number;
  hashtagsAllowed: boolean;
  guidance: string;
}

export const CHANNEL_HASHTAG_POLICIES: Record<OptimizerChannel, ChannelHashtagPolicy> = {
  INSTAGRAM: {
    channel: "INSTAGRAM",
    label: "Instagram (Posts & Reels)",
    minTags: 5,
    maxTags: 15,
    recommendedTags: 10,
    hashtagsAllowed: true,
    guidance: "Use 8–12 hyperlocal + niche + branded tags; avoid generic spam tags.",
  },
  FACEBOOK: {
    channel: "FACEBOOK",
    label: "Facebook Page",
    minTags: 2,
    maxTags: 6,
    recommendedTags: 4,
    hashtagsAllowed: true,
    guidance: "Keep Facebook crisp with 3–5 local & branded hashtags.",
  },
  GBP_UPDATE: {
    channel: "GBP_UPDATE",
    label: "Google Business Profile",
    minTags: 0,
    maxTags: 0,
    recommendedTags: 0,
    hashtagsAllowed: false,
    guidance: "Google Business Profile does not index hashtags — weave natural local keywords into the text instead.",
  },
  WHATSAPP: {
    channel: "WHATSAPP",
    label: "WhatsApp Status & Broadcast",
    minTags: 0,
    maxTags: 2,
    recommendedTags: 0,
    hashtagsAllowed: false,
    guidance: "Skip hashtags on WhatsApp broadcasts; focus on scannable lines and a direct reply CTA.",
  },
};

const SPAM_HASHTAGS = new Set([
  "#follow4follow",
  "#f4f",
  "#like4like",
  "#l4l",
  "#followforfollow",
  "#likeforlike",
  "#instagood",
  "#tagsforlikes",
  "#followme",
  "#viralpost",
  "#explorepage100k",
  "#spam4spam",
]);

interface VerticalProfile {
  key: string;
  match: RegExp;
  nicheTags: string[];
  keywords: string[];
  peakDays: number[]; // 0=Sun..6=Sat
  peakHoursIst: { hour: number; minute: number; label: string; reason: string }[];
}

const VERTICAL_PROFILES: VerticalProfile[] = [
  {
    key: "FOOD_SWEETS",
    match: /(sweet|mithai|bakery|cake|cafe|restaurant|food|tiffin|biryani|chai|coffee|hotel|dhaba|pizza)/i,
    nicheTags: ["#FreshlyMade", "#IndianFoodie", "#DesiFlavors", "#LocalEats", "#FoodLoversIndia", "#OrderNow"],
    keywords: ["fresh sweets near me", "best bakery", "home delivery food", "festive gift boxes"],
    peakDays: [5, 6, 0, 3],
    peakHoursIst: [
      { hour: 11, minute: 30, label: "11:30 AM IST", reason: "Pre-lunch craving & office order window" },
      { hour: 17, minute: 30, label: "5:30 PM IST", reason: "Evening chai/snack & family takeaway rush" },
      { hour: 19, minute: 30, label: "7:30 PM IST", reason: "Dinner & weekend family outing planning" },
    ],
  },
  {
    key: "SALON_BEAUTY",
    match: /(salon|parlour|parlor|beauty|spa|hair|makeup|bridal|nails|skin|barber|grooming)/i,
    nicheTags: ["#GlowUpIndia", "#BridalMakeup", "#HairCare", "#SalonSpecial", "#SelfCareDay", "#BeautyStudio"],
    keywords: ["best salon near me", "bridal makeup artist", "haircut appointment", "skincare studio"],
    peakDays: [4, 5, 6, 0],
    peakHoursIst: [
      { hour: 11, minute: 0, label: "11:00 AM IST", reason: "Mid-morning appointment booking window" },
      { hour: 16, minute: 30, label: "4:30 PM IST", reason: "Evening slot booking & weekend prep" },
      { hour: 20, minute: 30, label: "8:30 PM IST", reason: "High Instagram Reels discovery for transformations" },
    ],
  },
  {
    key: "CLINIC_HEALTH",
    match: /(clinic|dental|dentist|doctor|hospital|physio|pharmacy|medical|ayurveda|diagnostic|lab|eye|optical)/i,
    nicheTags: ["#HealthFirst", "#PreventiveCare", "#TrustedCare", "#WellnessIndia", "#HealthyLiving", "#BookAppointment"],
    keywords: ["best clinic near me", "trusted doctor", "dental checkup", "consultation appointment"],
    peakDays: [1, 2, 3, 6],
    peakHoursIst: [
      { hour: 9, minute: 0, label: "9:00 AM IST", reason: "Morning health queries & same-day bookings" },
      { hour: 13, minute: 30, label: "1:30 PM IST", reason: "Lunch-break appointment research" },
      { hour: 19, minute: 0, label: "7:00 PM IST", reason: "Evening family consultation planning" },
    ],
  },
  {
    key: "FASHION_JEWELLERY",
    match: /(boutique|fashion|saree|clothing|apparel|garment|jewel|gold|silver|footwear|shoe|textile|tailor)/i,
    nicheTags: ["#NewArrivals", "#EthnicWear", "#FestiveStyle", "#IndianFashion", "#StyleInspiration", "#BoutiqueFinds"],
    keywords: ["best boutique near me", "festive ethnic wear", "new collection", "custom tailoring"],
    peakDays: [4, 5, 6, 0],
    peakHoursIst: [
      { hour: 12, minute: 30, label: "12:30 PM IST", reason: "Afternoon catalog browsing peak" },
      { hour: 18, minute: 0, label: "6:00 PM IST", reason: "Post-work shopping & WhatsApp inquiry window" },
      { hour: 21, minute: 0, label: "9:00 PM IST", reason: "Prime evening Instagram shopping scroll" },
    ],
  },
  {
    key: "HOME_SERVICES",
    match: /(plumb|electric|ac |repair|clean|pest|interior|furniture|hardware|paint|auto|car|bike|wash|mechanic)/i,
    nicheTags: ["#HomeService", "#DoorstepService", "#QuickRepair", "#TrustedExperts", "#LocalPro", "#SameDayService"],
    keywords: ["doorstep repair near me", "best home service", "same day technician", "trusted local service"],
    peakDays: [1, 3, 5, 6],
    peakHoursIst: [
      { hour: 8, minute: 30, label: "8:30 AM IST", reason: "Morning household breakdown & same-day booking peak" },
      { hour: 13, minute: 0, label: "1:00 PM IST", reason: "Mid-day technician scheduling window" },
      { hour: 19, minute: 30, label: "7:30 PM IST", reason: "Next-day & weekend home maintenance planning" },
    ],
  },
  {
    key: "LOCAL_RETAIL",
    match: /.*/,
    nicheTags: ["#ShopLocal", "#VocalForLocal", "#QualityGuaranteed", "#LocalBusinessIndia", "#BestDeals", "#NeighborhoodStore"],
    keywords: ["best shop near me", "local store delivery", "quality products", "trusted local business"],
    peakDays: [2, 4, 5, 6],
    peakHoursIst: [
      { hour: 10, minute: 30, label: "10:30 AM IST", reason: "Store opening & morning local search spike" },
      { hour: 17, minute: 0, label: "5:00 PM IST", reason: "Evening market footfall & WhatsApp order rush" },
      { hour: 20, minute: 0, label: "8:00 PM IST", reason: "Family evening social browsing window" },
    ],
  },
];

export interface SavedHashtagSet {
  id: string;
  name: string;
  channel: OptimizerChannel;
  tags: string[];
  updatedAt: string;
}

export interface HashtagTier {
  tier: "HYPERLOCAL" | "NICHE_CATEGORY" | "BRANDED" | "CAMPAIGN_DISCOVERY";
  label: string;
  tags: string[];
}

export interface HashtagMixResult {
  channel: OptimizerChannel;
  policy: ChannelHashtagPolicy;
  vertical: string;
  tiers: HashtagTier[];
  recommendedTags: string[];
  localSeoKeywords: string[];
  excludedSpamOrBanned: string[];
}

export interface ReachReadinessAudit {
  score: number;
  grade: "A+" | "A" | "B" | "C" | "D";
  checks: { key: string; label: string; passed: boolean; note: string }[];
  flaggedSpamTags: string[];
  brandAudit: ReturnType<typeof auditCaptionAgainstBrandDna>;
}

export interface RecommendedPostingSlot {
  date: string;
  dayName: string;
  timeIst: string;
  isoIst: string;
  score: number;
  tier: "PEAK" | "HIGH" | "STEADY";
  reason: string;
  gapBonus: boolean;
}

export interface BestTimeReport {
  channel: OptimizerChannel;
  vertical: string;
  timezone: "Asia/Kolkata";
  nextSlots: RecommendedPostingSlot[];
  weeklySummary: { dayName: string; postsLast30d: number; recommended: boolean }[];
}

function slugTag(raw: string): string {
  const cleaned = raw
    .replace(/[^A-Za-z0-9\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join("");
  return cleaned ? `#${cleaned.slice(0, 28)}` : "";
}

export function normalizeTag(raw: string): string {
  const cleaned = raw.trim().replace(/^#+/, "").replace(/[^A-Za-z0-9_]/g, "");
  return cleaned ? `#${cleaned.slice(0, 32)}` : "";
}

export function detectBusinessVertical(category?: string | null, topic?: string | null): VerticalProfile {
  const hay = `${category ?? ""} ${topic ?? ""}`.trim();
  for (const profile of VERTICAL_PROFILES) {
    if (profile.match.test(hay)) return profile;
  }
  return VERTICAL_PROFILES[VERTICAL_PROFILES.length - 1];
}

export function normalizeHashtagSets(raw: unknown): SavedHashtagSet[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedHashtagSet[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === "string" && obj.id.trim() ? obj.id.trim().slice(0, 32) : "";
    const name = typeof obj.name === "string" && obj.name.trim() ? obj.name.trim().slice(0, 60) : "";
    if (!id || !name || seen.has(id)) continue;
    const ch = typeof obj.channel === "string" && (OPTIMIZER_CHANNELS as readonly string[]).includes(obj.channel)
      ? (obj.channel as OptimizerChannel)
      : "INSTAGRAM";
    const tags = Array.isArray(obj.tags)
      ? Array.from(new Set(obj.tags.map((t) => (typeof t === "string" ? normalizeTag(t) : "")).filter(Boolean))).slice(0, 20)
      : [];
    if (!tags.length) continue;
    seen.add(id);
    out.push({
      id,
      name,
      channel: ch,
      tags,
      updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : new Date().toISOString(),
    });
    if (out.length >= 15) break;
  }
  return out;
}

export function generateHashtagMix(input: {
  business: { name: string; city?: string | null; category?: string | null };
  brandDna: ContentBrandDna;
  channel: OptimizerChannel;
  topic?: string | null;
  occasion?: string | null;
  trackedKeywords?: string[];
}): HashtagMixResult {
  const policy = CHANNEL_HASHTAG_POLICIES[input.channel];
  const vertical = detectBusinessVertical(input.business.category, input.topic);
  const city = input.business.city?.trim() || "";
  const category = input.business.category?.trim() || "";
  const bannedLower = new Set(input.brandDna.bannedWords.map((w) => w.toLowerCase()));
  const excluded: string[] = [];

  const filterSafe = (tags: string[]) => {
    const unique: string[] = [];
    const seen = new Set<string>();
    for (const raw of tags) {
      const t = normalizeTag(raw);
      if (!t || t.length < 3) continue;
      const lower = t.toLowerCase();
      if (SPAM_HASHTAGS.has(lower) || [...bannedLower].some((bw) => bw && lower.includes(bw))) {
        excluded.push(t);
        continue;
      }
      if (!seen.has(lower)) {
        seen.add(lower);
        unique.push(t);
      }
    }
    return unique;
  };

  const hyperlocalRaw = [
    city ? slugTag(`${city}`) : "",
    city ? slugTag(`${city}Local`) : "",
    city && category ? slugTag(`${city} ${category}`) : "",
    city ? slugTag(`ShopIn${city}`) : "",
    ...(input.trackedKeywords ?? []).slice(0, 2).map((kw) => slugTag(kw)),
  ];

  const nicheRaw = [
    category ? slugTag(category) : "",
    ...vertical.nicheTags,
  ];

  const brandedRaw = [
    ...input.brandDna.brandHashtags,
    slugTag(input.business.name),
  ];

  const topicWords = (input.topic ?? "")
    .split(/[^A-Za-z0-9]+/)
    .filter((w) => w.length >= 4)
    .slice(0, 3);
  const campaignRaw = [
    input.occasion ? slugTag(input.occasion) : "",
    input.occasion && city ? slugTag(`${input.occasion} ${city}`) : "",
    ...topicWords.map((w) => slugTag(w)),
    "#VocalForLocal",
    "#SupportSmallBusiness",
  ];

  const hyperlocal = filterSafe(hyperlocalRaw).slice(0, 4);
  const niche = filterSafe(nicheRaw).slice(0, 4);
  const branded = filterSafe(brandedRaw).slice(0, 3);
  const campaign = filterSafe(campaignRaw).slice(0, 4);

  const tiers: HashtagTier[] = [
    { tier: "HYPERLOCAL", label: "Hyperlocal & City Discovery", tags: hyperlocal },
    { tier: "NICHE_CATEGORY", label: "Niche Industry Tags", tags: niche },
    { tier: "BRANDED", label: "Brand DNA & Store Tags", tags: branded },
    { tier: "CAMPAIGN_DISCOVERY", label: "Campaign & Occasion Tags", tags: campaign },
  ];

  const combined: string[] = [];
  const seenCombined = new Set<string>();
  for (const list of [hyperlocal, branded, niche, campaign]) {
    for (const tag of list) {
      const lower = tag.toLowerCase();
      if (!seenCombined.has(lower)) {
        seenCombined.add(lower);
        combined.push(tag);
      }
    }
  }

  const recommendedTags = policy.hashtagsAllowed ? combined.slice(0, policy.recommendedTags) : [];

  const localSeoKeywords = Array.from(
    new Set(
      [
        ...(input.trackedKeywords ?? []).map((k) => k.trim()).filter(Boolean),
        ...(city && category ? [`best ${category.toLowerCase()} in ${city}`, `${category.toLowerCase()} near me ${city}`] : []),
        ...vertical.keywords.map((k) => (city && !k.includes("near me") ? `${k} ${city}` : k)),
      ].filter(Boolean),
    ),
  ).slice(0, 8);

  return {
    channel: input.channel,
    policy,
    vertical: vertical.key,
    tiers,
    recommendedTags,
    localSeoKeywords,
    excludedSpamOrBanned: Array.from(new Set(excluded)),
  };
}

export function auditReachReadiness(input: {
  caption: string;
  hashtags: string[];
  channel: OptimizerChannel;
  businessCity?: string | null;
  brandDna: ContentBrandDna;
}): ReachReadinessAudit {
  const policy = CHANNEL_HASHTAG_POLICIES[input.channel];
  const normalizedTags = input.hashtags.map(normalizeTag).filter(Boolean);
  const flaggedSpamTags = normalizedTags.filter((t) => SPAM_HASHTAGS.has(t.toLowerCase()));
  const brandAudit = auditCaptionAgainstBrandDna(input.caption, normalizedTags, input.brandDna);
  const lowerCaption = input.caption.toLowerCase();
  const hasCitySignal = !input.businessCity?.trim() ||
    lowerCaption.includes(input.businessCity.trim().toLowerCase()) ||
    normalizedTags.some((t) => t.toLowerCase().includes(input.businessCity!.trim().toLowerCase().replace(/\s+/g, "")));
  const hasCta = /(whatsapp|call|order|visit|book|dm|link|click|shop|aaiye|karein|संपर्क|ऑर्डर)/i.test(input.caption);

  const tagCountOk = policy.hashtagsAllowed
    ? normalizedTags.length >= policy.minTags && normalizedTags.length <= policy.maxTags
    : normalizedTags.length <= policy.maxTags;

  const checks = [
    {
      key: "tag_budget",
      label: "Channel hashtag count fit",
      passed: tagCountOk,
      note: policy.hashtagsAllowed
        ? `${normalizedTags.length} tag(s) — optimal for ${policy.label} is ${policy.minTags}–${policy.maxTags}`
        : normalizedTags.length === 0
          ? `Clean: 0 hashtags on ${policy.label}`
          : `Remove ${normalizedTags.length} hashtag(s) — ${policy.guidance}`,
    },
    {
      key: "no_spam_tags",
      label: "Zero shadow-banned / spam tags",
      passed: flaggedSpamTags.length === 0,
      note: flaggedSpamTags.length === 0 ? "No spammy engagement-bait tags detected" : `Remove spam tags: ${flaggedSpamTags.join(", ")}`,
    },
    {
      key: "local_signal",
      label: "Hyperlocal city discovery signal",
      passed: hasCitySignal,
      note: hasCitySignal
        ? `Includes local ${input.businessCity || "area"} discovery signal`
        : `Add "${input.businessCity}" in caption or tags for local reach`,
    },
    {
      key: "cta_signal",
      label: "Actionable customer CTA",
      passed: hasCta,
      note: hasCta ? "Clear call-to-action found" : "Add a WhatsApp, call, visit, or order CTA",
    },
    {
      key: "brand_dna",
      label: "Brand DNA guardrails",
      passed: brandAudit.passed,
      note: brandAudit.passed ? `Brand alignment ${brandAudit.score}/100` : `${brandAudit.issues.length} Brand DNA warning(s)`,
    },
  ];

  const score = Math.min(
    100,
    Math.max(0, checks.reduce((s, c) => s + (c.passed ? 18 : 4), 0) + Math.round(brandAudit.score * 0.1)),
  );
  const grade: ReachReadinessAudit["grade"] =
    score >= 92 ? "A+" : score >= 82 ? "A" : score >= 70 ? "B" : score >= 55 ? "C" : "D";

  return { score, grade, checks, flaggedSpamTags, brandAudit };
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function toIstParts(d: Date) {
  const istMs = d.getTime() + 330 * 60_000;
  const ist = new Date(istMs);
  return {
    year: ist.getUTCFullYear(),
    month: ist.getUTCMonth() + 1,
    day: ist.getUTCDate(),
    dow: ist.getUTCDay(),
    hour: ist.getUTCHours(),
    minute: ist.getUTCMinutes(),
  };
}

export function computeBestPostingSlots(input: {
  channel: OptimizerChannel;
  category?: string | null;
  topic?: string | null;
  recentPublishedDates?: Date[];
  now?: Date;
}): BestTimeReport {
  const now = input.now ?? new Date();
  const vertical = detectBusinessVertical(input.category, input.topic);
  const postsByDow = [0, 0, 0, 0, 0, 0, 0];
  for (const dt of input.recentPublishedDates ?? []) {
    const parts = toIstParts(dt);
    postsByDow[parts.dow]++;
  }

  const channelHourOffset = input.channel === "GBP_UPDATE" ? -1 : input.channel === "WHATSAPP" ? 0 : 0;
  const candidates: RecommendedPostingSlot[] = [];

  for (let offset = 0; offset < 7; offset++) {
    const dayDate = new Date(now.getTime() + offset * 86_400_000);
    const parts = toIstParts(dayDate);
    const dateStr = `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
    const isPeakDay = vertical.peakDays.includes(parts.dow);
    const gapBonus = postsByDow[parts.dow] === 0;

    for (const slot of vertical.peakHoursIst) {
      const hour = Math.max(8, Math.min(21, slot.hour + channelHourOffset));
      const isoIst = `${dateStr}T${String(hour).padStart(2, "0")}:${String(slot.minute).padStart(2, "0")}:00+05:30`;
      if (new Date(isoIst).getTime() <= now.getTime() + 15 * 60_000) continue;

      let score = 72;
      if (isPeakDay) score += 14;
      if (gapBonus) score += 8;
      if (input.channel === "INSTAGRAM" && hour >= 17) score += 4;
      if (input.channel === "GBP_UPDATE" && hour <= 12) score += 4;
      score = Math.min(99, score);

      const ampm = hour >= 12 ? "PM" : "AM";
      const hr12 = hour % 12 === 0 ? 12 : hour % 12;
      const timeIst = `${hr12}:${String(slot.minute).padStart(2, "0")} ${ampm} IST`;

      candidates.push({
        date: dateStr,
        dayName: DAY_NAMES[parts.dow],
        timeIst,
        isoIst,
        score,
        tier: score >= 90 ? "PEAK" : score >= 82 ? "HIGH" : "STEADY",
        reason: gapBonus ? `${slot.reason} (fills an under-posted ${DAY_NAMES[parts.dow]} gap)` : slot.reason,
        gapBonus,
      });
    }
  }

  // Pick top 5 spread across distinct days first
  candidates.sort((a, b) => b.score - a.score || a.isoIst.localeCompare(b.isoIst));
  const picked: RecommendedPostingSlot[] = [];
  const usedDates = new Set<string>();
  for (const c of candidates) {
    if (picked.length >= 5) break;
    if (!usedDates.has(c.date)) {
      usedDates.add(c.date);
      picked.push(c);
    }
  }
  picked.sort((a, b) => a.isoIst.localeCompare(b.isoIst));

  const weeklySummary = DAY_NAMES.map((dayName, dow) => ({
    dayName,
    postsLast30d: postsByDow[dow],
    recommended: vertical.peakDays.includes(dow),
  }));

  return {
    channel: input.channel,
    vertical: vertical.key,
    timezone: "Asia/Kolkata",
    nextSlots: picked,
    weeklySummary,
  };
}

function csvCell(value: string | number): string {
  const s = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function formatOptimizerCsv(mix: HashtagMixResult, timing: BestTimeReport): string {
  const rows: string[] = [
    ["Section", "Channel", "Date_or_Tier", "Time_IST", "Score", "Value_or_Reason"].map(csvCell).join(","),
  ];
  for (const tier of mix.tiers) {
    rows.push(["HASHTAG_TIER", mix.channel, tier.label, "", "", tier.tags.join(" ")].map(csvCell).join(","));
  }
  rows.push(["LOCAL_KEYWORDS", mix.channel, "SEO", "", "", mix.localSeoKeywords.join(" | ")].map(csvCell).join(","));
  for (const slot of timing.nextSlots) {
    rows.push(["PEAK_SLOT", timing.channel, `${slot.date} (${slot.dayName})`, slot.timeIst, slot.score, slot.reason].map(csvCell).join(","));
  }
  return rows.join("\n");
}
