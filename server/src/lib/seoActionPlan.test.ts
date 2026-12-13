import assert from "node:assert/strict";
import test from "node:test";
import {
  buildLocalSeoActionPlan,
  classifyQuadrant,
  formatSeoActionPlanMarkdown,
} from "./seoActionPlan.js";

test("classifyQuadrant maps Impact x Effort into canonical priority quadrants", () => {
  assert.equal(classifyQuadrant("HIGH", "LOW"), "QUICK_WIN");
  assert.equal(classifyQuadrant("HIGH", "MEDIUM"), "MAJOR_PROJECT");
  assert.equal(classifyQuadrant("HIGH", "HIGH"), "MAJOR_PROJECT");
  assert.equal(classifyQuadrant("MEDIUM", "LOW"), "FILL_IN");
  assert.equal(classifyQuadrant("LOW", "LOW"), "MONITOR");
});

test("buildLocalSeoActionPlan prioritizes Quick Wins across NAP, rank exits, schema, and competitors", () => {
  const plan = buildLocalSeoActionPlan({
    auditScore: 55,
    failedAuditQuickWins: [
      { key: "gbp_hours", label: "Add opening hours", tip: "Set weekly timings", pillar: "Foundation" },
    ],
    citationHealthScore: 42,
    citationNeedsFixCount: 2,
    citationMissingCount: 6,
    schemaScore: 60,
    missingSchemaKeys: ["geo", "faq"],
    trackedKeywordsCount: 3,
    top3ExitsCount: 1,
    rankDropsCount: 2,
    hasGeoGridScan: false,
    latestGeoGridSolv: null,
    reviewsNeededToBeatAvg: 18,
    photosGapToAvg: 4,
  });

  assert.ok(plan.summary.totalTasks >= 8);
  assert.ok(plan.summary.quickWinsCount >= 3);
  assert.equal(plan.tasks[0].quadrant, "QUICK_WIN");
  assert.ok(plan.tasks.some((t) => t.key === "fix_nap_drift"));
  assert.ok(plan.tasks.some((t) => t.key === "recover_top3_exits"));
  assert.ok(plan.tasks.some((t) => t.key === "complete_local_schema"));
});

test("buildLocalSeoActionPlan overlays completed task timestamps and computes completionPct", () => {
  const plan = buildLocalSeoActionPlan({
    auditScore: 85,
    failedAuditQuickWins: [],
    citationHealthScore: 90,
    citationNeedsFixCount: 0,
    citationMissingCount: 1,
    schemaScore: 90,
    missingSchemaKeys: [],
    trackedKeywordsCount: 10,
    top3ExitsCount: 0,
    rankDropsCount: 0,
    hasGeoGridScan: true,
    latestGeoGridSolv: 65,
    reviewsNeededToBeatAvg: 0,
    photosGapToAvg: 0,
    completedTasks: {
      monthly_local_seo_review: "2026-12-14T00:00:00.000Z",
    },
  });

  assert.equal(plan.summary.totalTasks, 1);
  assert.equal(plan.summary.completedTasks, 1);
  assert.equal(plan.summary.completionPct, 100);
  assert.equal(plan.summary.potentialScoreLift, 0);
  assert.equal(plan.tasks[0].completed, true);
});

test("formatSeoActionPlanMarkdown renders Week 1-4 sprint checklists with checkboxes", () => {
  const plan = buildLocalSeoActionPlan({
    auditScore: 60,
    failedAuditQuickWins: [],
    citationHealthScore: 50,
    citationNeedsFixCount: 1,
    citationMissingCount: 5,
    schemaScore: 70,
    missingSchemaKeys: ["faq"],
    trackedKeywordsCount: 2,
    top3ExitsCount: 0,
    rankDropsCount: 0,
    hasGeoGridScan: true,
    latestGeoGridSolv: 25,
    reviewsNeededToBeatAvg: 12,
    photosGapToAvg: 0,
    completedTasks: { fix_nap_drift: "2026-12-14T00:00:00.000Z" },
  });

  const md = formatSeoActionPlanMarkdown(plan, "Shree Bakery");
  assert.ok(md.includes("# Shree Bakery — 30-Day Local SEO Growth Sprint"));
  assert.ok(md.includes("## Week 1"));
  assert.ok(md.includes("- [x] **Fix NAP drift"));
  assert.ok(md.includes("- [ ] **"));
});
