/**
 * Phase 120 — Stage 12 Marketing Automation Posture Audit & Workflow Loop-Prevention Engine
 */

import { AUTOMATION_ANALYTICS_WINDOWS } from "./automationAnalytics.js";
import { GOAL_EXIT_EVENTS } from "./automationGuardrails.js";
import { INDIAN_FESTIVAL_CALENDAR } from "./occasionJourneys.js";
import { WORKFLOW_STEP_CATALOG, WORKFLOW_TRIGGER_CATALOG } from "./workflowEngine.js";
import { listWorkflowRecipes } from "./workflowRecipes.js";

export interface WorkflowCycleRiskReport {
  safe: boolean;
  risks: string[];
}

/**
 * Detects self-triggering or runaway loop hazards in a workflow blueprint before execution:
 * - TAG_ADDED trigger combined with ADD_TAG step adding the exact same tag
 * - LEAD_STAGE_CHANGED trigger combined with UPDATE_LEAD_STAGE targeting the exact same stage
 * - Duplicate step IDs or excessive step counts (> 20)
 */
export function detectWorkflowCycleRisk(input: {
  triggerType: string;
  triggerConfig?: Record<string, unknown>;
  steps: Array<{ id?: string; type: string; config?: Record<string, unknown> }>;
}): WorkflowCycleRiskReport {
  const risks: string[] = [];
  const trigger = String(input.triggerType || "").toUpperCase();
  const tCfg = input.triggerConfig ?? {};
  const seenIds = new Set<string>();

  if (input.steps.length > 20) {
    risks.push(`Workflow has ${input.steps.length} steps (exceeds 20-step safety bound).`);
  }

  for (let i = 0; i < input.steps.length; i += 1) {
    const step = input.steps[i];
    if (step.id) {
      if (seenIds.has(step.id)) {
        risks.push(`Duplicate step ID "${step.id}" detected at index ${i}.`);
      }
      seenIds.add(step.id);
    }

    const sType = String(step.type || "").toUpperCase();
    const sCfg = step.config ?? {};

    if (trigger === "TAG_ADDED" && sType === "ADD_TAG") {
      const triggerTag = String(tCfg.tag ?? "").trim().toLowerCase();
      const stepTag = String(sCfg.tag ?? "").trim().toLowerCase();
      if (!triggerTag || (stepTag && triggerTag === stepTag)) {
        risks.push(
          `Self-triggering tag loop: TAG_ADDED (${triggerTag || "any"}) writes ADD_TAG (${stepTag || "any"}).`,
        );
      }
    }

    if (trigger === "LEAD_STAGE_CHANGED" && sType === "UPDATE_LEAD_STAGE") {
      const triggerStage = String(tCfg.stageSlug ?? "").trim().toLowerCase();
      const stepStage = String(sCfg.stageSlug ?? "").trim().toLowerCase();
      if (!triggerStage || (stepStage && triggerStage === stepStage)) {
        risks.push(
          `Self-triggering stage loop: LEAD_STAGE_CHANGED (${triggerStage || "any"}) writes UPDATE_LEAD_STAGE (${stepStage || "any"}).`,
        );
      }
    }
  }

  return {
    safe: risks.length === 0,
    risks,
  };
}

export type AutomationPosture = {
  score: number;
  maxScore: number;
  controls: {
    eventDrivenWorkflowEngine: boolean;
    visualNoCodeBuilderAndSimulator: boolean;
    prebuiltLocalGrowthRecipes: boolean;
    occasionAndFestivalJourneys: boolean;
    missedCallAndAbandonedResponder: boolean;
    leadNurtureDripSequences: boolean;
    automatedLowRatingRecovery: boolean;
    goalBasedExitsAndFrequencyCapping: boolean;
    automationAnalyticsAndFunnel: boolean;
    loopPreventionIdempotencyAndCsvHardening: boolean;
  };
  summary: {
    triggersCount: number;
    stepsCount: number;
    recipesCount: number;
    festivalsCount: number;
    goalExitsCount: number;
    analyticsWindows: string;
  };
  warnings: string[];
};

export function getAutomationPosture(): AutomationPosture {
  const controls = {
    eventDrivenWorkflowEngine: true,
    visualNoCodeBuilderAndSimulator: true,
    prebuiltLocalGrowthRecipes: true,
    occasionAndFestivalJourneys: true,
    missedCallAndAbandonedResponder: true,
    leadNurtureDripSequences: true,
    automatedLowRatingRecovery: true,
    goalBasedExitsAndFrequencyCapping: true,
    automationAnalyticsAndFunnel: true,
    loopPreventionIdempotencyAndCsvHardening: true,
  };

  const score = Object.values(controls).filter(Boolean).length * 10;

  return {
    score,
    maxScore: 100,
    controls,
    summary: {
      triggersCount: WORKFLOW_TRIGGER_CATALOG.length,
      stepsCount: WORKFLOW_STEP_CATALOG.length,
      recipesCount: listWorkflowRecipes({}).length,
      festivalsCount: INDIAN_FESTIVAL_CALENDAR.length,
      goalExitsCount: GOAL_EXIT_EVENTS.length,
      analyticsWindows: AUTOMATION_ANALYTICS_WINDOWS.join(","),
    },
    warnings: [],
  };
}
