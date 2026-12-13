import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  classifyKeywordIntent,
  clusterTrackedKeywords,
  discoverLocalKeywordIdeas,
  formatKeywordClustersCsv,
} from "./keywordClusters.js";

describe("keywordClusters", () => {
  it("classifies local search keywords accurately across all 4 buyer-intent clusters", () => {
    assert.equal(classifyKeywordIntent("grocery store near me").intent, "TRANSACTIONAL");
    assert.equal(classifyKeywordIntent("best cafe in indore").intent, "COMMERCIAL");
    assert.equal(classifyKeywordIntent("indore fresh mart timings").intent, "NAVIGATIONAL");
    assert.equal(classifyKeywordIntent("organic atta benefits").intent, "INFORMATIONAL");
  });

  it("discovers grounded Indian local & product keywords while skipping already-tracked ones", () => {
    const ideas = discoverLocalKeywordIdeas({
      name: "Indore Fresh Mart",
      category: "Grocery Store",
      city: "Indore",
      address: "Vijay Nagar, AB Road, Indore",
      productNames: ["Sharbati Atta", "A2 Gir Cow Ghee"],
      existingKeywords: ["grocery store near me"],
    });

    assert.ok(ideas.length >= 6);
    assert.equal(ideas.some((i) => i.keyword === "grocery store near me"), false);
    assert.ok(ideas.some((i) => i.keyword.includes("indore")));
    assert.ok(ideas.some((i) => i.keyword.includes("vijay nagar")));
    assert.ok(ideas.some((i) => i.keyword.includes("sharbati atta")));
    // Sorted by opportunityScore descending
    assert.ok(ideas[0].opportunityScore >= ideas[ideas.length - 1].opportunityScore);
  });

  it("clusters tracked keywords and calculates per-cluster Top-3 count, avgRank, and opportunityGap", () => {
    const { clusters, summary } = clusterTrackedKeywords(
      [
        { id: "1", keyword: "grocery near me", popularity: "HIGH", rank: 2, topResults: ["Shop A"] },
        { id: "2", keyword: "grocery delivery indore", popularity: "HIGH", rank: 6, topResults: ["Shop B"] },
        { id: "3", keyword: "best grocery in indore", popularity: "MEDIUM", rank: 4, topResults: ["Shop C"] },
        { id: "4", keyword: "grocery open now", popularity: "LOW", rank: null, topResults: [] },
      ],
      "Indore Fresh Mart",
    );

    assert.equal(summary.totalTracked, 4);
    assert.equal(summary.dominantIntent, "TRANSACTIONAL");
    const trans = clusters.find((c) => c.intent === "TRANSACTIONAL")!;
    assert.equal(trans.count, 2);
    assert.equal(trans.top3Count, 1);
    assert.equal(trans.avgRank, 4);
    assert.equal(trans.opportunityGap, 1);
  });

  it("exports formula-safe CSV of clustered keywords", () => {
    const { clusters } = clusterTrackedKeywords([
      { id: "1", keyword: "=best bakery indore", popularity: "HIGH", rank: 3, topResults: ["Bakehouse"] },
    ]);
    const csv = formatKeywordClustersCsv(clusters);
    assert.ok(csv.includes("'=best bakery indore"));
    assert.ok(csv.includes(",COMMERCIAL,HIGH,#3,Bakehouse"));
  });
});
