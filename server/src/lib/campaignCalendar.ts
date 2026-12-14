/**
 * Phase 74: Festival & Seasonal Campaign Calendar Engine
 *
 * Merges Indian festivals, custom local business events, catalog products, and Brand DNA
 * into an auto-planned 14–60 day multi-channel content calendar with pillar-balance scoring
 * and formula-safe CSV / Markdown exports.
 */

import type { ContentBrandDna, ContentPosterTheme } from "./contentBrandDna.js";
import { upcomingFestivals } from "./festivals.js";

export const CALENDAR_CADENCES = ["LIGHT", "STANDARD", "GROWTH"] as const;
export type CalendarCadence = (typeof CALENDAR_CADENCES)[number];

export const CONTENT_PILLARS = [
  "FESTIVAL",
  "LOCAL_EVENT",
  "OFFER",
  "PRODUCT_SPOTLIGHT",
  "LOCAL_TRUST",
  "EDUCATIONAL_TIP",
] as const;

export type ContentPillar = (typeof CONTENT_PILLARS)[number];

export type CalendarChannel = "INSTAGRAM_FACEBOOK" | "GBP_UPDATE" | "WHATSAPP_BROADCAST";

export interface LocalCampaignEvent {
  id: string;
  date: string; // YYYY-MM-DD
  name: string;
  idea: string;
  theme: ContentPosterTheme;
}

export interface PlannedCampaignItem {
  id: string;
  date: string; // YYYY-MM-DD
  dayOfWeek: string;
  pillar: ContentPillar;
  title: string;
  occasion: string;
  recommendedChannel: CalendarChannel;
  posterTheme: ContentPosterTheme;
  headline: string;
  captionBrief: string;
  cta: string;
  hashtags: string[];
  isFestival: boolean;
  isCustomEvent: boolean;
}

export interface CampaignPlanSummary {
  totalItems: number;
  festivalCount: number;
  customEventCount: number;
  pillarBreakdown: Record<ContentPillar, number>;
  channelBreakdown: Record<CalendarChannel, number>;
  coverageScore: number;
}

export interface CampaignPlanResult {
  startDate: string;
  endDate: string;
  days: number;
  cadence: CalendarCadence;
  items: PlannedCampaignItem[];
  summary: CampaignPlanSummary;
}

export interface GeneratePlanInput {
  business: {
    name: string;
    city?: string | null;
    category?: string | null;
    phone: string;
    storeUrl: string;
  };
  brandDna: ContentBrandDna;
  days?: number;
  cadence?: CalendarCadence;
  startDate?: string; // YYYY-MM-DD
  customEvents?: LocalCampaignEvent[];
  products?: Array<{ name: string; price: number; mrp?: number | null }>;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

const CADENCE_WEEKDAYS: Record<CalendarCadence, number[]> = {
  LIGHT: [2, 5], // Tue, Fri
  STANDARD: [1, 3, 6], // Mon, Wed, Sat
  GROWTH: [1, 2, 4, 5, 6], // Mon, Tue, Thu, Fri, Sat
};

function addDaysIso(isoDate: string, delta: number): string {
  const ms = Date.parse(`${isoDate}T00:00:00Z`) + delta * 86400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

function dayOfWeekUtc(isoDate: string): number {
  return new Date(`${isoDate}T00:00:00Z`).getUTCDay();
}

function formatInr(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;
}

export function normalizeLocalEvents(raw: unknown): LocalCampaignEvent[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: LocalCampaignEvent[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const date = typeof obj.date === "string" ? obj.date.trim() : "";
    const name = typeof obj.name === "string" ? obj.name.trim().slice(0, 80) : "";
    if (!DATE_RE.test(date) || name.length < 2) continue;
    const id = typeof obj.id === "string" && obj.id.trim() ? obj.id.trim().slice(0, 40) : `${date}-${name.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 12)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const idea = typeof obj.idea === "string" && obj.idea.trim() ? obj.idea.trim().slice(0, 160) : `Local event promotion for ${name}`;
    const theme: ContentPosterTheme =
      obj.theme === "royal" || obj.theme === "fresh" || obj.theme === "night" || obj.theme === "festive"
        ? obj.theme
        : "festive";
    out.push({ id, date, name, idea, theme });
    if (out.length >= 30) break;
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export function generate30DayCampaignPlan(input: GeneratePlanInput): CampaignPlanResult {
  const days = Math.max(14, Math.min(60, Math.round(input.days ?? 30)));
  const cadence: CalendarCadence =
    input.cadence && (CALENDAR_CADENCES as readonly string[]).includes(input.cadence)
      ? input.cadence
      : "STANDARD";

  const todayIst = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const startDate = input.startDate && DATE_RE.test(input.startDate) ? input.startDate : todayIst;
  const endDate = addDaysIso(startDate, days - 1);
  const anchorNow = new Date(`${startDate}T00:00:00Z`);

  const city = input.business.city?.trim() || "your city";
  const category = input.business.category?.trim() || "local shop";
  const primaryCta = input.brandDna.callToActions[0] || `WhatsApp ${input.business.phone}`;
  const brandTags = input.brandDna.brandHashtags.slice(0, 6);
  const products = input.products ?? [];

  const itemsByDate = new Map<string, PlannedCampaignItem>();

  // 1. Place upcoming Indian festivals within [startDate, endDate]
  const festivals = upcomingFestivals(days, anchorNow).filter(
    (f) => f.date >= startDate && f.date <= endDate,
  );
  for (const fest of festivals) {
    itemsByDate.set(fest.date, {
      id: `fest-${fest.date}-${fest.name.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10)}`,
      date: fest.date,
      dayOfWeek: DAY_NAMES[dayOfWeekUtc(fest.date)],
      pillar: "FESTIVAL",
      title: `${fest.name} Celebration & Offer`,
      occasion: fest.name,
      recommendedChannel: "INSTAGRAM_FACEBOOK",
      posterTheme: fest.theme,
      headline: `Happy ${fest.name}!`.slice(0, 48),
      captionBrief: `${fest.idea}. Warm ${fest.name} wishes from ${input.business.name} (${city}) with direct WhatsApp ordering.`,
      cta: primaryCta,
      hashtags: [...brandTags, `#${fest.name.replace(/[^a-zA-Z0-9]/g, "")}`].slice(0, 8),
      isFestival: true,
      isCustomEvent: false,
    });

    // Add a 2-day-before WhatsApp/GBP teaser if slot is free and inside window
    const teaserDate = addDaysIso(fest.date, -2);
    if (teaserDate >= startDate && !itemsByDate.has(teaserDate)) {
      itemsByDate.set(teaserDate, {
        id: `teaser-${teaserDate}-${fest.name.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8)}`,
        date: teaserDate,
        dayOfWeek: DAY_NAMES[dayOfWeekUtc(teaserDate)],
        pillar: "OFFER",
        title: `${fest.name} Early-Bird Teaser`,
        occasion: `${fest.name} Pre-Book`,
        recommendedChannel: "WHATSAPP_BROADCAST",
        posterTheme: fest.theme,
        headline: `${fest.name} Pre-Booking Open`.slice(0, 48),
        captionBrief: `Early-bird WhatsApp broadcast for ${fest.name}: invite repeat customers to reserve ahead of rush at ${input.business.name}.`,
        cta: primaryCta,
        hashtags: [],
        isFestival: true,
        isCustomEvent: false,
      });
    }
  }

  // 2. Place custom local events within [startDate, endDate]
  const customEvents = normalizeLocalEvents(input.customEvents ?? []).filter(
    (ev) => ev.date >= startDate && ev.date <= endDate,
  );
  for (const ev of customEvents) {
    if (!itemsByDate.has(ev.date)) {
      itemsByDate.set(ev.date, {
        id: `local-${ev.id}`,
        date: ev.date,
        dayOfWeek: DAY_NAMES[dayOfWeekUtc(ev.date)],
        pillar: "LOCAL_EVENT",
        title: ev.name,
        occasion: ev.name,
        recommendedChannel: "GBP_UPDATE",
        posterTheme: ev.theme,
        headline: ev.name.slice(0, 48),
        captionBrief: `${ev.idea} — highlight ${input.business.name} in ${city} with store timings and WhatsApp contact.`,
        cta: primaryCta,
        hashtags: [],
        isFestival: false,
        isCustomEvent: true,
      });
    }
  }

  // 3. Fill remaining cadence slots with balanced evergreen pillars
  const targetWeekdays = new Set(CADENCE_WEEKDAYS[cadence]);
  const evergreenCycle: Array<{
    pillar: ContentPillar;
    channel: CalendarChannel;
    theme: ContentPosterTheme;
  }> = [
    { pillar: "PRODUCT_SPOTLIGHT", channel: "INSTAGRAM_FACEBOOK", theme: input.brandDna.posterTheme },
    { pillar: "LOCAL_TRUST", channel: "GBP_UPDATE", theme: "fresh" },
    { pillar: "OFFER", channel: "WHATSAPP_BROADCAST", theme: "royal" },
    { pillar: "EDUCATIONAL_TIP", channel: "GBP_UPDATE", theme: "night" },
  ];

  let cycleIdx = 0;
  let productIdx = 0;
  for (let offset = 0; offset < days; offset++) {
    const date = addDaysIso(startDate, offset);
    if (itemsByDate.has(date)) continue;
    const dow = dayOfWeekUtc(date);
    if (!targetWeekdays.has(dow)) continue;

    const slot = evergreenCycle[cycleIdx % evergreenCycle.length];
    cycleIdx++;

    let title = "";
    let occasion = "";
    let headline = "";
    let captionBrief = "";

    if (slot.pillar === "PRODUCT_SPOTLIGHT") {
      const prod = products.length ? products[productIdx % products.length] : null;
      productIdx++;
      title = prod ? `Spotlight: ${prod.name}` : `Customer Favorite at ${input.business.name}`;
      occasion = "Product Spotlight";
      headline = prod ? prod.name.slice(0, 44) : `Top Pick at ${input.business.name}`.slice(0, 44);
      captionBrief = prod
        ? `Feature ${prod.name} at ${formatInr(prod.price)}${prod.mrp && prod.mrp > prod.price ? ` (MRP ${formatInr(prod.mrp)})` : ""} with quality highlights and store link ${input.business.storeUrl}.`
        : `Showcase a bestselling item from ${input.business.name} in ${city} with fresh stock photos and easy WhatsApp ordering.`;
    } else if (slot.pillar === "LOCAL_TRUST") {
      const usp = input.brandDna.uspPoints[0] || `Trusted ${category.toLowerCase()} serving ${city}`;
      title = `Local Trust & Quality Update`;
      occasion = `Best ${category} in ${city}`;
      headline = `Trusted in ${city}`.slice(0, 44);
      captionBrief = `Google Maps local-SEO update highlighting: ${usp}. Mention ${city} naturally and invite shoppers to visit or message ${input.business.phone}.`;
    } else if (slot.pillar === "OFFER") {
      const offer = input.brandDna.signatureOffers[0] || "Weekend family bundle & quick home delivery";
      title = `Weekend Customer Offer`;
      occasion = "Weekend Offer";
      headline = `Weekend Special`.slice(0, 44);
      captionBrief = `WhatsApp broadcast to repeat buyers promoting approved offer: ${offer}. Include {name} greeting and store URL.`;
    } else {
      title = `Helpful Buyer Tip (${category})`;
      occasion = "Helpful Tip";
      headline = `Smart Tip from ${input.business.name}`.slice(0, 44);
      captionBrief = `Share a practical, honest tip for ${city} customers choosing ${category.toLowerCase()} products — builds authority without hard-selling.`;
    }

    itemsByDate.set(date, {
      id: `plan-${date}-${slot.pillar.toLowerCase()}`,
      date,
      dayOfWeek: DAY_NAMES[dow],
      pillar: slot.pillar,
      title,
      occasion,
      recommendedChannel: slot.channel,
      posterTheme: slot.theme,
      headline,
      captionBrief,
      cta: primaryCta,
      hashtags: slot.channel === "INSTAGRAM_FACEBOOK" ? brandTags : [],
      isFestival: false,
      isCustomEvent: false,
    });
  }

  const items = [...itemsByDate.values()].sort((a, b) => a.date.localeCompare(b.date));

  const pillarBreakdown: Record<ContentPillar, number> = {
    FESTIVAL: 0,
    LOCAL_EVENT: 0,
    OFFER: 0,
    PRODUCT_SPOTLIGHT: 0,
    LOCAL_TRUST: 0,
    EDUCATIONAL_TIP: 0,
  };
  const channelBreakdown: Record<CalendarChannel, number> = {
    INSTAGRAM_FACEBOOK: 0,
    GBP_UPDATE: 0,
    WHATSAPP_BROADCAST: 0,
  };
  let festivalCount = 0;
  let customEventCount = 0;

  for (const item of items) {
    pillarBreakdown[item.pillar]++;
    channelBreakdown[item.recommendedChannel]++;
    if (item.isFestival) festivalCount++;
    if (item.isCustomEvent) customEventCount++;
  }

  const activePillars = Object.values(pillarBreakdown).filter((n) => n > 0).length;
  const activeChannels = Object.values(channelBreakdown).filter((n) => n > 0).length;
  const targetMinPosts = cadence === "LIGHT" ? 6 : cadence === "STANDARD" ? 10 : 16;
  const volumeScore = Math.min(50, Math.round((items.length / targetMinPosts) * 50));
  const diversityScore = Math.min(30, activePillars * 6);
  const channelScore = Math.min(20, activeChannels * 7);
  const coverageScore = Math.min(100, volumeScore + diversityScore + channelScore);

  return {
    startDate,
    endDate,
    days,
    cadence,
    items,
    summary: {
      totalItems: items.length,
      festivalCount,
      customEventCount,
      pillarBreakdown,
      channelBreakdown,
      coverageScore,
    },
  };
}

function csvCell(raw: string): string {
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function formatCampaignPlanCsv(plan: CampaignPlanResult): string {
  const header = ["Date", "Day", "Pillar", "Channel", "Title", "Occasion", "Headline", "Brief", "CTA", "Hashtags"];
  const rows = plan.items.map((i) =>
    [
      i.date,
      i.dayOfWeek,
      i.pillar,
      i.recommendedChannel,
      i.title,
      i.occasion,
      i.headline,
      i.captionBrief,
      i.cta,
      i.hashtags.join(" "),
    ]
      .map(csvCell)
      .join(","),
  );
  return [header.map(csvCell).join(","), ...rows].join("\n") + "\n";
}

export function formatCampaignPlanMarkdown(businessName: string, plan: CampaignPlanResult): string {
  const lines: string[] = [
    `# ${plan.days}-Day Campaign Calendar — ${businessName}`,
    "",
    `- **Window:** ${plan.startDate} to ${plan.endDate}`,
    `- **Cadence:** ${plan.cadence} | **Planned Items:** ${plan.summary.totalItems} | **Coverage Score:** ${plan.summary.coverageScore}/100`,
    "",
    "| Date | Day | Pillar | Channel | Title |",
    "| :--- | :--- | :--- | :--- | :--- |",
  ];
  for (const item of plan.items) {
    lines.push(`| ${item.date} | ${item.dayOfWeek} | ${item.pillar} | ${item.recommendedChannel} | ${item.title.replace(/\|/g, "/")} |`);
  }
  lines.push("");
  return lines.join("\n");
}
