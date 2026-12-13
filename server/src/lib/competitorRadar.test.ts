import assert from "node:assert/strict";
import test from "node:test";
import { buildCompetitorRadar, formatCompetitorRadarCsv } from "./competitorRadar.js";

test("buildCompetitorRadar computes authority scores, market rank, and threat levels", () => {
  const report = buildCompetitorRadar({
    you: { name: "Shree Sweets", rating: 4.3, reviewCount: 40, photoCount: 4 },
    competitors: [
      { placeId: "c1", name: "Royal Mithai", rating: 4.8, reviewCount: 250, photoCount: 10, distanceKm: 0.9 },
      { placeId: "c2", name: "Corner Namkeen", rating: 3.9, reviewCount: 12, photoCount: 2, distanceKm: 1.8 },
    ],
  });

  assert.equal(report.you.totalEntities, 3);
  assert.equal(report.you.marketRank, 2);
  const royal = report.entities.find((e) => e.name === "Royal Mithai")!;
  const corner = report.entities.find((e) => e.name === "Corner Namkeen")!;
  assert.equal(royal.threatLevel, "HIGH");
  assert.equal(corner.threatLevel, "LOW");
  assert.ok(royal.authorityScore > report.you.authorityScore);
  assert.ok(report.you.authorityScore > corner.authorityScore);
});

test("buildCompetitorRadar aggregates Share-of-Voice across keywords and Geo-Grid scans", () => {
  const report = buildCompetitorRadar({
    you: { name: "Shree Sweets", rating: 4.5, reviewCount: 80, photoCount: 8 },
    competitors: [
      { placeId: "c1", name: "Royal Mithai", rating: 4.6, reviewCount: 120, photoCount: 10 },
    ],
    keywords: [
      { keyword: "sweets near me", rank: 2, topResults: ["Royal Mithai", "shree sweets", "Gupta Sweets"] },
      { keyword: "gulab jamun indore", rank: 1, topResults: ["Shree Sweets", "Royal Mithai"] },
    ],
    geoGridScans: [
      {
        keyword: "sweets near me",
        points: [
          { rank: 2, topCompetitors: ["Royal Mithai", "Shree Sweets"] },
          { rank: 5, topCompetitors: ["Royal Mithai", "Gupta Sweets"] },
        ],
      },
    ],
  });

  assert.equal(report.totalSovSlots, 9);
  assert.equal(report.shareOfVoice[0].name, "Royal Mithai");
  assert.equal(report.shareOfVoice[0].appearances, 4);
  const youSov = report.shareOfVoice.find((s) => s.isYou)!;
  assert.equal(youSov.appearances, 3);
  assert.equal(youSov.sharePct, 33.3);
  assert.equal(report.you.sovPct, 33.3);
});

test("buildCompetitorRadar computes market gaps and generates actionable playbook", () => {
  const report = buildCompetitorRadar({
    you: { name: "Indore Bakery", rating: 4.1, reviewCount: 20, photoCount: 3 },
    competitors: [
      { placeId: "c1", name: "Cake House", rating: 4.7, reviewCount: 100, photoCount: 10 },
      { placeId: "c2", name: "Bakers Den", rating: 4.5, reviewCount: 60, photoCount: 8 },
    ],
  });

  assert.equal(report.benchmarks.marketAvgReviews, 80);
  assert.equal(report.benchmarks.reviewsNeededToBeatAvg, 61);
  assert.equal(report.benchmarks.reviewsNeededToLead, 81);
  assert.equal(report.benchmarks.ratingGapToLeader, 0.6);
  assert.equal(report.benchmarks.photosGapToAvg, 6);
  assert.ok(report.playbook.length >= 3);
});

test("formatCompetitorRadarCsv escapes quotes and neutralizes spreadsheet formulas", () => {
  const report = buildCompetitorRadar({
    you: { name: "Normal Shop", rating: 4.4, reviewCount: 50, photoCount: 5 },
    competitors: [
      { placeId: "c1", name: '=HYPERLINK("bad","Evil")', rating: 4.8, reviewCount: 90, photoCount: 8 },
    ],
  });

  const csv = formatCompetitorRadarCsv(report);
  assert.ok(csv.startsWith("Rank,Business,Is You,Authority Score,Threat Level,Rating,Reviews,Photos,Distance (km),Share of Voice (%)\n"));
  assert.ok(csv.includes(`"'=HYPERLINK(""bad"",""Evil"")"`));
});
