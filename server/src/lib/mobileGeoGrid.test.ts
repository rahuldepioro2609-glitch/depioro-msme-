import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildMobileDeepLink, buildRoutePath, parseMobileDeepLink } from "@depioro/shared";
import {
  getRankHeatColor,
  getThreatBadgeStyle,
  normalizeGridSize,
  normalizeRadiusKm,
  summarizeRadarLead,
} from "./mobileGeoGrid.js";

describe("mobileGeoGrid helpers (Phase 166)", () => {
  it("normalizes grid sizes and radius bounds safely", () => {
    assert.equal(normalizeGridSize(3), 3);
    assert.equal(normalizeGridSize("5"), 5);
    assert.equal(normalizeGridSize(7), 7);
    assert.equal(normalizeGridSize(9), 3);
    assert.equal(normalizeGridSize(null), 3);

    assert.equal(normalizeRadiusKm(0), 5);
    assert.equal(normalizeRadiusKm(-3), 5);
    assert.equal(normalizeRadiusKm(10.4), 10);
    assert.equal(normalizeRadiusKm(99), 25);
  });

  it("maps ranks to semantic heatmap colors", () => {
    assert.equal(getRankHeatColor(1).label, "Top 3");
    assert.equal(getRankHeatColor(3).bg, "#16a34a");
    assert.equal(getRankHeatColor(5).label, "4–10");
    assert.equal(getRankHeatColor(15).label, "11–20");
    assert.equal(getRankHeatColor(25).label, "20+");
    assert.equal(getRankHeatColor(null).label, "20+");
  });

  it("maps threat levels to readable badges", () => {
    assert.equal(getThreatBadgeStyle("HIGH").label, "High threat");
    assert.equal(getThreatBadgeStyle("MEDIUM").label, "Medium");
    assert.equal(getThreatBadgeStyle("LOW").label, "Low");
    assert.equal(getThreatBadgeStyle(null).label, "Low");
  });

  it("summarizes radar competitive gap concisely", () => {
    assert.ok(
      summarizeRadarLead({
        marketRank: 3,
        totalEntities: 6,
        reviewsNeededToBeatAvg: 12,
        photosGapToAvg: 4,
      }).includes("+12 reviews"),
    );
    assert.ok(
      summarizeRadarLead({
        marketRank: 2,
        totalEntities: 5,
        reviewsNeededToBeatAvg: 0,
        photosGapToAvg: 3,
      }).includes("3+ photos"),
    );
    assert.ok(
      summarizeRadarLead({
        marketRank: 1,
        totalEntities: 5,
        reviewsNeededToBeatAvg: 0,
        photosGapToAvg: 0,
      }).includes("Ahead of local average"),
    );
  });

  it("parses and builds geoGrid deep links with encoded params", () => {
    const route = {
      name: "geoGrid" as const,
      keyword: "best salon indore",
      gridSize: 5 as const,
      radiusKm: 10,
    };
    const path = buildRoutePath({ route });
    assert.equal(path, "/geogrid?keyword=best%20salon%20indore&gridSize=5&radiusKm=10");

    const parsed = parseMobileDeepLink(buildMobileDeepLink({ route }, "scheme"));
    assert.ok(parsed);
    assert.equal(parsed.kind, "route");
    assert.equal(parsed.tab, "home");
    assert.deepEqual(parsed.route, route);

    const alias = parseMobileDeepLink("/heatmap?gridSize=7");
    assert.ok(alias);
    assert.deepEqual(alias.route, { name: "geoGrid", gridSize: 7 });
  });
});
