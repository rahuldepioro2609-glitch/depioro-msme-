import { HttpError } from "./http.js";

export const GBP_TOPIC_TYPES = ["STANDARD", "OFFER", "EVENT"] as const;
export type GbpTopicType = (typeof GBP_TOPIC_TYPES)[number];

export const GBP_CTA_TYPES = ["BOOK", "ORDER", "SHOP", "LEARN_MORE", "SIGN_UP", "CALL"] as const;
export type GbpCtaType = (typeof GBP_CTA_TYPES)[number];

export interface GbpPostPayloadInput {
  summary: string;
  topicType?: string | null;
  ctaType?: string | null;
  ctaUrl?: string | null;
  offerTitle?: string | null;
  couponCode?: string | null;
  eventTitle?: string | null;
  eventStartDate?: Date | string | null;
  eventEndDate?: Date | string | null;
}

export interface ValidatedGbpPostFields {
  topicType: GbpTopicType;
  ctaType: GbpCtaType | null;
  ctaUrl: string | null;
  offerTitle: string | null;
  couponCode: string | null;
  eventTitle: string | null;
  eventStartDate: Date | null;
  eventEndDate: Date | null;
}

function parseOptionalDate(val: Date | string | null | undefined, field: string): Date | null {
  if (val == null || val === "") return null;
  const d = val instanceof Date ? val : new Date(val);
  if (Number.isNaN(d.getTime())) {
    throw new HttpError(400, `Invalid ${field} date.`);
  }
  return d;
}

function normalizeOptionalHttpsUrl(val: string | null | undefined, field: string): string | null {
  if (!val || !val.trim()) return null;
  const raw = val.trim();
  const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw) ? raw : `https://${raw}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new HttpError(400, `Invalid ${field} URL.`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new HttpError(400, `${field} must be an http(s) URL.`);
  }
  return parsed.toString();
}

export function validateGbpPostFields(input: Omit<GbpPostPayloadInput, "summary">): ValidatedGbpPostFields {
  const rawTopic = (input.topicType ?? "STANDARD").toUpperCase();
  if (!GBP_TOPIC_TYPES.includes(rawTopic as GbpTopicType)) {
    throw new HttpError(400, `Unsupported post type "${rawTopic}".`);
  }
  const topicType = rawTopic as GbpTopicType;

  let ctaType: GbpCtaType | null = null;
  if (input.ctaType && input.ctaType.trim()) {
    const upper = input.ctaType.trim().toUpperCase();
    if (!GBP_CTA_TYPES.includes(upper as GbpCtaType)) {
      throw new HttpError(400, `Unsupported call-to-action "${upper}".`);
    }
    ctaType = upper as GbpCtaType;
  }

  const ctaUrl = ctaType === "CALL" ? null : normalizeOptionalHttpsUrl(input.ctaUrl, "Call-to-action");
  if (ctaType && ctaType !== "CALL" && !ctaUrl) {
    throw new HttpError(400, `A destination URL is required for ${ctaType.replace("_", " ")} buttons.`);
  }

  const offerTitle = topicType === "OFFER" && input.offerTitle?.trim() ? input.offerTitle.trim().slice(0, 120) : null;
  const couponCode =
    topicType === "OFFER" && input.couponCode?.trim()
      ? input.couponCode.trim().toUpperCase().slice(0, 40)
      : null;
  const eventTitle = topicType === "EVENT" && input.eventTitle?.trim() ? input.eventTitle.trim().slice(0, 120) : null;

  if (topicType === "OFFER" && !offerTitle) {
    throw new HttpError(400, "Offer posts require an offer title.");
  }
  if (topicType === "EVENT" && !eventTitle) {
    throw new HttpError(400, "Event posts require an event title.");
  }

  const eventStartDate = parseOptionalDate(input.eventStartDate, "start");
  const eventEndDate = parseOptionalDate(input.eventEndDate, "end");
  if (eventStartDate && eventEndDate && eventEndDate.getTime() < eventStartDate.getTime()) {
    throw new HttpError(400, "End date must be on or after the start date.");
  }

  return {
    topicType,
    ctaType,
    ctaUrl,
    offerTitle,
    couponCode,
    eventTitle,
    eventStartDate,
    eventEndDate,
  };
}

function toGbpDate(d: Date) {
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  };
}

/**
 * Builds a Google Business Profile v4 `localPosts` request body supporting
 * STANDARD updates, OFFERs (title, coupon, dates), EVENTs (title, schedule), and CTAs.
 */
export function buildGbpLocalPostPayload(
  post: GbpPostPayloadInput,
  fallbackStoreUrl?: string,
): Record<string, unknown> {
  const topicType = GBP_TOPIC_TYPES.includes((post.topicType ?? "STANDARD").toUpperCase() as GbpTopicType)
    ? ((post.topicType ?? "STANDARD").toUpperCase() as GbpTopicType)
    : "STANDARD";

  const payload: Record<string, unknown> = {
    languageCode: "en",
    summary: post.summary.slice(0, 1500),
    topicType,
  };

  const ctaType = post.ctaType?.toUpperCase() as GbpCtaType | undefined;
  if (ctaType === "CALL") {
    payload.callToAction = { actionType: "CALL" };
  } else if (ctaType && GBP_CTA_TYPES.includes(ctaType) && post.ctaUrl && /^https?:\/\//.test(post.ctaUrl)) {
    payload.callToAction = { actionType: ctaType, url: post.ctaUrl };
  } else if (!ctaType && fallbackStoreUrl && /^https:\/\//.test(fallbackStoreUrl)) {
    payload.callToAction = { actionType: "ORDER", url: fallbackStoreUrl };
  }

  const start = post.eventStartDate ? new Date(post.eventStartDate) : null;
  const end = post.eventEndDate ? new Date(post.eventEndDate) : start;

  if (topicType === "EVENT" || topicType === "OFFER") {
    const title = topicType === "OFFER" ? post.offerTitle : post.eventTitle;
    if (title || start) {
      const eventObj: Record<string, unknown> = {};
      if (title) eventObj.title = title.slice(0, 58);
      if (start && !Number.isNaN(start.getTime())) {
        const endDate = end && !Number.isNaN(end.getTime()) ? end : start;
        eventObj.schedule = {
          startDate: toGbpDate(start),
          endDate: toGbpDate(endDate),
        };
      }
      payload.event = eventObj;
    }
  }

  if (topicType === "OFFER") {
    const offerObj: Record<string, unknown> = {};
    if (post.couponCode?.trim()) offerObj.couponCode = post.couponCode.trim().toUpperCase();
    if (post.ctaUrl && /^https?:\/\//.test(post.ctaUrl)) offerObj.redeemOnlineUrl = post.ctaUrl;
    if (Object.keys(offerObj).length > 0) {
      payload.offer = offerObj;
    }
  }

  return payload;
}

const RETRY_DELAYS_MINUTES = [15, 60, 240];

export interface RetryDecision {
  shouldRetry: boolean;
  nextStatus: "SCHEDULED" | "FAILED";
  nextRetryCount: number;
  nextRetryAt: Date | null;
}

export function computeRetrySchedule(
  currentRetryCount: number,
  maxRetries = 3,
  now: Date = new Date(),
): RetryDecision {
  const nextRetryCount = currentRetryCount + 1;
  if (nextRetryCount >= maxRetries) {
    return {
      shouldRetry: false,
      nextStatus: "FAILED",
      nextRetryCount,
      nextRetryAt: null,
    };
  }
  const delayMin = RETRY_DELAYS_MINUTES[Math.min(currentRetryCount, RETRY_DELAYS_MINUTES.length - 1)];
  return {
    shouldRetry: true,
    nextStatus: "SCHEDULED",
    nextRetryCount,
    nextRetryAt: new Date(now.getTime() + delayMin * 60_000),
  };
}
