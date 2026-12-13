import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeGeoGridMetrics,
  formatGeoGridCsv,
  generateGeoGridPoints,
  simulateGeoGridRank,
} from "./geoGrid.js";

describe("geoGrid", () => {
  it("generates an exact N×N coordinate mesh centered on the shop with accurate edge distances", () => {
    const pts = generateGeoGridPoints({
      centerLat: 22.7196,
      centerLng: 75.8577,
      gridSize: 3,
      radiusKm: 5,
    });

    assert.equal(pts.length, 9);
    const center = pts.find((p) => p.isCenter);
    assert.ok(center);
    assert.equal(center.row, 1);
    assert.equal(center.col, 1);
    assert.equal(center.distanceKm, 0);

    // North center (row 0, col 1) should be ~5 km north of center
    const north = pts.find((p) => p.row === 0 && p.col === 1)!;
    assert.ok(north.lat > center.lat);
    assert.ok(north.distanceKm >= 4.9 && north.distanceKm <= 5.1);

    // East center (row 1, col 2) should be ~5 km east of center
    const east = pts.find((p) => p.row === 1 && p.col === 2)!;
    assert.ok(east.lng > center.lng);
    assert.ok(east.distanceKm >= 4.9 && east.distanceKm <= 5.1);
  });

  it("computes SoLV %, ARP, ATRP, and visibilityGrade accurately across mixed ranks", () => {
    const metrics = computeGeoGridMetrics([
      { rank: 1 },
      { rank: 2 },
      { rank: 3 },
      { rank: 6 },
      { rank: 12 },
      { rank: null },
    ]);

    assert.equal(metrics.totalPoints, 6);
    assert.equal(metrics.top3Count, 3);
    assert.equal(metrics.top10Count, 4);
    assert.equal(metrics.unrankedCount, 1);
    assert.equal(metrics.solv, 50); // 3/6 = 50%
    assert.equal(metrics.arp, 4.8); // (1+2+3+6+12)/5 = 4.8
    assert.equal(metrics.atrp, 7.5); // (1+2+3+6+12+21)/6 = 7.5
    assert.equal(metrics.visibilityGrade, "COMPETITIVE");
  });

  it("produces deterministic distance-decay simulated ranks with center strength", () => {
    const pts = generateGeoGridPoints({
      centerLat: 22.7196,
      centerLng: 75.8577,
      gridSize: 5,
      radiusKm: 5,
    });
    const center = pts.find((p) => p.isCenter)!;
    const r1 = simulateGeoGridRank("grocery store indore", center, 5, "Indore Fresh");
    const r2 = simulateGeoGridRank("grocery store indore", center, 5, "Indore Fresh");
    assert.deepEqual(r1, r2);
    assert.ok(r1.rank != null && r1.rank <= 3);
    assert.equal(r1.topCompetitors.length, 3);
  });

  it("exports formula-safe RFC-4180 CSV with 20+ notation for unranked pins", () => {
    const csv = formatGeoGridCsv({
      keyword: "=best cafe",
      gridSize: 3,
      radiusKm: 3,
      points: [
        {
          row: 0,
          col: 0,
          lat: 22.72,
          lng: 75.85,
          distanceKm: 3,
          isCenter: false,
          rank: null,
          topCompetitors: ["Cafe A", "Cafe B"],
        },
      ],
    });
    assert.ok(csv.includes("'=best cafe"));
    assert.ok(csv.includes(",20+,"));
    assert.ok(csv.includes("Cafe A | Cafe B"));
  });
});
