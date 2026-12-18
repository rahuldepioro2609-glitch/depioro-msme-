/**
 * Phase 121 — Agentic Orchestration Framework Routes (/api/agents)
 */

import type { Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import {
  AGENT_AUTONOMY_MODES,
  AGENT_MEMORY_CATEGORIES,
  AGENT_ORCHESTRATOR_RULE_TYPE,
  AGENT_TOOL_REGISTRY,
  compileAgentMemoryContext,
  computeOrchestratorSummary,
  evaluateToolApprovalPolicy,
  formatAgentProposalsCsv,
  getToolByKey,
  normalizeOrchestratorConfig,
  type AgentActionProposal,
  type AgentMemoryItem,
} from "../lib/agentOrchestrator.js";
import { biz } from "../lib/auth.js";
import { HttpError, param } from "../lib/http.js";
import { requireWorkspacePermission } from "../lib/rbac.js";

export const agentOrchestratorRouter = Router();

const policyUpdateSchema = z.object({
  enabled: z.boolean().optional(),
  autonomyMode: z.enum(AGENT_AUTONOMY_MODES).optional(),
  maxAutoActionsPerDay: z.number().int().min(1).max(50).optional(),
  enabledToolKeys: z.array(z.string().trim().max(64)).max(20).optional(),
  notifyOwnerOnGate: z.boolean().optional(),
});

const memorySaveSchema = z.object({
  category: z.enum(AGENT_MEMORY_CATEGORIES),
  key: z.string().trim().min(2).max(80),
  value: z.string().trim().min(2).max(400),
  pinned: z.boolean().optional(),
});

const proposeActionSchema = z.object({
  agentName: z.string().trim().min(2).max(60).optional(),
  toolKey: z.string().trim().min(2).max(64),
  title: z.string().trim().min(2).max(120),
  rationale: z.string().trim().min(2).max(400),
  payloadSummary: z.string().trim().max(400).optional(),
});

const decideProposalSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  decisionNote: z.string().trim().max(300).optional(),
});

// GET /api/agents/orchestrator — tool registry, autonomy policy, memory & approval queue
agentOrchestratorRouter.get("/orchestrator", async (req, res) => {
  const b = biz(req);
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
  });
  const config = normalizeOrchestratorConfig(rule?.config);
  const summary = computeOrchestratorSummary(config);

  res.json({
    config: {
      enabled: config.enabled,
      autonomyMode: config.autonomyMode,
      maxAutoActionsPerDay: config.maxAutoActionsPerDay,
      enabledToolKeys: config.enabledToolKeys,
      notifyOwnerOnGate: config.notifyOwnerOnGate,
    },
    summary,
    toolRegistry: AGENT_TOOL_REGISTRY,
    memoryCategories: AGENT_MEMORY_CATEGORIES,
    memories: config.memories,
    compiledMemoryPreview: compileAgentMemoryContext(config.memories),
    proposals: config.proposals.slice(0, 60),
  });
});

// PUT /api/agents/orchestrator/policy — update autonomy mode, daily auto budget & enabled tools
agentOrchestratorRouter.put(
  "/orchestrator/policy",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const body = policyUpdateSchema.parse(req.body ?? {});
    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
    });
    const current = normalizeOrchestratorConfig(existing?.config);
    const merged = normalizeOrchestratorConfig({ ...current, ...body });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: AGENT_ORCHESTRATOR_RULE_TYPE,
        enabled: merged.enabled,
        config: merged as unknown as Prisma.InputJsonValue,
      },
      update: {
        enabled: merged.enabled,
        config: merged as unknown as Prisma.InputJsonValue,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "AGENT_ORCHESTRATOR_POLICY_UPDATED",
        targetType: "AutomationRule",
        meta: {
          enabled: merged.enabled,
          autonomyMode: merged.autonomyMode,
          maxAutoActionsPerDay: merged.maxAutoActionsPerDay,
          enabledToolsCount: merged.enabledToolKeys.length,
        },
        ip: req.ip,
      },
    });

    res.json({ config: merged });
  },
);

// POST /api/agents/orchestrator/memory — add or update a persistent workspace agent memory fact
agentOrchestratorRouter.post(
  "/orchestrator/memory",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const body = memorySaveSchema.parse(req.body ?? {});
    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
    });
    const current = normalizeOrchestratorConfig(existing?.config);
    const nowIso = new Date().toISOString();
    const entry: AgentMemoryItem = {
      id: `mem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      category: body.category,
      key: body.key,
      value: body.value,
      pinned: Boolean(body.pinned),
      updatedAt: nowIso,
    };

    const filtered = current.memories.filter(
      (m) => m.key.toLowerCase() !== body.key.toLowerCase(),
    );
    const nextConfig = normalizeOrchestratorConfig({
      ...current,
      memories: [entry, ...filtered],
    });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: AGENT_ORCHESTRATOR_RULE_TYPE,
        enabled: nextConfig.enabled,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
      update: { config: nextConfig as unknown as Prisma.InputJsonValue },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "AGENT_MEMORY_SAVED",
        targetType: "AutomationRule",
        meta: { category: entry.category, key: entry.key, pinned: entry.pinned },
        ip: req.ip,
      },
    });

    res.status(201).json({ memory: entry, memoriesCount: nextConfig.memories.length });
  },
);

// DELETE /api/agents/orchestrator/memory/:memoryId — remove a memory entry
agentOrchestratorRouter.delete(
  "/orchestrator/memory/:memoryId",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const memoryId = param(req, "memoryId");
    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
    });
    const current = normalizeOrchestratorConfig(existing?.config);
    const remaining = current.memories.filter((m) => m.id !== memoryId);
    if (remaining.length === current.memories.length) {
      throw new HttpError(404, "Agent memory entry not found");
    }

    const nextConfig = normalizeOrchestratorConfig({ ...current, memories: remaining });
    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: AGENT_ORCHESTRATOR_RULE_TYPE,
        enabled: nextConfig.enabled,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
      update: { config: nextConfig as unknown as Prisma.InputJsonValue },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "AGENT_MEMORY_DELETED",
        targetType: "AutomationRule",
        meta: { memoryId },
        ip: req.ip,
      },
    });

    res.json({ ok: true });
  },
);

// POST /api/agents/orchestrator/propose — evaluate an agent tool call through approval gates
agentOrchestratorRouter.post(
  "/orchestrator/propose",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const body = proposeActionSchema.parse(req.body ?? {});
    const tool = getToolByKey(body.toolKey);
    if (!tool) throw new HttpError(400, `Unknown agent tool "${body.toolKey}"`);

    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
    });
    const current = normalizeOrchestratorConfig(existing?.config);
    const summary = computeOrchestratorSummary(current);
    const gate = evaluateToolApprovalPolicy({
      config: current,
      toolKey: tool.key,
      autoActionsExecutedToday: summary.autoExecutedToday,
    });
    if (!gate.allowed) throw new HttpError(403, gate.reason);

    const now = new Date();
    const nowIso = now.toISOString();
    const proposal: AgentActionProposal = {
      id: `prop_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      agentName: body.agentName || "Growth Copilot",
      toolKey: tool.key,
      toolName: tool.name,
      riskLevel: tool.riskLevel,
      title: body.title,
      rationale: body.rationale,
      payloadSummary: body.payloadSummary || "",
      status: gate.requiresApproval ? "PENDING_APPROVAL" : "APPROVED_EXECUTED",
      autoApproved: !gate.requiresApproval,
      decisionNote: gate.requiresApproval ? undefined : gate.reason,
      createdAt: nowIso,
      decidedAt: gate.requiresApproval ? null : nowIso,
    };

    const nextConfig = normalizeOrchestratorConfig({
      ...current,
      proposals: [proposal, ...current.proposals].slice(0, 200),
    });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: AGENT_ORCHESTRATOR_RULE_TYPE,
        enabled: nextConfig.enabled,
        lastRunAt: now,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
      update: {
        lastRunAt: now,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
    });

    if (gate.requiresApproval && current.notifyOwnerOnGate) {
      await prisma.notification.create({
        data: {
          businessId: b.id,
          title: `Approval needed: ${proposal.title}`,
          body: `${proposal.agentName} requested ${tool.name} (${tool.riskLevel} risk).`,
          type: "INFO",
          link: "/ai?tab=assistant",
        },
      });
    }

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: gate.requiresApproval ? "AGENT_ACTION_GATED" : "AGENT_ACTION_AUTO_EXECUTED",
        targetType: "AutomationRule",
        meta: {
          proposalId: proposal.id,
          toolKey: tool.key,
          riskLevel: tool.riskLevel,
          autoApproved: proposal.autoApproved,
        },
        ip: req.ip,
      },
    });

    res.status(201).json({ proposal, gate });
  },
);

// POST /api/agents/orchestrator/proposals/:proposalId/decide — approve or reject a gated action
agentOrchestratorRouter.post(
  "/orchestrator/proposals/:proposalId/decide",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const proposalId = param(req, "proposalId");
    const body = decideProposalSchema.parse(req.body ?? {});

    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
    });
    const current = normalizeOrchestratorConfig(existing?.config);
    const target = current.proposals.find((p) => p.id === proposalId);
    if (!target) throw new HttpError(404, "Agent proposal not found");
    if (target.status !== "PENDING_APPROVAL") {
      throw new HttpError(400, "Proposal has already been decided.");
    }

    const nowIso = new Date().toISOString();
    const nextStatus = body.decision === "APPROVE" ? "APPROVED_EXECUTED" : "REJECTED";
    const updatedProposals = current.proposals.map((p) =>
      p.id === proposalId
        ? {
            ...p,
            status: nextStatus as AgentActionProposal["status"],
            decidedAt: nowIso,
            decisionNote:
              body.decisionNote ||
              (body.decision === "APPROVE" ? "Approved by workspace owner/manager." : "Rejected."),
          }
        : p,
    );

    const nextConfig = normalizeOrchestratorConfig({ ...current, proposals: updatedProposals });
    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: AGENT_ORCHESTRATOR_RULE_TYPE,
        enabled: nextConfig.enabled,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
      update: { config: nextConfig as unknown as Prisma.InputJsonValue },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: body.decision === "APPROVE" ? "AGENT_PROPOSAL_APPROVED" : "AGENT_PROPOSAL_REJECTED",
        targetType: "AutomationRule",
        meta: { proposalId, toolKey: target.toolKey, decision: body.decision },
        ip: req.ip,
      },
    });

    res.json({ ok: true, status: nextStatus });
  },
);

// GET /api/agents/orchestrator/export — OWASP formula-safe CSV export of agent action proposals
agentOrchestratorRouter.get("/orchestrator/export", async (req, res) => {
  const b = biz(req);
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
  });
  const config = normalizeOrchestratorConfig(rule?.config);
  const csv = formatAgentProposalsCsv(config.proposals);

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-agent-proposals.csv"');
  res.send(csv);
});
