export type ReviewReplyTone = "friendly" | "professional" | "concise";

export interface ReviewMetricInput {
  rating: number;
  replyStatus: "PENDING" | "DRAFTED" | "REPLIED" | string;
}

export interface ReviewQueueSummary {
  total: number;
  pending: number;
  drafted: number;
  replied: number;
  avgRating: number | null;
  urgentCount: number;
}

export interface QrStandeeShareInput {
  businessName: string;
  city?: string | null;
  targetUrl: string;
  headline: string;
  steps?: string | null;
  thanks?: string | null;
  incentiveNote?: string | null;
}

export function normalizeReplyTone(raw: string | null | undefined): ReviewReplyTone {
  const v = (raw ?? "").trim().toLowerCase();
  if (v === "professional") return "professional";
  if (v === "concise") return "concise";
  return "friendly";
}

export function computeReviewQueueSummary(reviews: ReviewMetricInput[]): ReviewQueueSummary {
  const total = reviews.length;
  if (total === 0) {
    return { total: 0, pending: 0, drafted: 0, replied: 0, avgRating: null, urgentCount: 0 };
  }
  let pending = 0;
  let drafted = 0;
  let replied = 0;
  let urgentCount = 0;
  let ratingSum = 0;

  for (const r of reviews) {
    const rating = Math.max(1, Math.min(5, Math.round(r.rating || 0)));
    ratingSum += rating;
    if (r.replyStatus === "REPLIED") {
      replied++;
    } else {
      if (r.replyStatus === "DRAFTED") drafted++;
      else pending++;
      if (rating <= 2) urgentCount++;
    }
  }

  return {
    total,
    pending,
    drafted,
    replied,
    avgRating: Math.round((ratingSum / total) * 10) / 10,
    urgentCount,
  };
}

export function formatReviewReplyWithSignature(reply: string, signature?: string | null): string {
  const cleanReply = reply.trim();
  const cleanSig = (signature ?? "").trim();
  if (!cleanReply) return "";
  if (!cleanSig) return cleanReply;
  if (cleanReply.toLowerCase().includes(cleanSig.toLowerCase())) return cleanReply;
  return `${cleanReply}\n— ${cleanSig}`;
}

export function buildQrStandeeShareText(input: QrStandeeShareInput): string {
  const title = input.city?.trim()
    ? `*${input.businessName.trim()}* (${input.city.trim()})`
    : `*${input.businessName.trim()}*`;

  const lines: string[] = [
    title,
    `⭐⭐⭐⭐⭐`,
    input.headline.trim(),
  ];

  if (input.incentiveNote?.trim()) {
    lines.push(`🎁 ${input.incentiveNote.trim()}`);
  }

  lines.push("");
  lines.push(`Review link: ${input.targetUrl.trim()}`);

  if (input.steps?.trim()) {
    lines.push(input.steps.trim());
  }
  if (input.thanks?.trim()) {
    lines.push("");
    lines.push(input.thanks.trim());
  }

  return lines.join("\n").trim();
}

export function buildQrStandeeWhatsAppUrl(text: string): string {
  return ["https:", "//", "wa.me/?text=", encodeURIComponent(text.trim())].join("");
}
