import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateWorkflowBlueprint } from "./workflowBuilder.js";
import {
  inferVerticalFromBusinessCategory,
  listWorkflowRecipes,
  materializeWorkflowRecipe,
  summarizeRecipeCatalog,
  WORKFLOW_RECIPES,
} from "./workflowRecipes.js";

describe("Phase 113 — Prebuilt Local Growth Recipes Engine", () => {
  it("validates every prebuilt recipe cleanly with zero blueprint errors", () => {
    assert.ok(WORKFLOW_RECIPES.length >= 8);
    for (const recipe of WORKFLOW_RECIPES) {
      const report = validateWorkflowBlueprint({
        triggerType: recipe.triggerType,
        triggerConfig: recipe.triggerConfig,
        steps: recipe.steps,
      });
      assert.equal(report.valid, true, `Recipe ${recipe.key} failed validation: ${JSON.stringify(report.errors)}`);
      assert.equal(report.errors.length, 0);
      assert.ok(report.score >= 70, `Recipe ${recipe.key} score too low: ${report.score}`);
    }
  });

  it("filters by category, vertical, and search while flagging installed and recommended items", () => {
    assert.equal(inferVerticalFromBusinessCategory("Dental Clinic"), "SALON_CLINIC");
    assert.equal(inferVerticalFromBusinessCategory("Sweet Shop & Cafe"), "RESTAURANT");

    const all = listWorkflowRecipes({
      businessCategory: "Electronics Retail Store",
      installedWorkflowNames: ["Instant Lead Welcome & Speed-to-Lead"],
    });
    const instant = all.find((r) => r.key === "instant_lead_welcome_speed_to_lead");
    assert.ok(instant);
    assert.equal(instant.alreadyInstalled, true);
    assert.equal(instant.recommendedForVertical, true);

    const reputationOnly = listWorkflowRecipes({ category: "REPUTATION" });
    assert.ok(reputationOnly.length >= 2);
    assert.ok(reputationOnly.every((r) => r.category === "REPUTATION"));

    const khataSearch = listWorkflowRecipes({ search: "khata" });
    assert.equal(khataSearch.length, 1);
    assert.equal(khataSearch[0].key, "khata_due_polite_reminder");
  });

  it("materializes recipes with Hinglish, English, and Hindi localization and custom activation status", () => {
    const enDraft = materializeWorkflowRecipe("instant_lead_welcome_speed_to_lead", {
      language: "ENGLISH",
      customName: "My Speed-to-Lead Flow",
      activateImmediately: false,
    });
    assert.ok(enDraft);
    assert.equal(enDraft.name, "My Speed-to-Lead Flow");
    assert.equal(enDraft.status, "DRAFT");
    assert.equal(enDraft.validation.valid, true);
    assert.ok(String(enDraft.steps[0].config.message).includes("Hello {{contactName}}"));

    const hiActive = materializeWorkflowRecipe("low_rating_service_recovery", {
      language: "HINDI",
      activateImmediately: true,
    });
    assert.ok(hiActive);
    assert.equal(hiActive.status, "ACTIVE");
    assert.equal(hiActive.respectQuietHours, false);
    const waStep = hiActive.steps.find((s) => s.id === "apology_wa");
    assert.ok(waStep && String(waStep.config.message).includes("खेद"));
  });

  it("returns null for unknown recipe keys and summarizes catalog breakdowns", () => {
    assert.equal(materializeWorkflowRecipe("non_existent_recipe"), null);

    const list = listWorkflowRecipes({
      installedWorkflowNames: ["Post-Invoice 5-Star Review Booster"],
    });
    const summary = summarizeRecipeCatalog(list);
    assert.equal(summary.totalRecipes, WORKFLOW_RECIPES.length);
    assert.equal(summary.installedCount, 1);
    assert.ok(summary.byCategory.REPUTATION >= 2);
    assert.ok(summary.byCategory.LEAD_CONVERSION >= 2);
  });
});
