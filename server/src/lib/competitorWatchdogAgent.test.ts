import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeWatchdogSummary,
  evaluateCompetitorWatchdogSignals,
  extractCompetitorRows,
  formatWatchdogAlertsCsv,
  normalizeWatchdogConfig,
} from "./competitorWatchdogAgent.js";

describe("competitorWatchdogAgent", () => {
  it("normalizes watchdog policy defaults and clamps thresholds safely", () => {
    const cfg = normalizeWatchdogConfig({
      cadence: "INVALID",
      reviewGapThreshold: 2,
      ratingGapThreshold: 5,
    });
    assert.equal(cfg.enabled, true);
    assert.equal(cfg.cadence, "WEEKLY");
    assert.equal(cfg.reviewGapThreshold, 5);
    assert.equal(cfg.ratingGapThreshold, 2);
  });

  it("extracts competitor rows cleanly and detects rating, review, rank, photo & SoLV threats", () => {
    const rivals = extractCompetitorRows([
      { name: "Rival Mart", rating: 4.8, reviewCount: 150, photoCount: 40 },
      { name: "Local Hub", rating: 4.1, reviewCount: 20, photoCount: 5 },
    ]);
    assert.equal(rivals.length, 2);

    const cfg = normalizeWatchdogConfig({ reviewGapThreshold: 20, ratingGapThreshold: 0.2 });
    const evalRes = evaluateCompetitorWatchdogSignals(
      {
        businessName: "Sharma Kirana",
        city: "Indore",
        yourRating: 4.2,
        yourReviewCount: 30,
        yourPhotoCount: 10,
        rivals,
        displacedKeywords: [{ keyword: "kirana store indore", rank: 6, leaderName: "Rival Mart" }],
        latestGeoGridSolv: 22,
      },
      cfg,
    );

    assert.equal(evalRes.rivalsAnalyzed, 2);
    assert.equal(evalRes.candidates.length, 5);
    assert.equal(evalRes.threatLevel, "CRITICAL");
    assert.ok(evalRes.defenseScore < 30);
    assert.ok(evalRes.candidates.some((c) => c.type === "RATING_OVERTAKE" && c.severity === "CRITICAL"));
    assert.ok(evalRes.candidates.some((c) => c.type === "REVIEW_SURGE" && c.toolKey === "draft_whatsapp_campaign"));
  });

  it("returns high defense score and zero alerts when workspace outperforms rivals", () => {
    const cfg = normalizeWatchdogConfig({});
    const evalRes = evaluateCompetitorWatchdogSignals(
      {
        businessName: "Top Bakery",
        city: "Jaipur",
        yourRating: 4.9,
        yourReviewCount: 220,
        yourPhotoCount: 55,
        rivals: [{ name: "Other Bakery", rating: 4.3, reviewCount: 90, photoCount: 20 }],
        displacedKeywords: [{ keyword: "bakery jaipur", rank: 1 }],
        latestGeoGridSolv: 88,
      },
      cfg,
    );

    assert.equal(evalRes.defenseScore, 100);
    assert.equal(evalRes.grade, "A+");
    assert.equal(evalRes.threatLevel, "LOW");
    assert.equal(evalRes.candidates.length, 0);

    const summary = computeWatchdogSummary(cfg, evalRes.defenseScore);
    assert.equal(summary.defenseScore, 100);
    assert.equal(summary.openAlerts, 0);
  });

  it("neutralizes OWASP spreadsheet formula injection in watchdog CSV export", () => {
    const csv = formatWatchdogAlertsCsv([
      {
        id: "wa_1",
        fingerprint: "RATING_OVERTAKE_evil",
        type: "RATING_OVERTAKE",
        severity: "CRITICAL",
        competitorName: "=HYPERLINK(\"bad\")",
        title: "+100% surge",
        evidence: "Test",
        counterMoveTitle: "@CMD",
        counterMoveAction: "Run",
        toolKey: "draft_review_replies",
        status: "OPEN",
        createdAt: "2026-12-18T10:00:00.000Z",
        updatedAt: "2026-12-18T10:00:00.000Z",
      },
    ]);
    assert.ok(csv.includes(`"'=HYPERLINK(""bad"")"`));
    assert.ok(csv.includes(`"'+100% surge"`));
    assert.ok(csv.includes(`"'@CMD"`));
  });
});
