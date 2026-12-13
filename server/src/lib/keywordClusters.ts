import { escapeCsvCell } from "./workspaceAudit.js";

/**
 * Phase 53: Local Keyword Discovery & Search-Intent Clustering
 *
 * Classifies local search keywords into 4 buyer-intent clusters (Transactional,
 * Commercial, Navigational, Informational), generates Indian MSME local keyword
 * ideas grounded in category/city/products, and exports formula-safe CSV.
 */

export const KEYWORD_INTENTS = [
  "TRANSACTIONAL",
  "COMMERCIAL",
  "NAVIGATIONAL",
  "INFORMATIONAL",
] as const;

export type KeywordIntent = (typeof KEYWORD_INTENTS)[number];

export interface IntentClassification {
  intent: KeywordIntent;
  label: string;
  matchedSignals: string[];
}

export interface TrackedKeywordInput {
  id: string;
  keyword: string;
  popularity: string;
  rank: number | null;
  topResults?: unknown;
  checkedAt?: Date | string | null;
}

export interface ClusteredKeywordItem {
  id: string;
  keyword: string;
  intent: KeywordIntent;
  popularity: string;
  rank: number | null;
  topResults: string[];
}

export interface KeywordClusterGroup {
  intent: KeywordIntent;
  label: string;
  description: string;
  count: number;
  top3Count: number;
  avgRank: number | null;
  opportunityGap: number;
  keywords: ClusteredKeywordItem[];
}

export interface KeywordDiscoveryIdea {
  keyword: string;
  intent: KeywordIntent;
  popularity: "HIGH" | "MEDIUM" | "LOW";
  opportunityScore: number;
  reason: string;
}

const INTENT_META: Record<KeywordIntent, { label: string; description: string }> = {
  TRANSACTIONAL: {
    label: "Transactional (Ready to Buy)",
    description: "High-converting 'near me', delivery, order, price, and booking searches.",
  },
  COMMERCIAL: {
    label: "Commercial (Comparing Options)",
    description: "'Best', 'top', 'famous', and quality comparison searches before visiting.",
  },
  NAVIGATIONAL: {
    label: "Navigational (Finding Your Shop)",
    description: "Brand, open-now, timings, contact, and directions searches.",
  },
  INFORMATIONAL: {
    label: "Informational (Research & FAQs)",
    description: "Menu, catalog, benefits, and general discovery queries.",
  },
};

const TRANSACTIONAL_SIGNALS = [
  "near me",
  "nearby",
  "delivery",
  "home delivery",
  "order",
  "buy",
  "price",
  "rate",
  "book",
  "booking",
  "appointment",
  "wholesale",
  "online",
  "shop",
  "store",
  "dukaan",
  "repair",
  "service",
  "clinic",
];

const COMMERCIAL_SIGNALS = [
  "best",
  "top",
  "famous",
  "cheap",
  "affordable",
  "budget",
  "trusted",
  "rated",
  "review",
  "reviews",
  "good",
  "quality",
  "fresh",
  "authentic",
  "organic",
];

const NAVIGATIONAL_SIGNALS = [
  "open now",
  "timings",
  "hours",
  "contact",
  "phone",
  "number",
  "address",
  "location",
  "directions",
  "map",
  "maps",
  "whatsapp",
];

const INFORMATIONAL_SIGNALS = [
  "how",
  "what",
  "why",
  "tips",
  "guide",
  "benefits",
  "menu",
  "list",
  "catalogue",
  "catalog",
  "types of",
];

export function classifyKeywordIntent(
  rawKeyword: string,
  businessName?: string | null,
): IntentClassification {
  const kw = rawKeyword.trim().toLowerCase();
  const biz = (businessName ?? "").trim().toLowerCase();

  const navMatches = NAVIGATIONAL_SIGNALS.filter((s) => kw.includes(s));
  if (biz.length >= 3 && kw.includes(biz)) {
    navMatches.push("brand_name");
  }
  const infoMatches = INFORMATIONAL_SIGNALS.filter((s) => kw.includes(s));
  const commMatches = COMMERCIAL_SIGNALS.filter((s) => kw.includes(s));
  const transMatches = TRANSACTIONAL_SIGNALS.filter((s) => kw.includes(s));

  if (navMatches.length > 0) {
    return { intent: "NAVIGATIONAL", label: INTENT_META.NAVIGATIONAL.label, matchedSignals: navMatches };
  }
  if (infoMatches.length > 0 && transMatches.length === 0) {
    return { intent: "INFORMATIONAL", label: INTENT_META.INFORMATIONAL.label, matchedSignals: infoMatches };
  }
  if (commMatches.length > 0) {
    return { intent: "COMMERCIAL", label: INTENT_META.COMMERCIAL.label, matchedSignals: commMatches };
  }
  if (transMatches.length > 0) {
    return { intent: "TRANSACTIONAL", label: INTENT_META.TRANSACTIONAL.label, matchedSignals: transMatches };
  }
  return { intent: "TRANSACTIONAL", label: INTENT_META.TRANSACTIONAL.label, matchedSignals: ["local_default"] };
}

function cleanTerm(raw: string | null | undefined): string {
  return (raw ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractLocality(address?: string | null, city?: string | null): string {
  const cleaned = (address ?? "")
    .split(",")
    .map((p) => cleanTerm(p))
    .filter((p) => p.length >= 3 && !/^\d+$/.test(p) && p !== cleanTerm(city));
  return cleaned[0] ?? "";
}

export function discoverLocalKeywordIdeas(input: {
  name?: string | null;
  category?: string | null;
  city?: string | null;
  address?: string | null;
  productNames?: string[];
  existingKeywords?: string[];
}): KeywordDiscoveryIdea[] {
  const cat = cleanTerm(input.category) || "local shop";
  const city = cleanTerm(input.city);
  const locality = extractLocality(input.address, input.city);
  const existing = new Set((input.existingKeywords ?? []).map((k) => k.trim().toLowerCase()));

  const candidates: Array<{
    keyword: string;
    popularity: "HIGH" | "MEDIUM" | "LOW";
    opportunityScore: number;
    reason: string;
  }> = [
    {
      keyword: `${cat} near me`,
      popularity: "HIGH",
      opportunityScore: 95,
      reason: "Highest-volume local Maps intent for walk-in buyers.",
    },
    ...(city
      ? [
          {
            keyword: `best ${cat} in ${city}`,
            popularity: "HIGH" as const,
            opportunityScore: 92,
            reason: `Top commercial comparison search across ${input.city}.`,
          },
          {
            keyword: `${cat} ${city}`,
            popularity: "HIGH" as const,
            opportunityScore: 88,
            reason: `Core city-level discovery term for ${input.city}.`,
          },
          {
            keyword: `${cat} home delivery ${city}`,
            popularity: "MEDIUM" as const,
            opportunityScore: 84,
            reason: "Captures high-intent WhatsApp & online delivery shoppers.",
          },
        ]
      : []),
    ...(locality
      ? [
          {
            keyword: `${cat} in ${locality}`,
            popularity: "HIGH" as const,
            opportunityScore: 90,
            reason: "Hyper-local neighborhood query with lower competition than city-wide terms.",
          },
          {
            keyword: `best ${cat} ${locality}`,
            popularity: "MEDIUM" as const,
            opportunityScore: 85,
            reason: "Neighborhood comparison search ideal for Top-3 Map Pack wins.",
          },
        ]
      : []),
    {
      keyword: `${cat} open now`,
      popularity: "MEDIUM",
      opportunityScore: 82,
      reason: "Immediate foot-traffic query from nearby mobile searchers.",
    },
    {
      keyword: `affordable ${cat} near me`,
      popularity: "MEDIUM",
      opportunityScore: 79,
      reason: "Value-conscious buyer search with strong conversion intent.",
    },
    {
      keyword: `${cat} timings and contact`,
      popularity: "LOW",
      opportunityScore: 72,
      reason: "Navigational query that converts directly to phone calls.",
    },
    {
      keyword: `${cat} price list`,
      popularity: "MEDIUM",
      opportunityScore: 76,
      reason: "Pre-purchase research query aligned with your GBP catalog.",
    },
  ];

  // Product-grounded local keywords
  const products = (input.productNames ?? []).map(cleanTerm).filter((p) => p.length >= 3).slice(0, 4);
  for (const prod of products) {
    candidates.push({
      keyword: city ? `${prod} in ${city}` : `${prod} near me`,
      popularity: "MEDIUM",
      opportunityScore: 86,
      reason: `Product-specific search matched to your active store catalog.`,
    });
  }

  const seen = new Set<string>();
  const ideas: KeywordDiscoveryIdea[] = [];
  for (const c of candidates) {
    const normalized = c.keyword.replace(/\s+/g, " ").trim().slice(0, 80);
    if (normalized.length < 3 || existing.has(normalized) || seen.has(normalized)) continue;
    seen.add(normalized);
    const { intent } = classifyKeywordIntent(normalized, input.name);
    ideas.push({
      keyword: normalized,
      intent,
      popularity: c.popularity,
      opportunityScore: c.opportunityScore,
      reason: c.reason,
    });
  }

  return ideas.sort((a, b) => b.opportunityScore - a.opportunityScore).slice(0, 12);
}

export function clusterTrackedKeywords(
  keywords: TrackedKeywordInput[],
  businessName?: string | null,
): {
  clusters: KeywordClusterGroup[];
  summary: {
    totalTracked: number;
    dominantIntent: KeywordIntent | null;
    missingIntents: KeywordIntent[];
    recommendedAction: string;
  };
} {
  const buckets = new Map<KeywordIntent, ClusteredKeywordItem[]>();
  for (const intent of KEYWORD_INTENTS) buckets.set(intent, []);

  for (const k of keywords) {
    const { intent } = classifyKeywordIntent(k.keyword, businessName);
    const topResults = Array.isArray(k.topResults) ? k.topResults.map(String) : [];
    buckets.get(intent)!.push({
      id: k.id,
      keyword: k.keyword,
      intent,
      popularity: k.popularity,
      rank: k.rank,
      topResults,
    });
  }

  const clusters: KeywordClusterGroup[] = KEYWORD_INTENTS.map((intent) => {
    const items = buckets.get(intent)!;
    const ranked = items.filter((i) => i.rank != null && i.rank >= 1 && i.rank <= 20);
    const top3Count = ranked.filter((i) => i.rank! <= 3).length;
    const avgRank =
      ranked.length > 0
        ? Math.round((ranked.reduce((s, i) => s + i.rank!, 0) / ranked.length) * 10) / 10
        : null;
    return {
      intent,
      label: INTENT_META[intent].label,
      description: INTENT_META[intent].description,
      count: items.length,
      top3Count,
      avgRank,
      opportunityGap: items.length - top3Count,
      keywords: items,
    };
  });

  const nonEmpty = clusters.filter((c) => c.count > 0).sort((a, b) => b.count - a.count);
  const dominantIntent = nonEmpty[0]?.intent ?? null;
  const missingIntents = clusters.filter((c) => c.count === 0).map((c) => c.intent);

  const recommendedAction =
    keywords.length === 0
      ? "Track at least 5 high-intent Transactional & Commercial local keywords to start measuring Map Pack share."
      : missingIntents.includes("COMMERCIAL")
        ? "Add 'best <category> in <city>' Commercial keywords to capture comparison shoppers."
        : missingIntents.includes("TRANSACTIONAL")
          ? "Add '<category> near me' and delivery Transactional keywords for immediate walk-ins."
          : "Focus GBP posts and review replies on keywords currently ranked #4–#10 to push them into the Top 3.";

  return {
    clusters,
    summary: {
      totalTracked: keywords.length,
      dominantIntent,
      missingIntents,
      recommendedAction,
    },
  };
}

export function formatKeywordClustersCsv(clusters: KeywordClusterGroup[]): string {
  const headers = ["Keyword", "Intent", "Popularity", "Current Rank", "Top Google Results"];
  const lines = [headers.join(",")];
  for (const group of clusters) {
    for (const k of group.keywords) {
      lines.push(
        [
          k.keyword,
          group.intent,
          k.popularity,
          k.rank == null ? "Not in top 20" : `#${k.rank}`,
          k.topResults.join(" | "),
        ]
          .map(escapeCsvCell)
          .join(","),
      );
    }
  }
  return lines.join("\r\n");
}
