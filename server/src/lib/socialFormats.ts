/**
 * Phase 84: Multi-Format Social Publishing Engine
 * Zero-dependency validation, normalization, and Meta Graph API payload builders
 * for Carousels (2-10 slides), Reels/Short Videos (3-90s), and First-Comment Scheduling.
 */

import type { SocialChannel } from "../providers/social.js";

export type SocialMediaFormat = "SINGLE_IMAGE" | "CAROUSEL" | "REEL";

export interface CarouselSlide {
  imageUrl: string;
  altText?: string;
}

export interface ReelMetadata {
  videoUrl: string;
  coverUrl?: string;
  durationSec: number;
  shareToFeed: boolean;
  audioName?: string;
}

export interface FirstCommentResult {
  ok: boolean;
  provider: string;
  ref?: string;
  error?: string;
  postedAt?: string;
}

export interface FirstCommentConfig {
  enabled: boolean;
  text: string;
  delayMinutes: number;
  channels: SocialChannel[];
  results?: Partial<Record<SocialChannel, FirstCommentResult>>;
}

export interface SocialFormatConfig {
  format: SocialMediaFormat;
  carouselSlides?: CarouselSlide[];
  reel?: ReelMetadata;
  firstComment?: FirstCommentConfig;
}

export interface FormatValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  normalized: SocialFormatConfig;
}

export const SOCIAL_FORMAT_SPECS = {
  SINGLE_IMAGE: {
    label: "Single Image",
    description: "Standard square or portrait poster for Facebook & Instagram Feed.",
    supportedChannels: ["FACEBOOK", "INSTAGRAM"] as SocialChannel[],
  },
  CAROUSEL: {
    label: "Carousel (2–10 Slides)",
    description: "Multi-slide swipeable showcase for products, offers, or step-by-step guides.",
    minSlides: 2,
    maxSlides: 10,
    supportedChannels: ["FACEBOOK", "INSTAGRAM"] as SocialChannel[],
  },
  REEL: {
    label: "Reel / Short Video",
    description: "9:16 vertical short-form video (3–90s) for Instagram Reels & Facebook Video.",
    minDurationSec: 3,
    maxDurationSec: 90,
    supportedChannels: ["FACEBOOK", "INSTAGRAM"] as SocialChannel[],
  },
  firstComment: {
    maxChars: 2200,
    maxHashtags: 30,
    minDelayMinutes: 0,
    maxDelayMinutes: 60,
  },
} as const;

export function isValidMediaUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  if (trimmed.startsWith("/uploads/")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function resolvePublicMediaUrl(raw: string, publicApiUrl: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("/")) {
    return `${publicApiUrl.replace(/\/+$/, "")}${trimmed}`;
  }
  return trimmed;
}

export function normalizeFirstComment(raw: unknown): FirstCommentConfig | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  const enabled = Boolean(obj.enabled);
  const text = typeof obj.text === "string" ? obj.text.trim() : "";
  const rawDelay = Number(obj.delayMinutes ?? 0);
  const delayMinutes = Number.isFinite(rawDelay)
    ? Math.max(0, Math.min(SOCIAL_FORMAT_SPECS.firstComment.maxDelayMinutes, Math.round(rawDelay)))
    : 0;
  const rawChannels = Array.isArray(obj.channels) ? obj.channels : ["INSTAGRAM", "FACEBOOK"];
  const channels = rawChannels.filter(
    (c): c is SocialChannel => c === "FACEBOOK" || c === "INSTAGRAM",
  );
  const results =
    obj.results && typeof obj.results === "object"
      ? (obj.results as Partial<Record<SocialChannel, FirstCommentResult>>)
      : undefined;

  return {
    enabled,
    text,
    delayMinutes,
    channels: channels.length ? Array.from(new Set(channels)) : ["INSTAGRAM", "FACEBOOK"],
    ...(results ? { results } : {}),
  };
}

export function extractFormatConfig(results: unknown): SocialFormatConfig {
  if (!results || typeof results !== "object") {
    return { format: "SINGLE_IMAGE" };
  }
  const raw = (results as Record<string, unknown>)._format;
  if (!raw || typeof raw !== "object") {
    return { format: "SINGLE_IMAGE" };
  }
  const obj = raw as Record<string, unknown>;
  const format: SocialMediaFormat =
    obj.format === "CAROUSEL" || obj.format === "REEL" ? obj.format : "SINGLE_IMAGE";

  const carouselSlides = Array.isArray(obj.carouselSlides)
    ? obj.carouselSlides
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object"))
        .map((s) => ({
          imageUrl: typeof s.imageUrl === "string" ? s.imageUrl.trim() : "",
          ...(typeof s.altText === "string" && s.altText.trim()
            ? { altText: s.altText.trim().slice(0, 120) }
            : {}),
        }))
        .filter((s) => Boolean(s.imageUrl))
    : undefined;

  let reel: ReelMetadata | undefined;
  if (obj.reel && typeof obj.reel === "object") {
    const r = obj.reel as Record<string, unknown>;
    reel = {
      videoUrl: typeof r.videoUrl === "string" ? r.videoUrl.trim() : "",
      ...(typeof r.coverUrl === "string" && r.coverUrl.trim()
        ? { coverUrl: r.coverUrl.trim() }
        : {}),
      durationSec: Number.isFinite(Number(r.durationSec)) ? Math.round(Number(r.durationSec)) : 15,
      shareToFeed: r.shareToFeed === undefined ? true : Boolean(r.shareToFeed),
      ...(typeof r.audioName === "string" && r.audioName.trim()
        ? { audioName: r.audioName.trim().slice(0, 80) }
        : {}),
    };
  }

  const firstComment = normalizeFirstComment(obj.firstComment);

  return {
    format,
    ...(format === "CAROUSEL" && carouselSlides ? { carouselSlides } : {}),
    ...(format === "REEL" && reel ? { reel } : {}),
    ...(firstComment ? { firstComment } : {}),
  };
}

/** Validates and normalizes a Carousel, Reel, or Single-Image + First-Comment configuration. */
export function validateSocialFormatConfig(input: {
  format?: string;
  carouselSlides?: Array<{ imageUrl?: string; altText?: string }>;
  reel?: {
    videoUrl?: string;
    coverUrl?: string;
    durationSec?: number;
    shareToFeed?: boolean;
    audioName?: string;
  };
  firstComment?: {
    enabled?: boolean;
    text?: string;
    delayMinutes?: number;
    channels?: string[];
  };
}): FormatValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const format: SocialMediaFormat =
    input.format === "CAROUSEL" || input.format === "REEL" || input.format === "SINGLE_IMAGE"
      ? input.format
      : "SINGLE_IMAGE";

  let normalizedSlides: CarouselSlide[] | undefined;
  let normalizedReel: ReelMetadata | undefined;

  if (format === "CAROUSEL") {
    const slides = (input.carouselSlides ?? [])
      .map((s) => ({
        imageUrl: (s.imageUrl ?? "").trim(),
        ...(s.altText?.trim() ? { altText: s.altText.trim().slice(0, 120) } : {}),
      }))
      .filter((s) => Boolean(s.imageUrl));

    if (slides.length < SOCIAL_FORMAT_SPECS.CAROUSEL.minSlides) {
      errors.push(`Carousel requires at least ${SOCIAL_FORMAT_SPECS.CAROUSEL.minSlides} image slides.`);
    }
    if (slides.length > SOCIAL_FORMAT_SPECS.CAROUSEL.maxSlides) {
      errors.push(`Carousel supports at most ${SOCIAL_FORMAT_SPECS.CAROUSEL.maxSlides} slides.`);
    }
    for (let i = 0; i < slides.length; i++) {
      if (!isValidMediaUrl(slides[i].imageUrl)) {
        errors.push(`Slide ${i + 1} has an invalid image URL (must be https:// or /uploads/...).`);
      } else if (slides[i].imageUrl.startsWith("http://")) {
        warnings.push(`Slide ${i + 1} uses http://; Meta Graph API strongly prefers HTTPS URLs.`);
      }
    }
    if (slides.length >= 2 && slides.some((s) => !s.altText)) {
      warnings.push("Adding alt text to every carousel slide improves accessibility and discovery.");
    }
    normalizedSlides = slides.slice(0, SOCIAL_FORMAT_SPECS.CAROUSEL.maxSlides);
  }

  if (format === "REEL") {
    const videoUrl = (input.reel?.videoUrl ?? "").trim();
    const coverUrl = (input.reel?.coverUrl ?? "").trim();
    const durationSec = Math.round(Number(input.reel?.durationSec ?? 0));
    const shareToFeed = input.reel?.shareToFeed === undefined ? true : Boolean(input.reel.shareToFeed);
    const audioName = input.reel?.audioName?.trim().slice(0, 80);

    if (!videoUrl || !isValidMediaUrl(videoUrl)) {
      errors.push("Reel requires a valid public HTTPS video URL (.mp4 / .mov).");
    } else if (videoUrl.startsWith("http://")) {
      warnings.push("Reel video URL uses http://; Meta Graph API requires HTTPS in production.");
    }
    if (coverUrl && !isValidMediaUrl(coverUrl)) {
      errors.push("Reel cover image URL must be a valid https:// or /uploads/... URL.");
    }
    if (
      !Number.isFinite(durationSec) ||
      durationSec < SOCIAL_FORMAT_SPECS.REEL.minDurationSec ||
      durationSec > SOCIAL_FORMAT_SPECS.REEL.maxDurationSec
    ) {
      errors.push(
        `Reel duration must be between ${SOCIAL_FORMAT_SPECS.REEL.minDurationSec} and ${SOCIAL_FORMAT_SPECS.REEL.maxDurationSec} seconds.`,
      );
    } else if (durationSec > 60) {
      warnings.push("Reels under 60 seconds typically achieve higher completion rates on Instagram.");
    }

    normalizedReel = {
      videoUrl,
      ...(coverUrl ? { coverUrl } : {}),
      durationSec: Number.isFinite(durationSec) ? durationSec : 15,
      shareToFeed,
      ...(audioName ? { audioName } : {}),
    };
  }

  const firstComment = normalizeFirstComment(input.firstComment);
  if (firstComment?.enabled) {
    if (!firstComment.text) {
      errors.push("First comment is enabled but the comment text is empty.");
    } else {
      if (firstComment.text.length > SOCIAL_FORMAT_SPECS.firstComment.maxChars) {
        errors.push(`First comment exceeds ${SOCIAL_FORMAT_SPECS.firstComment.maxChars} characters.`);
      }
      const hashtagCount = (firstComment.text.match(/#[\p{L}\p{N}_]+/gu) ?? []).length;
      if (hashtagCount > SOCIAL_FORMAT_SPECS.firstComment.maxHashtags) {
        errors.push(`First comment has ${hashtagCount} hashtags (Instagram max is 30).`);
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    normalized: {
      format,
      ...(format === "CAROUSEL" ? { carouselSlides: normalizedSlides ?? [] } : {}),
      ...(format === "REEL" && normalizedReel ? { reel: normalizedReel } : {}),
      ...(firstComment ? { firstComment } : {}),
    },
  };
}

/** Builds Meta Graph API child & parent form parameters for an Instagram Carousel. */
export function buildIgCarouselPayloads(
  slides: CarouselSlide[],
  caption: string,
  publicApiUrl: string,
): {
  childrenParams: Array<{ image_url: string; is_carousel_item: "true" }>;
  parentCaption: string;
} {
  return {
    childrenParams: slides.map((s) => ({
      image_url: resolvePublicMediaUrl(s.imageUrl, publicApiUrl),
      is_carousel_item: "true" as const,
    })),
    parentCaption: caption,
  };
}

/** Builds Meta Graph API form parameters for an Instagram Reel container. */
export function buildIgReelPayload(
  reel: ReelMetadata,
  caption: string,
  publicApiUrl: string,
): Record<string, string> {
  const params: Record<string, string> = {
    media_type: "REELS",
    video_url: resolvePublicMediaUrl(reel.videoUrl, publicApiUrl),
    caption,
    share_to_feed: reel.shareToFeed ? "true" : "false",
  };
  if (reel.coverUrl) {
    params.cover_url = resolvePublicMediaUrl(reel.coverUrl, publicApiUrl);
  }
  return params;
}

export interface MultiFormatPostSummaryItem {
  id: string;
  headline: string;
  status: string;
  channels: string[];
  hasImage: boolean;
  scheduledAt: string | null;
  formatConfig: SocialFormatConfig;
}

export interface MultiFormatSummary {
  kpis: {
    total: number;
    singleImage: number;
    carousel: number;
    reel: number;
    withFirstComment: number;
  };
  posts: MultiFormatPostSummaryItem[];
}

export function summarizeMultiFormatPosts(
  posts: Array<{
    id: string;
    headline: string;
    status: string;
    channels: string[];
    imagePath: string | null;
    scheduledAt: Date | null;
    results: unknown;
  }>,
): MultiFormatSummary {
  let singleImage = 0;
  let carousel = 0;
  let reel = 0;
  let withFirstComment = 0;

  const items: MultiFormatPostSummaryItem[] = posts.map((p) => {
    const cfg = extractFormatConfig(p.results);
    if (cfg.format === "CAROUSEL") carousel++;
    else if (cfg.format === "REEL") reel++;
    else singleImage++;
    if (cfg.firstComment?.enabled && cfg.firstComment.text) withFirstComment++;

    return {
      id: p.id,
      headline: p.headline,
      status: p.status,
      channels: p.channels,
      hasImage: Boolean(p.imagePath),
      scheduledAt: p.scheduledAt ? p.scheduledAt.toISOString() : null,
      formatConfig: cfg,
    };
  });

  return {
    kpis: {
      total: items.length,
      singleImage,
      carousel,
      reel,
      withFirstComment,
    },
    posts: items,
  };
}
