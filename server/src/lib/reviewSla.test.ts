import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_REVIEW_POLICY,
  evaluateEscalationSla,
  evaluateReviewRouting,
  normalizeReviewPolicy,
} from "./reviewSla.js";

test("normalizeReviewPolicy clamps SLA hours, star thresholds, and tone", () => {
  const clean = normalizeReviewPolicy({
    enabled: true,
    minAutoReplyStars: 5,
    tone: "professional",
    requireReviewText: true,
    escalationMaxStars: 3,
    slaHours: 120,
    notifyInApp: false,
  });
  assert.equal(clean.enabled, true);
  assert.equal(clean.minAutoReplyStars, 5);
  assert.equal(clean.tone, "professional");
  assert.equal(clean.requireReviewText, true);
  assert.equal(clean.escalationMaxStars, 3);
  assert.equal(clean.slaHours, 72);
  assert.equal(clean.notifyInApp, false);

  const fallback = normalizeReviewPolicy({ minStars: 99, slaHours: -5, tone: "unknown" });
  assert.equal(fallback.minAutoReplyStars, DEFAULT_REVIEW_POLICY.minAutoReplyStars);
  assert.equal(fallback.slaHours, 1);
  assert.equal(fallback.tone, "friendly");
});

test("evaluateReviewRouting separates auto-reply, approval queue, and urgent escalation", () => {
  const policy = normalizeReviewPolicy({
    enabled: true,
    minAutoReplyStars: 4,
    requireReviewText: true,
    escalationMaxStars: 2,
  });

  assert.equal(evaluateReviewRouting({ rating: 5, text: "Great shop!", replyStatus: "PENDING" }, policy), "AUTO_REPLY");
  assert.equal(evaluateReviewRouting({ rating: 5, text: "", replyStatus: "PENDING" }, policy), "APPROVAL_QUEUE");
  assert.equal(evaluateReviewRouting({ rating: 3, text: "Okay", replyStatus: "PENDING" }, policy), "APPROVAL_QUEUE");
  assert.equal(evaluateReviewRouting({ rating: 1, text: "Bad service", replyStatus: "PENDING" }, policy), "ESCALATE_URGENT");
  assert.equal(evaluateReviewRouting({ rating: 1, text: "Fixed", replyStatus: "REPLIED" }, policy), "ALREADY_REPLIED");
});

test("evaluateEscalationSla classifies BREACHED, AT_RISK, ON_TRACK, and RESOLVED deadlines", () => {
  const now = new Date("2026-12-14T12:00:00.000Z");
  const policy = normalizeReviewPolicy({ enabled: true, slaHours: 4, escalationMaxStars: 2 });

  const summary = evaluateEscalationSla(
    [
      {
        id: "breached",
        author: "Rohan",
        rating: 1,
        text: "Late delivery",
        replyStatus: "PENDING",
        reviewedAt: "2026-12-14T06:00:00.000Z", // 6h ago -> breached
        createdAt: "2026-12-14T06:00:00.000Z",
      },
      {
        id: "at-risk",
        author: "Priya",
        rating: 2,
        text: "Cold food",
        replyStatus: "DRAFTED",
        reviewedAt: "2026-12-14T08:30:00.000Z", // 3.5h ago -> 30m left (<= 1h) -> AT_RISK
        createdAt: "2026-12-14T08:30:00.000Z",
      },
      {
        id: "on-track",
        author: "Amit",
        rating: 2,
        text: "Slow billing",
        replyStatus: "PENDING",
        reviewedAt: "2026-12-14T11:00:00.000Z", // 1h ago -> 3h left -> ON_TRACK
        createdAt: "2026-12-14T11:00:00.000Z",
      },
      {
        id: "resolved",
        author: "Sneha",
        rating: 1,
        text: "Issue resolved",
        replyStatus: "REPLIED",
        reviewedAt: "2026-12-14T02:00:00.000Z",
        createdAt: "2026-12-14T02:00:00.000Z",
      },
    ],
    policy,
    now,
  );

  assert.equal(summary.totalTrackedNegative, 4);
  assert.equal(summary.breachedCount, 1);
  assert.equal(summary.atRiskCount, 1);
  assert.equal(summary.onTrackCount, 1);
  assert.equal(summary.resolvedCount, 1);
  assert.equal(summary.compliancePct, 75);
  assert.equal(summary.escalatedItems[0].id, "breached");
  assert.equal(summary.escalatedItems[1].id, "at-risk");
  assert.equal(summary.escalatedItems[2].id, "on-track");
});

test("evaluateEscalationSla returns 100% compliance when no negative reviews exist", () => {
  const policy = normalizeReviewPolicy({ enabled: false, slaHours: 4, escalationMaxStars: 2 });
  const summary = evaluateEscalationSla(
    [
      {
        id: "r1",
        author: "Kiran",
        rating: 5,
        text: "Awesome!",
        replyStatus: "PENDING",
        createdAt: "2026-12-14T10:00:00.000Z",
      },
    ],
    policy,
    new Date("2026-12-14T12:00:00.000Z"),
  );
  assert.equal(summary.totalTrackedNegative, 0);
  assert.equal(summary.compliancePct, 100);
  assert.equal(summary.approvalQueueCount, 1);
});
