export type ReviewCampaignChannel = "WHATSAPP" | "SMS" | "QR" | "LINK";
export const REVIEW_CAMPAIGN_CHANNELS: ReviewCampaignChannel[] = ["WHATSAPP", "SMS", "QR", "LINK"];

export type FunnelRoute = "GOOGLE_REDIRECT" | "PRIVATE_FEEDBACK";

export interface FunnelEvaluation {
  rating: number;
  minHappyStars: number;
  routeTaken: FunnelRoute;
  redirectUrl: string | null;
  requiresFeedback: boolean;
}

export interface CampaignMetricInput {
  sentCount: number;
  clicksCount: number;
  positiveCount: number;
  privateFeedbackCount: number;
}

export interface CampaignFunnelMetrics {
  totalResponses: number;
  clickThroughRatePct: number;
  completionRatePct: number;
  positiveSharePct: number;
  privateRecoveryPct: number;
}

/** Generate a clean URL-safe slug for public `/r/:slug` smart review funnels. */
export function buildCampaignSlug(businessName: string, campaignName: string, suffix: string): string {
  const clean = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 20);
  const bizPart = clean(businessName) || "shop";
  const campPart = clean(campaignName) || "review";
  const tail = clean(suffix) || "01";
  return `${bizPart}-${campPart}-${tail}`;
}

/** Route customer rating >= threshold to Google review link, or < threshold to private recovery feedback. */
export function evaluateFunnelRating(
  rating: number,
  minHappyStars: number,
  googleReviewUrl: string | null | undefined,
): FunnelEvaluation {
  const clampedRating = Math.max(1, Math.min(5, Math.round(rating)));
  const threshold = Math.max(3, Math.min(5, Math.round(minHappyStars || 4)));
  const isHappy = clampedRating >= threshold;
  const cleanUrl = typeof googleReviewUrl === "string" && googleReviewUrl.trim() ? googleReviewUrl.trim() : null;

  return {
    rating: clampedRating,
    minHappyStars: threshold,
    routeTaken: isHappy ? "GOOGLE_REDIRECT" : "PRIVATE_FEEDBACK",
    redirectUrl: isHappy ? cleanUrl : null,
    requiresFeedback: !isHappy,
  };
}

/** Build a warm WhatsApp/SMS review invitation pointing to the smart funnel URL. */
export function buildReviewRequestMessage(input: {
  businessName: string;
  customerName?: string | null;
  funnelUrl: string;
  customPrompt?: string | null;
}): string {
  const customer = input.customerName?.trim() ? `${input.customerName.trim()} ji` : "there";
  const prompt =
    input.customPrompt?.trim() ||
    `${input.businessName} se kharidari ke liye dhanyavaad! Aapka experience kaisa raha? 10 seconds mein rate karein:`;
  return `Namaste ${customer} 🙏\n${prompt}\n${input.funnelUrl}\n\nAapki feedback hamare liye bahut keemti hai!`;
}

/** Compute CTR, completion rate, positive redirect share, and private recovery share. */
export function computeCampaignFunnelMetrics(campaign: CampaignMetricInput): CampaignFunnelMetrics {
  const sent = Math.max(0, campaign.sentCount || 0);
  const clicks = Math.max(0, campaign.clicksCount || 0);
  const positive = Math.max(0, campaign.positiveCount || 0);
  const privateCount = Math.max(0, campaign.privateFeedbackCount || 0);
  const totalResponses = positive + privateCount;

  const pct = (num: number, den: number) => (den > 0 ? Math.round((num / den) * 1000) / 10 : 0);

  return {
    totalResponses,
    clickThroughRatePct: sent > 0 ? Math.min(100, pct(clicks, sent)) : 0,
    completionRatePct: clicks > 0 ? Math.min(100, pct(totalResponses, clicks)) : 0,
    positiveSharePct: pct(positive, totalResponses),
    privateRecoveryPct: pct(privateCount, totalResponses),
  };
}
