import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatCampaignPlanCsv, generate30DayCampaignPlan } from "./campaignCalendar.js";
import {
  buildStudioExecutiveReport,
  formatStudioReportCsv,
  renderStudioReportPrintHtml,
} from "./contentAnalytics.js";
import {
  appendContentVersion,
  buildApprovalQueueSummary,
  canApproveWithRole,
  canTransitionApprovalStage,
  computeVersionDiff,
  formatApprovalQueueCsv,
  normalizeWorkflowStore,
} from "./contentApproval.js";
import {
  auditCaptionAgainstBrandDna,
  deriveStarterBrandDna,
  evaluateBrandDnaCompleteness,
} from "./contentBrandDna.js";
import { buildFallbackRepurposedPack } from "./contentRepurposer.js";
import { getContentStudioPosture } from "./contentStudioPosture.js";
import {
  computeBestPostingSlots,
  formatOptimizerCsv,
  generateHashtagMix,
} from "./hashtagTimingOptimizer.js";
import { buildFallbackMultiChannelPack, normalizeAndEvaluateCopyPack } from "./multiChannelCopy.js";
import { normalizePosterSpec, renderPosterPrintHtml, renderPosterSvg } from "./posterStudio.js";
import {
  buildFallbackStoryboard,
  normalizeAndEvaluateStoryboard,
  renderStoryboardPrintHtml,
} from "./storyboardStudio.js";

const SAMPLE_STORE_URL = ["https:", "", "depioro.ai", "s", "indore-sweets"].join("/");

describe("Stage 08 AI Content Studio verification and posture suite", () => {
  it("reports complete Stage 08 Content Studio posture controls and exact capability counts", () => {
    const posture = getContentStudioPosture();
    assert.equal(posture.maxScore, 100);
    assert.ok(posture.score >= 90 && posture.score <= 100);
    assert.equal(posture.controls.brandKitAndContentDna, true);
    assert.equal(posture.controls.multiChannelCopyStudio, true);
    assert.equal(posture.controls.visualPosterTemplateStudio, true);
    assert.equal(posture.controls.festivalCampaignCalendar, true);
    assert.equal(posture.controls.carouselAndReelStoryboards, true);
    assert.equal(posture.controls.hashtagAndIstTimingOptimizer, true);
    assert.equal(posture.controls.oneToManyContentRepurposer, true);
    assert.equal(posture.controls.approvalWorkflowAndVersionHistory, true);
    assert.equal(posture.controls.executiveAnalyticsAndWhiteLabelExport, true);
    assert.equal(posture.controls.cspXssAndFormulaInjectionHardening, true);

    assert.equal(posture.summary.copyChannelsCount, 5);
    assert.equal(posture.summary.posterTemplatesCount, 5);
    assert.equal(posture.summary.posterFormatsCount, 5);
    assert.equal(posture.summary.storyboardFormatsCount, 3);
    assert.equal(posture.summary.optimizerChannelsCount, 4);
    assert.equal(posture.summary.repurposeTargetsCount, 6);
    assert.equal(posture.summary.approvalStagesCount, 6);
    assert.deepEqual(posture.summary.reportWindows, [7, 30, 90]);
  });

  it("verifies cross-engine Stage 08 content creation pipeline (Brand DNA -> Copy -> Calendar -> Storyboard -> Reach -> Repurpose)", () => {
    const biz = { name: "Indore Royal Mithai", city: "Indore", category: "Sweet Shop", phone: "9826012345", storeUrl: SAMPLE_STORE_URL };
    const dna = deriveStarterBrandDna(biz);
    const dnaHealth = evaluateBrandDnaCompleteness(dna);
    assert.ok(dnaHealth.score >= 50);

    const copyReq = {
      channels: ["GBP_UPDATE", "INSTAGRAM_FACEBOOK", "WHATSAPP_BROADCAST"] as ("GBP_UPDATE" | "INSTAGRAM_FACEBOOK" | "WHATSAPP_BROADCAST")[],
      goal: "OFFER" as const,
      topic: "Fresh Kaju Katli festive combo at Rs 499",
      language: "hinglish" as const,
      products: [{ name: "Kaju Katli 500g", price: 49900, mrp: 59900 }],
    };
    const copyPack = normalizeAndEvaluateCopyPack(buildFallbackMultiChannelPack(biz, copyReq, dna), dna);
    assert.equal(copyPack.length, 3);
    assert.ok(copyPack.every((v) => v.evaluation.score >= 50));

    const calendar = generate30DayCampaignPlan({
      business: biz,
      brandDna: dna,
      days: 30,
      cadence: "STANDARD",
      startDate: "2026-12-15",
      customEvents: [{ id: "ev1", date: "2026-12-20", name: "Store Anniversary", idea: "Flat 15% off", theme: "festive" }],
      products: [{ name: "Kaju Katli 500g", price: 49900, mrp: 59900 }],
    });
    assert.ok(calendar.items.length >= 10);
    assert.ok(calendar.items.some((i) => i.occasion === "Store Anniversary"));

    const rawStoryboard = buildFallbackStoryboard(
      biz,
      { format: "REEL_SHORT", topic: "Behind the scenes Kaju Katli making", durationSec: 30, language: "hinglish", products: [] },
      dna,
    );
    const storyboard = normalizeAndEvaluateStoryboard(rawStoryboard, dna, "hinglish", 30);
    assert.ok(storyboard.frames.length >= 4);
    assert.ok(storyboard.quality.score >= 60);

    const mix = generateHashtagMix({
      business: biz,
      brandDna: dna,
      channel: "INSTAGRAM",
      topic: "Kaju Katli festive gift",
      trackedKeywords: ["best sweet shop in indore"],
    });
    assert.ok(mix.recommendedTags.length >= 5);
    const timing = computeBestPostingSlots({ channel: "INSTAGRAM", category: biz.category, now: new Date("2026-12-15T06:00:00.000Z") });
    assert.equal(timing.nextSlots.length, 5);

    const repurposed = buildFallbackRepurposedPack(
      biz,
      {
        sourceType: "CUSTOMER_REVIEW",
        sourceTitle: "5-Star Customer Review",
        sourceText: "Best fresh Kaju Katli in Indore, Rs 499 pack was super delicious!",
        targets: ["GBP_UPDATE", "INSTAGRAM_CAROUSEL_CAPTION", "WHATSAPP_BROADCAST"],
        tone: "FESTIVE_WARM",
        targetLanguage: "hinglish",
      },
      dna,
    );
    assert.equal(repurposed.length, 3);
    const audit = auditCaptionAgainstBrandDna(repurposed[1].body, repurposed[1].hashtags, dna);
    assert.ok(audit.score >= 50);
  });

  it("verifies Approval Workflow RBAC & versioning feeding into the 5-Pillar Executive Studio Report", () => {
    assert.equal(canTransitionApprovalStage("DRAFT", "IN_REVIEW"), true);
    assert.equal(canTransitionApprovalStage("DRAFT", "SCHEDULED"), false);
    assert.equal(canApproveWithRole("STAFF", "MANAGER"), false);
    assert.equal(canApproveWithRole("MANAGER", "MANAGER"), true);

    const v1 = appendContentVersion([], {
      headline: "Diwali Sale",
      subtext: "Visit today",
      caption: "Flat 10% off on sweets",
      hashtags: ["#Indore"],
      savedAt: "2026-12-14T10:00:00.000Z",
      savedBy: "Marketer",
      note: "Initial draft",
    });
    const v2 = appendContentVersion(v1, {
      headline: "Grand Diwali Sale",
      subtext: "Visit today",
      caption: "Flat 10% off on sweets in Indore",
      hashtags: ["#Indore", "#Diwali"],
      savedAt: "2026-12-14T12:00:00.000Z",
      savedBy: "Manager",
      note: "Approved",
    });
    const diff = computeVersionDiff(v1[0], v2[1]);
    assert.ok(diff.includes("headline"));
    assert.ok(diff.includes("caption"));
    assert.ok(diff.includes("hashtags"));

    const now = new Date("2026-12-15T10:00:00.000Z");
    const store = normalizeWorkflowStore({
      policy: { enabled: true, approverMinRole: "MANAGER", slaHours: 12 },
      records: {
        p1: { postId: "p1", stage: "IN_REVIEW", submittedAt: "2026-12-13T10:00:00.000Z", reviewedAt: null, reviewedBy: null, comments: [], versions: v2 },
      },
    });
    const posts = [
      {
        id: "p1",
        kind: "FESTIVAL",
        language: "hinglish",
        headline: "Grand Diwali Sale",
        subtext: "Visit today",
        caption: "Flat 10% off on sweets in Indore",
        hashtags: ["#Indore"],
        occasion: "Diwali",
        status: "DRAFT",
        channels: ["INSTAGRAM"],
        aiGenerated: true,
        scheduledAt: null,
        publishedAt: null,
        createdAt: new Date("2026-12-13T09:00:00.000Z"),
      },
    ];
    const approvalSummary = buildApprovalQueueSummary(posts, store, now);
    assert.equal(approvalSummary.overdueReviewCount, 1);

    const dna = deriveStarterBrandDna({ name: "Indore Royal Mithai", city: "Indore", category: "Sweet Shop" });
    const report = buildStudioExecutiveReport({
      business: { name: "Indore Royal Mithai", city: "Indore", category: "Sweet Shop" },
      windowDays: 30,
      now,
      socialPosts: posts,
      googlePosts: [],
      whatsappCampaigns: [],
      auditEvents: [],
      brandDna: dna,
      brandCompleteness: { score: 80, grade: "B" },
      approvalSummary,
      approvalSlaHours: store.policy.slaHours,
    });
    assert.equal(report.approvalHealth.overdueInReview, 1);
    assert.equal(report.approvalHealth.slaHours, 12);
    assert.ok(report.recommendations.some((r) => r.includes("overdue")));
  });

  it("enforces OWASP CSV formula neutralization and XSS escaping across all Stage 08 exporters", () => {
    const evilBiz = { name: "=CMD|'/C calc'!A0 <script>alert(1)</script>", city: "Indore", category: "Retail", phone: "9826012345", storeUrl: SAMPLE_STORE_URL };
    const dna = deriveStarterBrandDna(evilBiz);

    // Poster SVG & Print HTML XSS escaping
    const spec = normalizePosterSpec({ headline: "<img src=x onerror=alert(1)>", primaryColor: "red;url(x)" }, evilBiz, dna);
    const svg = renderPosterSvg(spec);
    assert.ok(!svg.includes("<img src=x onerror=alert(1)>"));
    assert.ok(svg.includes("&lt;img src=x onerror=alert(1)&gt;"));
    const posterHtml = renderPosterPrintHtml(spec);
    assert.ok(!posterHtml.includes("<script>alert(1)</script>"));

    // Storyboard Print HTML XSS escaping
    const sb = normalizeAndEvaluateStoryboard(
      buildFallbackStoryboard(evilBiz, { format: "IG_CAROUSEL", topic: "<svg onload=1> offers", language: "english", products: [] }, dna),
      dna,
      "english",
      null,
    );
    const sbHtml = renderStoryboardPrintHtml(evilBiz.name, sb, dna);
    assert.ok(!sbHtml.includes("<script>alert(1)</script>"));
    assert.ok(!sbHtml.includes("<svg onload=1>"));

    // Campaign Calendar CSV formula neutralization
    const plan = generate30DayCampaignPlan({
      business: evilBiz,
      brandDna: dna,
      days: 14,
      cadence: "LIGHT",
      startDate: "2026-12-15",
      customEvents: [{ id: "e1", date: "2026-12-16", name: "=SUM(1,1) Event", idea: "+evil", theme: "festive" }],
      products: [],
    });
    const calCsv = formatCampaignPlanCsv(plan);
    assert.ok(calCsv.includes("'=SUM(1,1) Event"));

    // Reach Optimizer CSV formula neutralization
    const mix = generateHashtagMix({ business: evilBiz, brandDna: dna, channel: "INSTAGRAM", topic: "=HYPERLINK(1)" });
    const timing = computeBestPostingSlots({ channel: "INSTAGRAM", category: "Retail" });
    const optCsv = formatOptimizerCsv(mix, timing);
    assert.ok(!optCsv.includes(",=HYPERLINK"));

    // Approval Queue CSV formula neutralization
    const approvalSummary = buildApprovalQueueSummary(
      [
        {
          id: "p-evil",
          headline: "@EVIL_TITLE",
          subtext: "",
          caption: "Safe caption",
          hashtags: [],
          occasion: "@EVIL_TITLE",
          status: "DRAFT",
          language: "english",
          scheduledAt: null,
          publishedAt: null,
          createdAt: new Date("2026-12-15T00:00:00.000Z"),
        },
      ],
      normalizeWorkflowStore({}),
    );
    const appCsv = formatApprovalQueueCsv(approvalSummary);
    assert.ok(appCsv.includes("'@EVIL_TITLE"));

    // Studio Executive Report CSV & White-Label HTML hardening
    const execReport = buildStudioExecutiveReport({
      business: evilBiz,
      windowDays: 30,
      socialPosts: [],
      googlePosts: [],
      whatsappCampaigns: [],
      auditEvents: [],
      brandDna: dna,
      brandCompleteness: { score: 70, grade: "B" },
      approvalSummary,
    });
    const execCsv = formatStudioReportCsv(execReport);
    assert.ok(execCsv.includes("'=CMD"));
    const execHtml = renderStudioReportPrintHtml(execReport, { agencyName: "<b>Agency</b>", accentColor: "invalid" });
    assert.ok(!execHtml.includes("<script>alert(1)</script>"));
    assert.ok(execHtml.includes("&lt;b&gt;Agency&lt;/b&gt;"));
    assert.ok(execHtml.includes("background: #7657F6"));
  });
});
