import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AGENT_TOOL_REGISTRY,
  compileAgentMemoryContext,
  computeOrchestratorSummary,
  evaluateToolApprovalPolicy,
  formatAgentProposalsCsv,
  normalizeOrchestratorConfig,
} from "./agentOrchestrator.js";

describe("Phase 121 — Agentic Orchestration Framework (Tool Registry, Memory & Approval Gates)", () => {
  it("normalizes defaults, validates tool keys, and deduplicates workspace memory", () => {
    const cfg = normalizeOrchestratorConfig({
      autonomyMode: "AUTO_LOW_AND_MEDIUM",
      maxAutoActionsPerDay: 99,
      enabledToolKeys: ["get_business_kpis", "nonexistent_tool", "launch_broadcast_blast"],
      memories: [
        { category: "GOAL", key: "Monthly Target", value: "₹5,00,000 revenue", pinned: true },
        { category: "GOAL", key: "monthly target", value: "Duplicate ignored", pinned: false },
      ],
    });
    assert.equal(cfg.autonomyMode, "AUTO_LOW_AND_MEDIUM");
    assert.equal(cfg.maxAutoActionsPerDay, 50);
    assert.deepEqual(cfg.enabledToolKeys, ["get_business_kpis", "launch_broadcast_blast"]);
    assert.equal(cfg.memories.length, 1);
    assert.equal(AGENT_TOOL_REGISTRY.length, 8);
  });

  it("always gates HIGH-risk tools and enforces autonomy mode & daily auto-budget", () => {
    const cfg = normalizeOrchestratorConfig({
      autonomyMode: "AUTO_LOW_AND_MEDIUM",
      maxAutoActionsPerDay: 2,
    });

    const highRisk = evaluateToolApprovalPolicy({
      config: cfg,
      toolKey: "launch_broadcast_blast",
      autoActionsExecutedToday: 0,
    });
    assert.equal(highRisk.allowed, true);
    assert.equal(highRisk.requiresApproval, true);

    const medAuto = evaluateToolApprovalPolicy({
      config: cfg,
      toolKey: "draft_whatsapp_campaign",
      autoActionsExecutedToday: 1,
    });
    assert.equal(medAuto.allowed, true);
    assert.equal(medAuto.requiresApproval, false);

    const budgetExhausted = evaluateToolApprovalPolicy({
      config: cfg,
      toolKey: "get_business_kpis",
      autoActionsExecutedToday: 2,
    });
    assert.equal(budgetExhausted.allowed, true);
    assert.equal(budgetExhausted.requiresApproval, true);
  });

  it("compiles pinned memories first into prompt context", () => {
    const text = compileAgentMemoryContext([
      {
        id: "m1",
        category: "PREFERENCE",
        key: "Tone",
        value: "Warm Hinglish",
        pinned: false,
        updatedAt: "2026-12-18T10:00:00Z",
      },
      {
        id: "m2",
        category: "CONSTRAINT",
        key: "Discount Cap",
        value: "Never exceed 15% off",
        pinned: true,
        updatedAt: "2026-12-17T10:00:00Z",
      },
    ]);
    assert.ok(text.startsWith("[CONSTRAINT] Discount Cap: Never exceed 15% off"));
    assert.ok(text.includes("[PREFERENCE] Tone: Warm Hinglish"));
  });

  it("computes orchestrator KPIs and neutralizes OWASP CSV formula injection", () => {
    const now = new Date("2026-12-18T08:00:00Z");
    const cfg = normalizeOrchestratorConfig({
      proposals: [
        {
          id: "prop_1",
          agentName: "Growth Copilot",
          toolKey: "draft_whatsapp_campaign",
          toolName: "Draft WhatsApp Campaign",
          riskLevel: "MEDIUM",
          title: "=CMD|' /C calc'!A0",
          rationale: "Weekend promo",
          payloadSummary: "10% off",
          status: "PENDING_APPROVAL",
          autoApproved: false,
          createdAt: now.toISOString(),
          decidedAt: null,
        },
        {
          id: "prop_2",
          agentName: "SEO Agent",
          toolKey: "get_business_kpis",
          toolName: "Read Business KPIs",
          riskLevel: "LOW",
          title: "Daily KPI check",
          rationale: "Morning scan",
          payloadSummary: "30d window",
          status: "APPROVED_EXECUTED",
          autoApproved: true,
          createdAt: now.toISOString(),
          decidedAt: now.toISOString(),
        },
      ],
    });
    const summary = computeOrchestratorSummary(cfg, now);
    assert.equal(summary.pendingApprovals, 1);
    assert.equal(summary.approvedExecuted, 1);
    assert.equal(summary.autoExecutedToday, 1);
    assert.equal(summary.approvalRatePct, 100);

    const csv = formatAgentProposalsCsv(cfg.proposals);
    assert.ok(csv.includes(`"'=CMD|' /C calc'!A0"`));
  });
});
