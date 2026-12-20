import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  STARTER_KB_ARTICLES,
  STARTER_WALKTHROUGHS,
  applyKbFeedback,
  computeKbSummary,
  filterKbArticles,
  formatKbCsv,
  normalizeKbArticles,
  normalizeWalkthroughs,
  validateKbArticleInput,
} from "./knowledgeBase.js";

describe("knowledgeBase engine", () => {
  it("normalizes starter articles and validates create/upsert inputs", () => {
    const defaults = normalizeKbArticles(null);
    assert.equal(defaults.length, STARTER_KB_ARTICLES.length);

    const invalidSlug = validateKbArticleInput({
      slug: "Bad Slug!",
      title: "Valid Title",
      category: "REVIEWS",
      summary: "Summary",
      body: "This is a valid body with enough characters.",
    });
    assert.equal(invalidSlug.ok, false);

    const invalidCategory = validateKbArticleInput({
      slug: "valid-slug",
      title: "Valid Title",
      category: "UNKNOWN_CAT",
      summary: "Summary",
      body: "This is a valid body with enough characters.",
    });
    assert.equal(invalidCategory.ok, false);

    const invalidBody = validateKbArticleInput({
      slug: "valid-slug",
      title: "Valid Title",
      category: "REVIEWS",
      body: "Too short",
    });
    assert.equal(invalidBody.ok, false);

    const valid = validateKbArticleInput({
      slug: "whatsapp-broadcast-tips",
      title: "WhatsApp Broadcast Tips",
      category: "WHATSAPP_CRM",
      summary: "Short summary.",
      body: "Always segment your customers before sending promotional broadcasts.",
      steps: ["Segment customers", "Segment customers", "Send test message"],
      tags: ["WhatsApp", "Broadcast"],
      published: true,
    });
    assert.equal(valid.ok, true);
    if (valid.ok) {
      assert.deepEqual(valid.value.steps, ["Segment customers", "Send test message"]);
      assert.deepEqual(valid.value.tags, ["whatsapp", "broadcast"]);
    }
  });

  it("ranks title matches ahead of body matches and respects draft visibility", () => {
    const articles = normalizeKbArticles([
      {
        slug: "body-only-match",
        title: "General Growth Checklist",
        category: "GETTING_STARTED",
        summary: "Daily tips.",
        body: "Use gstin carefully when setting up your workspace billing details.",
        published: true,
      },
      {
        slug: "title-match",
        title: "How to update your GSTIN details",
        category: "BILLING_PLANS",
        summary: "Invoice guidance.",
        body: "Step-by-step instructions.",
        published: true,
      },
      {
        slug: "draft-match",
        title: "GSTIN Draft Guide",
        category: "BILLING_PLANS",
        summary: "Draft only.",
        body: "Not published yet for customer users.",
        published: false,
      },
    ]);

    const customerMatches = filterKbArticles(articles, { q: "gstin" });
    assert.deepEqual(
      customerMatches.map((a) => a.slug),
      ["title-match", "body-only-match"],
    );

    const adminMatches = filterKbArticles(articles, { q: "gstin", includeDrafts: true });
    assert.equal(adminMatches.length, 3);

    const filteredByCat = filterKbArticles(articles, { category: "BILLING_PLANS" });
    assert.deepEqual(
      filteredByCat.map((a) => a.slug),
      ["title-match"],
    );
  });

  it("normalizes walkthroughs and rejects invalid step routes", () => {
    const defaults = normalizeWalkthroughs(undefined);
    assert.equal(defaults.length, STARTER_WALKTHROUGHS.length);

    const custom = normalizeWalkthroughs([
      {
        id: "custom-guide",
        title: "Custom Setup Guide",
        description: "Test walkthrough.",
        estimatedMinutes: 99,
        category: "REVIEWS",
        steps: [
          { id: "s1", title: "Step 1", description: "Valid route", route: "/reviews" },
          { id: "s2", title: "Step 2", description: "Bad route", route: "http://evil.example" },
        ],
      },
      {
        id: "empty-guide",
        title: "No Valid Steps",
        description: "Should fall out.",
        steps: [{ id: "bad", title: "Bad", description: "No slash", route: "reviews" }],
      },
    ]);

    assert.equal(custom.length, 1);
    assert.equal(custom[0].estimatedMinutes, 60);
    assert.equal(custom[0].steps.length, 1);
    assert.equal(custom[0].steps[0].route, "/reviews");
  });

  it("updates helpful feedback, computes summary KPIs, and neutralizes CSV formulas", () => {
    const articles = normalizeKbArticles([
      {
        slug: "alpha-guide",
        title: "=HYPERLINK(\"http://evil\",\"Alpha\")",
        category: "GETTING_STARTED",
        summary: "+sum(1,2)",
        body: "Complete instructions for getting started quickly.",
        published: true,
        helpfulCount: 3,
        notHelpfulCount: 1,
      },
      {
        slug: "beta-draft",
        title: "Beta Draft",
        category: "REVIEWS",
        summary: "Draft summary",
        body: "Complete draft instructions for review workflows.",
        published: false,
        helpfulCount: 1,
        notHelpfulCount: 0,
      },
    ]);

    assert.equal(applyKbFeedback(articles, "beta-draft", true), null);

    const voted = applyKbFeedback(articles, "alpha-guide", true);
    assert.ok(voted);
    assert.equal(voted.updated.helpfulCount, 4);
    assert.equal(voted.updated.notHelpfulCount, 1);

    const summary = computeKbSummary(voted.articles, STARTER_WALKTHROUGHS);
    assert.equal(summary.totalArticles, 2);
    assert.equal(summary.publishedArticles, 1);
    assert.equal(summary.draftArticles, 1);
    assert.equal(summary.totalHelpfulVotes, 5);
    assert.equal(summary.totalNotHelpfulVotes, 1);
    assert.equal(summary.helpfulnessRatePct, 83);
    assert.equal(summary.categoryCounts.GETTING_STARTED, 1);
    assert.equal(summary.categoryCounts.REVIEWS, 1);

    const csv = formatKbCsv(voted.articles);
    assert.match(csv, /"'=HYPERLINK/);
    assert.match(csv, /"'\+sum\(1,2\)"/);
  });
});
