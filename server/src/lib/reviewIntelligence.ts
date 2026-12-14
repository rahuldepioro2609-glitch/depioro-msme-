import { escapeCsvCell } from "./workspaceAudit.js";

/**
 * Phase 61: Review Sentiment Analysis, Topic Tagging & Reputation Health Engine
 *
 * Deterministic English + Hinglish sentiment & aspect extractor for Indian MSME
 * customer reviews, plus a weighted 0-100 Reputation Health Score and CSV exporter.
 */

export type ReviewSentiment = "POSITIVE" | "NEUTRAL" | "NEGATIVE";
export type ReviewUrgency = "HIGH" | "MEDIUM" | "LOW";

export const REVIEW_TOPICS = [
  "Quality & Product",
  "Staff & Service",
  "Pricing & Value",
  "Speed & Delivery",
  "Cleanliness & Ambience",
  "Location & Parking",
  "Support & Resolution",
] as const;

export type ReviewTopic = (typeof REVIEW_TOPICS)[number];

export interface ReviewIntelligenceInput {
  id: string;
  author: string;
  rating: number;
  text: string;
  replyStatus: string;
  reply?: string | null;
  source: string;
  reviewedAt?: Date | string | null;
  createdAt: Date | string;
}

export interface AnalyzedReviewItem {
  id: string;
  author: string;
  rating: number;
  text: string;
  replyStatus: string;
  sentiment: ReviewSentiment;
  sentimentScore: number; // -100..+100
  urgency: ReviewUrgency;
  topics: ReviewTopic[];
  reviewedAt: string | null;
}

export interface TopicSentimentStat {
  topic: ReviewTopic;
  mentions: number;
  positive: number;
  neutral: number;
  negative: number;
  positivePct: number;
}

export interface ReputationHealthReport {
  healthScore: number;
  grade: "A+" | "A" | "B" | "C" | "D";
  label: string;
  totalReviews: number;
  avgRating: number | null;
  replyRatePct: number;
  repliedCount: number;
  pendingCount: number;
  urgentUnrepliedCount: number;
  recent30dCount: number;
  sentiment: {
    positive: number;
    neutral: number;
    negative: number;
    positivePct: number;
    avgSentimentScore: number;
  };
  starDistribution: Array<{ stars: 5 | 4 | 3 | 2 | 1; count: number; pct: number }>;
  topics: TopicSentimentStat[];
  topPraiseTopics: TopicSentimentStat[];
  topComplaintTopics: TopicSentimentStat[];
  urgentReviews: AnalyzedReviewItem[];
  analyzedReviews: AnalyzedReviewItem[];
}

const POSITIVE_WORDS = [
  "amazing",
  "awesome",
  "best",
  "clean",
  "delicious",
  "excellent",
  "fast",
  "fresh",
  "friendly",
  "good",
  "great",
  "helpful",
  "honest",
  "love",
  "loved",
  "nice",
  "polite",
  "quick",
  "recommend",
  "recommended",
  "super",
  "tasty",
  "value",
  "wonderful",
  // Hinglish
  "acha",
  "achha",
  "accha",
  "badhiya",
  "badiya",
  "bahut",
  "mast",
  "shandar",
  "zabardast",
];

const NEGATIVE_WORDS = [
  "awful",
  "bad",
  "broken",
  "cold",
  "costly",
  "damaged",
  "delay",
  "delayed",
  "dirty",
  "disappointed",
  "expensive",
  "fake",
  "horrible",
  "late",
  "overpriced",
  "poor",
  "rude",
  "scam",
  "slow",
  "stale",
  "terrible",
  "unprofessional",
  "waste",
  "worst",
  // Hinglish
  "bakwas",
  "bekar",
  "ghatiya",
  "kharab",
  "mehenga",
  "mahanga",
];

const TOPIC_KEYWORDS: Record<ReviewTopic, string[]> = {
  "Quality & Product": [
    "quality",
    "fresh",
    "stale",
    "taste",
    "tasty",
    "delicious",
    "product",
    "item",
    "authentic",
    "original",
    "fake",
    "broken",
    "damaged",
    "material",
    "food",
    "coffee",
    "cake",
  ],
  "Staff & Service": [
    "staff",
    "service",
    "owner",
    "team",
    "manager",
    "polite",
    "rude",
    "friendly",
    "helpful",
    "behavior",
    "behaviour",
    "attitude",
    "doctor",
    "technician",
  ],
  "Pricing & Value": [
    "price",
    "pricing",
    "cost",
    "costly",
    "expensive",
    "cheap",
    "affordable",
    "budget",
    "value",
    "worth",
    "discount",
    "bill",
    "overpriced",
    "rate",
    "mehenga",
    "mahanga",
  ],
  "Speed & Delivery": [
    "fast",
    "quick",
    "slow",
    "late",
    "delay",
    "delayed",
    "delivery",
    "time",
    "timely",
    "wait",
    "waiting",
    "prompt",
    "same day",
  ],
  "Cleanliness & Ambience": [
    "clean",
    "hygiene",
    "hygienic",
    "dirty",
    "ambience",
    "ambiance",
    "atmosphere",
    "neat",
    "interior",
    "seating",
    "vibe",
    "smell",
  ],
  "Location & Parking": [
    "location",
    "parking",
    "accessible",
    "near",
    "traffic",
    "landmark",
    "easy to find",
  ],
  "Support & Resolution": [
    "support",
    "refund",
    "return",
    "exchange",
    "warranty",
    "complaint",
    "resolved",
    "solution",
    "response",
    "whatsapp",
    "call",
  ],
};

export function extractReviewTopics(text: string): ReviewTopic[] {
  const normalized = text.toLowerCase();
  if (!normalized.trim()) return [];
  const matched: ReviewTopic[] = [];
  for (const topic of REVIEW_TOPICS) {
    const terms = TOPIC_KEYWORDS[topic];
    if (terms.some((term) => new RegExp(`\\b${term.replace(/\s+/g, "\\s+")}\\b`, "i").test(normalized))) {
      matched.push(topic);
    }
  }
  return matched;
}

export function classifyReviewSentiment(
  rating: number,
  text: string,
): { sentiment: ReviewSentiment; sentimentScore: number; urgency: ReviewUrgency } {
  const clampedRating = Math.max(1, Math.min(5, Math.round(rating || 3)));
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  let posHits = 0;
  let negHits = 0;
  for (const t of tokens) {
    if (POSITIVE_WORDS.includes(t)) posHits++;
    if (NEGATIVE_WORDS.includes(t)) negHits++;
  }

  // Base score from star rating: 5->80, 4->45, 3->0, 2->-45, 1->-80
  const ratingBase = (clampedRating - 3) * 40;
  const lexiconAdj = Math.max(-35, Math.min(35, (posHits - negHits) * 14));
  const sentimentScore = Math.max(-100, Math.min(100, ratingBase + lexiconAdj));

  let sentiment: ReviewSentiment;
  if (clampedRating <= 2 || sentimentScore <= -20) {
    sentiment = "NEGATIVE";
  } else if (clampedRating >= 4 && sentimentScore >= 20) {
    sentiment = "POSITIVE";
  } else {
    sentiment = "NEUTRAL";
  }

  const urgency: ReviewUrgency =
    clampedRating <= 2 || sentiment === "NEGATIVE"
      ? "HIGH"
      : clampedRating === 3 || sentiment === "NEUTRAL"
        ? "MEDIUM"
        : "LOW";

  return { sentiment, sentimentScore, urgency };
}

export function evaluateReputationHealth(
  reviews: ReviewIntelligenceInput[],
  now = new Date(),
): ReputationHealthReport {
  const since30d = now.getTime() - 30 * 86_400_000;
  const starCounts: Record<1 | 2 | 3 | 4 | 5, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };

  let ratingSum = 0;
  let repliedCount = 0;
  let positive = 0;
  let neutral = 0;
  let negative = 0;
  let sentimentScoreSum = 0;
  let recent30dCount = 0;

  const topicMap = new Map<
    ReviewTopic,
    { mentions: number; positive: number; neutral: number; negative: number }
  >();
  for (const t of REVIEW_TOPICS) {
    topicMap.set(t, { mentions: 0, positive: 0, neutral: 0, negative: 0 });
  }

  const analyzedReviews: AnalyzedReviewItem[] = [];

  for (const r of reviews) {
    const stars = Math.max(1, Math.min(5, Math.round(r.rating || 3))) as 1 | 2 | 3 | 4 | 5;
    starCounts[stars]++;
    ratingSum += stars;
    if (r.replyStatus === "REPLIED") repliedCount++;

    const dt = r.reviewedAt ? new Date(r.reviewedAt) : new Date(r.createdAt);
    if (!Number.isNaN(dt.getTime()) && dt.getTime() >= since30d) {
      recent30dCount++;
    }

    const { sentiment, sentimentScore, urgency } = classifyReviewSentiment(stars, r.text ?? "");
    const topics = extractReviewTopics(r.text ?? "");
    sentimentScoreSum += sentimentScore;

    if (sentiment === "POSITIVE") positive++;
    else if (sentiment === "NEGATIVE") negative++;
    else neutral++;

    for (const topic of topics) {
      const stat = topicMap.get(topic)!;
      stat.mentions++;
      if (sentiment === "POSITIVE") stat.positive++;
      else if (sentiment === "NEGATIVE") stat.negative++;
      else stat.neutral++;
    }

    analyzedReviews.push({
      id: r.id,
      author: r.author,
      rating: stars,
      text: r.text ?? "",
      replyStatus: r.replyStatus,
      sentiment,
      sentimentScore,
      urgency,
      topics,
      reviewedAt: r.reviewedAt ? new Date(r.reviewedAt).toISOString() : null,
    });
  }

  const totalReviews = reviews.length;
  const avgRating = totalReviews > 0 ? Math.round((ratingSum / totalReviews) * 10) / 10 : null;
  const replyRatePct = totalReviews > 0 ? Math.round((repliedCount / totalReviews) * 100) : 0;
  const positivePct = totalReviews > 0 ? Math.round((positive / totalReviews) * 100) : 0;
  const avgSentimentScore = totalReviews > 0 ? Math.round(sentimentScoreSum / totalReviews) : 0;

  const urgentReviews = analyzedReviews.filter(
    (r) => r.urgency === "HIGH" && r.replyStatus !== "REPLIED",
  );
  const urgentUnrepliedCount = urgentReviews.length;

  // Weighted 0-100 Reputation Health Score
  let healthScore = 0;
  if (totalReviews > 0 && avgRating != null) {
    const ratingPts = Math.round((avgRating / 5) * 35); // 35 pts
    const replyPts = Math.round((replyRatePct / 100) * 25); // 25 pts
    const sentimentPts = Math.round((positivePct / 100) * 20); // 20 pts
    const velocityPts = Math.min(10, Math.round((recent30dCount / 4) * 10)); // 10 pts (4+ recent reviews = full)
    const hygienePts = urgentUnrepliedCount === 0 ? 10 : Math.max(0, 10 - urgentUnrepliedCount * 3); // 10 pts
    healthScore = Math.max(0, Math.min(100, ratingPts + replyPts + sentimentPts + velocityPts + hygienePts));
  }

  const grade: ReputationHealthReport["grade"] =
    healthScore >= 90 ? "A+" : healthScore >= 80 ? "A" : healthScore >= 65 ? "B" : healthScore >= 50 ? "C" : "D";
  const label =
    totalReviews === 0
      ? "No Reviews Tracked"
      : healthScore >= 80
        ? "Strong Reputation"
        : healthScore >= 65
          ? "Healthy & Growing"
          : healthScore >= 50
            ? "Needs Attention"
            : "Reputation Risk";

  const starDistribution = ([5, 4, 3, 2, 1] as const).map((stars) => ({
    stars,
    count: starCounts[stars],
    pct: totalReviews > 0 ? Math.round((starCounts[stars] / totalReviews) * 100) : 0,
  }));

  const topics: TopicSentimentStat[] = Array.from(topicMap.entries())
    .map(([topic, s]) => ({
      topic,
      mentions: s.mentions,
      positive: s.positive,
      neutral: s.neutral,
      negative: s.negative,
      positivePct: s.mentions > 0 ? Math.round((s.positive / s.mentions) * 100) : 0,
    }))
    .filter((t) => t.mentions > 0)
    .sort((a, b) => b.mentions - a.mentions || a.topic.localeCompare(b.topic));

  const topPraiseTopics = [...topics]
    .filter((t) => t.positive > 0)
    .sort((a, b) => b.positive - a.positive)
    .slice(0, 3);
  const topComplaintTopics = [...topics]
    .filter((t) => t.negative > 0)
    .sort((a, b) => b.negative - a.negative)
    .slice(0, 3);

  return {
    healthScore,
    grade,
    label,
    totalReviews,
    avgRating,
    replyRatePct,
    repliedCount,
    pendingCount: totalReviews - repliedCount,
    urgentUnrepliedCount,
    recent30dCount,
    sentiment: {
      positive,
      neutral,
      negative,
      positivePct,
      avgSentimentScore,
    },
    starDistribution,
    topics,
    topPraiseTopics,
    topComplaintTopics,
    urgentReviews: urgentReviews.slice(0, 10),
    analyzedReviews,
  };
}

export function formatReviewsIntelligenceCsv(reviews: AnalyzedReviewItem[]): string {
  const headers = ["Author", "Rating", "Sentiment", "Sentiment Score", "Urgency", "Topics", "Reply Status", "Review Text", "Reviewed At"];
  const lines = [headers.join(",")];
  for (const r of reviews) {
    lines.push(
      [
        r.author,
        r.rating,
        r.sentiment,
        r.sentimentScore,
        r.urgency,
        r.topics.join(" | "),
        r.replyStatus,
        r.text,
        r.reviewedAt ?? "",
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  return `${lines.join("\r\n")}\r\n`;
}
