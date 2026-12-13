import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  aggregatePortfolioHealth,
  buildIndianCitationChecklist,
  evaluateLocationHealth,
} from "./gbpMonitor.js";

describe("gbpMonitor", () => {
  it("scores a fully connected, active, and clean GBP location as HEALTHY", () => {
    const report = evaluateLocationHealth({
      id: "biz-1",
      name: "Indore Fresh Mart",
      branchLabel: "Vijay Nagar",
      city: "Indore",
      phone: "+91 98260 11111",
      address: "AB Road, Vijay Nagar",
      category: "Grocery Store",
      hasRefreshToken: true,
      gbpLocation: "locations/123",
      gbpLocationTitle: "Indore Fresh Mart - Vijay Nagar",
      hasBusinessHours: true,
      specialHoursCount: 2,
      recentPosts30d: 3,
      failedPosts: 0,
      mediaCount: 5,
      failedMedia: 0,
      unansweredQuestions: 0,
      totalReviews: 12,
      unrepliedReviews: 0,
      activeProducts: 15,
    });

    assert.equal(report.score, 100);
    assert.equal(report.status, "HEALTHY");
    assert.equal(report.alerts.length, 0);
  });

  it("flags critical disconnection and failed post/media/Q&A alerts on an unhealthy branch", () => {
    const report = evaluateLocationHealth({
      id: "biz-2",
      name: "Indore Fresh Mart",
      city: "",
      phone: "",
      address: "",
      category: "",
      hasRefreshToken: false,
      gbpLocation: null,
      hasBusinessHours: false,
      specialHoursCount: 0,
      recentPosts30d: 0,
      failedPosts: 2,
      mediaCount: 0,
      failedMedia: 1,
      unansweredQuestions: 3,
      totalReviews: 5,
      unrepliedReviews: 2,
      activeProducts: 0,
    });

    assert.equal(report.status, "AT_RISK");
    const codes = report.alerts.map((a) => a.code);
    assert.ok(codes.includes("DISCONNECTED"));
    assert.ok(codes.includes("FAILED_POSTS"));
    assert.ok(codes.includes("FAILED_MEDIA"));
    assert.ok(codes.includes("UNANSWERED_QA"));
    assert.ok(codes.includes("UNREPLIED_REVIEWS"));
    assert.ok(codes.includes("NAP_INCOMPLETE"));
  });

  it("aggregates multi-location portfolio metrics and sorts lowest-health branches first", () => {
    const healthy = evaluateLocationHealth({
      id: "b-high",
      name: "Main Branch",
      phone: "9999999999",
      city: "Indore",
      category: "Cafe",
      hasRefreshToken: true,
      gbpLocation: "locations/1",
      hasBusinessHours: true,
      specialHoursCount: 1,
      recentPosts30d: 2,
      failedPosts: 0,
      mediaCount: 4,
      failedMedia: 0,
      unansweredQuestions: 0,
      totalReviews: 4,
      unrepliedReviews: 0,
      activeProducts: 6,
    });
    const atRisk = evaluateLocationHealth({
      id: "b-low",
      name: "Palasia Branch",
      phone: "9999999999",
      city: "Indore",
      category: "Cafe",
      hasRefreshToken: false,
      gbpLocation: null,
      hasBusinessHours: false,
      specialHoursCount: 0,
      recentPosts30d: 0,
      failedPosts: 1,
      mediaCount: 0,
      failedMedia: 0,
      unansweredQuestions: 1,
      totalReviews: 2,
      unrepliedReviews: 1,
      activeProducts: 0,
    });

    const { portfolio, sortedLocations } = aggregatePortfolioHealth([healthy, atRisk]);
    assert.equal(portfolio.totalLocations, 2);
    assert.equal(portfolio.connectedCount, 1);
    assert.equal(portfolio.healthyCount, 1);
    assert.equal(portfolio.atRiskCount, 1);
    assert.ok(portfolio.criticalAlerts >= 2);
    assert.equal(sortedLocations[0].businessId, "b-low");
  });

  it("builds an Indian local citation checklist with canonical NAP snippet and directory readiness", () => {
    const storeUrl = ["https", "://", "depioro.example", "/s/fresh"].join("");
    const result = buildIndianCitationChecklist({
      name: "Indore Fresh Mart",
      phone: "+91 98260 11111",
      address: "AB Road",
      city: "Indore",
      pincode: "452010",
      category: "Grocery",
      websiteUrl: null,
      storeUrl,
      gbpConnected: true,
      hasGoogleMapsUrl: true,
      hasWhatsappNumber: false,
    });

    assert.equal(result.napReady, true);
    assert.equal(result.missingFields.length, 0);
    assert.equal(result.directories.length, 6);
    assert.equal(result.directories.find((d) => d.id === "gbp")?.status, "LINKED");
    assert.equal(result.directories.find((d) => d.id === "justdial")?.status, "READY_TO_LIST");
    assert.ok(result.copySnippet.includes("Indore Fresh Mart"));
    assert.ok(result.copySnippet.includes("452010"));
  });
});
