import type { ChannelResult, SocialChannel } from "../providers/social.js";
import type { MetaErrorCode } from "./metaLifecycle.js";

/**
 * Stage 09 (Phase 82) — Multi-Channel Social Publishing Queue, Pre-Flight Validation & Retry Engine.
 *
 * Provides:
 *  - Pre-flight channel validation for Facebook & Instagram (caption length, hashtag budget, media presence, credentials)
 *  - Partial-success idempotency (never double-posts a channel that already succeeded on an earlier attempt)
 *  - Exponential-backoff retry scheduler (15m → 60m → 240m, up to 3 retries; skips retries on permanent errors)
 *  - Queue summary KPIs and OWASP formula-safe RFC-4180 CSV export
 */

export const SOCIAL_RETRY_DELAYS_MIN = [15, 60, 240] as const;
export const DEFAULT_SOCIAL_MAX_RETRIES = 3;

export const PERMANENT_META_ERROR_CODES = new Set<MetaErrorCode>([
  "TOKEN_EXPIRED",
  "PERMISSION_DENIED",
  "INVALID_MEDIA",
]);

export interface SocialPublishRetryMeta {
  retryCount: number;
  maxRetries: number;
  nextRetryAt: string | null;
  lastAttemptAt: string | null;
  lastErrorCode: MetaErrorCode | null;
  reconnectRequired: boolean;
  retrying: boolean;
}

export interface StoredSocialResults {
  FACEBOOK?: ChannelResult & { skipped?: boolean };
  INSTAGRAM?: ChannelResult & { skipped?: boolean };
  _meta?: SocialPublishRetryMeta;
  reason?: string;
}

export interface PreflightCheckInput {
  channels: SocialChannel[];
  caption: string;
  hashtags: string[];
  hasImage: boolean;
  provider: string;
  hasMetaToken: boolean;
  hasPageId: boolean;
  hasIgUserId: boolean;
}

export interface PreflightChannelCheck {
  channel: SocialChannel;
  ok: boolean;
  errors: string[];
  warnings: string[];
}

export interface PreflightResult {
  ok: boolean;
  score: number;
  errors: string[];
  warnings: string[];
  combinedLength: number;
  hashtagCount: number;
  channelChecks: PreflightChannelCheck[];
}

export function buildCombinedCaption(caption: string, hashtags: string[]): string {
  const cleanCaption = caption.trim();
  const cleanTags = hashtags.map((t) => t.trim()).filter(Boolean).join(" ");
  return [cleanCaption, cleanTags].filter(Boolean).join("\n\n");
}

export function validateSocialPostPreflight(input: PreflightCheckInput): PreflightResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const channelChecks: PreflightChannelCheck[] = [];

  const uniqueChannels = Array.from(new Set(input.channels));
  const combined = buildCombinedCaption(input.caption, input.hashtags);
  const combinedLength = combined.length;
  const hashtagCount = input.hashtags.map((h) => h.trim()).filter(Boolean).length;
  const isLive = input.provider === "meta";

  if (uniqueChannels.length === 0) {
    errors.push("Select at least one target channel (Facebook or Instagram).");
  }
  if (!combined) {
    errors.push("Post caption cannot be empty.");
  }

  for (const ch of uniqueChannels) {
    const chErrors: string[] = [];
    const chWarnings: string[] = [];

    if (ch === "INSTAGRAM") {
      if (!input.hasImage) {
        chErrors.push("Instagram requires a poster or photo image before publishing.");
      }
      if (combinedLength > 2200) {
        chErrors.push(`Instagram caption is ${combinedLength} chars (max 2,200).`);
      } else if (combinedLength > 1800) {
        chWarnings.push(`Instagram caption is ${combinedLength} chars — consider trimming under 1,800 for readability.`);
      }
      if (hashtagCount > 30) {
        chErrors.push(`Instagram allows at most 30 hashtags (found ${hashtagCount}).`);
      } else if (hashtagCount > 15) {
        chWarnings.push(`${hashtagCount} hashtags used; 8–12 hyperlocal + niche tags perform best on Instagram.`);
      }
      if (isLive && (!input.hasMetaToken || !input.hasIgUserId)) {
        chErrors.push("Connect Meta and link an Instagram Business Account ID in Marketing Settings.");
      }
    } else if (ch === "FACEBOOK") {
      if (combinedLength > 63_206) {
        chErrors.push("Facebook post exceeds maximum 63,206 character limit.");
      } else if (combinedLength > 2000) {
        chWarnings.push("Long Facebook posts get truncated behind 'See more' — keep the hook in the first 120 chars.");
      }
      if (hashtagCount > 8) {
        chWarnings.push(`Facebook performs best with 2–5 hashtags (found ${hashtagCount}).`);
      }
      if (isLive && (!input.hasMetaToken || !input.hasPageId)) {
        chErrors.push("Connect Meta and link a Facebook Page ID in Marketing Settings.");
      }
    }

    errors.push(...chErrors);
    warnings.push(...chWarnings);
    channelChecks.push({ channel: ch, ok: chErrors.length === 0, errors: chErrors, warnings: chWarnings });
  }

  let score = 100;
  score -= errors.length * 30;
  score -= warnings.length * 8;
  score = Math.max(0, Math.min(100, score));

  return {
    ok: errors.length === 0,
    score,
    errors,
    warnings,
    combinedLength,
    hashtagCount,
    channelChecks,
  };
}

export function extractRetryMeta(rawResults: unknown): SocialPublishRetryMeta {
  const obj = rawResults && typeof rawResults === "object" ? (rawResults as StoredSocialResults) : {};
  const meta = obj._meta;
  return {
    retryCount: typeof meta?.retryCount === "number" && meta.retryCount >= 0 ? meta.retryCount : 0,
    maxRetries:
      typeof meta?.maxRetries === "number" && meta.maxRetries >= 1 ? meta.maxRetries : DEFAULT_SOCIAL_MAX_RETRIES,
    nextRetryAt: typeof meta?.nextRetryAt === "string" ? meta.nextRetryAt : null,
    lastAttemptAt: typeof meta?.lastAttemptAt === "string" ? meta.lastAttemptAt : null,
    lastErrorCode: meta?.lastErrorCode ?? null,
    reconnectRequired: Boolean(meta?.reconnectRequired),
    retrying: Boolean(meta?.retrying),
  };
}

/**
 * Partial-success idempotency: returns only channels that have NOT already published cleanly.
 */
export function selectChannelsToAttempt(
  requested: SocialChannel[],
  priorResults: unknown,
): { toAttempt: SocialChannel[]; alreadySucceeded: SocialChannel[] } {
  const prev = priorResults && typeof priorResults === "object" ? (priorResults as StoredSocialResults) : {};
  const toAttempt: SocialChannel[] = [];
  const alreadySucceeded: SocialChannel[] = [];

  for (const ch of Array.from(new Set(requested))) {
    const existing = prev[ch];
    if (existing?.ok && !existing.skipped) {
      alreadySucceeded.push(ch);
    } else {
      toAttempt.push(ch);
    }
  }
  return { toAttempt, alreadySucceeded };
}

export interface RetryDecision {
  finalStatus: "PUBLISHED" | "SCHEDULED" | "FAILED";
  retryScheduled: boolean;
  nextRetryAt: Date | null;
  nextRetryCount: number;
  reconnectRequired: boolean;
  lastErrorCode: MetaErrorCode | null;
}

export function computeSocialRetryDecision(input: {
  results: Record<string, ChannelResult & { skipped?: boolean }>;
  currentRetryCount: number;
  maxRetries?: number;
  now?: Date;
}): RetryDecision {
  const now = input.now ?? new Date();
  const maxRetries = input.maxRetries ?? DEFAULT_SOCIAL_MAX_RETRIES;
  const entries = Object.values(input.results);
  const attempted = entries.filter((r) => !r.skipped);
  const failed = attempted.filter((r) => !r.ok);

  if (attempted.length > 0 && failed.length === 0) {
    return {
      finalStatus: "PUBLISHED",
      retryScheduled: false,
      nextRetryAt: null,
      nextRetryCount: input.currentRetryCount,
      reconnectRequired: false,
      lastErrorCode: null,
    };
  }

  const reconnectRequired = failed.some((f) => f.reconnectRequired);
  const lastErrorCode = (failed.find((f) => f.errorCode)?.errorCode ?? null) as MetaErrorCode | null;
  const hasPermanentError = failed.some(
    (f) => f.reconnectRequired || (f.errorCode ? PERMANENT_META_ERROR_CODES.has(f.errorCode) : false),
  );

  if (attempted.length === 0 || hasPermanentError || input.currentRetryCount >= maxRetries) {
    return {
      finalStatus: "FAILED",
      retryScheduled: false,
      nextRetryAt: null,
      nextRetryCount: input.currentRetryCount,
      reconnectRequired,
      lastErrorCode,
    };
  }

  const delayIdx = Math.min(input.currentRetryCount, SOCIAL_RETRY_DELAYS_MIN.length - 1);
  const delayMin = SOCIAL_RETRY_DELAYS_MIN[delayIdx];
  const nextRetryAt = new Date(now.getTime() + delayMin * 60_000);

  return {
    finalStatus: "SCHEDULED",
    retryScheduled: true,
    nextRetryAt,
    nextRetryCount: input.currentRetryCount + 1,
    reconnectRequired: false,
    lastErrorCode,
  };
}

export interface QueuePostInput {
  id: string;
  headline: string;
  caption: string;
  hashtags: string[];
  imagePath: string | null;
  channels: string[];
  status: "DRAFT" | "SCHEDULED" | "PUBLISHED" | "FAILED";
  approval: string;
  scheduledAt: Date | null;
  publishedAt: Date | null;
  results: unknown;
  createdAt: Date;
}

export interface EnrichedQueueItem {
  id: string;
  headline: string;
  captionPreview: string;
  channels: SocialChannel[];
  status: "DRAFT" | "SCHEDULED" | "PUBLISHED" | "FAILED";
  queueState: "DRAFT" | "SCHEDULED" | "RETRYING" | "PUBLISHED" | "FAILED";
  approval: string;
  hasImage: boolean;
  scheduledAt: string | null;
  publishedAt: string | null;
  retry: SocialPublishRetryMeta;
  channelResults: Record<string, { ok: boolean; provider: string; ref?: string; error?: string; skipped?: boolean }>;
  preflight: PreflightResult;
}

export interface SocialPublishQueueSummary {
  counts: {
    total: number;
    draft: number;
    scheduled: number;
    retrying: number;
    published: number;
    failed: number;
  };
  successRatePct: number;
  items: EnrichedQueueItem[];
}

export function summarizeSocialPublishQueue(
  posts: QueuePostInput[],
  conn: { provider: string; hasMetaToken: boolean; hasPageId: boolean; hasIgUserId: boolean },
): SocialPublishQueueSummary {
  const counts = { total: posts.length, draft: 0, scheduled: 0, retrying: 0, published: 0, failed: 0 };

  const items: EnrichedQueueItem[] = posts.map((p) => {
    const channels = p.channels.filter((c): c is SocialChannel => c === "FACEBOOK" || c === "INSTAGRAM");
    const retry = extractRetryMeta(p.results);
    const rawObj = p.results && typeof p.results === "object" ? (p.results as StoredSocialResults) : {};
    const channelResults: EnrichedQueueItem["channelResults"] = {};
    if (rawObj.FACEBOOK) channelResults.FACEBOOK = rawObj.FACEBOOK;
    if (rawObj.INSTAGRAM) channelResults.INSTAGRAM = rawObj.INSTAGRAM;

    let queueState: EnrichedQueueItem["queueState"] = p.status;
    if (p.status === "SCHEDULED" && retry.retrying) {
      queueState = "RETRYING";
      counts.retrying++;
    } else if (p.status === "SCHEDULED") {
      counts.scheduled++;
    } else if (p.status === "PUBLISHED") {
      counts.published++;
    } else if (p.status === "FAILED") {
      counts.failed++;
    } else {
      counts.draft++;
    }

    const preflight = validateSocialPostPreflight({
      channels: channels.length ? channels : ["FACEBOOK"],
      caption: p.caption,
      hashtags: p.hashtags,
      hasImage: Boolean(p.imagePath),
      ...conn,
    });

    return {
      id: p.id,
      headline: p.headline,
      captionPreview: p.caption.slice(0, 140),
      channels,
      status: p.status,
      queueState,
      approval: p.approval,
      hasImage: Boolean(p.imagePath),
      scheduledAt: p.scheduledAt ? p.scheduledAt.toISOString() : null,
      publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
      retry,
      channelResults,
      preflight,
    };
  });

  const terminal = counts.published + counts.failed;
  const successRatePct = terminal > 0 ? Math.round((counts.published / terminal) * 100) : 100;

  return { counts, successRatePct, items };
}

function csvCell(value: string | number): string {
  const s = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function formatPublishQueueCsv(summary: SocialPublishQueueSummary): string {
  const header = [
    "Post ID",
    "Headline",
    "Queue State",
    "Channels",
    "Preflight Score",
    "Retry Count",
    "Scheduled At",
    "Published At",
    "Last Error Code",
  ]
    .map(csvCell)
    .join(",");

  const rows = summary.items.map((item) =>
    [
      item.id,
      item.headline,
      item.queueState,
      item.channels.join(" | "),
      item.preflight.score,
      `${item.retry.retryCount}/${item.retry.maxRetries}`,
      item.scheduledAt ?? "",
      item.publishedAt ?? "",
      item.retry.lastErrorCode ?? "",
    ]
      .map(csvCell)
      .join(","),
  );

  return [header, ...rows].join("\n");
}
