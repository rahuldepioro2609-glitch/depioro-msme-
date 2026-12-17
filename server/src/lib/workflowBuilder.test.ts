import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildWorkflowVisualGraph,
  extractTemplateVariables,
  simulateWorkflowBlueprint,
  validateWorkflowBlueprint,
} from "./workflowBuilder.js";
import { normalizeWorkflowSteps } from "./workflowEngine.js";

describe("Phase 112 — Visual No-Code Workflow Builder Engine", () => {
  it("extracts template variables and flags unknown placeholders, trailing delays, and duplicate step IDs", () => {
    const vars = extractTemplateVariables("Hi {{contactName}}, order {{orderNumber}} from {{businessName}}!");
    assert.deepEqual(vars, ["contactName", "orderNumber", "businessName"]);

    const report = validateWorkflowBlueprint({
      triggerType: "REVIEW_RECEIVED",
      triggerConfig: {},
      steps: [
        {
          id: "s1",
          type: "SEND_WHATSAPP",
          name: "Reply",
          config: { message: "Hello {{unknownField}}!" },
        },
        {
          id: "s1",
          type: "DELAY",
          name: "Trailing Wait",
          config: { delayMinutes: 30 },
        },
      ],
    });

    assert.equal(report.valid, false);
    assert.ok(report.errors.some((e) => e.code === "DUPLICATE_STEP_ID"));
    assert.ok(report.warnings.some((w) => w.code === "UNKNOWN_TEMPLATE_VARIABLE"));
    assert.ok(report.warnings.some((w) => w.code === "TRAILING_DELAY"));
    assert.ok(report.warnings.some((w) => w.code === "UNFILTERED_REVIEW_TRIGGER"));
    assert.ok(report.score < 80);
  });

  it("projects a structured visual graph with Trigger, Action, Condition branches, and End node", () => {
    const { steps, errors } = normalizeWorkflowSteps([
      {
        id: "cond_1",
        type: "CONDITION",
        name: "High Value Check",
        config: { field: "amountInr", operator: "gte", value: 2000 },
      },
      {
        id: "wa_1",
        type: "SEND_WHATSAPP",
        name: "VIP Welcome",
        config: { message: "Welcome {{contactName}}!" },
      },
      {
        id: "wait_1",
        type: "DELAY",
        name: "Wait 2h",
        config: { delayMinutes: 120 },
      },
    ]);
    assert.equal(errors.length, 0);

    const graph = buildWorkflowVisualGraph({
      triggerType: "ORDER_PLACED",
      triggerConfig: { minAmountPaise: 100000 },
      steps,
    });

    assert.equal(graph.nodes.length, 5); // Trigger + 3 steps + End
    assert.equal(graph.nodes[0].kind, "TRIGGER");
    assert.equal(graph.nodes[0].badges[0], "Min ₹1000");
    assert.equal(graph.canvasMetrics.branchCount, 1);
    assert.equal(graph.canvasMetrics.estimatedTotalDelayMinutes, 120);
    assert.ok(graph.edges.some((e) => e.kind === "TRUE_BRANCH"));
    assert.ok(graph.edges.some((e) => e.kind === "FALSE_EXIT"));
  });

  it("simulates workflow execution in memory with rendered messages and condition short-circuiting", () => {
    const { steps } = normalizeWorkflowSteps([
      {
        id: "c1",
        type: "CONDITION",
        name: "Rating <= 3",
        config: { field: "rating", operator: "lte", value: 3 },
      },
      {
        id: "w1",
        type: "SEND_WHATSAPP",
        name: "Apology Message",
        config: { message: "Sorry {{contactName}}, {{businessName}} will make it right." },
      },
      {
        id: "n1",
        type: "CREATE_NOTIFICATION",
        name: "Alert Manager",
        config: { notificationTitle: "Low Rating", message: "{{contactName}} rated {{rating}} stars" },
      },
    ]);

    const lowRatingSim = simulateWorkflowBlueprint({
      triggerType: "REVIEW_RECEIVED",
      steps,
      businessName: "Indore Bakers",
      payload: { contactName: "Priya", rating: 2 },
    });
    assert.equal(lowRatingSim.triggerMatched, true);
    assert.equal(lowRatingSim.finalStatus, "COMPLETED");
    assert.equal(lowRatingSim.executedSteps, 3);
    assert.equal(lowRatingSim.traces[1].preview, "Sorry Priya, Indore Bakers will make it right.");

    const highRatingSim = simulateWorkflowBlueprint({
      triggerType: "REVIEW_RECEIVED",
      steps,
      businessName: "Indore Bakers",
      payload: { contactName: "Rohan", rating: 5 },
    });
    assert.equal(highRatingSim.finalStatus, "STOPPED_AT_CONDITION");
    assert.equal(highRatingSim.executedSteps, 1);
    assert.equal(highRatingSim.skippedSteps, 2);
    assert.equal(highRatingSim.traces[0].status, "CONDITION_BLOCKED");
    assert.equal(highRatingSim.traces[1].status, "SKIPPED");
  });

  it("short-circuits simulation as FILTERED_OUT when trigger filters do not match", () => {
    const { steps } = normalizeWorkflowSteps([
      {
        id: "t1",
        type: "ADD_CRM_TAG",
        name: "Tag VIP",
        config: { tag: "vip" },
      },
    ]);

    const sim = simulateWorkflowBlueprint({
      triggerType: "INVOICE_PAID",
      triggerConfig: { minAmountPaise: 500000 }, // ₹5000
      steps,
      payload: { contactName: "Karan", amountInr: 1200 },
    });

    assert.equal(sim.triggerMatched, false);
    assert.equal(sim.finalStatus, "FILTERED_OUT");
    assert.equal(sim.skippedSteps, 1);
  });
});
