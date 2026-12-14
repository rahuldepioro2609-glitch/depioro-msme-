import { createHash } from "node:crypto";

export const REVIEW_PLATFORM_IDS = [
  "GOOGLE",
  "FACEBOOK",
  "JUSTDIAL",
  "INDIAMART",
  "ZOMATO",
  "SWIGGY",
  "PRACTO",
  "TRIPADVISOR",
  "MANUAL",
] as const;

export type ReviewPlatformId = (typeof REVIEW_PLATFORM_IDS)[number];

export interface ReviewPlatformMeta {
  id: ReviewPlatformId;
  label: string;
  shortLabel: string;
  color: string;
  supportsDirectReply: boolean;
  categoryHint: string;
}

export const REVIEW_PLATFORMS: readonly ReviewPlatformMeta[] = [
  { id: "GOOGLE", label: "Google Business Profile", shortLabel: "Google", color: "#2563EB", supportsDirectReply: true, categoryHint: "All local businesses" },
  { id: "JUSTDIAL", label: "Justdial", shortLabel: "Justdial", color: "#EA580C", supportsDirectReply: false, categoryHint: "Indian local services & retail" },
  { id: "FACEBOOK", label: "Facebook Page", shortLabel: "Facebook", color: "#1D4ED8", supportsDirectReply: false, categoryHint: "Local brands & community" },
  { id: "INDIAMART", label: "IndiaMART", shortLabel: "IndiaMART", color: "#0D9488", supportsDirectReply: false, categoryHint: "B2B, wholesale & suppliers" },
  { id: "ZOMATO", label: "Zomato", shortLabel: "Zomato", color: "#DC2626", supportsDirectReply: false, categoryHint: "Restaurants, cafes & bakeries" },
  { id: "SWIGGY", label: "Swiggy", shortLabel: "Swiggy", color: "#F97316", supportsDirectReply: false, categoryHint: "Food delivery & cloud kitchens" },
  { id: "PRACTO", label: "Practo", shortLabel: "Practo", color: "#0284C7", supportsDirectReply: false, categoryHint: "Clinics, doctors & diagnostics" },
  { id: "TRIPADVISOR", label: "TripAdvisor", shortLabel: "TripAdvisor", color: "#059669", supportsDirectReply: false, categoryHint: "Hotels, travel & hospitality" },
  { id: "MANUAL", label: "Direct / Walk-in", shortLabel: "Direct", color: "#64748B", supportsDirectReply: false, categoryHint: "Offline feedback & custom sources" },
];

const PLATFORM_SET = new Set<string>(REVIEW_PLATFORM_IDS);

export function normalizePlatformId(raw: string | null | undefined): ReviewPlatformId {
  if (!raw) return "MANUAL";
  const upper = raw.trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (PLATFORM_SET.has(upper)) return upper as ReviewPlatformId;
  if (upper.includes("GOOGLE") || upper === "GBP") return "GOOGLE";
  if (upper.includes("FACE") || upper === "FB") return "FACEBOOK";
  if (upper.includes("JUST") || upper === "JD") return "JUSTDIAL";
  if (upper.includes("INDIA") || upper === "IM") return "INDIAMART";
  if (upper.includes("ZOMATO")) return "ZOMATO";
  if (upper.includes("SWIGGY")) return "SWIGGY";
  if (upper.includes("PRACTO")) return "PRACTO";
  if (upper.includes("TRIP")) return "TRIPADVISOR";
  return "MANUAL";
}

export interface PlatformConnectionConfig {
  platform: ReviewPlatformId;
  enabled: boolean;
  profileUrl: string | null;
  lastImportedAt: string | null;
}

export function sanitizePlatformUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function normalizePlatformConnections(
  raw: unknown,
  googleMapsUrl?: string | null,
): Record<ReviewPlatformId, PlatformConnectionConfig> {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out = {} as Record<ReviewPlatformId, PlatformConnectionConfig>;

  for (const meta of REVIEW_PLATFORMS) {
    const entry = (src[meta.id] && typeof src[meta.id] === "object" ? src[meta.id] : {}) as Record<string, unknown>;
    const url =
      sanitizePlatformUrl(typeof entry.profileUrl === "string" ? entry.profileUrl : null) ??
      (meta.id === "GOOGLE" ? sanitizePlatformUrl(googleMapsUrl) : null);
    const enabled =
      typeof entry.enabled === "boolean"
        ? entry.enabled
        : meta.id === "GOOGLE"
          ? true
          : Boolean(url);
    const lastImportedAt =
      typeof entry.lastImportedAt === "string" && entry.lastImportedAt.trim()
        ? entry.lastImportedAt.trim()
        : null;
    out[meta.id] = {
      platform: meta.id,
      enabled,
      profileUrl: url,
      lastImportedAt,
    };
  }
  return out;
}

export function buildExternalReviewKey(input: {
  source: ReviewPlatformId;
  author: string;
  rating: number;
  text: string;
  reviewedAt?: Date | string | null;
}): string {
  const normAuthor = input.author.trim().toLowerCase().replace(/\s+/g, " ");
  const normText = input.text.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 120);
  const dateDay = input.reviewedAt
    ? new Date(input.reviewedAt).toISOString().slice(0, 10)
    : "nodate";
  const digest = createHash("sha256")
    .update(`${input.source}|${normAuthor}|${input.rating}|${dateDay}|${normText}`)
    .digest("hex")
    .slice(0, 20);
  return `${input.source.toLowerCase()}-${digest}`;
}

export interface ParsedBulkReview {
  source: ReviewPlatformId;
  author: string;
  rating: number;
  text: string;
  reviewedAt: Date | null;
  reviewUrl: string | null;
  externalKey: string;
}

export interface BulkCsvParseResult {
  reviews: ParsedBulkReview[];
  errors: { row: number; reason: string }[];
  totalRows: number;
}

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      fields.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

export function parseBulkReviewsCsv(
  csvText: string,
  defaultSource: ReviewPlatformId = "JUSTDIAL",
  maxRows = 100,
): BulkCsvParseResult {
  const lines = csvText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    return { reviews: [], errors: [{ row: 1, reason: "CSV is empty" }], totalRows: 0 };
  }

  const headerCells = parseCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const hasHeader =
    headerCells.some((h) => ["author", "name", "reviewer", "customer", "rating", "stars"].includes(h));

  const colIndex = (candidates: string[], fallback: number): number => {
    if (!hasHeader) return fallback;
    const idx = headerCells.findIndex((h) => candidates.includes(h));
    return idx;
  };

  const authorIdx = colIndex(["author", "name", "reviewer", "customer", "customername"], 0);
  const ratingIdx = colIndex(["rating", "stars", "score"], 1);
  const textIdx = colIndex(["text", "review", "comment", "feedback", "message"], 2);
  const dateIdx = colIndex(["date", "reviewedat", "createdat", "time"], 3);
  const sourceIdx = colIndex(["source", "platform", "channel"], -1);
  const urlIdx = colIndex(["url", "reviewurl", "link"], -1);

  const dataLines = (hasHeader ? lines.slice(1) : lines).slice(0, maxRows);
  const reviews: ParsedBulkReview[] = [];
  const errors: { row: number; reason: string }[] = [];

  dataLines.forEach((line, i) => {
    const rowNum = hasHeader ? i + 2 : i + 1;
    const cells = parseCsvLine(line);
    const author = (authorIdx >= 0 ? cells[authorIdx] : "")?.trim() || "";
    const ratingRaw = Number((ratingIdx >= 0 ? cells[ratingIdx] : "")?.replace(/[^\d.]/g, ""));
    const text = (textIdx >= 0 ? cells[textIdx] : "")?.trim().slice(0, 2000) || "";
    const dateRaw = (dateIdx >= 0 ? cells[dateIdx] : "")?.trim() || "";
    const sourceRaw = sourceIdx >= 0 ? cells[sourceIdx] : undefined;
    const urlRaw = urlIdx >= 0 ? cells[urlIdx] : undefined;

    if (author.length < 1) {
      errors.push({ row: rowNum, reason: "Missing reviewer name" });
      return;
    }
    if (!Number.isFinite(ratingRaw) || ratingRaw < 1 || ratingRaw > 5) {
      errors.push({ row: rowNum, reason: "Rating must be between 1 and 5" });
      return;
    }
    const rating = Math.round(ratingRaw);

    let reviewedAt: Date | null = null;
    if (dateRaw) {
      const parsedDate = new Date(dateRaw);
      if (Number.isFinite(parsedDate.getTime())) {
        reviewedAt = parsedDate;
      }
    }

    const source = sourceRaw ? normalizePlatformId(sourceRaw) : defaultSource;
    const reviewUrl = sanitizePlatformUrl(urlRaw);
    const externalKey = buildExternalReviewKey({ source, author, rating, text, reviewedAt });

    reviews.push({
      source,
      author: author.slice(0, 60),
      rating,
      text,
      reviewedAt,
      reviewUrl,
      externalKey,
    });
  });

  return { reviews, errors, totalRows: dataLines.length };
}

export interface AggregatorReviewInput {
  source: string;
  rating: number;
  replyStatus: string;
}

export interface PlatformBreakdownItem {
  id: ReviewPlatformId;
  label: string;
  shortLabel: string;
  color: string;
  supportsDirectReply: boolean;
  connected: boolean;
  profileUrl: string | null;
  count: number;
  avgRating: number | null;
  unrepliedCount: number;
  responseRatePct: number;
  sharePct: number;
  healthStatus: "STRONG" | "NEEDS_ATTENTION" | "NOT_TRACKED";
}

export interface MultiPlatformRollup {
  summary: {
    totalReviews: number;
    weightedAverageRating: number | null;
    unrepliedCount: number;
    responseRatePct: number;
    activePlatformsCount: number;
    connectedPlatformsCount: number;
  };
  platforms: PlatformBreakdownItem[];
  highlights: string[];
}

export function aggregateMultiPlatformReviews(
  reviews: AggregatorReviewInput[],
  connections: Record<ReviewPlatformId, PlatformConnectionConfig>,
): MultiPlatformRollup {
  const buckets = new Map<
    ReviewPlatformId,
    { count: number; ratingSum: number; replied: number; unreplied: number }
  >();

  for (const meta of REVIEW_PLATFORMS) {
    buckets.set(meta.id, { count: 0, ratingSum: 0, replied: 0, unreplied: 0 });
  }

  for (const r of reviews) {
    const pid = normalizePlatformId(r.source);
    const bucket = buckets.get(pid)!;
    bucket.count += 1;
    bucket.ratingSum += r.rating;
    if (r.replyStatus === "REPLIED") bucket.replied += 1;
    else bucket.unreplied += 1;
  }

  const totalReviews = reviews.length;
  const totalRatingSum = reviews.reduce((s, r) => s + r.rating, 0);
  const totalReplied = reviews.filter((r) => r.replyStatus === "REPLIED").length;
  const unrepliedCount = totalReviews - totalReplied;
  const weightedAverageRating =
    totalReviews > 0 ? Math.round((totalRatingSum / totalReviews) * 10) / 10 : null;
  const responseRatePct =
    totalReviews > 0 ? Math.round((totalReplied / totalReviews) * 100) : 0;

  const platforms: PlatformBreakdownItem[] = REVIEW_PLATFORMS.map((meta) => {
    const b = buckets.get(meta.id)!;
    const conn = connections[meta.id];
    const avgRating = b.count > 0 ? Math.round((b.ratingSum / b.count) * 10) / 10 : null;
    const pResponseRate = b.count > 0 ? Math.round((b.replied / b.count) * 100) : 0;
    const sharePct = totalReviews > 0 ? Math.round((b.count / totalReviews) * 100) : 0;
    const healthStatus: PlatformBreakdownItem["healthStatus"] =
      b.count === 0
        ? "NOT_TRACKED"
        : (avgRating ?? 0) >= 4.2 && pResponseRate >= 70
          ? "STRONG"
          : "NEEDS_ATTENTION";

    return {
      id: meta.id,
      label: meta.label,
      shortLabel: meta.shortLabel,
      color: meta.color,
      supportsDirectReply: meta.supportsDirectReply,
      connected: Boolean(conn?.enabled || conn?.profileUrl || b.count > 0),
      profileUrl: conn?.profileUrl ?? null,
      count: b.count,
      avgRating,
      unrepliedCount: b.unreplied,
      responseRatePct: pResponseRate,
      sharePct,
      healthStatus,
    };
  });

  const activePlatforms = platforms.filter((p) => p.count > 0);
  const connectedPlatformsCount = platforms.filter((p) => p.connected).length;

  const highlights: string[] = [];
  if (activePlatforms.length === 0) {
    highlights.push("Import reviews from Justdial, Facebook, Zomato, or sync Google to build your unified reputation score.");
  } else {
    const topByRating = [...activePlatforms].sort((a, b) => (b.avgRating ?? 0) - (a.avgRating ?? 0))[0];
    if (topByRating && topByRating.avgRating != null) {
      highlights.push(
        `${topByRating.shortLabel} leads your reputation at ${topByRating.avgRating.toFixed(1)}★ across ${topByRating.count} reviews.`,
      );
    }
    const mostUnreplied = [...activePlatforms].sort((a, b) => b.unrepliedCount - a.unrepliedCount)[0];
    if (mostUnreplied && mostUnreplied.unrepliedCount > 0) {
      highlights.push(
        `${mostUnreplied.shortLabel} has ${mostUnreplied.unrepliedCount} unreplied ${mostUnreplied.unrepliedCount === 1 ? "review" : "reviews"} awaiting a response.`,
      );
    }
    if (activePlatforms.length === 1) {
      highlights.push("Diversify your social proof by connecting or importing reviews from Justdial, Facebook, or IndiaMART.");
    }
  }

  return {
    summary: {
      totalReviews,
      weightedAverageRating,
      unrepliedCount,
      responseRatePct,
      activePlatformsCount: activePlatforms.length,
      connectedPlatformsCount,
    },
    platforms,
    highlights,
  };
}
