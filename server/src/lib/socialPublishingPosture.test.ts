import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  decryptMetaToken,
  encryptMetaToken,
  getMetaTokenEncryptionState,
} from "./metaLifecycle.js";
import { buildSocialPerformanceAnalytics, formatSocialAnalyticsCsv } from "./socialAnalytics.js";
import { DEFAULT_EVERGREEN_POLICY, selectEvergreenCandidates } from "./socialEvergreen.js";
import { buildSocialExecutiveReport, renderSocialExecutiveReportHtml } from "./socialExecutiveReport.js";
import { computeHashtagAttribution, evaluateAbExperiment, formatHashtagAttributionCsv } from "./socialExperiments.js";
import { validateSocialFormatConfig } from "./socialFormats.js";
import { formatSocialInboxCsv } from "./socialInbox.js";
import { validateSocialPostPreflight } from "./socialPublishQueue.js";
import { getSocialPublishingPosture } from "./socialPublishingPosture.js";

describe("socialPublishingPosture & Stage 09 cross-engine verification (Phase 90)", () => {
  it("reports all 10 built-in Stage 09 controls enabled and bounded posture score", () => {
    const posture = getSocialPublishingPosture();
    assert.equal(posture.maxScore, 100);
    assert.ok(posture.score >= 90 && posture.score <= 100);
    assert.equal(posture.controls.metaAes256GcmTokenEncryption, true);
    assert.equal(posture.controls.multiChannelPublishQueueAndRetries, true);
    assert.equal(posture.controls.visualIstCalendarAndBulkScheduler, true);
    assert.equal(posture.controls.multiFormatCarouselsReelsFirstComment, true);
    assert.equal(posture.controls.socialEngagementInboxAndLeadTriage, true);
    assert.equal(posture.controls.performanceAnalyticsAndInsightsSync, true);
    assert.equal(posture.controls.evergreenRecyclingAndLinkInBio, true);
    assert.equal(posture.controls.hashtagAttributionAndAbExperiments, true);
    assert.equal(posture.controls.whiteLabelExecutiveReportAndCsp, true);
    assert.equal(posture.controls.owaspCsvAndXssHardening, true);
    assert.ok(posture.summary.requiredScopesCount >= 4);
    assert.equal(posture.summary.maxCarouselSlides, 10);
  });

  it("verifies SEC-01 Meta AES-256-GCM token encryption round-trip and state detection", () => {
    const raw = "EAA_stage09_verification_secret_token_987654321";
    const encrypted = encryptMetaToken(raw);
    assert.notEqual(encrypted, raw);
    assert.equal(getMetaTokenEncryptionState(encrypted), "ENCRYPTED");
    assert.equal(getMetaTokenEncryptionState(raw), "LEGACY_PLAINTEXT");
    assert.equal(getMetaTokenEncryptionState(null), "NONE");
    const decrypted = decryptMetaToken(encrypted);
    assert.equal(decrypted.token, raw);
    assert.equal(decrypted.wasPlaintext, false);
  });

  it("chains pre-flight, multi-format, analytics, evergreen, A/B experiments, and executive report cleanly", () => {
    const preflight = validateSocialPostPreflight({
      channels: ["INSTAGRAM", "FACEBOOK"],
      caption: "Handcrafted festive kurtas now in stock!",
      hashtags: ["#IndoreStyle", "#FestiveWear"],
      hasImage: true,
      provider: "mock",
      hasMetaToken: true,
      hasPageId: true,
      hasIgUserId: true,
    });
    assert.equal(preflight.ok, true);

    const fmtCheck = validateSocialFormatConfig({
      format: "CAROUSEL",
      carouselSlides: [{ imageUrl: "/uploads/s1.png" }, { imageUrl: "/uploads/s2.png" }],
      firstComment: { enabled: true, text: "DM for wholesale prices!", delayMinutes: 0, channels: ["INSTAGRAM"] },
    });
    assert.equal(fmtCheck.ok, true);

    const now = new Date("2026-12-15T10:00:00Z");
    const posts = [
      {
        id: "p1",
        kind: "PRODUCT",
        headline: "Silk Saree Drop",
        caption: "New silk collection",
        hashtags: ["#IndoreStyle", "#SilkSaree"],
        imagePath: "/uploads/p1.png",
        channels: ["INSTAGRAM", "FACEBOOK"],
        status: "PUBLISHED",
        publishedAt: new Date("2026-11-01T10:00:00Z"),
        createdAt: new Date("2026-11-01T10:00:00Z"),
        results: {
          _metrics: {
            INSTAGRAM: { reach: 1200, impressions: 1450, likes: 90, comments: 18, shares: 12, saves: 15 },
          },
        },
      },
      {
        id: "p2",
        kind: "OFFER",
        headline: "Cotton Sale",
        caption: "Flat 20% off",
        hashtags: ["#IndoreStyle"],
        imagePath: "/uploads/p2.png",
        channels: ["INSTAGRAM"],
        status: "PUBLISHED",
        publishedAt: new Date("2026-12-10T10:00:00Z"),
        createdAt: new Date("2026-12-10T10:00:00Z"),
        results: {
          _metrics: {
            INSTAGRAM: { reach: 1000, impressions: 1100, likes: 30, comments: 4, shares: 2, saves: 4 },
          },
        },
      },
    ];

    const analytics = buildSocialPerformanceAnalytics({ posts, windowDays: 30, now });
    assert.equal(analytics.totals.posts, 1);

    const evergreen = selectEvergreenCandidates({ posts, policy: DEFAULT_EVERGREEN_POLICY, now });
    assert.equal(evergreen.kpis.eligibleCount, 1);
    assert.equal(evergreen.candidates[0].id, "p1");

    const hashtags = computeHashtagAttribution(posts);
    assert.equal(hashtags.rows[0].tag, "#silksaree");

    const ab = evaluateAbExperiment(
      {
        id: "ab1",
        name: "Silk vs Cotton",
        dimension: "HOOK",
        variantAPostId: "p1",
        variantBPostId: "p2",
        createdAt: now.toISOString(),
      },
      new Map(posts.map((p) => [p.id, p])),
    );
    assert.equal(ab.winner, "VARIANT_A");
    assert.equal(ab.confidence, "HIGH_CONFIDENCE");

    const exec = buildSocialExecutiveReport({
      businessName: "Stage 09 Store",
      city: "Indore",
      windowDays: 30,
      tokenEncrypted: true,
      facebookConnected: true,
      instagramConnected: true,
      publishedCount: 8,
      scheduledCount: 3,
      failedCount: 0,
      totalReach: 4200,
      totalEngagements: 252,
      avgEngagementRatePct: 6,
      reachDeltaPct: 14,
      inboxTotal: 10,
      inboxReplied: 9,
      inboxHighIntentLeads: 3,
      evergreenEnabled: true,
      evergreenRecycledCount: 2,
      topHashtag: hashtags.rows[0].tag,
      abExperimentsCount: 1,
      topPosts: [],
    });
    assert.ok(exec.overallScore >= 85);
  });

  it("enforces OWASP CSV formula neutralization and HTML XSS escaping across Stage 09 exporters", () => {
    const inboxCsv = formatSocialInboxCsv([
      {
        id: "c1",
        externalId: "ext1",
        postId: null,
        postHeadline: "=CMD|' /C calc'!A0",
        channel: "INSTAGRAM",
        authorName: "@badactor",
        text: "+2+2",
        createdAt: "2026-12-14T10:00:00Z",
        sentiment: "NEUTRAL",
        intent: "GENERAL",
        priority: "NORMAL",
        isHighIntentLead: false,
        status: "OPEN",
        replyDraft: null,
        replyText: null,
        repliedAt: null,
        replyRef: null,
      },
    ]);
    assert.ok(inboxCsv.includes("\"'=CMD"));
    assert.ok(inboxCsv.includes("\"'+2+2\""));

    const hashCsv = formatHashtagAttributionCsv({
      baselineEngagementRatePct: 5,
      trackedHashtags: 1,
      rows: [
        {
          tag: "@evil",
          postsCount: 1,
          totalReach: 100,
          avgReach: 100,
          totalEngagements: 5,
          engagementRatePct: 5,
          liftVsBaselinePct: 0,
        },
      ],
    });
    assert.ok(hashCsv.includes("\"'@evil\""));

    const analyticsCsv = formatSocialAnalyticsCsv({
      windowDays: 30,
      totals: {
        posts: 1,
        syncedPosts: 1,
        reach: 100,
        impressions: 120,
        likes: 5,
        comments: 1,
        shares: 1,
        saves: 0,
        engagements: 7,
        avgEngagementRatePct: 7,
      },
      deltas: { postsDeltaPct: 0, reachDeltaPct: 0, engagementsDeltaPct: 0 },
      byChannel: [],
      byFormat: [],
      topPosts: [
        {
          id: "p1",
          headline: "-HYPERLINK(\"evil\")",
          format: "REEL",
          channels: ["INSTAGRAM"],
          publishedAt: "2026-12-14T10:00:00Z",
          reach: 100,
          impressions: 120,
          likes: 5,
          comments: 1,
          shares: 1,
          saves: 0,
          engagements: 7,
          engagementRatePct: 7,
          synced: true,
        },
      ],
      insights: [],
    });
    assert.ok(analyticsCsv.includes("\"'-HYPERLINK"));

    const html = renderSocialExecutiveReportHtml(
      buildSocialExecutiveReport({
        businessName: "<script>xss()</script>",
        city: "Indore",
        windowDays: 30,
        tokenEncrypted: true,
        facebookConnected: true,
        instagramConnected: true,
        publishedCount: 1,
        scheduledCount: 0,
        failedCount: 0,
        totalReach: 100,
        totalEngagements: 5,
        avgEngagementRatePct: 5,
        reachDeltaPct: 0,
        inboxTotal: 0,
        inboxReplied: 0,
        inboxHighIntentLeads: 0,
        evergreenEnabled: true,
        evergreenRecycledCount: 0,
        topHashtag: null,
        abExperimentsCount: 0,
        topPosts: [],
      }),
    );
    assert.ok(!html.includes("<script>xss()</script>"));
    assert.ok(html.includes("&lt;script&gt;xss()&lt;/script&gt;"));
  });
});
