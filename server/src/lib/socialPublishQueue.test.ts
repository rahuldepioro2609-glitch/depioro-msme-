import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeSocialRetryDecision,
  formatPublishQueueCsv,
  selectChannelsToAttempt,
  summarizeSocialPublishQueue,
  validateSocialPostPreflight,
} from "./socialPublishQueue.js";

describe("socialPublishQueue (Phase 82 — Pre-Flight, Partial Idempotency & Backoff Retries)", () => {
  it("enforces Facebook & Instagram pre-flight rules (image required on IG, length/hashtag caps, live creds)", () => {
    const blocked = validateSocialPostPreflight({
      channels: ["INSTAGRAM", "FACEBOOK"],
      caption: "Diwali mega sale!",
      hashtags: Array.from({ length: 32 }, (_, i) => `#tag${i}`),
      hasImage: false,
      provider: "meta",
      hasMetaToken: true,
      hasPageId: true,
      hasIgUserId: false,
    });
    assert.equal(blocked.ok, false);
    assert.ok(blocked.errors.some((e) => e.includes("Instagram requires a poster")));
    assert.ok(blocked.errors.some((e) => e.includes("at most 30 hashtags")));
    assert.ok(blocked.errors.some((e) => e.includes("Instagram Business Account ID")));

    const ready = validateSocialPostPreflight({
      channels: ["INSTAGRAM", "FACEBOOK"],
      caption: "Fresh Kaju Katli festive combo at Rs 499 in Indore!",
      hashtags: ["#Indore", "#Mithai", "#Diwali"],
      hasImage: true,
      provider: "meta",
      hasMetaToken: true,
      hasPageId: true,
      hasIgUserId: true,
    });
    assert.equal(ready.ok, true);
    assert.equal(ready.score, 100);
    assert.equal(ready.errors.length, 0);
  });

  it("preserves partial-success idempotency by skipping channels that already published", () => {
    const priorResults = {
      FACEBOOK: { ok: true, provider: "meta", ref: "fb_post_991" },
      INSTAGRAM: { ok: false, provider: "meta", error: "Rate limited", errorCode: "RATE_LIMITED" },
    };
    const { toAttempt, alreadySucceeded } = selectChannelsToAttempt(["FACEBOOK", "INSTAGRAM"], priorResults);
    assert.deepEqual(alreadySucceeded, ["FACEBOOK"]);
    assert.deepEqual(toAttempt, ["INSTAGRAM"]);
  });

  it("computes 15m/60m/240m exponential backoff for transient errors and fails fast on permanent auth errors", () => {
    const now = new Date("2026-12-15T10:00:00.000Z");

    // Attempt 0 -> 15m retry
    const retry1 = computeSocialRetryDecision({
      results: { INSTAGRAM: { ok: false, provider: "meta", error: "Rate limit", errorCode: "RATE_LIMITED" } },
      currentRetryCount: 0,
      now,
    });
    assert.equal(retry1.finalStatus, "SCHEDULED");
    assert.equal(retry1.retryScheduled, true);
    assert.equal(retry1.nextRetryCount, 1);
    assert.equal(retry1.nextRetryAt?.toISOString(), "2026-12-15T10:15:00.000Z");

    // Attempt 1 -> 60m retry
    const retry2 = computeSocialRetryDecision({
      results: { FACEBOOK: { ok: false, provider: "meta", error: "Timeout", errorCode: "TRANSIENT_ERROR" } },
      currentRetryCount: 1,
      now,
    });
    assert.equal(retry2.nextRetryCount, 2);
    assert.equal(retry2.nextRetryAt?.toISOString(), "2026-12-15T11:00:00.000Z");

    // Exhausted retries -> FAILED
    const exhausted = computeSocialRetryDecision({
      results: { FACEBOOK: { ok: false, provider: "meta", error: "Timeout", errorCode: "TRANSIENT_ERROR" } },
      currentRetryCount: 3,
      now,
    });
    assert.equal(exhausted.finalStatus, "FAILED");
    assert.equal(exhausted.retryScheduled, false);

    // Permanent TOKEN_EXPIRED -> fails immediately with reconnectRequired
    const permanent = computeSocialRetryDecision({
      results: {
        FACEBOOK: { ok: false, provider: "meta", error: "Token expired", errorCode: "TOKEN_EXPIRED", reconnectRequired: true },
      },
      currentRetryCount: 0,
      now,
    });
    assert.equal(permanent.finalStatus, "FAILED");
    assert.equal(permanent.reconnectRequired, true);
    assert.equal(permanent.retryScheduled, false);
  });

  it("summarizes queue counts, success rate, retrying state, and exports OWASP formula-safe CSV", () => {
    const summary = summarizeSocialPublishQueue(
      [
        {
          id: "p1",
          headline: "Diwali Offer",
          caption: "Flat 20% off",
          hashtags: ["#Indore"],
          imagePath: "/uploads/p1.png",
          channels: ["FACEBOOK", "INSTAGRAM"],
          status: "PUBLISHED",
          approval: "APPROVED",
          scheduledAt: null,
          publishedAt: new Date("2026-12-14T10:00:00.000Z"),
          results: { FACEBOOK: { ok: true, provider: "mock", ref: "m1" } },
          createdAt: new Date("2026-12-14T09:00:00.000Z"),
        },
        {
          id: "p2",
          headline: "=CMD|'/C calc'!A0",
          caption: "Retry test",
          hashtags: [],
          imagePath: null,
          channels: ["FACEBOOK"],
          status: "SCHEDULED",
          approval: "APPROVED",
          scheduledAt: new Date("2026-12-15T10:15:00.000Z"),
          publishedAt: null,
          results: {
            _meta: {
              retryCount: 1,
              maxRetries: 3,
              nextRetryAt: "2026-12-15T10:15:00.000Z",
              lastAttemptAt: "2026-12-15T10:00:00.000Z",
              lastErrorCode: "RATE_LIMITED",
              reconnectRequired: false,
              retrying: true,
            },
          },
          createdAt: new Date("2026-12-15T09:00:00.000Z"),
        },
        {
          id: "p3",
          headline: "Failed Post",
          caption: "Oops",
          hashtags: [],
          imagePath: null,
          channels: ["FACEBOOK"],
          status: "FAILED",
          approval: "APPROVED",
          scheduledAt: null,
          publishedAt: null,
          results: {},
          createdAt: new Date("2026-12-15T08:00:00.000Z"),
        },
      ],
      { provider: "mock", hasMetaToken: false, hasPageId: false, hasIgUserId: false },
    );

    assert.equal(summary.counts.published, 1);
    assert.equal(summary.counts.retrying, 1);
    assert.equal(summary.counts.failed, 1);
    assert.equal(summary.successRatePct, 50);

    const csv = formatPublishQueueCsv(summary);
    assert.ok(csv.includes("'=CMD"));
    assert.ok(csv.includes("\"RETRYING\""));
  });
});
