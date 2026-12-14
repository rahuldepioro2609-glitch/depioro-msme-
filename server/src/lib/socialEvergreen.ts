/**
 * Phase 87: Evergreen Content Recycling, Auto-Queue Rules & Link-in-Bio Storefront Sync
 * Zero-dependency candidate scoring, cooldown/max-recycle enforcement, caption hook rotation,
 * and mobile-first Link-in-Bio storefront payload builder.
 */

import type { SocialChannel } from "../providers/social.js";
import { extractPostMetrics } from "./socialAnalytics.js";
import { istDateTimeToUtc } from "./socialCalendar.js";

export const SOCIAL_EVERGREEN_RULE_TYPE = "SOCIAL_EVERGREEN_POLICY";

export interface BioCustomLink {
  label: string;
  url: string;
}

export interface EvergreenPolicy {
  enabled: boolean;
  cooldownDays: number;
  minEngagementRatePct: number;
  maxRecyclesPerPost: number;
  allowedKinds: string[];
  preferredHourIst: number;
  channels: SocialChannel[];
  bioHeadline: string;
  bioLinks: BioCustomLink[];
}

export const DEFAULT_EVERGREEN_POLICY: EvergreenPolicy = {
  enabled: true,
  cooldownDays: 30,
  minEngagementRatePct: 0,
  maxRecyclesPerPost: 3,
  allowedKinds: ["PRODUCT", "TIP", "OFFER", "OTHER"],
  preferredHourIst: 11,
  channels: ["INSTAGRAM", "FACEBOOK"],
  bioHeadline: "Shop our latest offers, order on WhatsApp & visit our store!",
  bioLinks: [],
};

function sanitizeHttpsUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol === "https:" || u.protocol === "http:") return u.toString();
    return null;
  } catch {
    return null;
  }
}

export function normalizeEvergreenPolicy(raw: unknown): EvergreenPolicy {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_EVERGREEN_POLICY };
  const obj = raw as Record<string, unknown>;
  const cooldownDays = Math.max(7, Math.min(180, Math.round(Number(obj.cooldownDays ?? 30) || 30)));
  const minEngagementRatePct = Math.max(
    0,
    Math.min(50, Math.round((Number(obj.minEngagementRatePct ?? 0) || 0) * 10) / 10),
  );
  const maxRecyclesPerPost = Math.max(1, Math.min(10, Math.round(Number(obj.maxRecyclesPerPost ?? 3) || 3)));
  const preferredHourIst = Math.max(7, Math.min(21, Math.round(Number(obj.preferredHourIst ?? 11) || 11)));

  const allowedKinds = Array.isArray(obj.allowedKinds)
    ? obj.allowedKinds
        .filter((k): k is string => typeof k === "string" && k.trim().length > 0)
        .map((k) => k.trim().toUpperCase())
    : [...DEFAULT_EVERGREEN_POLICY.allowedKinds];

  const channels = Array.isArray(obj.channels)
    ? obj.channels.filter((c): c is SocialChannel => c === "FACEBOOK" || c === "INSTAGRAM")
    : [...DEFAULT_EVERGREEN_POLICY.channels];

  const bioHeadline =
    typeof obj.bioHeadline === "string" && obj.bioHeadline.trim()
      ? obj.bioHeadline.trim().slice(0, 140)
      : DEFAULT_EVERGREEN_POLICY.bioHeadline;

  const bioLinks: BioCustomLink[] = Array.isArray(obj.bioLinks)
    ? obj.bioLinks
        .filter((l): l is Record<string, unknown> => Boolean(l && typeof l === "object"))
        .map((l) => {
          const label = typeof l.label === "string" ? l.label.trim().slice(0, 48) : "";
          const url = typeof l.url === "string" ? sanitizeHttpsUrl(l.url) : null;
          return label && url ? { label, url } : null;
        })
        .filter((l): l is BioCustomLink => Boolean(l))
        .slice(0, 6)
    : [];

  return {
    enabled: obj.enabled === undefined ? true : Boolean(obj.enabled),
    cooldownDays,
    minEngagementRatePct,
    maxRecyclesPerPost,
    allowedKinds: allowedKinds.length ? Array.from(new Set(allowedKinds)) : [...DEFAULT_EVERGREEN_POLICY.allowedKinds],
    preferredHourIst,
    channels: channels.length ? Array.from(new Set(channels)) : ["INSTAGRAM", "FACEBOOK"],
    bioHeadline,
    bioLinks,
  };
}

export interface EvergreenPostInput {
  id: string;
  kind: string;
  headline: string;
  caption: string;
  hashtags: string[];
  imagePath: string | null;
  channels: string[];
  status: string;
  publishedAt: Date | null;
  createdAt: Date;
  results: unknown;
}

export interface EvergreenCandidate {
  id: string;
  headline: string;
  kind: string;
  hasImage: boolean;
  daysSincePublished: number;
  recycleCount: number;
  reach: number;
  engagementRatePct: number;
  evergreenScore: number;
  nextSuggestedSlotUtc: string;
}

export interface EvergreenSelectionResult {
  kpis: {
    eligibleCount: number;
    totalRecycled: number;
    cooldownBlocked: number;
    maxedOut: number;
  };
  candidates: EvergreenCandidate[];
}

export function extractRecycleCount(results: unknown): number {
  if (!results || typeof results !== "object") return 0;
  const ev = (results as Record<string, unknown>)._evergreen;
  if (!ev || typeof ev !== "object") return 0;
  const n = Number((ev as Record<string, unknown>).recycleCount ?? 0);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

/** Scores and selects published posts eligible for evergreen recycling under policy rules. */
export function selectEvergreenCandidates(params: {
  posts: EvergreenPostInput[];
  policy: EvergreenPolicy;
  now?: Date;
}): EvergreenSelectionResult {
  const now = params.now ?? new Date();
  const { policy } = params;
  const allowedSet = new Set(policy.allowedKinds.map((k) => k.toUpperCase()));

  let totalRecycled = 0;
  let cooldownBlocked = 0;
  let maxedOut = 0;
  const candidates: EvergreenCandidate[] = [];

  for (const p of params.posts) {
    if (p.status !== "PUBLISHED") continue;
    const recycleCount = extractRecycleCount(p.results);
    totalRecycled += recycleCount;

    if (!allowedSet.has((p.kind || "OTHER").toUpperCase())) continue;
    if (recycleCount >= policy.maxRecyclesPerPost) {
      maxedOut++;
      continue;
    }

    const pubTime = (p.publishedAt ?? p.createdAt).getTime();
    const daysSincePublished = Math.max(0, Math.floor((now.getTime() - pubTime) / 86_400_000));
    if (daysSincePublished < policy.cooldownDays) {
      cooldownBlocked++;
      continue;
    }

    const metrics = extractPostMetrics(p.results);
    let reach = 0;
    let engagements = 0;
    for (const m of Object.values(metrics)) {
      if (!m) continue;
      reach += m.reach;
      engagements += m.likes + m.comments + m.shares + m.saves;
    }
    const engagementRatePct = reach > 0 ? Math.round((engagements / reach) * 1000) / 10 : 0;
    if (policy.minEngagementRatePct > 0 && engagementRatePct < policy.minEngagementRatePct) {
      continue;
    }

    // Score 0-100: media readiness (25) + engagement performance (40) + freshness/age (25) + low recycle penalty (10)
    const mediaPts = p.imagePath ? 25 : 8;
    const perfPts = Math.min(40, Math.round(engagementRatePct * 5) + (reach >= 500 ? 15 : 8));
    const agePts = Math.min(25, Math.round((daysSincePublished / Math.max(1, policy.cooldownDays)) * 12));
    const freshPts = Math.max(0, 10 - recycleCount * 3);
    const evergreenScore = Math.min(100, mediaPts + perfPts + agePts + freshPts);

    // Suggest next slot starting tomorrow at preferredHourIst
    const slotDay = new Date(now.getTime() + (candidates.length + 1) * 86_400_000);
    const yyyy = slotDay.getUTCFullYear();
    const mm = String(slotDay.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(slotDay.getUTCDate()).padStart(2, "0");
    const nextSlot = istDateTimeToUtc(`${yyyy}-${mm}-${dd}`, policy.preferredHourIst);

    candidates.push({
      id: p.id,
      headline: p.headline,
      kind: p.kind,
      hasImage: Boolean(p.imagePath),
      daysSincePublished,
      recycleCount,
      reach,
      engagementRatePct,
      evergreenScore,
      nextSuggestedSlotUtc: nextSlot.toISOString(),
    });
  }

  candidates.sort((a, b) => b.evergreenScore - a.evergreenScore || b.daysSincePublished - a.daysSincePublished);

  return {
    kpis: {
      eligibleCount: candidates.length,
      totalRecycled,
      cooldownBlocked,
      maxedOut,
    },
    candidates,
  };
}

const RECYCLE_HOOKS = [
  "Customer favourite highlight:",
  "Still one of our top picks:",
  "In case you missed this:",
  "Popular demand reminder:",
];

/** Produces a fresh caption variation for a recycled post to avoid verbatim duplicate publishing. */
export function buildRecycledCaption(originalCaption: string, recycleIndex: number): string {
  const clean = originalCaption.trim();
  const stripped = RECYCLE_HOOKS.reduce(
    (acc, hook) => (acc.startsWith(hook) ? acc.slice(hook.length).trim() : acc),
    clean,
  );
  const hook = RECYCLE_HOOKS[Math.abs(recycleIndex) % RECYCLE_HOOKS.length];
  return `${hook} ${stripped}`.slice(0, 2100);
}

export interface LinkInBioPayload {
  slug: string;
  businessName: string;
  category: string | null;
  city: string | null;
  headline: string;
  brandColor: string;
  logoUrl: string | null;
  links: Array<{ kind: string; label: string; url: string }>;
  featuredProducts: Array<{ id: string; name: string; pricePaise: number; imageUrl: string | null }>;
  recentPosts: Array<{ id: string; headline: string; imagePath: string | null; publishedAt: string | null }>;
}

/** Builds a unified mobile-first Link-in-Bio storefront payload for Instagram & Facebook bios. */
export function buildLinkInBioPayload(params: {
  business: {
    storeSlug: string;
    name: string;
    category: string | null;
    city: string | null;
    phone: string;
    brandColor: string;
    logoUrl: string | null;
    googleMapsUrl: string | null;
    googleReviewUrl: string | null;
  };
  policy: EvergreenPolicy;
  webUrl: string;
  products: Array<{ id: string; name: string; price: number; imageUrl: string | null }>;
  recentPosts: Array<{ id: string; headline: string; imagePath: string | null; publishedAt: Date | null }>;
}): LinkInBioPayload {
  const base = params.webUrl.replace(/\/+$/, "");
  const storeUrl = `${base}/s/${params.business.storeSlug}`;
  const digits = params.business.phone.replace(/\D/g, "");
  const waDigits = digits.length === 10 ? `91${digits}` : digits;

  const links: Array<{ kind: string; label: string; url: string }> = [
    { kind: "STORE", label: "Shop Online Catalog", url: storeUrl },
  ];

  if (waDigits.length >= 10) {
    links.push({
      kind: "WHATSAPP",
      label: "Order / Enquire on WhatsApp",
      url: `https://wa.me/${waDigits}`,
    });
  }
  if (params.business.googleMapsUrl) {
    links.push({ kind: "MAPS", label: "Get Directions on Google Maps", url: params.business.googleMapsUrl });
  }
  if (params.business.googleReviewUrl) {
    links.push({ kind: "REVIEW", label: "Leave Us a Google Review", url: params.business.googleReviewUrl });
  }
  for (const custom of params.policy.bioLinks) {
    links.push({ kind: "CUSTOM", label: custom.label, url: custom.url });
  }

  return {
    slug: params.business.storeSlug,
    businessName: params.business.name,
    category: params.business.category,
    city: params.business.city,
    headline: params.policy.bioHeadline,
    brandColor: params.business.brandColor || "#7657F6",
    logoUrl: params.business.logoUrl,
    links,
    featuredProducts: params.products.slice(0, 6).map((p) => ({
      id: p.id,
      name: p.name,
      pricePaise: p.price,
      imageUrl: p.imageUrl,
    })),
    recentPosts: params.recentPosts.slice(0, 6).map((p) => ({
      id: p.id,
      headline: p.headline,
      imagePath: p.imagePath,
      publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
    })),
  };
}
