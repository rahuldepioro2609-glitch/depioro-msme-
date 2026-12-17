/**
 * Phase 111 — Event-Driven Marketing Automation Routes (/api/workflows)
 */

import type { Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { biz } from "../lib/auth.js";
import { HttpError, param } from "../lib/http.js";
import { requireWorkspacePermission } from "../lib/rbac.js";
import {
  buildWorkflowVisualGraph,
  simulateWorkflowBlueprint,
  validateWorkflowBlueprint,
  WORKFLOW_TEMPLATE_VARIABLES,
} from "../lib/workflowBuilder.js";
import {
  computeWorkflowSummary,
  formatWorkflowRunsCsv,
  normalizeTriggerConfig,
  normalizeWorkflowSteps,
  WORKFLOW_STATUSES,
  WORKFLOW_STEP_CATALOG,
  WORKFLOW_TRIGGER_CATALOG,
  WORKFLOW_TRIGGER_TYPES,
} from "../lib/workflowEngine.js";
import {
  listWorkflowRecipes,
  materializeWorkflowRecipe,
  RECIPE_CATEGORIES,
  RECIPE_LANGUAGES,
  RECIPE_VERTICALS,
  summarizeRecipeCatalog,
} from "../lib/workflowRecipes.js";
import { executeWorkflowById } from "../services/workflowExecutor.js";

export const workflowsRouter = Router();

const createWorkflowSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300).optional().nullable(),
  triggerType: z.enum(WORKFLOW_TRIGGER_TYPES),
  triggerConfig: z.record(z.unknown()).optional(),
  status: z.enum(WORKFLOW_STATUSES).optional(),
  steps: z.array(z.record(z.unknown())).min(1).max(20),
  maxRunsPerContactPerDay: z.number().int().min(1).max(50).optional(),
  cooldownMinutes: z.number().int().min(0).max(10_080).optional(),
  respectQuietHours: z.boolean().optional(),
});

const updateWorkflowSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(300).optional().nullable(),
  triggerType: z.enum(WORKFLOW_TRIGGER_TYPES).optional(),
  triggerConfig: z.record(z.unknown()).optional(),
  status: z.enum(WORKFLOW_STATUSES).optional(),
  steps: z.array(z.record(z.unknown())).min(1).max(20).optional(),
  maxRunsPerContactPerDay: z.number().int().min(1).max(50).optional(),
  cooldownMinutes: z.number().int().min(0).max(10_080).optional(),
  respectQuietHours: z.boolean().optional(),
});

const blueprintPreviewSchema = z.object({
  triggerType: z.enum(WORKFLOW_TRIGGER_TYPES),
  triggerConfig: z.record(z.unknown()).optional(),
  steps: z.array(z.record(z.unknown())).max(20),
});

const simulateBlueprintSchema = blueprintPreviewSchema.extend({
  samplePayload: z
    .object({
      contactName: z.string().trim().max(100).optional(),
      contactPhone: z.string().trim().max(24).optional(),
      source: z.string().trim().max(40).optional(),
      stageSlug: z.string().trim().max(60).optional(),
      tag: z.string().trim().max(40).optional(),
      amountInr: z.number().min(0).max(100_000_000).optional(),
      rating: z.number().int().min(1).max(5).optional(),
      orderNumber: z.union([z.string().max(40), z.number()]).optional(),
      invoiceNumber: z.string().trim().max(40).optional(),
    })
    .optional(),
});

const installRecipeSchema = z.object({
  language: z.enum(RECIPE_LANGUAGES).optional(),
  customName: z.string().trim().min(2).max(100).optional(),
  activateImmediately: z.boolean().optional(),
});

const triggerWorkflowSchema = z.object({
  dryRun: z.boolean().optional(),
  ignoreQuietHours: z.boolean().optional(),
  eventId: z.string().trim().max(100).optional(),
  contactName: z.string().trim().max(100).optional(),
  contactPhone: z.string().trim().max(24).optional(),
  leadId: z.string().trim().max(64).optional(),
  customerId: z.string().trim().max(64).optional(),
  source: z.string().trim().max(40).optional(),
  tag: z.string().trim().max(40).optional(),
  amountInr: z.number().min(0).max(100_000_000).optional(),
  rating: z.number().int().min(1).max(5).optional(),
  orderNumber: z.union([z.string().max(40), z.number()]).optional(),
  invoiceNumber: z.string().trim().max(40).optional(),
});

// GET /api/workflows — list workflows, summary KPIs & trigger/step/variable catalog
workflowsRouter.get("/", async (req, res) => {
  const b = biz(req);
  const [workflows, waitingRunsCount] = await Promise.all([
    prisma.marketingWorkflow.findMany({
      where: { businessId: b.id, status: { not: "ARCHIVED" } },
      orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
    }),
    prisma.workflowRun.count({
      where: { businessId: b.id, status: "WAITING" },
    }),
  ]);

  const summary = computeWorkflowSummary(workflows, waitingRunsCount);
  res.json({
    summary,
    workflows,
    catalog: {
      triggers: WORKFLOW_TRIGGER_CATALOG,
      steps: WORKFLOW_STEP_CATALOG,
      variables: WORKFLOW_TEMPLATE_VARIABLES,
    },
  });
});

// POST /api/workflows/validate — lint draft workflow & project visual node graph
workflowsRouter.post("/validate", async (req, res) => {
  biz(req);
  const body = blueprintPreviewSchema.parse(req.body ?? {});
  const validation = validateWorkflowBlueprint({
    triggerType: body.triggerType,
    triggerConfig: body.triggerConfig,
    steps: body.steps,
  });
  const parsed = normalizeWorkflowSteps(body.steps);
  const errorIndexes = new Set(
    validation.errors
      .map((e) => e.stepIndex)
      .filter((idx): idx is number => typeof idx === "number"),
  );
  const graph = buildWorkflowVisualGraph({
    triggerType: body.triggerType,
    triggerConfig: body.triggerConfig,
    steps: parsed.steps,
    errorStepIndexes: errorIndexes,
  });

  res.json({ validation, graph });
});

// POST /api/workflows/simulate — zero-write in-memory dry-run preview for visual builder
workflowsRouter.post("/simulate", async (req, res) => {
  const b = biz(req);
  const body = simulateBlueprintSchema.parse(req.body ?? {});
  const validation = validateWorkflowBlueprint({
    triggerType: body.triggerType,
    triggerConfig: body.triggerConfig,
    steps: body.steps,
  });
  const parsed = normalizeWorkflowSteps(body.steps);
  const simulation = simulateWorkflowBlueprint({
    triggerType: body.triggerType,
    triggerConfig: body.triggerConfig,
    steps: parsed.steps,
    businessName: b.name,
    payload: body.samplePayload,
  });
  const graph = buildWorkflowVisualGraph({
    triggerType: body.triggerType,
    triggerConfig: body.triggerConfig,
    steps: parsed.steps,
  });

  res.json({ validation, simulation, graph });
});

// GET /api/workflows/recipes — prebuilt Indian MSME local growth recipes
workflowsRouter.get("/recipes", async (req, res) => {
  const b = biz(req);
  const category = typeof req.query.category === "string" ? req.query.category : undefined;
  const vertical = typeof req.query.vertical === "string" ? req.query.vertical : undefined;
  const search = typeof req.query.search === "string" ? req.query.search : undefined;

  const existing = await prisma.marketingWorkflow.findMany({
    where: { businessId: b.id, status: { not: "ARCHIVED" } },
    select: { name: true },
  });

  const recipes = listWorkflowRecipes({
    category,
    vertical,
    search,
    businessCategory: b.category,
    installedWorkflowNames: existing.map((w) => w.name),
  });
  const summary = summarizeRecipeCatalog(recipes);

  res.json({
    summary,
    recipes,
    categories: RECIPE_CATEGORIES,
    verticals: RECIPE_VERTICALS,
    languages: RECIPE_LANGUAGES,
  });
});

// POST /api/workflows/recipes/:key/install — 1-click install a prebuilt local growth recipe
workflowsRouter.post(
  "/recipes/:key/install",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const key = param(req, "key");
    const body = installRecipeSchema.parse(req.body ?? {});
    const materialized = materializeWorkflowRecipe(key, {
      language: body.language,
      customName: body.customName,
      activateImmediately: body.activateImmediately,
    });
    if (!materialized) throw new HttpError(404, "Growth recipe not found");

    const workflow = await prisma.marketingWorkflow.create({
      data: {
        businessId: b.id,
        name: materialized.name,
        description: materialized.description,
        triggerType: materialized.triggerType,
        triggerConfig: materialized.triggerConfig as Prisma.InputJsonValue,
        status: materialized.status,
        steps: materialized.steps as unknown as Prisma.InputJsonValue,
        maxRunsPerContactPerDay: materialized.maxRunsPerContactPerDay,
        cooldownMinutes: materialized.cooldownMinutes,
        respectQuietHours: materialized.respectQuietHours,
        createdById: req.userId ?? null,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "WORKFLOW_RECIPE_INSTALLED",
        targetType: "MarketingWorkflow",
        targetId: workflow.id,
        meta: {
          recipeKey: materialized.recipeKey,
          language: body.language ?? "HINGLISH",
          status: workflow.status,
        },
        ip: req.ip,
      },
    });

    res.status(201).json({
      workflow,
      recipeKey: materialized.recipeKey,
      validation: materialized.validation,
    });
  },
);

// GET /api/workflows/runs — recent workflow runs across workspace
workflowsRouter.get("/runs", async (req, res) => {
  const b = biz(req);
  const workflowId = typeof req.query.workflowId === "string" ? req.query.workflowId.trim() : undefined;
  const status = typeof req.query.status === "string" ? req.query.status.trim().toUpperCase() : undefined;
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));

  const runs = await prisma.workflowRun.findMany({
    where: {
      businessId: b.id,
      ...(workflowId ? { workflowId } : {}),
      ...(status ? { status } : {}),
    },
    include: {
      workflow: { select: { id: true, name: true, triggerType: true } },
      stepLogs: { orderBy: { stepIndex: "asc" } },
    },
    orderBy: { createdAt: "desc" },
    take: limit,
  });

  res.json({ runs });
});

// GET /api/workflows/runs/export — OWASP formula-safe CSV export
workflowsRouter.get("/runs/export", async (req, res) => {
  const b = biz(req);
  const runs = await prisma.workflowRun.findMany({
    where: { businessId: b.id },
    include: {
      workflow: { select: { name: true } },
      _count: { select: { stepLogs: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 500,
  });

  const csv = formatWorkflowRunsCsv(
    runs.map((r) => ({
      id: r.id,
      workflowName: r.workflow.name,
      triggerEvent: r.triggerEvent,
      contactName: r.contactName,
      contactPhone: r.contactPhone,
      status: r.status,
      stepsExecuted: r._count.stepLogs,
      error: r.error,
      startedAt: r.startedAt,
      completedAt: r.completedAt,
    })),
  );

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "WORKFLOW_RUNS_EXPORTED",
      targetType: "MarketingWorkflow",
      meta: { count: runs.length },
      ip: req.ip,
    },
  });

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-workflow-runs.csv"');
  res.send(csv);
});

// POST /api/workflows — create a new event-driven workflow
workflowsRouter.post("/", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = createWorkflowSchema.parse(req.body);
  const parsedSteps = normalizeWorkflowSteps(body.steps);
  if (parsedSteps.errors.length > 0) {
    throw new HttpError(400, parsedSteps.errors[0]);
  }
  const triggerConfig = normalizeTriggerConfig(body.triggerConfig);

  const workflow = await prisma.marketingWorkflow.create({
    data: {
      businessId: b.id,
      name: body.name,
      description: body.description ?? null,
      triggerType: body.triggerType,
      triggerConfig: triggerConfig as Prisma.InputJsonValue,
      status: body.status ?? "DRAFT",
      steps: parsedSteps.steps as unknown as Prisma.InputJsonValue,
      maxRunsPerContactPerDay: body.maxRunsPerContactPerDay ?? 3,
      cooldownMinutes: body.cooldownMinutes ?? 60,
      respectQuietHours: body.respectQuietHours ?? true,
      createdById: req.userId ?? null,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "WORKFLOW_CREATED",
      targetType: "MarketingWorkflow",
      targetId: workflow.id,
      meta: { name: workflow.name, triggerType: workflow.triggerType, stepCount: parsedSteps.steps.length },
      ip: req.ip,
    },
  });

  res.status(201).json({ workflow });
});

// GET /api/workflows/:id — get single workflow + recent runs
workflowsRouter.get("/:id", async (req, res) => {
  const b = biz(req);
  const id = param(req, "id");
  const workflow = await prisma.marketingWorkflow.findFirst({
    where: { id, businessId: b.id },
    include: {
      runs: {
        orderBy: { createdAt: "desc" },
        take: 25,
        include: { stepLogs: { orderBy: { stepIndex: "asc" } } },
      },
    },
  });
  if (!workflow) throw new HttpError(404, "Workflow not found");
  res.json({ workflow });
});

// PATCH /api/workflows/:id — update workflow definition or status
workflowsRouter.patch("/:id", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const id = param(req, "id");
  const existing = await prisma.marketingWorkflow.findFirst({
    where: { id, businessId: b.id },
  });
  if (!existing) throw new HttpError(404, "Workflow not found");

  const body = updateWorkflowSchema.parse(req.body);
  let stepsJson: Prisma.InputJsonValue | undefined;
  if (body.steps) {
    const parsed = normalizeWorkflowSteps(body.steps);
    if (parsed.errors.length > 0) throw new HttpError(400, parsed.errors[0]);
    stepsJson = parsed.steps as unknown as Prisma.InputJsonValue;
  }

  const updated = await prisma.marketingWorkflow.update({
    where: { id: existing.id },
    data: {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.triggerType !== undefined ? { triggerType: body.triggerType } : {}),
      ...(body.triggerConfig !== undefined
        ? { triggerConfig: normalizeTriggerConfig(body.triggerConfig) as Prisma.InputJsonValue }
        : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
      ...(stepsJson !== undefined ? { steps: stepsJson, version: { increment: 1 } } : {}),
      ...(body.maxRunsPerContactPerDay !== undefined
        ? { maxRunsPerContactPerDay: body.maxRunsPerContactPerDay }
        : {}),
      ...(body.cooldownMinutes !== undefined ? { cooldownMinutes: body.cooldownMinutes } : {}),
      ...(body.respectQuietHours !== undefined ? { respectQuietHours: body.respectQuietHours } : {}),
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "WORKFLOW_UPDATED",
      targetType: "MarketingWorkflow",
      targetId: updated.id,
      meta: { status: updated.status, version: updated.version },
      ip: req.ip,
    },
  });

  res.json({ workflow: updated });
});

// DELETE /api/workflows/:id — delete workflow
workflowsRouter.delete("/:id", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const id = param(req, "id");
  const existing = await prisma.marketingWorkflow.findFirst({
    where: { id, businessId: b.id },
  });
  if (!existing) throw new HttpError(404, "Workflow not found");

  await prisma.marketingWorkflow.delete({ where: { id: existing.id } });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "WORKFLOW_DELETED",
      targetType: "MarketingWorkflow",
      targetId: existing.id,
      meta: { name: existing.name },
      ip: req.ip,
    },
  });

  res.json({ ok: true });
});

// POST /api/workflows/:id/trigger — manual trigger / live test run
workflowsRouter.post("/:id/trigger", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const id = param(req, "id");
  const existing = await prisma.marketingWorkflow.findFirst({
    where: { id, businessId: b.id },
  });
  if (!existing) throw new HttpError(404, "Workflow not found");

  const body = triggerWorkflowSchema.parse(req.body ?? {});
  const result = await executeWorkflowById({
    workflowId: existing.id,
    businessId: b.id,
    businessName: b.name,
    triggerEvent: body.dryRun ? `TEST:${existing.triggerType}` : existing.triggerType,
    dryRun: Boolean(body.dryRun),
    ignoreQuietHours: Boolean(body.ignoreQuietHours),
    payload: {
      eventId: body.eventId,
      contactName: body.contactName ?? "Sample Customer",
      contactPhone: body.contactPhone ?? b.phone,
      leadId: body.leadId,
      customerId: body.customerId,
      source: body.source ?? "WHATSAPP",
      tag: body.tag,
      amountInr: body.amountInr ?? 2500,
      amountPaise: typeof body.amountInr === "number" ? Math.round(body.amountInr * 100) : 250_000,
      rating: body.rating ?? 5,
      orderNumber: body.orderNumber ?? "1001",
      invoiceNumber: body.invoiceNumber ?? "INV-001",
      businessName: b.name,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "WORKFLOW_TRIGGERED",
      targetType: "MarketingWorkflow",
      targetId: existing.id,
      meta: {
        runId: result.run.id,
        dryRun: Boolean(body.dryRun),
        status: result.run.status,
        deduplicated: result.deduplicated,
      },
      ip: req.ip,
    },
  });

  res.status(201).json(result);
});

// POST /api/workflows/:id/duplicate — clone an existing workflow into a DRAFT copy
workflowsRouter.post("/:id/duplicate", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const id = param(req, "id");
  const existing = await prisma.marketingWorkflow.findFirst({
    where: { id, businessId: b.id },
  });
  if (!existing) throw new HttpError(404, "Workflow not found");

  const copyName = `${existing.name.slice(0, 90)} (Copy)`;
  const clone = await prisma.marketingWorkflow.create({
    data: {
      businessId: b.id,
      name: copyName,
      description: existing.description,
      triggerType: existing.triggerType,
      triggerConfig: existing.triggerConfig as Prisma.InputJsonValue,
      status: "DRAFT",
      steps: existing.steps as Prisma.InputJsonValue,
      maxRunsPerContactPerDay: existing.maxRunsPerContactPerDay,
      cooldownMinutes: existing.cooldownMinutes,
      respectQuietHours: existing.respectQuietHours,
      createdById: req.userId ?? null,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "WORKFLOW_DUPLICATED",
      targetType: "MarketingWorkflow",
      targetId: clone.id,
      meta: { sourceWorkflowId: existing.id, name: clone.name },
      ip: req.ip,
    },
  });

  res.status(201).json({ workflow: clone });
});
