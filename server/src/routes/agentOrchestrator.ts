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
import {
  AGENT_COPILOT_HISTORY_RULE_TYPE,
  COPILOT_BRIEFING_PROMPTS,
  buildCopilotLiveContext,
  formatCopilotTranscriptCsv,
  generateGroundedCopilotAnswer,
  normalizeCopilotHistory,
  type CopilotTurn,
} from "../lib/growthCopilot.js";
import {
  SEO_AGENT_CADENCES,
  SEO_AGENT_FOCUS_AREAS,
  SEO_AGENT_RULE_TYPE,
  computeSeoAgentSummary,
  evaluateLocalSeoSignals,
  formatSeoAgentActionsCsv,
  normalizeSeoAgentConfig,
  type SeoAgentAction,
  type SeoAgentRun,
} from "../lib/autonomousSeoAgent.js";
import {
  REPUTATION_AGENT_RULE_TYPE,
  REPUTATION_LANGUAGES,
  REPUTATION_TONES,
  computeReputationAgentSummary,
  evaluateReputationAgentSignals,
  formatReputationAgentCsv,
  normalizeReputationAgentConfig,
  type ReputationAgentItem,
  type ReputationAgentRun,
} from "../lib/autonomousReputationAgent.js";
import {
  CAMPAIGN_AGENT_CHANNELS,
  CAMPAIGN_AGENT_LANGUAGES,
  CAMPAIGN_AGENT_RULE_TYPE,
  CAMPAIGN_AGENT_WEEKDAYS,
  computeCampaignAgentSummary,
  computeIsoWeekKey,
  formatCampaignProposalsCsv,
  generateWeeklyCampaignProposals,
  normalizeCampaignAgentConfig,
  type CampaignAgentRun,
  type WeeklyCampaignProposal,
} from "../lib/autonomousCampaignAgent.js";
import {
  WATCHDOG_AGENT_RULE_TYPE,
  WATCHDOG_CADENCES,
  computeWatchdogSummary,
  evaluateCompetitorWatchdogSignals,
  extractCompetitorRows,
  formatWatchdogAlertsCsv,
  normalizeWatchdogConfig,
  type WatchdogAlert,
  type WatchdogScanRun,
} from "../lib/competitorWatchdogAgent.js";
import {
  buildExecutiveBiDashboard,
  formatExecutiveBiCsv,
  normalizeBiWindow,
  toIstDateKey,
  type BiDailyPoint,
  type BiWindowDays,
} from "../lib/executiveBiDashboard.js";
import {
  EXEC_REPORT_CADENCES,
  EXEC_REPORT_LANGUAGES,
  EXEC_REPORT_RULE_TYPE,
  EXEC_REPORT_WEEKDAYS,
  formatExecReportHistoryCsv,
  normalizeExecReportConfig,
  renderExecutiveReportEmail,
  renderExecutiveReportHtml,
  renderExecutiveReportWhatsApp,
  type ExecReportDeliveryRecord,
} from "../lib/executiveReportDispatch.js";
import {
  ANOMALY_DETECTION_RULE_TYPE,
  ANOMALY_SENSITIVITIES,
  computeAnomalySummary,
  evaluateWorkspaceAnomalies,
  formatAnomaliesCsv,
  normalizeAnomalyConfig,
  type AnomalyAlert,
  type AnomalyScanRun,
} from "../lib/anomalyDetection.js";
import {
  AI_EVAL_HARNESS_RULE_TYPE,
  AI_EVAL_SUITES,
  formatAiEvalHistoryCsv,
  getAgentsBiPosture,
  normalizeAiEvalConfig,
  runAiEvaluationBenchmark,
} from "../lib/aiEvaluationHarness.js";
import { email } from "../providers/email.js";
import { whatsapp } from "../providers/whatsapp.js";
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

// ── Phase 122: DEPIORO Growth Copilot (Live Metrics, Reviews & Leads) ─────────

const copilotAskSchema = z.object({
  question: z.string().trim().min(2).max(500),
  language: z.enum(["HINGLISH", "ENGLISH"]).optional(),
});

async function loadLiveCopilotContext(businessId: string, businessName: string) {
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);

  const [
    invoices,
    orders,
    customers,
    reviews,
    leads,
    keywords,
    activeWorkflowsCount,
    orchestratorRule,
  ] = await Promise.all([
    prisma.invoice.findMany({
      where: { businessId, status: "PAID", updatedAt: { gte: sixtyDaysAgo } },
      select: { total: true, updatedAt: true },
      take: 2000,
    }),
    prisma.order.findMany({
      where: { businessId, status: { not: "CANCELLED" }, createdAt: { gte: sixtyDaysAgo } },
      select: { total: true, createdAt: true },
      take: 2000,
    }),
    prisma.customer.findMany({
      where: { businessId },
      select: { balance: true },
      take: 3000,
    }),
    prisma.googleReview.findMany({
      where: { businessId },
      select: { author: true, rating: true, text: true, repliedAt: true },
      orderBy: { createdAt: "desc" },
      take: 500,
    }),
    prisma.crmLead.findMany({
      where: { businessId },
      select: {
        name: true,
        status: true,
        temperature: true,
        estimatedValuePaise: true,
        source: true,
        nextFollowUpAt: true,
        updatedAt: true,
      },
      take: 1000,
    }),
    prisma.keywordRank.findMany({
      where: { businessId },
      select: { rank: true },
      take: 100,
    }),
    prisma.marketingWorkflow.count({
      where: { businessId, status: "ACTIVE" },
    }),
    prisma.automationRule.findUnique({
      where: { businessId_type: { businessId, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
    }),
  ]);

  let revenue30dPaise = 0;
  let revenuePrev30dPaise = 0;
  let paidInvoices30d = 0;
  for (const inv of invoices) {
    if (inv.updatedAt.getTime() >= thirtyDaysAgo.getTime()) {
      revenue30dPaise += inv.total;
      paidInvoices30d += 1;
    } else {
      revenuePrev30dPaise += inv.total;
    }
  }

  let orders30d = 0;
  for (const ord of orders) {
    if (ord.createdAt.getTime() >= thirtyDaysAgo.getTime()) {
      revenue30dPaise += ord.total;
      orders30d += 1;
    } else {
      revenuePrev30dPaise += ord.total;
    }
  }

  let khataDuePaise = 0;
  let customersWithDueCount = 0;
  for (const cust of customers) {
    if (cust.balance > 0) {
      khataDuePaise += cust.balance;
      customersWithDueCount += 1;
    }
  }

  const orchConfig = normalizeOrchestratorConfig(orchestratorRule?.config);
  const orchSummary = computeOrchestratorSummary(orchConfig);

  return buildCopilotLiveContext({
    businessName,
    revenue30dPaise,
    revenuePrev30dPaise,
    paidInvoices30d,
    orders30d,
    khataDuePaise,
    customersWithDueCount,
    totalCustomers: customers.length,
    reviews: reviews.map((r) => ({
      reviewer: r.author,
      rating: r.rating,
      comment: r.text,
      repliedAt: r.repliedAt,
    })),
    leads,
    keywords,
    activeWorkflowsCount,
    memoryCount: orchConfig.memories.length,
    compiledMemory: compileAgentMemoryContext(orchConfig.memories),
    pendingApprovalsCount: orchSummary.pendingApprovals,
    now,
  });
}

// GET /api/agents/copilot/context — live grounded workspace snapshot & starter prompts
agentOrchestratorRouter.get("/copilot/context", async (req, res) => {
  const b = biz(req);
  const context = await loadLiveCopilotContext(b.id, b.name);
  res.json({
    context,
    prompts: COPILOT_BRIEFING_PROMPTS,
  });
});

// GET /api/agents/copilot/history — persisted Growth Copilot Q&A turns
agentOrchestratorRouter.get("/copilot/history", async (req, res) => {
  const b = biz(req);
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: AGENT_COPILOT_HISTORY_RULE_TYPE } },
  });
  const turns = normalizeCopilotHistory(rule?.config);
  res.json({ turns });
});

// POST /api/agents/copilot/ask — ask Growth Copilot over live metrics, reviews & leads
agentOrchestratorRouter.post("/copilot/ask", async (req, res) => {
  const b = biz(req);
  const body = copilotAskSchema.parse(req.body ?? {});
  const context = await loadLiveCopilotContext(b.id, b.name);
  const result = generateGroundedCopilotAnswer({
    question: body.question,
    language: body.language,
    context,
  });

  const now = new Date();
  const turn: CopilotTurn = {
    id: `cop_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    question: body.question,
    language: body.language ?? "HINGLISH",
    intent: result.intent,
    answer: result.answer,
    citations: result.citations,
    recommendedActions: result.recommendedActions,
    followUps: result.followUps,
    createdAt: now.toISOString(),
  };

  const existing = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: AGENT_COPILOT_HISTORY_RULE_TYPE } },
  });
  const prevTurns = normalizeCopilotHistory(existing?.config);
  const nextTurns = [turn, ...prevTurns].slice(0, 50);

  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId: b.id, type: AGENT_COPILOT_HISTORY_RULE_TYPE } },
    create: {
      businessId: b.id,
      type: AGENT_COPILOT_HISTORY_RULE_TYPE,
      enabled: true,
      lastRunAt: now,
      config: { turns: nextTurns } as unknown as Prisma.InputJsonValue,
    },
    update: {
      lastRunAt: now,
      config: { turns: nextTurns } as unknown as Prisma.InputJsonValue,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "AGENT_COPILOT_ASKED",
      targetType: "AutomationRule",
      meta: { intent: turn.intent, language: turn.language, citations: turn.citations.length },
      ip: req.ip,
    },
  });

  res.status(201).json({ turn, context });
});

// DELETE /api/agents/copilot/history — clear Growth Copilot history
agentOrchestratorRouter.delete(
  "/copilot/history",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: AGENT_COPILOT_HISTORY_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: AGENT_COPILOT_HISTORY_RULE_TYPE,
        enabled: true,
        config: { turns: [] } as unknown as Prisma.InputJsonValue,
      },
      update: {
        config: { turns: [] } as unknown as Prisma.InputJsonValue,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "AGENT_COPILOT_HISTORY_CLEARED",
        targetType: "AutomationRule",
        ip: req.ip,
      },
    });

    res.json({ ok: true });
  },
);

// GET /api/agents/copilot/export — OWASP formula-safe CSV export of Growth Copilot transcript
agentOrchestratorRouter.get("/copilot/export", async (req, res) => {
  const b = biz(req);
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: AGENT_COPILOT_HISTORY_RULE_TYPE } },
  });
  const turns = normalizeCopilotHistory(rule?.config);
  const csv = formatCopilotTranscriptCsv(turns);

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-growth-copilot.csv"');
  res.send(csv);
});

// ── Phase 123: Autonomous Local SEO Agent ─────────────────────────────────────

const seoConfigUpdateSchema = z.object({
  enabled: z.boolean().optional(),
  cadence: z.enum(SEO_AGENT_CADENCES).optional(),
  autoQueueLowRisk: z.boolean().optional(),
  maxRecommendationsPerRun: z.number().int().min(1).max(10).optional(),
  targetCity: z.string().trim().max(80).optional(),
  focusAreas: z.array(z.enum(SEO_AGENT_FOCUS_AREAS)).min(1).max(5).optional(),
});

async function loadLiveLocalSeoSignals(businessId: string, businessName: string, city: string) {
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const [posts, photosCount, keywords, citations, reviews, latestGeo] = await Promise.all([
    prisma.googlePost.findMany({
      where: { businessId },
      select: { createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.googleMedia.count({ where: { businessId } }),
    prisma.keywordRank.findMany({
      where: { businessId },
      select: { keyword: true, rank: true },
      take: 100,
    }),
    prisma.localCitation.findMany({
      where: { businessId },
      select: { directoryName: true, status: true, napScore: true },
      take: 50,
    }),
    prisma.googleReview.findMany({
      where: { businessId },
      select: { rating: true, repliedAt: true },
      take: 500,
    }),
    prisma.geoGridScan.findFirst({
      where: { businessId },
      orderBy: { createdAt: "desc" },
      select: { solv: true, keyword: true },
    }),
  ]);

  const latestPostAt = posts[0]?.createdAt ?? null;
  const daysSinceLastGbpPost = latestPostAt
    ? Math.max(0, Math.floor((now.getTime() - latestPostAt.getTime()) / (24 * 60 * 60 * 1000)))
    : null;
  const totalGbpPosts30d = posts.filter((p) => p.createdAt.getTime() >= thirtyDaysAgo.getTime()).length;
  const top3KeywordsCount = keywords.filter((k) => k.rank !== null && k.rank >= 1 && k.rank <= 3).length;
  const droppingKeywords = keywords.filter((k) => k.rank === null || k.rank > 3).slice(0, 5);
  const citationsVerified = citations.filter((c) => c.status === "VERIFIED").length;
  const driftedCitations = citations.filter(
    (c) => c.status === "NEEDS_FIX" || (typeof c.napScore === "number" && c.napScore < 90),
  );
  const totalReviews = reviews.length;
  const avgRating =
    totalReviews > 0 ? reviews.reduce((s, r) => s + r.rating, 0) / totalReviews : 0;
  const unrepliedReviewsCount = reviews.filter((r) => !r.repliedAt).length;

  return {
    businessName,
    city,
    daysSinceLastGbpPost,
    totalGbpPosts30d,
    totalGbpPhotos: photosCount,
    trackedKeywordsCount: keywords.length,
    top3KeywordsCount,
    droppingKeywords,
    citationsTotal: citations.length,
    citationsVerified,
    driftedCitations,
    totalReviews,
    avgRating,
    unrepliedReviewsCount,
    latestGeoGridSolv: latestGeo ? latestGeo.solv : null,
    latestGeoGridKeyword: latestGeo ? latestGeo.keyword : null,
  };
}

// GET /api/agents/seo — autonomous Local SEO agent state, live diagnostics & action queue
agentOrchestratorRouter.get("/seo", async (req, res) => {
  const b = biz(req);
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: SEO_AGENT_RULE_TYPE } },
  });
  const config = normalizeSeoAgentConfig(rule?.config);
  const signals = await loadLiveLocalSeoSignals(b.id, b.name, config.targetCity || b.city || "");
  const liveEval = evaluateLocalSeoSignals(signals, config.focusAreas, config.maxRecommendationsPerRun);
  const summary = computeSeoAgentSummary(config, liveEval.seoHealthScore);

  res.json({
    config: {
      enabled: config.enabled,
      cadence: config.cadence,
      autoQueueLowRisk: config.autoQueueLowRisk,
      maxRecommendationsPerRun: config.maxRecommendationsPerRun,
      targetCity: config.targetCity || b.city || "",
      focusAreas: config.focusAreas,
      lastRunAt: config.lastRunAt,
    },
    summary,
    liveDiagnostics: liveEval.diagnostics,
    focusAreaCatalog: SEO_AGENT_FOCUS_AREAS,
    runs: config.runs.slice(0, 15),
    actions: config.actions.slice(0, 60),
  });
});

// PUT /api/agents/seo/config — update autonomous Local SEO agent settings
agentOrchestratorRouter.put("/seo/config", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = seoConfigUpdateSchema.parse(req.body ?? {});
  const existing = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: SEO_AGENT_RULE_TYPE } },
  });
  const current = normalizeSeoAgentConfig(existing?.config);
  const merged = normalizeSeoAgentConfig({ ...current, ...body });

  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId: b.id, type: SEO_AGENT_RULE_TYPE } },
    create: {
      businessId: b.id,
      type: SEO_AGENT_RULE_TYPE,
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
      action: "SEO_AGENT_CONFIG_UPDATED",
      targetType: "AutomationRule",
      meta: { enabled: merged.enabled, cadence: merged.cadence, autoQueueLowRisk: merged.autoQueueLowRisk },
      ip: req.ip,
    },
  });

  res.json({ config: merged });
});

// POST /api/agents/seo/run — run autonomous Local SEO scan & generate prioritized recommendations
agentOrchestratorRouter.post("/seo/run", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const existing = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: SEO_AGENT_RULE_TYPE } },
  });
  const current = normalizeSeoAgentConfig(existing?.config);
  if (!current.enabled) {
    throw new HttpError(400, "Autonomous Local SEO Agent is paused. Enable it to run scans.");
  }

  const signals = await loadLiveLocalSeoSignals(b.id, b.name, current.targetCity || b.city || "");
  const evaluation = evaluateLocalSeoSignals(signals, current.focusAreas, current.maxRecommendationsPerRun);
  const now = new Date();
  const nowIso = now.toISOString();

  const openFingerprints = new Set(
    current.actions.filter((a) => a.status === "OPEN" || a.status === "PROPOSED").map((a) => a.fingerprint),
  );
  const newActions: SeoAgentAction[] = [];
  let autoQueuedCount = 0;

  const orchRule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
  });
  let orchConfig = normalizeOrchestratorConfig(orchRule?.config);
  let orchDirty = false;

  for (const rec of evaluation.recommendations) {
    if (openFingerprints.has(rec.fingerprint)) continue;
    const action: SeoAgentAction = {
      id: `seo_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      ...rec,
      status: "OPEN",
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const tool = getToolByKey(rec.toolKey);
    if (current.autoQueueLowRisk && tool && tool.riskLevel === "LOW" && orchConfig.enabled) {
      const orchSummary = computeOrchestratorSummary(orchConfig);
      const gate = evaluateToolApprovalPolicy({
        config: orchConfig,
        toolKey: tool.key,
        autoActionsExecutedToday: orchSummary.autoExecutedToday,
      });
      if (gate.allowed) {
        const prop: AgentActionProposal = {
          id: `prop_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          agentName: "Autonomous Local SEO Agent",
          toolKey: tool.key,
          toolName: tool.name,
          riskLevel: tool.riskLevel,
          title: rec.title,
          rationale: rec.rationale,
          payloadSummary: rec.payloadSummary,
          status: gate.requiresApproval ? "PENDING_APPROVAL" : "APPROVED_EXECUTED",
          autoApproved: !gate.requiresApproval,
          decisionNote: gate.requiresApproval ? undefined : gate.reason,
          createdAt: nowIso,
          decidedAt: gate.requiresApproval ? null : nowIso,
        };
        orchConfig = normalizeOrchestratorConfig({
          ...orchConfig,
          proposals: [prop, ...orchConfig.proposals].slice(0, 200),
        });
        orchDirty = true;
        action.status = "PROPOSED";
        action.proposalId = prop.id;
        autoQueuedCount += 1;
      }
    }

    newActions.push(action);
  }

  const run: SeoAgentRun = {
    id: `seorun_${Date.now().toString(36)}`,
    ranAt: nowIso,
    seoHealthScore: evaluation.seoHealthScore,
    grade: evaluation.grade,
    findingsCount: evaluation.recommendations.length,
    newActionsCount: newActions.length,
    autoQueuedCount,
  };

  const nextConfig = normalizeSeoAgentConfig({
    ...current,
    lastRunAt: nowIso,
    lastScore: evaluation.seoHealthScore,
    runs: [run, ...current.runs].slice(0, 30),
    actions: [...newActions, ...current.actions].slice(0, 100),
  });

  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId: b.id, type: SEO_AGENT_RULE_TYPE } },
    create: {
      businessId: b.id,
      type: SEO_AGENT_RULE_TYPE,
      enabled: nextConfig.enabled,
      lastRunAt: now,
      config: nextConfig as unknown as Prisma.InputJsonValue,
    },
    update: {
      lastRunAt: now,
      config: nextConfig as unknown as Prisma.InputJsonValue,
    },
  });

  if (orchDirty) {
    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: AGENT_ORCHESTRATOR_RULE_TYPE,
        enabled: orchConfig.enabled,
        lastRunAt: now,
        config: orchConfig as unknown as Prisma.InputJsonValue,
      },
      update: {
        lastRunAt: now,
        config: orchConfig as unknown as Prisma.InputJsonValue,
      },
    });
  }

  const criticalNew = newActions.filter((a) => a.priority === "CRITICAL").length;
  if (criticalNew > 0) {
    await prisma.notification.create({
      data: {
        businessId: b.id,
        title: `Local SEO Agent found ${criticalNew} critical issue(s)`,
        body: `SEO Health Score is ${evaluation.seoHealthScore}/100 (${evaluation.grade}). Review and approve recommended actions.`,
        type: "WARNING",
        link: "/ai?tab=assistant",
      },
    });
  }

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "SEO_AGENT_RUN_COMPLETED",
      targetType: "AutomationRule",
      meta: {
        seoHealthScore: evaluation.seoHealthScore,
        newActionsCount: newActions.length,
        autoQueuedCount,
      },
      ip: req.ip,
    },
  });

  res.status(201).json({ run, newActions, diagnostics: evaluation.diagnostics });
});

// POST /api/agents/seo/actions/:actionId/propose — send SEO recommendation into Orchestrator Approval Gate
agentOrchestratorRouter.post(
  "/seo/actions/:actionId/propose",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const actionId = param(req, "actionId");
    const seoRule = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: SEO_AGENT_RULE_TYPE } },
    });
    const seoConfig = normalizeSeoAgentConfig(seoRule?.config);
    const target = seoConfig.actions.find((a) => a.id === actionId);
    if (!target) throw new HttpError(404, "SEO agent action not found");
    if (target.status !== "OPEN") throw new HttpError(400, "Action is no longer open.");

    const tool = getToolByKey(target.toolKey);
    if (!tool) throw new HttpError(400, `Unknown orchestrator tool "${target.toolKey}"`);

    const orchRule = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
    });
    const orchConfig = normalizeOrchestratorConfig(orchRule?.config);
    const orchSummary = computeOrchestratorSummary(orchConfig);
    const gate = evaluateToolApprovalPolicy({
      config: orchConfig,
      toolKey: tool.key,
      autoActionsExecutedToday: orchSummary.autoExecutedToday,
    });
    if (!gate.allowed) throw new HttpError(403, gate.reason);

    const now = new Date();
    const nowIso = now.toISOString();
    const proposal: AgentActionProposal = {
      id: `prop_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      agentName: "Autonomous Local SEO Agent",
      toolKey: tool.key,
      toolName: tool.name,
      riskLevel: tool.riskLevel,
      title: target.title,
      rationale: target.rationale,
      payloadSummary: target.payloadSummary,
      status: gate.requiresApproval ? "PENDING_APPROVAL" : "APPROVED_EXECUTED",
      autoApproved: !gate.requiresApproval,
      decisionNote: gate.requiresApproval ? undefined : gate.reason,
      createdAt: nowIso,
      decidedAt: gate.requiresApproval ? null : nowIso,
    };

    const nextOrch = normalizeOrchestratorConfig({
      ...orchConfig,
      proposals: [proposal, ...orchConfig.proposals].slice(0, 200),
    });
    const nextSeo = normalizeSeoAgentConfig({
      ...seoConfig,
      actions: seoConfig.actions.map((a) =>
        a.id === actionId ? { ...a, status: "PROPOSED", proposalId: proposal.id, updatedAt: nowIso } : a,
      ),
    });

    await Promise.all([
      prisma.automationRule.upsert({
        where: { businessId_type: { businessId: b.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
        create: {
          businessId: b.id,
          type: AGENT_ORCHESTRATOR_RULE_TYPE,
          enabled: nextOrch.enabled,
          lastRunAt: now,
          config: nextOrch as unknown as Prisma.InputJsonValue,
        },
        update: { lastRunAt: now, config: nextOrch as unknown as Prisma.InputJsonValue },
      }),
      prisma.automationRule.upsert({
        where: { businessId_type: { businessId: b.id, type: SEO_AGENT_RULE_TYPE } },
        create: {
          businessId: b.id,
          type: SEO_AGENT_RULE_TYPE,
          enabled: nextSeo.enabled,
          config: nextSeo as unknown as Prisma.InputJsonValue,
        },
        update: { config: nextSeo as unknown as Prisma.InputJsonValue },
      }),
    ]);

    if (gate.requiresApproval && orchConfig.notifyOwnerOnGate) {
      await prisma.notification.create({
        data: {
          businessId: b.id,
          title: `SEO Agent proposal: ${target.title}`,
          body: `Requires approval (${tool.riskLevel} risk) in Agent Orchestrator.`,
          type: "INFO",
          link: "/ai?tab=assistant",
        },
      });
    }

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "SEO_AGENT_ACTION_PROPOSED",
        targetType: "AutomationRule",
        meta: { actionId, proposalId: proposal.id, autoApproved: proposal.autoApproved },
        ip: req.ip,
      },
    });

    res.json({ ok: true, proposalId: proposal.id, autoApproved: proposal.autoApproved });
  },
);

// POST /api/agents/seo/actions/:actionId/dismiss — dismiss an SEO recommendation
agentOrchestratorRouter.post(
  "/seo/actions/:actionId/dismiss",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const actionId = param(req, "actionId");
    const seoRule = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: SEO_AGENT_RULE_TYPE } },
    });
    const seoConfig = normalizeSeoAgentConfig(seoRule?.config);
    const exists = seoConfig.actions.some((a) => a.id === actionId);
    if (!exists) throw new HttpError(404, "SEO agent action not found");

    const nowIso = new Date().toISOString();
    const nextSeo = normalizeSeoAgentConfig({
      ...seoConfig,
      actions: seoConfig.actions.map((a) =>
        a.id === actionId ? { ...a, status: "DISMISSED", updatedAt: nowIso } : a,
      ),
    });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: SEO_AGENT_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: SEO_AGENT_RULE_TYPE,
        enabled: nextSeo.enabled,
        config: nextSeo as unknown as Prisma.InputJsonValue,
      },
      update: { config: nextSeo as unknown as Prisma.InputJsonValue },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "SEO_AGENT_ACTION_DISMISSED",
        targetType: "AutomationRule",
        meta: { actionId },
        ip: req.ip,
      },
    });

    res.json({ ok: true });
  },
);

// GET /api/agents/seo/export — OWASP formula-safe CSV export of SEO agent actions
agentOrchestratorRouter.get("/seo/export", async (req, res) => {
  const b = biz(req);
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: SEO_AGENT_RULE_TYPE } },
  });
  const config = normalizeSeoAgentConfig(rule?.config);
  const csv = formatSeoAgentActionsCsv(config.actions);

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-seo-agent-actions.csv"');
  res.send(csv);
});

// ── Phase 124: Autonomous Reputation Agent ────────────────────────────────────

const reputationConfigUpdateSchema = z.object({
  enabled: z.boolean().optional(),
  autoDraftPositiveMinStars: z.number().int().min(4).max(5).optional(),
  escalateMaxStars: z.number().int().min(1).max(3).optional(),
  slaHours: z.number().int().min(2).max(72).optional(),
  tone: z.enum(REPUTATION_TONES).optional(),
  language: z.enum(REPUTATION_LANGUAGES).optional(),
  autoQueueDraftsToGate: z.boolean().optional(),
});

async function loadReputationLiveSignals(businessId: string, businessName: string) {
  const [reviews, funnelResponses] = await Promise.all([
    prisma.googleReview.findMany({
      where: { businessId },
      select: { id: true, author: true, rating: true, text: true, repliedAt: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 300,
    }),
    prisma.reviewFunnelResponse.findMany({
      where: { businessId, resolved: false, routeTaken: "PRIVATE_FEEDBACK" },
      select: { id: true, customerName: true, rating: true, feedbackText: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);

  return {
    businessName,
    reviews,
    unresolvedFunnelFeedback: funnelResponses.map((f) => ({
      id: f.id,
      customerName: f.customerName,
      rating: f.rating,
      feedback: f.feedbackText,
      createdAt: f.createdAt,
    })),
  };
}

// GET /api/agents/reputation — autonomous reputation agent policy, live metrics & reply queue
agentOrchestratorRouter.get("/reputation", async (req, res) => {
  const b = biz(req);
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: REPUTATION_AGENT_RULE_TYPE } },
  });
  const config = normalizeReputationAgentConfig(rule?.config);
  const signals = await loadReputationLiveSignals(b.id, b.name);
  const liveEval = evaluateReputationAgentSignals(signals, config);
  const summary = computeReputationAgentSummary(config, liveEval.healthScore);

  res.json({
    config: {
      enabled: config.enabled,
      autoDraftPositiveMinStars: config.autoDraftPositiveMinStars,
      escalateMaxStars: config.escalateMaxStars,
      slaHours: config.slaHours,
      tone: config.tone,
      language: config.language,
      autoQueueDraftsToGate: config.autoQueueDraftsToGate,
      lastRunAt: config.lastRunAt,
    },
    summary,
    liveMetrics: {
      avgRating: liveEval.avgRating,
      replyRatePct: liveEval.replyRatePct,
      unrepliedCount: liveEval.unrepliedCount,
      slaBreachedCount: liveEval.slaBreachedCount,
    },
    runs: config.runs.slice(0, 15),
    items: config.items.slice(0, 60),
  });
});

// PUT /api/agents/reputation/config — update autonomous reputation agent settings
agentOrchestratorRouter.put(
  "/reputation/config",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const body = reputationConfigUpdateSchema.parse(req.body ?? {});
    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: REPUTATION_AGENT_RULE_TYPE } },
    });
    const current = normalizeReputationAgentConfig(existing?.config);
    const merged = normalizeReputationAgentConfig({ ...current, ...body });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: REPUTATION_AGENT_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: REPUTATION_AGENT_RULE_TYPE,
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
        action: "REPUTATION_AGENT_CONFIG_UPDATED",
        targetType: "AutomationRule",
        meta: { enabled: merged.enabled, slaHours: merged.slaHours, language: merged.language, tone: merged.tone },
        ip: req.ip,
      },
    });

    res.json({ config: merged });
  },
);

// POST /api/agents/reputation/run — scan live reviews & funnel feedback, draft replies & detect SLA breaches
agentOrchestratorRouter.post(
  "/reputation/run",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: REPUTATION_AGENT_RULE_TYPE } },
    });
    const current = normalizeReputationAgentConfig(existing?.config);
    if (!current.enabled) {
      throw new HttpError(400, "Autonomous Reputation Agent is paused. Enable it to run scans.");
    }

    const signals = await loadReputationLiveSignals(b.id, b.name);
    const evaluation = evaluateReputationAgentSignals(signals, current);
    const now = new Date();
    const nowIso = now.toISOString();

    const activeFingerprints = new Set(
      current.items.filter((i) => i.status === "OPEN" || i.status === "PROPOSED").map((i) => i.fingerprint),
    );
    const newItems: ReputationAgentItem[] = [];
    let autoQueuedCount = 0;

    const orchRule = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
    });
    let orchConfig = normalizeOrchestratorConfig(orchRule?.config);
    let orchDirty = false;

    for (const cand of evaluation.candidates) {
      if (activeFingerprints.has(cand.fingerprint)) continue;
      const item: ReputationAgentItem = {
        id: `rep_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        ...cand,
        status: "OPEN",
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const tool = getToolByKey(cand.toolKey);
      if (current.autoQueueDraftsToGate && tool && orchConfig.enabled) {
        const orchSummary = computeOrchestratorSummary(orchConfig);
        const gate = evaluateToolApprovalPolicy({
          config: orchConfig,
          toolKey: tool.key,
          autoActionsExecutedToday: orchSummary.autoExecutedToday,
        });
        if (gate.allowed) {
          const prop: AgentActionProposal = {
            id: `prop_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            agentName: "Autonomous Reputation Agent",
            toolKey: tool.key,
            toolName: tool.name,
            riskLevel: tool.riskLevel,
            title: `Reply to ${cand.author} (${cand.rating}★)`,
            rationale: cand.rationale,
            payloadSummary: cand.draftReply.slice(0, 240),
            status: gate.requiresApproval ? "PENDING_APPROVAL" : "APPROVED_EXECUTED",
            autoApproved: !gate.requiresApproval,
            decisionNote: gate.requiresApproval ? undefined : gate.reason,
            createdAt: nowIso,
            decidedAt: gate.requiresApproval ? null : nowIso,
          };
          orchConfig = normalizeOrchestratorConfig({
            ...orchConfig,
            proposals: [prop, ...orchConfig.proposals].slice(0, 200),
          });
          orchDirty = true;
          item.status = "PROPOSED";
          item.proposalId = prop.id;
          autoQueuedCount += 1;
        }
      }

      newItems.push(item);
    }

    const criticalSlaCount = newItems.filter((i) => i.priority === "CRITICAL" || i.slaBreached).length;
    const run: ReputationAgentRun = {
      id: `reprun_${Date.now().toString(36)}`,
      ranAt: nowIso,
      healthScore: evaluation.healthScore,
      grade: evaluation.grade,
      newItemsCount: newItems.length,
      criticalSlaCount,
      autoQueuedCount,
    };

    const nextConfig = normalizeReputationAgentConfig({
      ...current,
      lastRunAt: nowIso,
      lastHealthScore: evaluation.healthScore,
      runs: [run, ...current.runs].slice(0, 30),
      items: [...newItems, ...current.items].slice(0, 100),
    });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: REPUTATION_AGENT_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: REPUTATION_AGENT_RULE_TYPE,
        enabled: nextConfig.enabled,
        lastRunAt: now,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
      update: {
        lastRunAt: now,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
    });

    if (orchDirty) {
      await prisma.automationRule.upsert({
        where: { businessId_type: { businessId: b.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
        create: {
          businessId: b.id,
          type: AGENT_ORCHESTRATOR_RULE_TYPE,
          enabled: orchConfig.enabled,
          lastRunAt: now,
          config: orchConfig as unknown as Prisma.InputJsonValue,
        },
        update: { lastRunAt: now, config: orchConfig as unknown as Prisma.InputJsonValue },
      });
    }

    if (criticalSlaCount > 0) {
      await prisma.notification.create({
        data: {
          businessId: b.id,
          title: `Reputation Agent flagged ${criticalSlaCount} urgent low-rating review(s)`,
          body: `Reputation Health Score is ${evaluation.healthScore}/100 (${evaluation.grade}). AI recovery drafts are ready.`,
          type: "WARNING",
          link: "/ai?tab=assistant",
        },
      });
    }

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "REPUTATION_AGENT_RUN_COMPLETED",
        targetType: "AutomationRule",
        meta: { healthScore: evaluation.healthScore, newItemsCount: newItems.length, criticalSlaCount },
        ip: req.ip,
      },
    });

    res.status(201).json({ run, newItems });
  },
);

// POST /api/agents/reputation/items/:itemId/apply — apply draft reply to GoogleReview and/or route via Approval Gate
agentOrchestratorRouter.post(
  "/reputation/items/:itemId/apply",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const itemId = param(req, "itemId");
    const repRule = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: REPUTATION_AGENT_RULE_TYPE } },
    });
    const repConfig = normalizeReputationAgentConfig(repRule?.config);
    const target = repConfig.items.find((i) => i.id === itemId);
    if (!target) throw new HttpError(404, "Reputation agent item not found");
    if (target.status !== "OPEN") throw new HttpError(400, "Item has already been processed.");

    const now = new Date();
    const nowIso = now.toISOString();
    let appliedToReview = false;

    if (target.reviewId) {
      const review = await prisma.googleReview.findFirst({
        where: { id: target.reviewId, businessId: b.id },
      });
      if (review) {
        await prisma.googleReview.update({
          where: { id: review.id },
          data: { reply: target.draftReply, repliedAt: now },
        });
        appliedToReview = true;
      }
    }

    const orchRule = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
    });
    const orchConfig = normalizeOrchestratorConfig(orchRule?.config);
    const tool = getToolByKey(target.toolKey) ?? getToolByKey("draft_review_reply")!;
    const orchSummary = computeOrchestratorSummary(orchConfig);
    const gate = evaluateToolApprovalPolicy({
      config: orchConfig,
      toolKey: tool.key,
      autoActionsExecutedToday: orchSummary.autoExecutedToday,
    });

    const proposal: AgentActionProposal = {
      id: `prop_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      agentName: "Autonomous Reputation Agent",
      toolKey: tool.key,
      toolName: tool.name,
      riskLevel: tool.riskLevel,
      title: `${appliedToReview ? "Applied reply" : "Recovery action"} for ${target.author} (${target.rating}★)`,
      rationale: target.rationale,
      payloadSummary: target.draftReply.slice(0, 240),
      status: appliedToReview || !gate.requiresApproval ? "APPROVED_EXECUTED" : "PENDING_APPROVAL",
      autoApproved: !appliedToReview && !gate.requiresApproval,
      decisionNote: appliedToReview ? "Applied by owner/manager from Reputation Agent." : gate.reason,
      createdAt: nowIso,
      decidedAt: appliedToReview || !gate.requiresApproval ? nowIso : null,
    };

    const nextOrch = normalizeOrchestratorConfig({
      ...orchConfig,
      proposals: [proposal, ...orchConfig.proposals].slice(0, 200),
    });
    const nextRep = normalizeReputationAgentConfig({
      ...repConfig,
      items: repConfig.items.map((i) =>
        i.id === itemId
          ? { ...i, status: appliedToReview ? "APPLIED" : "PROPOSED", proposalId: proposal.id, updatedAt: nowIso }
          : i,
      ),
    });

    await Promise.all([
      prisma.automationRule.upsert({
        where: { businessId_type: { businessId: b.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
        create: {
          businessId: b.id,
          type: AGENT_ORCHESTRATOR_RULE_TYPE,
          enabled: nextOrch.enabled,
          lastRunAt: now,
          config: nextOrch as unknown as Prisma.InputJsonValue,
        },
        update: { lastRunAt: now, config: nextOrch as unknown as Prisma.InputJsonValue },
      }),
      prisma.automationRule.upsert({
        where: { businessId_type: { businessId: b.id, type: REPUTATION_AGENT_RULE_TYPE } },
        create: {
          businessId: b.id,
          type: REPUTATION_AGENT_RULE_TYPE,
          enabled: nextRep.enabled,
          config: nextRep as unknown as Prisma.InputJsonValue,
        },
        update: { config: nextRep as unknown as Prisma.InputJsonValue },
      }),
    ]);

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: appliedToReview ? "REPUTATION_AGENT_REPLY_APPLIED" : "REPUTATION_AGENT_ACTION_PROPOSED",
        targetType: "AutomationRule",
        meta: { itemId, reviewId: target.reviewId ?? null, proposalId: proposal.id },
        ip: req.ip,
      },
    });

    res.json({ ok: true, appliedToReview, autoApproved: proposal.autoApproved, proposalId: proposal.id });
  },
);

// POST /api/agents/reputation/items/:itemId/dismiss — dismiss a reputation queue item
agentOrchestratorRouter.post(
  "/reputation/items/:itemId/dismiss",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const itemId = param(req, "itemId");
    const repRule = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: REPUTATION_AGENT_RULE_TYPE } },
    });
    const repConfig = normalizeReputationAgentConfig(repRule?.config);
    if (!repConfig.items.some((i) => i.id === itemId)) {
      throw new HttpError(404, "Reputation agent item not found");
    }
    const nowIso = new Date().toISOString();
    const nextRep = normalizeReputationAgentConfig({
      ...repConfig,
      items: repConfig.items.map((i) =>
        i.id === itemId ? { ...i, status: "DISMISSED", updatedAt: nowIso } : i,
      ),
    });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: REPUTATION_AGENT_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: REPUTATION_AGENT_RULE_TYPE,
        enabled: nextRep.enabled,
        config: nextRep as unknown as Prisma.InputJsonValue,
      },
      update: { config: nextRep as unknown as Prisma.InputJsonValue },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "REPUTATION_AGENT_ITEM_DISMISSED",
        targetType: "AutomationRule",
        meta: { itemId },
        ip: req.ip,
      },
    });

    res.json({ ok: true });
  },
);

// GET /api/agents/reputation/export — OWASP formula-safe CSV export of reputation agent items
agentOrchestratorRouter.get("/reputation/export", async (req, res) => {
  const b = biz(req);
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: REPUTATION_AGENT_RULE_TYPE } },
  });
  const config = normalizeReputationAgentConfig(rule?.config);
  const csv = formatReputationAgentCsv(config.items);

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-reputation-agent.csv"');
  res.send(csv);
});

// ── Phase 125: Autonomous Campaign Agent (Weekly Proposals + 1-Tap Approval) ──

const campaignAgentConfigSchema = z.object({
  enabled: z.boolean().optional(),
  weeklyDay: z.enum(CAMPAIGN_AGENT_WEEKDAYS).optional(),
  language: z.enum(CAMPAIGN_AGENT_LANGUAGES).optional(),
  maxDiscountPct: z.number().int().min(0).max(50).optional(),
  preferredChannels: z.array(z.enum(CAMPAIGN_AGENT_CHANNELS)).min(1).max(3).optional(),
  autoNotifyOwner: z.boolean().optional(),
});

// GET /api/agents/campaigns — weekly campaign agent policy, KPI summary & proposals queue
agentOrchestratorRouter.get("/campaigns", async (req, res) => {
  const b = biz(req);
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: CAMPAIGN_AGENT_RULE_TYPE } },
  });
  const config = normalizeCampaignAgentConfig(rule?.config);
  const summary = computeCampaignAgentSummary(config);

  res.json({
    config: {
      enabled: config.enabled,
      weeklyDay: config.weeklyDay,
      language: config.language,
      maxDiscountPct: config.maxDiscountPct,
      preferredChannels: config.preferredChannels,
      autoNotifyOwner: config.autoNotifyOwner,
      lastGeneratedAt: config.lastGeneratedAt,
    },
    summary,
    runs: config.runs.slice(0, 15),
    proposals: config.proposals.slice(0, 60),
  });
});

// PUT /api/agents/campaigns/config — update autonomous campaign agent policy
agentOrchestratorRouter.put(
  "/campaigns/config",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const body = campaignAgentConfigSchema.parse(req.body ?? {});
    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: CAMPAIGN_AGENT_RULE_TYPE } },
    });
    const current = normalizeCampaignAgentConfig(existing?.config);
    const merged = normalizeCampaignAgentConfig({ ...current, ...body });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: CAMPAIGN_AGENT_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: CAMPAIGN_AGENT_RULE_TYPE,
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
        action: "CAMPAIGN_AGENT_CONFIG_UPDATED",
        targetType: "AutomationRule",
        meta: {
          enabled: merged.enabled,
          weeklyDay: merged.weeklyDay,
          language: merged.language,
          maxDiscountPct: merged.maxDiscountPct,
        },
        ip: req.ip,
      },
    });

    res.json({ config: merged });
  },
);

// POST /api/agents/campaigns/generate — synthesize week-deduplicated campaign proposals from live signals
agentOrchestratorRouter.post(
  "/campaigns/generate",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: CAMPAIGN_AGENT_RULE_TYPE } },
    });
    const current = normalizeCampaignAgentConfig(existing?.config);
    if (!current.enabled) {
      throw new HttpError(400, "Autonomous Campaign Agent is paused. Enable it to generate weekly proposals.");
    }

    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const [customers, openLeads, topProducts, recentCampaignsCount30d] = await Promise.all([
      prisma.customer.findMany({
        where: { businessId: b.id },
        select: { balance: true },
        take: 3000,
      }),
      prisma.crmLead.findMany({
        where: { businessId: b.id, status: "OPEN" },
        select: { temperature: true },
        take: 1000,
      }),
      prisma.product.findMany({
        where: { businessId: b.id, active: true },
        select: { name: true, price: true },
        orderBy: { updatedAt: "desc" },
        take: 5,
      }),
      prisma.campaign.count({
        where: { businessId: b.id, createdAt: { gte: thirtyDaysAgo } },
      }),
    ]);

    let khataDuePaise = 0;
    let customersWithDueCount = 0;
    for (const c of customers) {
      if (c.balance > 0) {
        khataDuePaise += c.balance;
        customersWithDueCount += 1;
      }
    }
    const hotLeadsCount = openLeads.filter((l) => l.temperature === "HOT").length;

    const candidates = generateWeeklyCampaignProposals(
      {
        businessName: b.name,
        city: b.city || "",
        totalCustomers: customers.length,
        customersWithDueCount,
        khataDuePaise,
        openLeadsCount: openLeads.length,
        hotLeadsCount,
        topProducts: topProducts.map((p) => ({ name: p.name, pricePaise: p.price })),
        recentCampaignsCount30d,
        now,
      },
      current,
    );

    const nowIso = now.toISOString();
    const weekKey = computeIsoWeekKey(now);
    const existingFingerprints = new Set(current.proposals.map((p) => p.fingerprint));

    const createdProposals: WeeklyCampaignProposal[] = [];
    for (const cand of candidates) {
      if (existingFingerprints.has(cand.fingerprint)) continue;
      createdProposals.push({
        id: `cprop_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        ...cand,
        status: "PROPOSED",
        createdAt: nowIso,
        decidedAt: null,
      });
    }

    const totalReach = createdProposals.reduce((s, p) => s + p.estimatedReach, 0);
    const run: CampaignAgentRun = {
      id: `crun_${Date.now().toString(36)}`,
      weekKey,
      ranAt: nowIso,
      proposalsCreated: createdProposals.length,
      estimatedReach: totalReach,
    };

    const nextConfig = normalizeCampaignAgentConfig({
      ...current,
      lastGeneratedAt: nowIso,
      runs: [run, ...current.runs].slice(0, 30),
      proposals: [...createdProposals, ...current.proposals].slice(0, 100),
    });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: CAMPAIGN_AGENT_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: CAMPAIGN_AGENT_RULE_TYPE,
        enabled: nextConfig.enabled,
        lastRunAt: now,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
      update: {
        lastRunAt: now,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
    });

    if (createdProposals.length > 0 && current.autoNotifyOwner) {
      await prisma.notification.create({
        data: {
          businessId: b.id,
          title: `${createdProposals.length} weekly campaign proposal(s) ready (${weekKey})`,
          body: "Review and 1-tap approve WhatsApp & GBP drafts in Autonomous Campaign Agent.",
          type: "INFO",
          link: "/ai?tab=assistant",
        },
      });
    }

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "CAMPAIGN_AGENT_WEEKLY_GENERATED",
        targetType: "AutomationRule",
        meta: { weekKey, createdCount: createdProposals.length, estimatedReach: totalReach },
        ip: req.ip,
      },
    });

    res.status(201).json({
      weekKey,
      createdCount: createdProposals.length,
      run,
      proposals: createdProposals,
    });
  },
);

// POST /api/agents/campaigns/proposals/:proposalId/approve — 1-Tap Approval -> native Campaign & GBP Post drafts
agentOrchestratorRouter.post(
  "/campaigns/proposals/:proposalId/approve",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const proposalId = param(req, "proposalId");
    const rule = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: CAMPAIGN_AGENT_RULE_TYPE } },
    });
    const current = normalizeCampaignAgentConfig(rule?.config);
    const target = current.proposals.find((p) => p.id === proposalId);
    if (!target) throw new HttpError(404, "Campaign proposal not found");
    if (target.status !== "PROPOSED") {
      throw new HttpError(400, "Campaign proposal has already been decided.");
    }

    const now = new Date();
    const nowIso = now.toISOString();
    let createdCampaignId: string | undefined;
    let createdPostId: string | undefined;

    if (target.channel === "WHATSAPP" || target.channel === "MULTI_CHANNEL") {
      const campaign = await prisma.campaign.create({
        data: {
          businessId: b.id,
          name: target.title.slice(0, 120),
          channel: "WHATSAPP",
          message: target.messageCopy,
          audience: target.audience,
          status: "DRAFT",
        },
      });
      createdCampaignId = campaign.id;
    }

    if (target.channel === "GBP_POST" || target.channel === "MULTI_CHANNEL") {
      const scheduledAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      const post = await prisma.googlePost.create({
        data: {
          businessId: b.id,
          summary: target.messageCopy,
          topicType: target.discountPct > 0 ? "OFFER" : "STANDARD",
          offerTitle: target.discountPct > 0 ? target.headline.slice(0, 58) : undefined,
          source: "AGENT",
          status: "SCHEDULED",
          scheduledAt,
        },
      });
      createdPostId = post.id;
    }

    const orchRule = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
    });
    const orchConfig = normalizeOrchestratorConfig(orchRule?.config);
    const tool = getToolByKey("launch_whatsapp_campaign") ?? getToolByKey("publish_gbp_post")!;
    const orchProp: AgentActionProposal = {
      id: `prop_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      agentName: "Autonomous Campaign Agent",
      toolKey: tool.key,
      toolName: tool.name,
      riskLevel: tool.riskLevel,
      title: `1-Tap Approved: ${target.title}`,
      rationale: target.rationale,
      payloadSummary: target.messageCopy.slice(0, 240),
      status: "APPROVED_EXECUTED",
      autoApproved: false,
      decisionNote: "1-Tap Approved by owner/manager from Autonomous Campaign Agent.",
      createdAt: nowIso,
      decidedAt: nowIso,
    };

    const nextOrch = normalizeOrchestratorConfig({
      ...orchConfig,
      proposals: [orchProp, ...orchConfig.proposals].slice(0, 200),
    });
    const nextCampaignConfig = normalizeCampaignAgentConfig({
      ...current,
      proposals: current.proposals.map((p) =>
        p.id === proposalId
          ? {
              ...p,
              status: "APPROVED_DRAFTED" as const,
              createdCampaignId,
              createdPostId,
              orchestratorProposalId: orchProp.id,
              decidedAt: nowIso,
            }
          : p,
      ),
    });

    await Promise.all([
      prisma.automationRule.upsert({
        where: { businessId_type: { businessId: b.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
        create: {
          businessId: b.id,
          type: AGENT_ORCHESTRATOR_RULE_TYPE,
          enabled: nextOrch.enabled,
          lastRunAt: now,
          config: nextOrch as unknown as Prisma.InputJsonValue,
        },
        update: { lastRunAt: now, config: nextOrch as unknown as Prisma.InputJsonValue },
      }),
      prisma.automationRule.upsert({
        where: { businessId_type: { businessId: b.id, type: CAMPAIGN_AGENT_RULE_TYPE } },
        create: {
          businessId: b.id,
          type: CAMPAIGN_AGENT_RULE_TYPE,
          enabled: nextCampaignConfig.enabled,
          config: nextCampaignConfig as unknown as Prisma.InputJsonValue,
        },
        update: { config: nextCampaignConfig as unknown as Prisma.InputJsonValue },
      }),
    ]);

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "CAMPAIGN_AGENT_PROPOSAL_APPROVED",
        targetType: "AutomationRule",
        meta: {
          proposalId,
          createdCampaignId: createdCampaignId ?? null,
          createdPostId: createdPostId ?? null,
          orchestratorProposalId: orchProp.id,
        },
        ip: req.ip,
      },
    });

    res.json({
      ok: true,
      createdCampaignId,
      createdPostId,
      orchestratorProposalId: orchProp.id,
    });
  },
);

// POST /api/agents/campaigns/proposals/:proposalId/reject — reject a weekly campaign proposal
agentOrchestratorRouter.post(
  "/campaigns/proposals/:proposalId/reject",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const proposalId = param(req, "proposalId");
    const rule = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: CAMPAIGN_AGENT_RULE_TYPE } },
    });
    const current = normalizeCampaignAgentConfig(rule?.config);
    if (!current.proposals.some((p) => p.id === proposalId)) {
      throw new HttpError(404, "Campaign proposal not found");
    }
    const nowIso = new Date().toISOString();
    const nextConfig = normalizeCampaignAgentConfig({
      ...current,
      proposals: current.proposals.map((p) =>
        p.id === proposalId ? { ...p, status: "REJECTED" as const, decidedAt: nowIso } : p,
      ),
    });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: CAMPAIGN_AGENT_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: CAMPAIGN_AGENT_RULE_TYPE,
        enabled: nextConfig.enabled,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
      update: { config: nextConfig as unknown as Prisma.InputJsonValue },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "CAMPAIGN_AGENT_PROPOSAL_REJECTED",
        targetType: "AutomationRule",
        meta: { proposalId },
        ip: req.ip,
      },
    });

    res.json({ ok: true });
  },
);

// GET /api/agents/campaigns/export — OWASP formula-safe CSV export of weekly campaign proposals
agentOrchestratorRouter.get("/campaigns/export", async (req, res) => {
  const b = biz(req);
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: CAMPAIGN_AGENT_RULE_TYPE } },
  });
  const config = normalizeCampaignAgentConfig(rule?.config);
  const csv = formatCampaignProposalsCsv(config.proposals);

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-campaign-agent.csv"');
  res.send(csv);
});

// ── Phase 126: Competitor Watchdog Agent ──────────────────────────────────────

const watchdogConfigUpdateSchema = z.object({
  enabled: z.boolean().optional(),
  cadence: z.enum(WATCHDOG_CADENCES).optional(),
  reviewGapThreshold: z.number().int().min(5).max(500).optional(),
  ratingGapThreshold: z.number().min(0.1).max(2).optional(),
  notifyOnCritical: z.boolean().optional(),
  autoQueueCounterMoves: z.boolean().optional(),
});

async function loadWatchdogLiveSignals(businessId: string, businessName: string, city: string) {
  const [latestSnapshot, reviews, photoCount, keywords, latestGeo] = await Promise.all([
    prisma.competitorSnapshot.findFirst({
      where: { businessId },
      orderBy: { createdAt: "desc" },
      select: { rows: true, you: true },
    }),
    prisma.googleReview.findMany({
      where: { businessId },
      select: { rating: true },
      take: 500,
    }),
    prisma.googleMedia.count({ where: { businessId } }),
    prisma.keywordRank.findMany({
      where: { businessId },
      select: { keyword: true, rank: true, topResults: true },
      take: 100,
    }),
    prisma.geoGridScan.findFirst({
      where: { businessId },
      orderBy: { createdAt: "desc" },
      select: { solv: true },
    }),
  ]);

  const youObj =
    latestSnapshot?.you && typeof latestSnapshot.you === "object"
      ? (latestSnapshot.you as Record<string, unknown>)
      : {};
  const reviewCountFromDb = reviews.length;
  const avgRatingFromDb =
    reviewCountFromDb > 0
      ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviewCountFromDb) * 10) / 10
      : 0;

  const yourRating =
    reviewCountFromDb > 0
      ? avgRatingFromDb
      : Number.isFinite(Number(youObj.rating))
        ? Number(youObj.rating)
        : 0;
  const yourReviewCount =
    reviewCountFromDb > 0
      ? reviewCountFromDb
      : Number.isFinite(Number(youObj.reviewCount))
        ? Number(youObj.reviewCount)
        : 0;
  const yourPhotoCount =
    photoCount > 0
      ? photoCount
      : Number.isFinite(Number(youObj.photoCount))
        ? Number(youObj.photoCount)
        : 0;

  const rivals = extractCompetitorRows(latestSnapshot?.rows);
  const displacedKeywords = keywords
    .filter((k) => k.rank === null || k.rank > 3)
    .map((k) => {
      const topArr = Array.isArray(k.topResults) ? (k.topResults as Array<Record<string, unknown>>) : [];
      const leaderName = topArr[0] && typeof topArr[0].name === "string" ? topArr[0].name : undefined;
      return { keyword: k.keyword, rank: k.rank, leaderName };
    });

  return {
    businessName,
    city,
    yourRating,
    yourReviewCount,
    yourPhotoCount,
    rivals,
    displacedKeywords,
    latestGeoGridSolv: latestGeo ? latestGeo.solv : null,
  };
}

// GET /api/agents/watchdog — competitor watchdog policy, live defense diagnostics & rival alerts
agentOrchestratorRouter.get("/watchdog", async (req, res) => {
  const b = biz(req);
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: WATCHDOG_AGENT_RULE_TYPE } },
  });
  const config = normalizeWatchdogConfig(rule?.config);
  const signals = await loadWatchdogLiveSignals(b.id, b.name, b.city || "");
  const liveEval = evaluateCompetitorWatchdogSignals(signals, config);
  const summary = computeWatchdogSummary(config, liveEval.defenseScore);

  res.json({
    config: {
      enabled: config.enabled,
      cadence: config.cadence,
      reviewGapThreshold: config.reviewGapThreshold,
      ratingGapThreshold: config.ratingGapThreshold,
      notifyOnCritical: config.notifyOnCritical,
      autoQueueCounterMoves: config.autoQueueCounterMoves,
      lastScanAt: config.lastScanAt,
    },
    summary,
    liveSnapshot: {
      threatLevel: liveEval.threatLevel,
      rivalsAnalyzed: liveEval.rivalsAnalyzed,
      yourRating: signals.yourRating,
      yourReviewCount: signals.yourReviewCount,
      topRival: liveEval.topRival,
    },
    runs: config.runs.slice(0, 15),
    alerts: config.alerts.slice(0, 60),
  });
});

// PUT /api/agents/watchdog/config — update competitor watchdog thresholds & cadence
agentOrchestratorRouter.put(
  "/watchdog/config",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const body = watchdogConfigUpdateSchema.parse(req.body ?? {});
    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: WATCHDOG_AGENT_RULE_TYPE } },
    });
    const current = normalizeWatchdogConfig(existing?.config);
    const merged = normalizeWatchdogConfig({ ...current, ...body });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: WATCHDOG_AGENT_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: WATCHDOG_AGENT_RULE_TYPE,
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
        action: "WATCHDOG_AGENT_CONFIG_UPDATED",
        targetType: "AutomationRule",
        meta: {
          enabled: merged.enabled,
          cadence: merged.cadence,
          reviewGapThreshold: merged.reviewGapThreshold,
          ratingGapThreshold: merged.ratingGapThreshold,
        },
        ip: req.ip,
      },
    });

    res.json({ config: merged });
  },
);

// POST /api/agents/watchdog/scan — run live rival scan & persist deduplicated threat alerts
agentOrchestratorRouter.post(
  "/watchdog/scan",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: WATCHDOG_AGENT_RULE_TYPE } },
    });
    const current = normalizeWatchdogConfig(existing?.config);
    if (!current.enabled) {
      throw new HttpError(400, "Competitor Watchdog Agent is paused. Enable it to run scans.");
    }

    const signals = await loadWatchdogLiveSignals(b.id, b.name, b.city || "");
    const evaluation = evaluateCompetitorWatchdogSignals(signals, current);
    const now = new Date();
    const nowIso = now.toISOString();

    const activeFingerprints = new Set(
      current.alerts.filter((a) => a.status === "OPEN" || a.status === "COUNTERED").map((a) => a.fingerprint),
    );
    const newAlerts: WatchdogAlert[] = [];

    for (const cand of evaluation.candidates) {
      if (activeFingerprints.has(cand.fingerprint)) continue;
      newAlerts.push({
        id: `wa_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        ...cand,
        status: "OPEN",
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }

    const criticalCount = newAlerts.filter((a) => a.severity === "CRITICAL").length;
    const run: WatchdogScanRun = {
      id: `wrun_${Date.now().toString(36)}`,
      ranAt: nowIso,
      defenseScore: evaluation.defenseScore,
      grade: evaluation.grade,
      threatLevel: evaluation.threatLevel,
      rivalsAnalyzed: evaluation.rivalsAnalyzed,
      newAlertsCount: newAlerts.length,
      criticalCount,
    };

    const nextConfig = normalizeWatchdogConfig({
      ...current,
      lastScanAt: nowIso,
      lastDefenseScore: evaluation.defenseScore,
      runs: [run, ...current.runs].slice(0, 30),
      alerts: [...newAlerts, ...current.alerts].slice(0, 100),
    });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: WATCHDOG_AGENT_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: WATCHDOG_AGENT_RULE_TYPE,
        enabled: nextConfig.enabled,
        lastRunAt: now,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
      update: {
        lastRunAt: now,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
    });

    if (criticalCount > 0 && current.notifyOnCritical) {
      await prisma.notification.create({
        data: {
          businessId: b.id,
          title: `Competitor Watchdog detected ${criticalCount} critical rival threat(s)`,
          body: `Competitive Defense Score is ${evaluation.defenseScore}/100 (${evaluation.grade}). Launch 1-tap counter-moves in AI Assistant.`,
          type: "WARNING",
          link: "/ai?tab=assistant",
        },
      });
    }

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "WATCHDOG_AGENT_SCAN_COMPLETED",
        targetType: "AutomationRule",
        meta: {
          defenseScore: evaluation.defenseScore,
          threatLevel: evaluation.threatLevel,
          rivalsAnalyzed: evaluation.rivalsAnalyzed,
          newAlertsCount: newAlerts.length,
        },
        ip: req.ip,
      },
    });

    res.status(201).json({ run, newAlerts });
  },
);

// POST /api/agents/watchdog/alerts/:alertId/counter — 1-Tap Counter-Move into Orchestrator Approval Gate
agentOrchestratorRouter.post(
  "/watchdog/alerts/:alertId/counter",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const alertId = param(req, "alertId");
    const rule = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: WATCHDOG_AGENT_RULE_TYPE } },
    });
    const current = normalizeWatchdogConfig(rule?.config);
    const target = current.alerts.find((a) => a.id === alertId);
    if (!target) throw new HttpError(404, "Competitor watchdog alert not found");
    if (target.status !== "OPEN") throw new HttpError(400, "Alert has already been handled.");

    const tool = getToolByKey(target.toolKey) ?? getToolByKey("audit_local_seo_gaps")!;
    const orchRule = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
    });
    const orchConfig = normalizeOrchestratorConfig(orchRule?.config);
    const orchSummary = computeOrchestratorSummary(orchConfig);
    const gate = evaluateToolApprovalPolicy({
      config: orchConfig,
      toolKey: tool.key,
      autoActionsExecutedToday: orchSummary.autoExecutedToday,
    });
    if (!gate.allowed) throw new HttpError(403, gate.reason);

    const now = new Date();
    const nowIso = now.toISOString();
    const proposal: AgentActionProposal = {
      id: `prop_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      agentName: "Competitor Watchdog Agent",
      toolKey: tool.key,
      toolName: tool.name,
      riskLevel: tool.riskLevel,
      title: `Counter-Move vs ${target.competitorName}: ${target.counterMoveTitle}`,
      rationale: target.evidence,
      payloadSummary: target.counterMoveAction.slice(0, 240),
      status: gate.requiresApproval ? "PENDING_APPROVAL" : "APPROVED_EXECUTED",
      autoApproved: !gate.requiresApproval,
      decisionNote: gate.requiresApproval ? undefined : gate.reason,
      createdAt: nowIso,
      decidedAt: gate.requiresApproval ? null : nowIso,
    };

    const nextOrch = normalizeOrchestratorConfig({
      ...orchConfig,
      proposals: [proposal, ...orchConfig.proposals].slice(0, 200),
    });
    const nextWatchdog = normalizeWatchdogConfig({
      ...current,
      alerts: current.alerts.map((a) =>
        a.id === alertId
          ? { ...a, status: "COUNTERED" as const, orchestratorProposalId: proposal.id, updatedAt: nowIso }
          : a,
      ),
    });

    await Promise.all([
      prisma.automationRule.upsert({
        where: { businessId_type: { businessId: b.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
        create: {
          businessId: b.id,
          type: AGENT_ORCHESTRATOR_RULE_TYPE,
          enabled: nextOrch.enabled,
          lastRunAt: now,
          config: nextOrch as unknown as Prisma.InputJsonValue,
        },
        update: { lastRunAt: now, config: nextOrch as unknown as Prisma.InputJsonValue },
      }),
      prisma.automationRule.upsert({
        where: { businessId_type: { businessId: b.id, type: WATCHDOG_AGENT_RULE_TYPE } },
        create: {
          businessId: b.id,
          type: WATCHDOG_AGENT_RULE_TYPE,
          enabled: nextWatchdog.enabled,
          config: nextWatchdog as unknown as Prisma.InputJsonValue,
        },
        update: { config: nextWatchdog as unknown as Prisma.InputJsonValue },
      }),
    ]);

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "WATCHDOG_COUNTER_MOVE_QUEUED",
        targetType: "AutomationRule",
        meta: { alertId, proposalId: proposal.id, autoApproved: proposal.autoApproved },
        ip: req.ip,
      },
    });

    res.json({ ok: true, proposalId: proposal.id, autoApproved: proposal.autoApproved });
  },
);

// POST /api/agents/watchdog/alerts/:alertId/dismiss — dismiss a competitor watchdog alert
agentOrchestratorRouter.post(
  "/watchdog/alerts/:alertId/dismiss",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const alertId = param(req, "alertId");
    const rule = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: WATCHDOG_AGENT_RULE_TYPE } },
    });
    const current = normalizeWatchdogConfig(rule?.config);
    if (!current.alerts.some((a) => a.id === alertId)) {
      throw new HttpError(404, "Competitor watchdog alert not found");
    }
    const nowIso = new Date().toISOString();
    const nextConfig = normalizeWatchdogConfig({
      ...current,
      alerts: current.alerts.map((a) =>
        a.id === alertId ? { ...a, status: "DISMISSED" as const, updatedAt: nowIso } : a,
      ),
    });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: WATCHDOG_AGENT_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: WATCHDOG_AGENT_RULE_TYPE,
        enabled: nextConfig.enabled,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
      update: { config: nextConfig as unknown as Prisma.InputJsonValue },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "WATCHDOG_ALERT_DISMISSED",
        targetType: "AutomationRule",
        meta: { alertId },
        ip: req.ip,
      },
    });

    res.json({ ok: true });
  },
);

// GET /api/agents/watchdog/export — OWASP formula-safe CSV export of competitor watchdog alerts
agentOrchestratorRouter.get("/watchdog/export", async (req, res) => {
  const b = biz(req);
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: WATCHDOG_AGENT_RULE_TYPE } },
  });
  const config = normalizeWatchdogConfig(rule?.config);
  const csv = formatWatchdogAlertsCsv(config.alerts);

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-competitor-watchdog.csv"');
  res.send(csv);
});

// ── Phase 127: Executive Business Intelligence Dashboard ──────────────────────

async function loadExecutiveBiReport(
  business: { id: string; name: string; city: string | null; aiCredits: number },
  windowDays: BiWindowDays,
) {
  const now = new Date();
  const msDay = 24 * 60 * 60 * 1000;
  const currentStart = new Date(now.getTime() - windowDays * msDay);
  const previousStart = new Date(now.getTime() - windowDays * 2 * msDay);

  const [
    invoices,
    orders,
    customers,
    leads,
    reviews,
    keywords,
    latestGeo,
    gbpPostsCurrent,
    activeWorkflowsCount,
    workflowRuns,
    messages,
    creditBurns,
    orchRule,
  ] = await Promise.all([
    prisma.invoice.findMany({
      where: { businessId: business.id, status: "PAID", updatedAt: { gte: previousStart } },
      select: { total: true, updatedAt: true },
      take: 3000,
    }),
    prisma.order.findMany({
      where: { businessId: business.id, status: { not: "CANCELLED" }, createdAt: { gte: previousStart } },
      select: { total: true, createdAt: true },
      take: 3000,
    }),
    prisma.customer.findMany({
      where: { businessId: business.id },
      select: { balance: true },
      take: 3000,
    }),
    prisma.crmLead.findMany({
      where: { businessId: business.id },
      select: {
        status: true,
        temperature: true,
        estimatedValuePaise: true,
        createdAt: true,
        wonAt: true,
        lostAt: true,
        updatedAt: true,
        stage: { select: { winProbability: true } },
      },
      take: 2000,
    }),
    prisma.googleReview.findMany({
      where: { businessId: business.id },
      select: { rating: true, repliedAt: true, createdAt: true },
      take: 1000,
    }),
    prisma.keywordRank.findMany({
      where: { businessId: business.id },
      select: { rank: true },
      take: 200,
    }),
    prisma.geoGridScan.findFirst({
      where: { businessId: business.id },
      orderBy: { createdAt: "desc" },
      select: { solv: true },
    }),
    prisma.googlePost.count({
      where: { businessId: business.id, createdAt: { gte: currentStart } },
    }),
    prisma.marketingWorkflow.count({
      where: { businessId: business.id, status: "ACTIVE" },
    }),
    prisma.workflowRun.findMany({
      where: { businessId: business.id, createdAt: { gte: currentStart } },
      select: { status: true },
      take: 2000,
    }),
    prisma.messageLog.findMany({
      where: { businessId: business.id, createdAt: { gte: currentStart } },
      select: { status: true },
      take: 3000,
    }),
    prisma.aiCreditLedger.findMany({
      where: { businessId: business.id, delta: { lt: 0 }, createdAt: { gte: currentStart } },
      select: { delta: true },
      take: 2000,
    }),
    prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: business.id, type: AGENT_ORCHESTRATOR_RULE_TYPE } },
    }),
  ]);

  const dailyMap = new Map<string, BiDailyPoint>();
  const trendDays = Math.min(windowDays, 30);
  for (let i = trendDays - 1; i >= 0; i -= 1) {
    const dk = toIstDateKey(new Date(now.getTime() - i * msDay));
    dailyMap.set(dk, { date: dk, revenuePaise: 0, ordersCount: 0, leadsCount: 0 });
  }

  let revenueCurrentPaise = 0;
  let revenuePreviousPaise = 0;
  let paidInvoicesCount = 0;
  for (const inv of invoices) {
    if (inv.updatedAt.getTime() >= currentStart.getTime()) {
      revenueCurrentPaise += inv.total;
      paidInvoicesCount += 1;
      const bucket = dailyMap.get(toIstDateKey(inv.updatedAt));
      if (bucket) bucket.revenuePaise += inv.total;
    } else {
      revenuePreviousPaise += inv.total;
    }
  }

  let ordersCurrentCount = 0;
  let ordersPreviousCount = 0;
  for (const ord of orders) {
    if (ord.createdAt.getTime() >= currentStart.getTime()) {
      revenueCurrentPaise += ord.total;
      ordersCurrentCount += 1;
      const bucket = dailyMap.get(toIstDateKey(ord.createdAt));
      if (bucket) {
        bucket.revenuePaise += ord.total;
        bucket.ordersCount += 1;
      }
    } else {
      revenuePreviousPaise += ord.total;
      ordersPreviousCount += 1;
    }
  }

  let khataDuePaise = 0;
  let customersWithDueCount = 0;
  for (const c of customers) {
    if (c.balance > 0) {
      khataDuePaise += c.balance;
      customersWithDueCount += 1;
    }
  }

  let openLeadsCount = 0;
  let hotLeadsCount = 0;
  let weightedPipelinePaise = 0;
  let wonLeadsCurrent = 0;
  let wonLeadsPrevious = 0;
  let lostLeadsCurrent = 0;
  for (const l of leads) {
    const cBucket = dailyMap.get(toIstDateKey(l.createdAt));
    if (cBucket) cBucket.leadsCount += 1;
    if (l.status === "OPEN") {
      openLeadsCount += 1;
      if (l.temperature === "HOT") hotLeadsCount += 1;
      const prob = (l.stage?.winProbability ?? 25) / 100;
      weightedPipelinePaise += Math.round((l.estimatedValuePaise || 0) * prob);
    } else if (l.status === "WON") {
      const ts = (l.wonAt ?? l.updatedAt).getTime();
      if (ts >= currentStart.getTime()) wonLeadsCurrent += 1;
      else if (ts >= previousStart.getTime()) wonLeadsPrevious += 1;
    } else if (l.status === "LOST") {
      const ts = (l.lostAt ?? l.updatedAt).getTime();
      if (ts >= currentStart.getTime()) lostLeadsCurrent += 1;
    }
  }

  const totalReviews = reviews.length;
  const avgRating =
    totalReviews > 0 ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / totalReviews) * 10) / 10 : 0;
  const repliedReviewsCount = reviews.filter((r) => Boolean(r.repliedAt)).length;
  const newReviewsCurrent = reviews.filter((r) => r.createdAt.getTime() >= currentStart.getTime()).length;

  const top3Keywords = keywords.filter((k) => k.rank !== null && k.rank >= 1 && k.rank <= 3).length;
  const workflowRunsCompleted = workflowRuns.filter((r) => r.status === "COMPLETED").length;
  const messagesSentCurrent = messages.filter((m) => m.status === "SENT").length;
  const messagesFailedCurrent = messages.filter((m) => m.status === "FAILED").length;
  const aiCreditsBurnedCurrent = creditBurns.reduce((s, e) => s + Math.abs(e.delta), 0);

  const orchConfig = normalizeOrchestratorConfig(orchRule?.config);
  const orchSummary = computeOrchestratorSummary(orchConfig);

  return buildExecutiveBiDashboard({
    businessName: business.name,
    city: business.city || "",
    windowDays,
    now,
    revenueCurrentPaise,
    revenuePreviousPaise,
    paidInvoicesCount,
    ordersCurrentCount,
    ordersPreviousCount,
    khataDuePaise,
    customersTotal: customers.length,
    customersWithDueCount,
    openLeadsCount,
    hotLeadsCount,
    weightedPipelinePaise,
    wonLeadsCurrent,
    wonLeadsPrevious,
    lostLeadsCurrent,
    totalReviews,
    newReviewsCurrent,
    avgRating,
    repliedReviewsCount,
    trackedKeywords: keywords.length,
    top3Keywords,
    latestGeoGridSolv: latestGeo ? latestGeo.solv : null,
    gbpPostsCurrent,
    activeWorkflowsCount,
    workflowRunsCurrent: workflowRuns.length,
    workflowRunsCompleted,
    messagesSentCurrent,
    messagesFailedCurrent,
    aiCreditsBalance: business.aiCredits,
    aiCreditsBurnedCurrent,
    pendingAgentApprovals: orchSummary.pendingApprovals,
    executedAgentActions: orchSummary.approvedExecuted,
    dailySeries: Array.from(dailyMap.values()),
  });
}

// GET /api/agents/bi/dashboard?days=7|30|90 — unified 6-pillar Executive BI Dashboard
agentOrchestratorRouter.get("/bi/dashboard", async (req, res) => {
  const b = biz(req);
  const windowDays = normalizeBiWindow(req.query.days);
  const report = await loadExecutiveBiReport(b, windowDays);
  res.json(report);
});

// GET /api/agents/bi/export?days=7|30|90 — OWASP formula-safe CSV export of Executive BI Dashboard
agentOrchestratorRouter.get("/bi/export", async (req, res) => {
  const b = biz(req);
  const windowDays = normalizeBiWindow(req.query.days);
  const report = await loadExecutiveBiReport(b, windowDays);
  const csv = formatExecutiveBiCsv(report);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "BI_DASHBOARD_EXPORTED",
      targetType: "Business",
      meta: { windowDays, overallScore: report.overallScore },
      ip: req.ip,
    },
  });

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="depioro-executive-bi-${windowDays}d.csv"`);
  res.send(csv);
});

// ── Phase 128: Automated Weekly/Monthly Executive PDF, Email & WhatsApp Reports ──

const execReportConfigSchema = z.object({
  enabled: z.boolean().optional(),
  cadence: z.enum(EXEC_REPORT_CADENCES).optional(),
  weeklyDay: z.enum(EXEC_REPORT_WEEKDAYS).optional(),
  monthlyDay: z.number().int().min(1).max(28).optional(),
  language: z.enum(EXEC_REPORT_LANGUAGES).optional(),
  emailRecipients: z.array(z.string().trim().max(120)).max(10).optional(),
  whatsappRecipients: z.array(z.string().trim().max(30)).max(10).optional(),
  whiteLabelName: z.string().trim().max(80).optional(),
  accentHex: z.string().trim().max(16).optional(),
  hideDepioroBranding: z.boolean().optional(),
});

const execReportSendSchema = z.object({
  windowDays: z.union([z.literal(7), z.literal(30), z.literal(90)]).optional(),
});

// GET /api/agents/reports/config — schedule, recipients, white-label branding & live WhatsApp preview
agentOrchestratorRouter.get("/reports/config", async (req, res) => {
  const b = biz(req);
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: EXEC_REPORT_RULE_TYPE } },
  });
  const config = normalizeExecReportConfig(rule?.config);
  const windowDays: BiWindowDays = config.cadence === "WEEKLY" ? 7 : 30;
  const report = await loadExecutiveBiReport(b, windowDays);
  const whatsappPreview = renderExecutiveReportWhatsApp(report, config.language);

  res.json({
    config: {
      enabled: config.enabled,
      cadence: config.cadence,
      weeklyDay: config.weeklyDay,
      monthlyDay: config.monthlyDay,
      language: config.language,
      emailRecipients: config.emailRecipients,
      whatsappRecipients: config.whatsappRecipients,
      whiteLabelName: config.whiteLabelName,
      accentHex: config.accentHex,
      hideDepioroBranding: config.hideDepioroBranding,
      lastSentAt: config.lastSentAt,
    },
    whatsappPreview,
    history: config.history,
  });
});

// PUT /api/agents/reports/config — save cadence, recipients & white-label settings
agentOrchestratorRouter.put(
  "/reports/config",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const body = execReportConfigSchema.parse(req.body ?? {});
    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: EXEC_REPORT_RULE_TYPE } },
    });
    const current = normalizeExecReportConfig(existing?.config);
    const merged = normalizeExecReportConfig({ ...current, ...body });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: EXEC_REPORT_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: EXEC_REPORT_RULE_TYPE,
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
        action: "EXEC_REPORT_CONFIG_UPDATED",
        targetType: "AutomationRule",
        meta: {
          enabled: merged.enabled,
          cadence: merged.cadence,
          emailCount: merged.emailRecipients.length,
          whatsappCount: merged.whatsappRecipients.length,
        },
        ip: req.ip,
      },
    });

    res.json({ config: merged });
  },
);

// GET /api/agents/reports/pdf-html?days=7|30|90 — XSS-escaped print/PDF-ready HTML executive brief
agentOrchestratorRouter.get("/reports/pdf-html", async (req, res) => {
  const b = biz(req);
  const windowDays = normalizeBiWindow(req.query.days);
  const [rule, report] = await Promise.all([
    prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: EXEC_REPORT_RULE_TYPE } },
    }),
    loadExecutiveBiReport(b, windowDays),
  ]);
  const config = normalizeExecReportConfig(rule?.config);
  const html = renderExecutiveReportHtml(report, {
    whiteLabelName: config.whiteLabelName,
    accentHex: config.accentHex,
    hideDepioroBranding: config.hideDepioroBranding,
  });

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:;");
  res.send(html);
});

// POST /api/agents/reports/send-now — dispatch executive brief via Email & WhatsApp and log delivery history
agentOrchestratorRouter.post("/reports/send-now", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = execReportSendSchema.parse(req.body ?? {});
  const existing = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: EXEC_REPORT_RULE_TYPE } },
  });
  const current = normalizeExecReportConfig(existing?.config);
  const windowDays: BiWindowDays = body.windowDays ?? (current.cadence === "WEEKLY" ? 7 : 30);
  const report = await loadExecutiveBiReport(b, windowDays);

  const emailTargets =
    current.emailRecipients.length > 0
      ? current.emailRecipients
      : b.email
        ? [b.email.trim().toLowerCase()]
        : [];
  const whatsappTargets =
    current.whatsappRecipients.length > 0
      ? current.whatsappRecipients
      : b.phone
        ? normalizeExecReportConfig({ whatsappRecipients: [b.phone] }).whatsappRecipients
        : [];

  if (emailTargets.length === 0 && whatsappTargets.length === 0) {
    throw new HttpError(400, "Add at least one email or WhatsApp recipient before dispatching.");
  }

  const emailPayload = renderExecutiveReportEmail(report, {
    whiteLabelName: current.whiteLabelName,
    accentHex: current.accentHex,
    hideDepioroBranding: current.hideDepioroBranding,
    language: current.language,
  });
  const waBody = renderExecutiveReportWhatsApp(report, current.language);

  let emailsSent = 0;
  for (const to of emailTargets) {
    const result = await email.send({ to, ...emailPayload });
    if (result.ok) emailsSent += 1;
  }

  let whatsappsSent = 0;
  for (const phone of whatsappTargets) {
    const result = await whatsapp.sendText(phone, waBody);
    await prisma.messageLog.create({
      data: {
        businessId: b.id,
        channel: "WHATSAPP",
        provider: result.provider,
        to: phone,
        body: waBody,
        kind: "EXECUTIVE_REPORT",
        status: result.ok ? "SENT" : "FAILED",
        providerRef: result.ref,
        error: result.error,
      },
    });
    if (result.ok) whatsappsSent += 1;
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const channels: ExecReportDeliveryRecord["channels"] = [];
  if (emailsSent > 0) channels.push("EMAIL");
  if (whatsappsSent > 0) channels.push("WHATSAPP");
  if (channels.length === 0) channels.push("PDF_HTML");

  const delivery: ExecReportDeliveryRecord = {
    id: `erep_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    sentAt: nowIso,
    cadence: current.cadence,
    windowDays,
    overallScore: report.overallScore,
    grade: report.grade,
    channels,
    emailsSent,
    whatsappsSent,
    triggeredBy: "MANUAL",
  };

  const nextConfig = normalizeExecReportConfig({
    ...current,
    lastSentAt: nowIso,
    history: [delivery, ...current.history].slice(0, 30),
  });

  await prisma.automationRule.upsert({
    where: { businessId_type: { businessId: b.id, type: EXEC_REPORT_RULE_TYPE } },
    create: {
      businessId: b.id,
      type: EXEC_REPORT_RULE_TYPE,
      enabled: nextConfig.enabled,
      lastRunAt: now,
      config: nextConfig as unknown as Prisma.InputJsonValue,
    },
    update: {
      lastRunAt: now,
      config: nextConfig as unknown as Prisma.InputJsonValue,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "EXEC_REPORT_DISPATCHED",
      targetType: "AutomationRule",
      meta: {
        deliveryId: delivery.id,
        windowDays,
        emailsSent,
        whatsappsSent,
        overallScore: report.overallScore,
      },
      ip: req.ip,
    },
  });

  res.status(201).json({ ok: true, emailsSent, whatsappsSent, delivery });
});

// GET /api/agents/reports/export — OWASP formula-safe CSV export of executive report delivery history
agentOrchestratorRouter.get("/reports/export", async (req, res) => {
  const b = biz(req);
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: EXEC_REPORT_RULE_TYPE } },
  });
  const config = normalizeExecReportConfig(rule?.config);
  const csv = formatExecReportHistoryCsv(config.history);

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-exec-report-history.csv"');
  res.send(csv);
});

// ── Phase 129: Anomaly Detection Engine (Traffic, Review & Credit Burn Alerts) ──

const anomalyConfigUpdateSchema = z.object({
  enabled: z.boolean().optional(),
  sensitivity: z.enum(ANOMALY_SENSITIVITIES).optional(),
  creditBurnSpikeMultiplier: z.number().min(1.3).max(5).optional(),
  lowCreditWarningThreshold: z.number().int().min(5).max(500).optional(),
  notifyOnCritical: z.boolean().optional(),
});

const anomalyAlertStatusSchema = z.object({
  status: z.enum(["ACKNOWLEDGED", "RESOLVED"]),
  resolutionNote: z.string().trim().max(300).optional(),
});

async function loadAnomalyLiveSignals(business: { id: string; name: string; aiCredits: number }) {
  const now = new Date();
  const msDay = 24 * 60 * 60 * 1000;
  const sevenDaysAgo = new Date(now.getTime() - 7 * msDay);
  const twentyEightDaysAgo = new Date(now.getTime() - 28 * msDay);

  const [invoices, orders, leads, reviews, creditBurns, messages] = await Promise.all([
    prisma.invoice.findMany({
      where: { businessId: business.id, status: "PAID", updatedAt: { gte: twentyEightDaysAgo } },
      select: { total: true, updatedAt: true },
      take: 3000,
    }),
    prisma.order.findMany({
      where: { businessId: business.id, status: { not: "CANCELLED" }, createdAt: { gte: twentyEightDaysAgo } },
      select: { total: true, createdAt: true },
      take: 3000,
    }),
    prisma.crmLead.findMany({
      where: { businessId: business.id, createdAt: { gte: twentyEightDaysAgo } },
      select: { createdAt: true },
      take: 2000,
    }),
    prisma.googleReview.findMany({
      where: { businessId: business.id },
      select: { rating: true, createdAt: true },
      take: 1000,
    }),
    prisma.aiCreditLedger.findMany({
      where: { businessId: business.id, delta: { lt: 0 }, createdAt: { gte: twentyEightDaysAgo } },
      select: { delta: true, createdAt: true },
      take: 2000,
    }),
    prisma.messageLog.findMany({
      where: { businessId: business.id, createdAt: { gte: sevenDaysAgo } },
      select: { status: true },
      take: 2000,
    }),
  ]);

  let revenueLast7dPaise = 0;
  let revenuePrior21dPaise = 0;
  for (const inv of invoices) {
    if (inv.updatedAt.getTime() >= sevenDaysAgo.getTime()) revenueLast7dPaise += inv.total;
    else revenuePrior21dPaise += inv.total;
  }

  let ordersLast7d = 0;
  let ordersPrior21d = 0;
  for (const ord of orders) {
    if (ord.createdAt.getTime() >= sevenDaysAgo.getTime()) {
      revenueLast7dPaise += ord.total;
      ordersLast7d += 1;
    } else {
      revenuePrior21dPaise += ord.total;
      ordersPrior21d += 1;
    }
  }

  let leadsLast7d = 0;
  let leadsPrior21d = 0;
  for (const l of leads) {
    if (l.createdAt.getTime() >= sevenDaysAgo.getTime()) leadsLast7d += 1;
    else leadsPrior21d += 1;
  }

  const recentReviews = reviews.filter((r) => r.createdAt.getTime() >= sevenDaysAgo.getTime());
  const lowStarReviewsLast7d = recentReviews.filter((r) => r.rating <= 3).length;
  const avgRatingLast7d =
    recentReviews.length > 0
      ? recentReviews.reduce((s, r) => s + r.rating, 0) / recentReviews.length
      : null;
  const avgRatingHistorical =
    reviews.length > 0 ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0;

  let creditsBurnedLast7d = 0;
  let creditsBurnedPrior21d = 0;
  for (const c of creditBurns) {
    const used = Math.abs(c.delta);
    if (c.createdAt.getTime() >= sevenDaysAgo.getTime()) creditsBurnedLast7d += used;
    else creditsBurnedPrior21d += used;
  }

  const messagesSentLast7d = messages.filter((m) => m.status === "SENT").length;
  const messagesFailedLast7d = messages.filter((m) => m.status === "FAILED").length;

  return {
    businessName: business.name,
    revenueLast7dPaise,
    revenueBaselineWeeklyPaise: Math.round(revenuePrior21dPaise / 3),
    ordersLast7d,
    ordersBaselineWeekly: Math.round((ordersPrior21d / 3) * 10) / 10,
    leadsLast7d,
    leadsBaselineWeekly: Math.round((leadsPrior21d / 3) * 10) / 10,
    lowStarReviewsLast7d,
    avgRatingLast7d,
    avgRatingHistorical,
    aiCreditsBalance: business.aiCredits,
    creditsBurnedLast7d,
    creditsBurnedBaselineWeekly: Math.round((creditsBurnedPrior21d / 3) * 10) / 10,
    messagesSentLast7d,
    messagesFailedLast7d,
    now,
  };
}

// GET /api/agents/anomalies — anomaly detector config, live stability score & alert queue
agentOrchestratorRouter.get("/anomalies", async (req, res) => {
  const b = biz(req);
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: ANOMALY_DETECTION_RULE_TYPE } },
  });
  const config = normalizeAnomalyConfig(rule?.config);
  const signals = await loadAnomalyLiveSignals(b);
  const liveEval = evaluateWorkspaceAnomalies(signals, config);
  const summary = computeAnomalySummary(config, liveEval.stabilityScore);

  res.json({
    config: {
      enabled: config.enabled,
      sensitivity: config.sensitivity,
      creditBurnSpikeMultiplier: config.creditBurnSpikeMultiplier,
      lowCreditWarningThreshold: config.lowCreditWarningThreshold,
      notifyOnCritical: config.notifyOnCritical,
      lastScanAt: config.lastScanAt,
    },
    summary,
    liveDiagnostics: liveEval.diagnostics,
    runs: config.runs.slice(0, 15),
    alerts: config.alerts.slice(0, 60),
  });
});

// PUT /api/agents/anomalies/config — update anomaly sensitivity & credit burn thresholds
agentOrchestratorRouter.put(
  "/anomalies/config",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const body = anomalyConfigUpdateSchema.parse(req.body ?? {});
    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: ANOMALY_DETECTION_RULE_TYPE } },
    });
    const current = normalizeAnomalyConfig(existing?.config);
    const merged = normalizeAnomalyConfig({ ...current, ...body });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: ANOMALY_DETECTION_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: ANOMALY_DETECTION_RULE_TYPE,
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
        action: "ANOMALY_CONFIG_UPDATED",
        targetType: "AutomationRule",
        meta: {
          enabled: merged.enabled,
          sensitivity: merged.sensitivity,
          creditBurnSpikeMultiplier: merged.creditBurnSpikeMultiplier,
          lowCreditWarningThreshold: merged.lowCreditWarningThreshold,
        },
        ip: req.ip,
      },
    });

    res.json({ config: merged });
  },
);

// POST /api/agents/anomalies/scan — run live anomaly detection scan & persist deduplicated alerts
agentOrchestratorRouter.post(
  "/anomalies/scan",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: ANOMALY_DETECTION_RULE_TYPE } },
    });
    const current = normalizeAnomalyConfig(existing?.config);
    if (!current.enabled) {
      throw new HttpError(400, "Anomaly Detection Engine is paused. Enable it to run scans.");
    }

    const signals = await loadAnomalyLiveSignals(b);
    const evaluation = evaluateWorkspaceAnomalies(signals, current);
    const now = new Date();
    const nowIso = now.toISOString();

    const activeFingerprints = new Set(
      current.alerts.filter((a) => a.status === "OPEN" || a.status === "ACKNOWLEDGED").map((a) => a.fingerprint),
    );
    const newAlerts: AnomalyAlert[] = [];
    for (const cand of evaluation.candidates) {
      if (activeFingerprints.has(cand.fingerprint)) continue;
      newAlerts.push({
        id: `anm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        ...cand,
        status: "OPEN",
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }

    const criticalCount = newAlerts.filter((a) => a.severity === "CRITICAL").length;
    const run: AnomalyScanRun = {
      id: `arun_${Date.now().toString(36)}`,
      ranAt: nowIso,
      stabilityScore: evaluation.stabilityScore,
      grade: evaluation.grade,
      detectedCount: evaluation.candidates.length,
      newAlertsCount: newAlerts.length,
      criticalCount,
    };

    const nextConfig = normalizeAnomalyConfig({
      ...current,
      lastScanAt: nowIso,
      lastStabilityScore: evaluation.stabilityScore,
      runs: [run, ...current.runs].slice(0, 30),
      alerts: [...newAlerts, ...current.alerts].slice(0, 100),
    });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: ANOMALY_DETECTION_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: ANOMALY_DETECTION_RULE_TYPE,
        enabled: nextConfig.enabled,
        lastRunAt: now,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
      update: {
        lastRunAt: now,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
    });

    if (criticalCount > 0 && current.notifyOnCritical) {
      await prisma.notification.create({
        data: {
          businessId: b.id,
          title: `Anomaly Engine flagged ${criticalCount} critical alert(s)`,
          body: `System Stability Score is ${evaluation.stabilityScore}/100 (${evaluation.grade}). Inspect anomalies in AI Assistant.`,
          type: "WARNING",
          link: "/ai?tab=assistant",
        },
      });
    }

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "ANOMALY_SCAN_COMPLETED",
        targetType: "AutomationRule",
        meta: {
          stabilityScore: evaluation.stabilityScore,
          detectedCount: evaluation.candidates.length,
          newAlertsCount: newAlerts.length,
          criticalCount,
        },
        ip: req.ip,
      },
    });

    res.status(201).json({ run, newAlerts });
  },
);

// POST /api/agents/anomalies/alerts/:alertId/status — acknowledge or resolve an anomaly alert
agentOrchestratorRouter.post(
  "/anomalies/alerts/:alertId/status",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const alertId = param(req, "alertId");
    const body = anomalyAlertStatusSchema.parse(req.body ?? {});
    const rule = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: ANOMALY_DETECTION_RULE_TYPE } },
    });
    const current = normalizeAnomalyConfig(rule?.config);
    if (!current.alerts.some((a) => a.id === alertId)) {
      throw new HttpError(404, "Anomaly alert not found");
    }
    const nowIso = new Date().toISOString();
    const nextConfig = normalizeAnomalyConfig({
      ...current,
      alerts: current.alerts.map((a) =>
        a.id === alertId
          ? { ...a, status: body.status, resolutionNote: body.resolutionNote, updatedAt: nowIso }
          : a,
      ),
    });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: ANOMALY_DETECTION_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: ANOMALY_DETECTION_RULE_TYPE,
        enabled: nextConfig.enabled,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
      update: { config: nextConfig as unknown as Prisma.InputJsonValue },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "ANOMALY_ALERT_STATUS_UPDATED",
        targetType: "AutomationRule",
        meta: { alertId, status: body.status },
        ip: req.ip,
      },
    });

    res.json({ ok: true, status: body.status });
  },
);

// GET /api/agents/anomalies/export — OWASP formula-safe CSV export of anomaly alerts
agentOrchestratorRouter.get("/anomalies/export", async (req, res) => {
  const b = biz(req);
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: ANOMALY_DETECTION_RULE_TYPE } },
  });
  const config = normalizeAnomalyConfig(rule?.config);
  const csv = formatAnomaliesCsv(config.alerts);

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-anomaly-alerts.csv"');
  res.send(csv);
});

// ── Phase 130: AI Evaluation Harness (Accuracy, Grounding, Latency & Cost Benchmarks) ──

const evalConfigUpdateSchema = z.object({
  minAccuracyPct: z.number().int().min(50).max(100).optional(),
  minGroundingPct: z.number().int().min(50).max(100).optional(),
  maxLatencyMs: z.number().int().min(1).max(10_000).optional(),
  maxCreditsPerRun: z.number().int().min(1).max(500).optional(),
  notifyOnSlaBreach: z.boolean().optional(),
});

const evalRunSchema = z.object({
  suite: z.enum(AI_EVAL_SUITES).optional(),
});

// GET /api/agents/evals — SLA config, Stage 13 posture, 30d AI credit burn telemetry & benchmark runs
agentOrchestratorRouter.get("/evals", async (req, res) => {
  const b = biz(req);
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [rule, creditBurns] = await Promise.all([
    prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: AI_EVAL_HARNESS_RULE_TYPE } },
    }),
    prisma.aiCreditLedger.findMany({
      where: { businessId: b.id, delta: { lt: 0 }, createdAt: { gte: thirtyDaysAgo } },
      select: { delta: true },
      take: 2000,
    }),
  ]);
  const config = normalizeAiEvalConfig(rule?.config);
  const creditsBurned30d = creditBurns.reduce((s, e) => s + Math.abs(e.delta), 0);
  const aiOps30d = creditBurns.length;
  const avgCreditsPerOp = aiOps30d > 0 ? Math.round((creditsBurned30d / aiOps30d) * 100) / 100 : 0;

  res.json({
    config: {
      minAccuracyPct: config.minAccuracyPct,
      minGroundingPct: config.minGroundingPct,
      maxLatencyMs: config.maxLatencyMs,
      maxCreditsPerRun: config.maxCreditsPerRun,
      notifyOnSlaBreach: config.notifyOnSlaBreach,
      lastRunAt: config.lastRunAt,
    },
    suites: AI_EVAL_SUITES,
    posture: getAgentsBiPosture(),
    liveTelemetry: {
      aiCreditsBalance: b.aiCredits,
      creditsBurned30d,
      aiOps30d,
      avgCreditsPerOp,
    },
    runs: config.runs,
  });
});

// PUT /api/agents/evals/config — update AI evaluation SLA thresholds
agentOrchestratorRouter.put(
  "/evals/config",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const body = evalConfigUpdateSchema.parse(req.body ?? {});
    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: AI_EVAL_HARNESS_RULE_TYPE } },
    });
    const current = normalizeAiEvalConfig(existing?.config);
    const merged = normalizeAiEvalConfig({ ...current, ...body });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: AI_EVAL_HARNESS_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: AI_EVAL_HARNESS_RULE_TYPE,
        enabled: true,
        config: merged as unknown as Prisma.InputJsonValue,
      },
      update: {
        config: merged as unknown as Prisma.InputJsonValue,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "AI_EVAL_CONFIG_UPDATED",
        targetType: "AutomationRule",
        meta: {
          minAccuracyPct: merged.minAccuracyPct,
          minGroundingPct: merged.minGroundingPct,
          maxLatencyMs: merged.maxLatencyMs,
          maxCreditsPerRun: merged.maxCreditsPerRun,
        },
        ip: req.ip,
      },
    });

    res.json({ config: merged });
  },
);

// POST /api/agents/evals/run — execute AI Evaluation Harness benchmark & persist telemetry
agentOrchestratorRouter.post(
  "/evals/run",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const body = evalRunSchema.parse(req.body ?? {});
    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: AI_EVAL_HARNESS_RULE_TYPE } },
    });
    const current = normalizeAiEvalConfig(existing?.config);
    const now = new Date();
    const run = runAiEvaluationBenchmark({
      businessName: b.name,
      suite: body.suite ?? "FULL_STAGE13",
      config: current,
      now,
    });

    const nextConfig = normalizeAiEvalConfig({
      ...current,
      lastRunAt: run.ranAt,
      runs: [run, ...current.runs].slice(0, 25),
    });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: AI_EVAL_HARNESS_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: AI_EVAL_HARNESS_RULE_TYPE,
        enabled: true,
        lastRunAt: now,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
      update: {
        lastRunAt: now,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
    });

    if (!run.slaPassed && current.notifyOnSlaBreach) {
      await prisma.notification.create({
        data: {
          businessId: b.id,
          title: `AI Evaluation SLA breach (${run.suite})`,
          body: `${run.passedCases}/${run.totalCases} passed. ${run.slaBreaches[0] ?? "Inspect AI Evals tab."}`,
          type: "WARNING",
          link: "/ai?tab=assistant",
        },
      });
    }

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "AI_EVAL_RUN_COMPLETED",
        targetType: "AutomationRule",
        meta: {
          runId: run.id,
          suite: run.suite,
          overallScore: run.overallScore,
          accuracyPct: run.accuracyPct,
          groundingPct: run.groundingPct,
          p95LatencyMs: run.p95LatencyMs,
          slaPassed: run.slaPassed,
        },
        ip: req.ip,
      },
    });

    res.status(201).json({ run, posture: getAgentsBiPosture() });
  },
);

// GET /api/agents/evals/export — OWASP formula-safe CSV export of AI evaluation runs
agentOrchestratorRouter.get("/evals/export", async (req, res) => {
  const b = biz(req);
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: AI_EVAL_HARNESS_RULE_TYPE } },
  });
  const config = normalizeAiEvalConfig(rule?.config);
  const csv = formatAiEvalHistoryCsv(config.runs);

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-ai-eval-runs.csv"');
  res.send(csv);
});
