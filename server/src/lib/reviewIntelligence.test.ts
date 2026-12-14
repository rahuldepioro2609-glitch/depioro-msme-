import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyReviewSentiment,
  evaluateReputationHealth,
  extractReviewTopics,
  formatReviewsIntelligenceCsv,
} from "./reviewIntelligence.js";

test("classifyReviewSentiment handles English and Hinglish positive/negative signals", () => {
  const pos = classifyReviewSentiment(5, "Bahut badhiya quality and super friendly staff!");
  assert.equal(pos.sentiment, "POSITIVE");
  assert.equal(pos.urgency, "LOW");
  assert.ok(pos.sentimentScore >= 80);

  const neg = classifyReviewSentiment(1, "Worst experience, rude staff and late delivery.");
  assert.equal(neg.sentiment, "NEGATIVE");
  assert.equal(neg.urgency, "HIGH");
  assert.ok(neg.sentimentScore <= -80);

  const neutral = classifyReviewSentiment(3, "Okay experience overall.");
  assert.equal(neutral.sentiment, "NEUTRAL");
  assert.equal(neutral.urgency, "MEDIUM");
});

test("extractReviewTopics detects MSME service aspects cleanly", () => {
  const topics = extractReviewTopics("Fresh food quality, clean seating, affordable price, and fast delivery.");
  assert.ok(topics.includes("Quality & Product"));
  assert.ok(topics.includes("Cleanliness & Ambience"));
  assert.ok(topics.includes("Pricing & Value"));
  assert.ok(topics.includes("Speed & Delivery"));
});

test("evaluateReputationHealth computes weighted score, star distribution, topics, and urgent queue", () => {
  const now = new Date("2026-12-14T10:00:00.000Z");
  const report = evaluateReputationHealth(
    [
      {
        id: "r1",
        author: "Aarav",
        rating: 5,
        text: "Amazing fresh cake and polite staff!",
        replyStatus: "REPLIED",
        source: "GOOGLE",
        reviewedAt: "2026-12-10T10:00:00.000Z",
        createdAt: "2026-12-10T10:00:00.000Z",
      },
      {
        id: "r2",
        author: "Neha",
        rating: 5,
        text: "Great quality and affordable price.",
        replyStatus: "REPLIED",
        source: "GOOGLE",
        reviewedAt: "2026-12-08T10:00:00.000Z",
        createdAt: "2026-12-08T10:00:00.000Z",
      },
      {
        id: "r3",
        author: "Vikram",
        rating: 1,
        text: "Late delivery and rude staff.",
        replyStatus: "PENDING",
        source: "GOOGLE",
        reviewedAt: "2026-12-12T10:00:00.000Z",
        createdAt: "2026-12-12T10:00:00.000Z",
      },
    ],
    now,
  );

  assert.equal(report.totalReviews, 3);
  assert.equal(report.avgRating, 3.7);
  assert.equal(report.replyRatePct, 67);
  assert.equal(report.urgentUnrepliedCount, 1);
  assert.equal(report.sentiment.positive, 2);
  assert.equal(report.sentiment.negative, 1);
  assert.ok(report.healthScore >= 55 && report.healthScore <= 85);
  assert.equal(report.starDistribution.find((s) => s.stars === 5)?.count, 2);
  assert.ok(report.topComplaintTopics.some((t) => t.topic === "Speed & Delivery"));
});

test("formatReviewsIntelligenceCsv neutralizes formula injection", () => {
  const csv = formatReviewsIntelligenceCsv([
    {
      id: "r1",
      author: "=HYPERLINK(1)",
      rating: 2,
      text: "@bad review",
      replyStatus: "PENDING",
      sentiment: "NEGATIVE",
      sentimentScore: -40,
      urgency: "HIGH",
      topics: ["Staff & Service"],
      reviewedAt: null,
    },
  ]);
  assert.ok(csv.includes("'=HYPERLINK(1)"));
  assert.ok(csv.includes("'@bad review"));
});
