/**
 * Phase 111 — Event-Driven Marketing Automation Routes (/api/workflows)
 */

import type { Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { biz } from "../lib/auth.js";
import { requirePlanQuota } from "../lib/featureGate.js";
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
  buildAutomationAnalyticsReport,
  formatAutomationAnalyticsCsv,
  normalizeAnalyticsWindow,
} from "../lib/automationAnalytics.js";
import {
  AUTOMATION_GUARDRAILS_RULE_TYPE,
  checkContactEligibility,
  computeGuardrailsSummary,
  formatGuardrailsCsv,
  GOAL_EXIT_CATALOG,
  GOAL_EXIT_EVENTS,
  isQuietHoursIst,
  normalizeGuardrailsConfig,
  normalizePhoneKey,
  type GuardrailDecisionLog,
} from "../lib/automationGuardrails.js";
import {
  computeRecoverySummary,
  DEFAULT_RECOVERY_TEMPLATES,
  detectLowRatingSignals,
  formatRecoveryCsv,
  LOW_RATING_RECOVERY_RULE_TYPE,
  normalizeRecoveryConfig,
  RECOVERY_LANGUAGES,
  type RecoveryCase,
} from "../lib/lowRatingRecovery.js";
import {
  buildDripDispatchPlan,
  computeDripSummary,
  DRIP_CHANNELS,
  DRIP_LANGUAGES,
  formatDripLogsCsv,
  LEAD_DRIP_RULE_TYPE,
  normalizeDripConfig,
  normalizeDripSteps,
  type DripDispatchLog,
  type DripEnrollment,
  type DripSequence,
} from "../lib/leadDripSequences.js";
import {
  computeResponderSummary,
  DEFAULT_RESPONDER_TEMPLATES,
  evaluateMissedCallEvent,
  findAbandonedInquiries,
  formatResponderEventsCsv,
  isWithinBusinessHoursIst,
  MISSED_CALL_RESPONDER_RULE_TYPE,
  normalizeResponderConfig,
  RESPONDER_LANGUAGES,
  type ResponderEventLog,
} from "../lib/missedCallResponder.js";
import {
  buildOccasionDispatchPlan,
  computeUpcomingOccasions,
  DEFAULT_OCCASION_TEMPLATES,
  formatOccasionLogCsv,
  INDIAN_FESTIVAL_CALENDAR,
  normalizeOccasionConfig,
  OCCASION_JOURNEYS_RULE_TYPE,
  OCCASION_LANGUAGES,
  parseMonthDay,
  type OccasionDispatchLogEntry,
} from "../lib/occasionJourneys.js";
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

const occasionJourneyPatchSchema = z.object({
  enabled: z.boolean().optional(),
  leadDays: z.number().int().min(0).max(7).optional(),
  discountPct: z.number().int().min(0).max(80).optional(),
  couponPrefix: z.string().trim().max(12).optional(),
  validDays: z.number().int().min(1).max(30).optional(),
  language: z.enum(OCCASION_LANGUAGES).optional(),
  template: z.string().trim().min(5).max(1000).optional(),
});

const occasionConfigUpdateSchema = z.object({
  respectQuietHours: z.boolean().optional(),
  enabledFestivalKeys: z.array(z.string().trim().max(40)).max(24).optional(),
  journeys: z
    .object({
      BIRTHDAY: occasionJourneyPatchSchema.optional(),
      ANNIVERSARY: occasionJourneyPatchSchema.optional(),
      FESTIVAL: occasionJourneyPatchSchema.optional(),
    })
    .optional(),
});

const customerSpecialDatesSchema = z.object({
  customerId: z.string().trim().min(2).max(64),
  birthday: z.string().trim().max(16).optional().nullable(),
  anniversary: z.string().trim().max(16).optional().nullable(),
});

const runOccasionsSchema = z.object({
  dryRun: z.boolean().optional(),
  maxDispatches: z.number().int().min(1).max(100).optional(),
});

const responderConfigUpdateSchema = z.object({
  businessHoursStartIst: z.number().int().min(0).max(22).optional(),
  businessHoursEndIst: z.number().int().min(1).max(24).optional(),
  missedCall: z
    .object({
      enabled: z.boolean().optional(),
      cooldownMinutes: z.number().int().min(5).max(1440).optional(),
      autoCreateCrmLead: z.boolean().optional(),
      notifyOwner: z.boolean().optional(),
      language: z.enum(RESPONDER_LANGUAGES).optional(),
      inHoursTemplate: z.string().trim().min(5).max(1000).optional(),
      afterHoursTemplate: z.string().trim().min(5).max(1000).optional(),
    })
    .optional(),
  abandonedInquiry: z
    .object({
      enabled: z.boolean().optional(),
      staleMinutes: z.number().int().min(15).max(10080).optional(),
      lookbackDays: z.number().int().min(1).max(30).optional(),
      respectQuietHours: z.boolean().optional(),
      language: z.enum(RESPONDER_LANGUAGES).optional(),
      template: z.string().trim().min(5).max(1000).optional(),
    })
    .optional(),
});

const missedCallIngestSchema = z.object({
  callerPhone: z.string().trim().min(7).max(24),
  callerName: z.string().trim().max(100).optional().nullable(),
  dryRun: z.boolean().optional(),
});

const recoverAbandonedSchema = z.object({
  dryRun: z.boolean().optional(),
  maxBatch: z.number().int().min(1).max(50).optional(),
});

const dripStepSchema = z.object({
  id: z.string().trim().max(64).optional(),
  title: z.string().trim().min(2).max(80),
  delayHours: z.number().int().min(0).max(2160),
  channel: z.enum(DRIP_CHANNELS),
  message: z.string().trim().min(5).max(1000),
});

const saveDripSequenceSchema = z.object({
  id: z.string().trim().max(64).optional(),
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300).optional(),
  language: z.enum(DRIP_LANGUAGES).optional(),
  enabled: z.boolean().optional(),
  exitOnWon: z.boolean().optional(),
  exitOnLost: z.boolean().optional(),
  respectQuietHours: z.boolean().optional(),
  steps: z.array(dripStepSchema).min(1).max(10),
});

const enrollDripSchema = z.object({
  sequenceId: z.string().trim().min(2).max(64),
  leadIds: z.array(z.string().trim().min(2).max(64)).min(1).max(50),
});

const runDripsSchema = z.object({
  dryRun: z.boolean().optional(),
  ignoreQuietHours: z.boolean().optional(),
  maxDispatches: z.number().int().min(1).max(50).optional(),
});

const recoveryConfigUpdateSchema = z.object({
  enabled: z.boolean().optional(),
  starThreshold: z.number().int().min(1).max(3).optional(),
  slaHours: z.number().int().min(1).max(72).optional(),
  includeCoupon: z.boolean().optional(),
  couponPrefix: z.string().trim().max(12).optional(),
  discountPct: z.number().int().min(0).max(80).optional(),
  autoNotifyOwner: z.boolean().optional(),
  language: z.enum(RECOVERY_LANGUAGES).optional(),
  template: z.string().trim().min(5).max(1000).optional(),
});

const runRecoverySchema = z.object({
  dryRun: z.boolean().optional(),
  maxCases: z.number().int().min(1).max(50).optional(),
});

const resolveRecoveryCaseSchema = z.object({
  resolutionNote: z.string().trim().max(500).optional(),
});

const guardrailsConfigUpdateSchema = z.object({
  enabled: z.boolean().optional(),
  maxMessagesPerDay: z.number().int().min(1).max(20).optional(),
  maxMessagesPerWeek: z.number().int().min(1).max(50).optional(),
  minGapMinutes: z.number().int().min(0).max(1440).optional(),
  respectQuietHours: z.boolean().optional(),
  quietHoursStartIst: z.number().int().min(0).max(23).optional(),
  quietHoursEndIst: z.number().int().min(0).max(23).optional(),
  enabledGoalExits: z.array(z.enum(GOAL_EXIT_EVENTS)).max(10).optional(),
});

const addSuppressionSchema = z.object({
  phone: z.string().trim().min(7).max(24),
  reason: z.string().trim().max(160).optional(),
});

const checkEligibilitySchema = z.object({
  phone: z.string().trim().min(7).max(24),
  contactName: z.string().trim().max(100).optional(),
  channel: z.enum(["WHATSAPP", "SMS", "CALL"]).optional(),
  achievedGoals: z.array(z.enum(GOAL_EXIT_EVENTS)).max(10).optional(),
  ignoreQuietHours: z.boolean().optional(),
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

// GET /api/workflows/occasions — Birthday, Anniversary & Festival Auto-Offer Journeys
workflowsRouter.get("/occasions", async (req, res) => {
  const b = biz(req);
  const [rule, customers] = await Promise.all([
    prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: OCCASION_JOURNEYS_RULE_TYPE } },
    }),
    prisma.customer.findMany({
      where: { businessId: b.id },
      select: { id: true, name: true, phone: true },
      orderBy: { name: "asc" },
      take: 250,
    }),
  ]);

  const config = normalizeOccasionConfig(rule?.config);
  const upcoming = computeUpcomingOccasions({ config, customers, windowDays: 30 });
  const dateMap = new Map(config.customerDates.map((d) => [d.customerId, d]));
  const activeJourneys = (["BIRTHDAY", "ANNIVERSARY", "FESTIVAL"] as const).filter(
    (k) => config.journeys[k].enabled,
  ).length;

  res.json({
    config: {
      respectQuietHours: config.respectQuietHours,
      enabledFestivalKeys: config.enabledFestivalKeys,
      journeys: config.journeys,
    },
    summary: {
      activeJourneys,
      customersWithDates: config.customerDates.length,
      upcomingCount30d: upcoming.length,
      dueTodayCount: upcoming.filter((u) => u.isDueForDispatch).length,
      totalOffersSent: config.sentKeys.length,
    },
    upcoming,
    festivals: INDIAN_FESTIVAL_CALENDAR,
    defaultTemplates: DEFAULT_OCCASION_TEMPLATES,
    customers: customers.map((c) => ({
      ...c,
      birthday: dateMap.get(c.id)?.birthday ?? null,
      anniversary: dateMap.get(c.id)?.anniversary ?? null,
    })),
    recentLogs: config.recentLogs.slice(0, 30),
  });
});

// PUT /api/workflows/occasions/config — update Birthday, Anniversary & Festival journey settings
workflowsRouter.put(
  "/occasions/config",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const body = occasionConfigUpdateSchema.parse(req.body ?? {});
    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: OCCASION_JOURNEYS_RULE_TYPE } },
    });
    const current = normalizeOccasionConfig(existing?.config);

    const merged = normalizeOccasionConfig({
      ...current,
      ...(body.respectQuietHours !== undefined ? { respectQuietHours: body.respectQuietHours } : {}),
      ...(body.enabledFestivalKeys !== undefined ? { enabledFestivalKeys: body.enabledFestivalKeys } : {}),
      journeys: {
        BIRTHDAY: { ...current.journeys.BIRTHDAY, ...(body.journeys?.BIRTHDAY ?? {}) },
        ANNIVERSARY: { ...current.journeys.ANNIVERSARY, ...(body.journeys?.ANNIVERSARY ?? {}) },
        FESTIVAL: { ...current.journeys.FESTIVAL, ...(body.journeys?.FESTIVAL ?? {}) },
      },
    });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: OCCASION_JOURNEYS_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: OCCASION_JOURNEYS_RULE_TYPE,
        enabled: true,
        config: merged as unknown as Prisma.InputJsonValue,
      },
      update: {
        enabled: true,
        config: merged as unknown as Prisma.InputJsonValue,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "OCCASION_JOURNEY_CONFIG_UPDATED",
        targetType: "AutomationRule",
        meta: {
          birthdayEnabled: merged.journeys.BIRTHDAY.enabled,
          anniversaryEnabled: merged.journeys.ANNIVERSARY.enabled,
          festivalEnabled: merged.journeys.FESTIVAL.enabled,
          festivalsCount: merged.enabledFestivalKeys.length,
        },
        ip: req.ip,
      },
    });

    res.json({ config: merged });
  },
);

// PUT /api/workflows/occasions/customer-dates — save a customer's birthday & anniversary
workflowsRouter.put(
  "/occasions/customer-dates",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const body = customerSpecialDatesSchema.parse(req.body ?? {});
    const customer = await prisma.customer.findFirst({
      where: { id: body.customerId, businessId: b.id },
      select: { id: true, name: true },
    });
    if (!customer) throw new HttpError(404, "Customer not found");

    if (body.birthday && !parseMonthDay(body.birthday)) {
      throw new HttpError(400, "Invalid birthday date. Use YYYY-MM-DD or MM-DD.");
    }
    if (body.anniversary && !parseMonthDay(body.anniversary)) {
      throw new HttpError(400, "Invalid anniversary date. Use YYYY-MM-DD or MM-DD.");
    }

    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: OCCASION_JOURNEYS_RULE_TYPE } },
    });
    const current = normalizeOccasionConfig(existing?.config);
    const filtered = current.customerDates.filter((d) => d.customerId !== customer.id);
    if (body.birthday || body.anniversary) {
      filtered.push({
        customerId: customer.id,
        birthday: body.birthday || null,
        anniversary: body.anniversary || null,
      });
    }

    const updated = normalizeOccasionConfig({ ...current, customerDates: filtered });
    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: OCCASION_JOURNEYS_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: OCCASION_JOURNEYS_RULE_TYPE,
        enabled: true,
        config: updated as unknown as Prisma.InputJsonValue,
      },
      update: {
        config: updated as unknown as Prisma.InputJsonValue,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "CUSTOMER_SPECIAL_DATES_UPDATED",
        targetType: "Customer",
        targetId: customer.id,
        meta: { birthday: body.birthday ?? null, anniversary: body.anniversary ?? null },
        ip: req.ip,
      },
    });

    res.json({
      customerId: customer.id,
      birthday: body.birthday || null,
      anniversary: body.anniversary || null,
      totalTracked: updated.customerDates.length,
    });
  },
);

// POST /api/workflows/occasions/run — dry-run preview or live dispatch of due occasion offers
workflowsRouter.post(
  "/occasions/run",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const body = runOccasionsSchema.parse(req.body ?? {});
    const dryRun = Boolean(body.dryRun);
    const [rule, customers] = await Promise.all([
      prisma.automationRule.findUnique({
        where: { businessId_type: { businessId: b.id, type: OCCASION_JOURNEYS_RULE_TYPE } },
      }),
      prisma.customer.findMany({
        where: { businessId: b.id },
        select: { id: true, name: true, phone: true },
        take: 250,
      }),
    ]);

    const current = normalizeOccasionConfig(rule?.config);
    const plan = buildOccasionDispatchPlan({
      config: current,
      businessName: b.name,
      customers,
      maxDispatches: body.maxDispatches ?? 50,
    });

    const nowIso = new Date().toISOString();
    const newLogs: OccasionDispatchLogEntry[] = [];
    const newSentKeys: string[] = [];

    for (const item of plan.planned) {
      if (!dryRun) {
        await prisma.messageLog.create({
          data: {
            businessId: b.id,
            customerId: item.customerId,
            channel: "WHATSAPP",
            kind: "OCCASION_OFFER",
            to: item.phone,
            body: item.message,
            status: "SENT",
            provider: "occasion_journey",
            automated: true,
          },
        });
        newSentKeys.push(item.occasionKey);
      }
      newLogs.push({
        id: `occ_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        occasionKey: item.occasionKey,
        type: item.type,
        occasionName: item.occasionName,
        customerId: item.customerId,
        customerName: item.customerName,
        phone: item.phone,
        couponCode: item.couponCode,
        message: item.message,
        status: dryRun ? "DRY_RUN" : "SENT",
        sentAt: nowIso,
      });
    }

    if (!dryRun && newLogs.length > 0) {
      const nextConfig = normalizeOccasionConfig({
        ...current,
        sentKeys: [...current.sentKeys, ...newSentKeys],
        recentLogs: [...newLogs, ...current.recentLogs].slice(0, 100),
      });
      await prisma.automationRule.upsert({
        where: { businessId_type: { businessId: b.id, type: OCCASION_JOURNEYS_RULE_TYPE } },
        create: {
          businessId: b.id,
          type: OCCASION_JOURNEYS_RULE_TYPE,
          enabled: true,
          lastRunAt: new Date(),
          config: nextConfig as unknown as Prisma.InputJsonValue,
        },
        update: {
          lastRunAt: new Date(),
          config: nextConfig as unknown as Prisma.InputJsonValue,
        },
      });

      await prisma.auditLog.create({
        data: {
          actorId: req.userId,
          businessId: b.id,
          action: "OCCASION_JOURNEYS_DISPATCHED",
          targetType: "AutomationRule",
          meta: { sentCount: newLogs.length, skippedAlreadySent: plan.skippedAlreadySent },
          ip: req.ip,
        },
      });
    }

    res.status(201).json({
      dryRun,
      dispatchedCount: newLogs.length,
      skippedAlreadySent: plan.skippedAlreadySent,
      skippedNoPhone: plan.skippedNoPhone,
      dispatches: newLogs,
    });
  },
);

// GET /api/workflows/occasions/export — OWASP formula-safe CSV export of occasion dispatches
workflowsRouter.get("/occasions/export", async (req, res) => {
  const b = biz(req);
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: OCCASION_JOURNEYS_RULE_TYPE } },
  });
  const config = normalizeOccasionConfig(rule?.config);
  const csv = formatOccasionLogCsv(config.recentLogs);

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-occasion-offers.csv"');
  res.send(csv);
});

// GET /api/workflows/responder — Missed-Call Text-Back & Abandoned Inquiry Auto-Responder state
workflowsRouter.get("/responder", async (req, res) => {
  const b = biz(req);
  const [rule, openLeads] = await Promise.all([
    prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: MISSED_CALL_RESPONDER_RULE_TYPE } },
    }),
    prisma.crmLead.findMany({
      where: { businessId: b.id, status: "OPEN", lastContactedAt: null },
      select: {
        id: true,
        name: true,
        phone: true,
        source: true,
        status: true,
        lastContactedAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
  ]);

  const config = normalizeResponderConfig(rule?.config);
  const storeUrl = b.storeSlug ? `/s/${b.storeSlug}` : "";
  const { candidates } = findAbandonedInquiries({
    config,
    businessName: b.name,
    businessPhone: b.phone,
    storeUrl,
    leads: openLeads,
    maxBatch: 30,
  });
  const summary = computeResponderSummary(config, candidates.length);
  const hoursStatus = isWithinBusinessHoursIst(
    new Date(),
    config.businessHoursStartIst,
    config.businessHoursEndIst,
  );

  res.json({
    config: {
      businessHoursStartIst: config.businessHoursStartIst,
      businessHoursEndIst: config.businessHoursEndIst,
      missedCall: config.missedCall,
      abandonedInquiry: config.abandonedInquiry,
    },
    hoursStatus,
    summary,
    pendingAbandoned: candidates,
    recentEvents: config.recentEvents.slice(0, 30),
    defaultTemplates: DEFAULT_RESPONDER_TEMPLATES,
  });
});

// PUT /api/workflows/responder/config — update Missed-Call & Abandoned Inquiry Responder settings
workflowsRouter.put(
  "/responder/config",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const body = responderConfigUpdateSchema.parse(req.body ?? {});
    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: MISSED_CALL_RESPONDER_RULE_TYPE } },
    });
    const current = normalizeResponderConfig(existing?.config);

    const merged = normalizeResponderConfig({
      ...current,
      ...(body.businessHoursStartIst !== undefined
        ? { businessHoursStartIst: body.businessHoursStartIst }
        : {}),
      ...(body.businessHoursEndIst !== undefined
        ? { businessHoursEndIst: body.businessHoursEndIst }
        : {}),
      missedCall: { ...current.missedCall, ...(body.missedCall ?? {}) },
      abandonedInquiry: { ...current.abandonedInquiry, ...(body.abandonedInquiry ?? {}) },
    });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: MISSED_CALL_RESPONDER_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: MISSED_CALL_RESPONDER_RULE_TYPE,
        enabled: merged.missedCall.enabled || merged.abandonedInquiry.enabled,
        config: merged as unknown as Prisma.InputJsonValue,
      },
      update: {
        enabled: merged.missedCall.enabled || merged.abandonedInquiry.enabled,
        config: merged as unknown as Prisma.InputJsonValue,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "RESPONDER_CONFIG_UPDATED",
        targetType: "AutomationRule",
        meta: {
          missedCallEnabled: merged.missedCall.enabled,
          abandonedEnabled: merged.abandonedInquiry.enabled,
          cooldownMinutes: merged.missedCall.cooldownMinutes,
          staleMinutes: merged.abandonedInquiry.staleMinutes,
        },
        ip: req.ip,
      },
    });

    res.json({ config: merged });
  },
);

// POST /api/workflows/responder/missed-call — log or simulate a missed call & trigger instant text-back
workflowsRouter.post(
  "/responder/missed-call",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const body = missedCallIngestSchema.parse(req.body ?? {});
    const dryRun = Boolean(body.dryRun);
    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: MISSED_CALL_RESPONDER_RULE_TYPE } },
    });
    const current = normalizeResponderConfig(existing?.config);
    const storeUrl = b.storeSlug ? `/s/${b.storeSlug}` : "";

    const evaluation = evaluateMissedCallEvent({
      config: current,
      businessName: b.name,
      businessPhone: b.phone,
      storeUrl,
      callerPhone: body.callerPhone,
      callerName: body.callerName,
    });

    let createdLeadId: string | null = null;
    const now = new Date();

    if (!dryRun && evaluation.shouldRespond) {
      await prisma.messageLog.create({
        data: {
          businessId: b.id,
          channel: "WHATSAPP",
          kind: "MISSED_CALL_TEXTBACK",
          to: evaluation.normalizedPhone,
          body: evaluation.renderedMessage,
          status: "SENT",
          provider: "missed_call_responder",
          automated: true,
        },
      });

      if (current.missedCall.autoCreateCrmLead) {
        const existingLead = await prisma.crmLead.findFirst({
          where: { businessId: b.id, phone: evaluation.normalizedPhone, status: "OPEN" },
          select: { id: true },
        });
        if (existingLead) {
          createdLeadId = existingLead.id;
        } else {
          const pipeline = await prisma.crmPipeline.findFirst({
            where: { businessId: b.id },
            include: { stages: { orderBy: { position: "asc" }, take: 1 } },
            orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
          });
          if (pipeline && pipeline.stages[0]) {
            const lead = await prisma.crmLead.create({
              data: {
                businessId: b.id,
                pipelineId: pipeline.id,
                stageId: pipeline.stages[0].id,
                name: evaluation.contactName,
                phone: evaluation.normalizedPhone,
                source: "MANUAL",
                status: "OPEN",
                temperature: "HOT",
                score: 75,
                tags: ["Missed Call"],
                notes: "Auto-captured from Missed-Call Text-Back Responder",
              },
            });
            createdLeadId = lead.id;
          }
        }
      }

      if (current.missedCall.notifyOwner) {
        await prisma.notification.create({
          data: {
            businessId: b.id,
            title: `Missed call from ${evaluation.contactName}`,
            body: `Instant WhatsApp text-back sent to ${evaluation.normalizedPhone} (${evaluation.isAfterHours ? "After-hours" : "Business hours"}).`,
            type: "INFO",
            link: "/automation",
          },
        });
      }
    }

    const eventEntry: ResponderEventLog = {
      id: `mc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      kind: "MISSED_CALL",
      contactName: evaluation.contactName,
      contactPhone: evaluation.normalizedPhone,
      leadId: createdLeadId,
      status: dryRun ? "DRY_RUN" : evaluation.status,
      isAfterHours: evaluation.isAfterHours,
      message: evaluation.renderedMessage,
      reason: evaluation.reason,
      createdAt: now.toISOString(),
    };

    if (!dryRun) {
      const nextConfig = normalizeResponderConfig({
        ...current,
        recentEvents: [eventEntry, ...current.recentEvents].slice(0, 100),
      });
      await prisma.automationRule.upsert({
        where: { businessId_type: { businessId: b.id, type: MISSED_CALL_RESPONDER_RULE_TYPE } },
        create: {
          businessId: b.id,
          type: MISSED_CALL_RESPONDER_RULE_TYPE,
          enabled: true,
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
          action: "MISSED_CALL_TEXTBACK_SENT",
          targetType: "AutomationRule",
          meta: {
            callerPhone: evaluation.normalizedPhone,
            status: evaluation.status,
            isAfterHours: evaluation.isAfterHours,
            leadId: createdLeadId,
          },
          ip: req.ip,
        },
      });
    }

    res.status(201).json({
      dryRun,
      event: eventEntry,
      leadId: createdLeadId,
    });
  },
);

// POST /api/workflows/responder/recover-abandoned — dry-run preview or dispatch recovery nudges to stale uncontacted leads
workflowsRouter.post(
  "/responder/recover-abandoned",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const body = recoverAbandonedSchema.parse(req.body ?? {});
    const dryRun = Boolean(body.dryRun);
    const [existing, openLeads] = await Promise.all([
      prisma.automationRule.findUnique({
        where: { businessId_type: { businessId: b.id, type: MISSED_CALL_RESPONDER_RULE_TYPE } },
      }),
      prisma.crmLead.findMany({
        where: { businessId: b.id, status: "OPEN", lastContactedAt: null },
        select: {
          id: true,
          name: true,
          phone: true,
          source: true,
          status: true,
          lastContactedAt: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    ]);

    const current = normalizeResponderConfig(existing?.config);
    const storeUrl = b.storeSlug ? `/s/${b.storeSlug}` : "";
    const scan = findAbandonedInquiries({
      config: current,
      businessName: b.name,
      businessPhone: b.phone,
      storeUrl,
      leads: openLeads,
      maxBatch: body.maxBatch ?? 25,
    });

    const now = new Date();
    const nowIso = now.toISOString();
    const newEvents: ResponderEventLog[] = [];
    const recoveredIds: string[] = [];

    for (const c of scan.candidates) {
      if (!dryRun) {
        await prisma.messageLog.create({
          data: {
            businessId: b.id,
            channel: "WHATSAPP",
            kind: "ABANDONED_INQUIRY_RECOVERY",
            to: c.contactPhone,
            body: c.renderedMessage,
            status: "SENT",
            provider: "abandoned_inquiry_responder",
            automated: true,
          },
        });
        await prisma.crmLead.update({
          where: { id: c.leadId },
          data: { lastContactedAt: now },
        });
        await prisma.crmLeadActivity.create({
          data: {
            businessId: b.id,
            leadId: c.leadId,
            actorId: req.userId ?? null,
            type: "WHATSAPP",
            title: "Abandoned inquiry auto-recovery sent",
            body: c.renderedMessage,
          },
        });
        recoveredIds.push(c.leadId);
      }
      newEvents.push({
        id: `ab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        kind: "ABANDONED_INQUIRY",
        contactName: c.contactName,
        contactPhone: c.contactPhone,
        leadId: c.leadId,
        status: dryRun ? "DRY_RUN" : "SENT",
        message: c.renderedMessage,
        createdAt: nowIso,
      });
    }

    if (!dryRun && newEvents.length > 0) {
      const nextConfig = normalizeResponderConfig({
        ...current,
        recoveredLeadIds: [...current.recoveredLeadIds, ...recoveredIds],
        recentEvents: [...newEvents, ...current.recentEvents].slice(0, 100),
      });
      await prisma.automationRule.upsert({
        where: { businessId_type: { businessId: b.id, type: MISSED_CALL_RESPONDER_RULE_TYPE } },
        create: {
          businessId: b.id,
          type: MISSED_CALL_RESPONDER_RULE_TYPE,
          enabled: true,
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
          action: "ABANDONED_INQUIRIES_RECOVERED",
          targetType: "AutomationRule",
          meta: {
            recoveredCount: newEvents.length,
            skippedAlreadyRecovered: scan.skippedAlreadyRecovered,
            skippedNoPhone: scan.skippedNoPhone,
          },
          ip: req.ip,
        },
      });
    }

    res.status(201).json({
      dryRun,
      recoveredCount: newEvents.length,
      skippedAlreadyRecovered: scan.skippedAlreadyRecovered,
      skippedNoPhone: scan.skippedNoPhone,
      events: newEvents,
    });
  },
);

// GET /api/workflows/responder/export — OWASP formula-safe CSV export of responder events
workflowsRouter.get("/responder/export", async (req, res) => {
  const b = biz(req);
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: MISSED_CALL_RESPONDER_RULE_TYPE } },
  });
  const config = normalizeResponderConfig(rule?.config);
  const csv = formatResponderEventsCsv(config.recentEvents);

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-responder-events.csv"');
  res.send(csv);
});

// GET /api/workflows/drips — Lead Nurture Drip Sequences dashboard payload
workflowsRouter.get("/drips", async (req, res) => {
  const b = biz(req);
  const [rule, leads] = await Promise.all([
    prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: LEAD_DRIP_RULE_TYPE } },
    }),
    prisma.crmLead.findMany({
      where: { businessId: b.id },
      select: { id: true, name: true, phone: true, status: true, source: true },
      orderBy: { updatedAt: "desc" },
      take: 200,
    }),
  ]);

  const config = normalizeDripConfig(rule?.config);
  const leadsById = new Map(leads.map((l) => [l.id, l]));
  const storeUrl = b.storeSlug ? `/s/${b.storeSlug}` : "";
  const plan = buildDripDispatchPlan({
    config,
    leadsById,
    businessName: b.name,
    businessPhone: b.phone,
    storeUrl,
    maxDispatches: 50,
  });
  const summary = computeDripSummary(config, plan.planned.length);

  res.json({
    config: { sequences: config.sequences },
    summary,
    dueDispatches: plan.planned,
    autoExitsPending: plan.autoExits,
    skippedQuietHours: plan.skippedQuietHours,
    activeEnrollments: config.enrollments.filter((e) => e.status === "ACTIVE").slice(0, 100),
    allEnrollmentsCount: config.enrollments.length,
    availableLeads: leads.filter((l) => l.status === "OPEN" && l.phone).slice(0, 100),
    recentLogs: config.recentLogs.slice(0, 40),
  });
});

// POST /api/workflows/drips/sequences — create or update a multi-step drip sequence
workflowsRouter.post(
  "/drips/sequences",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const body = saveDripSequenceSchema.parse(req.body ?? {});
    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: LEAD_DRIP_RULE_TYPE } },
    });
    const current = normalizeDripConfig(existing?.config);
    const seqId =
      body.id?.trim() || `seq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const normalizedSteps = normalizeDripSteps(body.steps);
    if (normalizedSteps.length === 0) throw new HttpError(400, "Sequence requires at least one valid step");

    const nextSeq: DripSequence = {
      id: seqId,
      name: body.name,
      description: body.description ?? "",
      language: body.language ?? "HINGLISH",
      enabled: body.enabled ?? true,
      exitOnWon: body.exitOnWon ?? true,
      exitOnLost: body.exitOnLost ?? true,
      respectQuietHours: body.respectQuietHours ?? true,
      steps: normalizedSteps,
      createdAt:
        current.sequences.find((s) => s.id === seqId)?.createdAt ?? new Date().toISOString(),
    };

    const filtered = current.sequences.filter((s) => s.id !== seqId);
    const nextConfig = normalizeDripConfig({ ...current, sequences: [nextSeq, ...filtered] });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: LEAD_DRIP_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: LEAD_DRIP_RULE_TYPE,
        enabled: true,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
      update: { config: nextConfig as unknown as Prisma.InputJsonValue },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "DRIP_SEQUENCE_SAVED",
        targetType: "AutomationRule",
        meta: { sequenceId: seqId, name: nextSeq.name, stepCount: nextSeq.steps.length },
        ip: req.ip,
      },
    });

    res.status(201).json({ sequence: nextSeq });
  },
);

// DELETE /api/workflows/drips/sequences/:seqId — delete a drip sequence
workflowsRouter.delete(
  "/drips/sequences/:seqId",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const seqId = param(req, "seqId");
    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: LEAD_DRIP_RULE_TYPE } },
    });
    const current = normalizeDripConfig(existing?.config);
    const remaining = current.sequences.filter((s) => s.id !== seqId);
    if (remaining.length === current.sequences.length) {
      throw new HttpError(404, "Drip sequence not found");
    }

    const nextConfig = normalizeDripConfig({
      ...current,
      sequences: remaining,
      enrollments: current.enrollments.filter((e) => e.sequenceId !== seqId),
    });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: LEAD_DRIP_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: LEAD_DRIP_RULE_TYPE,
        enabled: true,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
      update: { config: nextConfig as unknown as Prisma.InputJsonValue },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "DRIP_SEQUENCE_DELETED",
        targetType: "AutomationRule",
        meta: { sequenceId: seqId },
        ip: req.ip,
      },
    });

    res.json({ ok: true });
  },
);

// POST /api/workflows/drips/enroll — enroll open CRM leads into a drip sequence
workflowsRouter.post(
  "/drips/enroll",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const body = enrollDripSchema.parse(req.body ?? {});
    const [existing, leads] = await Promise.all([
      prisma.automationRule.findUnique({
        where: { businessId_type: { businessId: b.id, type: LEAD_DRIP_RULE_TYPE } },
      }),
      prisma.crmLead.findMany({
        where: { businessId: b.id, id: { in: body.leadIds } },
        select: { id: true, name: true, phone: true, status: true },
      }),
    ]);

    const current = normalizeDripConfig(existing?.config);
    const seq = current.sequences.find((s) => s.id === body.sequenceId);
    if (!seq) throw new HttpError(404, "Drip sequence not found");

    const activeSet = new Set(
      current.enrollments
        .filter((e) => e.sequenceId === seq.id && e.status === "ACTIVE")
        .map((e) => e.leadId),
    );
    const nowIso = new Date().toISOString();
    const added: DripEnrollment[] = [];
    let skippedDuplicate = 0;
    let skippedNoPhone = 0;

    for (const lead of leads) {
      if (activeSet.has(lead.id)) {
        skippedDuplicate += 1;
        continue;
      }
      if (!lead.phone || !lead.phone.trim()) {
        skippedNoPhone += 1;
        continue;
      }
      added.push({
        id: `enr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        sequenceId: seq.id,
        leadId: lead.id,
        contactName: lead.name,
        contactPhone: lead.phone.trim(),
        status: "ACTIVE",
        currentStepIndex: 0,
        enrolledAt: nowIso,
        lastSentAt: null,
        completedAt: null,
      });
    }

    const nextConfig = normalizeDripConfig({
      ...current,
      enrollments: [...added, ...current.enrollments].slice(0, 500),
    });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: LEAD_DRIP_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: LEAD_DRIP_RULE_TYPE,
        enabled: true,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
      update: { config: nextConfig as unknown as Prisma.InputJsonValue },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "DRIP_LEADS_ENROLLED",
        targetType: "AutomationRule",
        meta: {
          sequenceId: seq.id,
          enrolledCount: added.length,
          skippedDuplicate,
          skippedNoPhone,
        },
        ip: req.ip,
      },
    });

    res.status(201).json({
      enrolledCount: added.length,
      skippedDuplicate,
      skippedNoPhone,
      enrollments: added,
    });
  },
);

// POST /api/workflows/drips/enrollments/:enrollmentId/exit — manually remove a lead from a drip sequence
workflowsRouter.post(
  "/drips/enrollments/:enrollmentId/exit",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const enrollmentId = param(req, "enrollmentId");
    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: LEAD_DRIP_RULE_TYPE } },
    });
    const current = normalizeDripConfig(existing?.config);
    const target = current.enrollments.find((e) => e.id === enrollmentId);
    if (!target) throw new HttpError(404, "Enrollment not found");

    const nowIso = new Date().toISOString();
    const updatedEnrollments = current.enrollments.map((e) =>
      e.id === enrollmentId
        ? {
            ...e,
            status: "EXITED_MANUAL" as const,
            completedAt: nowIso,
            exitReason: "Manually exited by workspace team.",
          }
        : e,
    );

    const nextConfig = normalizeDripConfig({ ...current, enrollments: updatedEnrollments });
    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: LEAD_DRIP_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: LEAD_DRIP_RULE_TYPE,
        enabled: true,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
      update: { config: nextConfig as unknown as Prisma.InputJsonValue },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "DRIP_ENROLLMENT_EXITED",
        targetType: "AutomationRule",
        meta: { enrollmentId, leadId: target.leadId },
        ip: req.ip,
      },
    });

    res.json({ ok: true });
  },
);

// POST /api/workflows/drips/run — dry-run preview or dispatch due drip steps + auto-exit converted leads
workflowsRouter.post(
  "/drips/run",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const body = runDripsSchema.parse(req.body ?? {});
    const dryRun = Boolean(body.dryRun);
    const [existing, leads] = await Promise.all([
      prisma.automationRule.findUnique({
        where: { businessId_type: { businessId: b.id, type: LEAD_DRIP_RULE_TYPE } },
      }),
      prisma.crmLead.findMany({
        where: { businessId: b.id },
        select: { id: true, name: true, phone: true, status: true },
        take: 250,
      }),
    ]);

    const current = normalizeDripConfig(existing?.config);
    const leadsById = new Map(leads.map((l) => [l.id, l]));
    const storeUrl = b.storeSlug ? `/s/${b.storeSlug}` : "";
    const plan = buildDripDispatchPlan({
      config: current,
      leadsById,
      businessName: b.name,
      businessPhone: b.phone,
      storeUrl,
      maxDispatches: body.maxDispatches ?? 50,
      ignoreQuietHours: Boolean(body.ignoreQuietHours),
    });

    const now = new Date();
    const nowIso = now.toISOString();
    const newLogs: DripDispatchLog[] = [];
    const enrollmentUpdates = new Map<string, Partial<DripEnrollment>>();

    for (const ex of plan.autoExits) {
      enrollmentUpdates.set(ex.enrollmentId, {
        status: ex.newStatus,
        completedAt: nowIso,
        exitReason: ex.reason,
      });
      newLogs.push({
        id: `drp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        sequenceId: ex.sequenceId,
        sequenceName: ex.sequenceName,
        enrollmentId: ex.enrollmentId,
        leadId: ex.leadId,
        contactName: ex.contactName,
        contactPhone: "",
        stepOrder: 0,
        stepTitle: "Auto-Exit Goal",
        channel: "WHATSAPP",
        message: ex.reason,
        status: "AUTO_EXITED",
        sentAt: nowIso,
      });
    }

    for (const p of plan.planned) {
      if (!dryRun) {
        await prisma.messageLog.create({
          data: {
            businessId: b.id,
            channel: p.channel,
            kind: "DRIP_SEQUENCE_STEP",
            to: p.contactPhone,
            body: p.message,
            status: "SENT",
            provider: "lead_drip_sequence",
            automated: true,
          },
        });
        await prisma.crmLead.updateMany({
          where: { id: p.leadId, businessId: b.id },
          data: { lastContactedAt: now },
        });
        await prisma.crmLeadActivity.create({
          data: {
            businessId: b.id,
            leadId: p.leadId,
            actorId: req.userId ?? null,
            type: p.channel,
            title: `Drip Step #${p.stepOrder}: ${p.stepTitle}`,
            body: p.message,
          },
        });
        enrollmentUpdates.set(p.enrollmentId, {
          currentStepIndex: p.stepIndex + 1,
          lastSentAt: nowIso,
          ...(p.isFinalStep ? { status: "COMPLETED" as const, completedAt: nowIso } : {}),
        });
      }

      newLogs.push({
        id: `drp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        sequenceId: p.sequenceId,
        sequenceName: p.sequenceName,
        enrollmentId: p.enrollmentId,
        leadId: p.leadId,
        contactName: p.contactName,
        contactPhone: p.contactPhone,
        stepOrder: p.stepOrder,
        stepTitle: p.stepTitle,
        channel: p.channel,
        message: p.message,
        status: dryRun ? "DRY_RUN" : "SENT",
        sentAt: nowIso,
      });
    }

    if (!dryRun && (newLogs.length > 0 || enrollmentUpdates.size > 0)) {
      const nextEnrollments = current.enrollments.map((e) => {
        const patch = enrollmentUpdates.get(e.id);
        return patch ? { ...e, ...patch } : e;
      });
      const nextConfig = normalizeDripConfig({
        ...current,
        enrollments: nextEnrollments,
        recentLogs: [...newLogs, ...current.recentLogs].slice(0, 150),
      });

      await prisma.automationRule.upsert({
        where: { businessId_type: { businessId: b.id, type: LEAD_DRIP_RULE_TYPE } },
        create: {
          businessId: b.id,
          type: LEAD_DRIP_RULE_TYPE,
          enabled: true,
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
          action: "DRIP_SEQUENCES_DISPATCHED",
          targetType: "AutomationRule",
          meta: {
            sentCount: plan.planned.length,
            autoExitedCount: plan.autoExits.length,
            skippedQuietHours: plan.skippedQuietHours,
          },
          ip: req.ip,
        },
      });
    }

    res.status(201).json({
      dryRun,
      dispatchedCount: plan.planned.length,
      autoExitedCount: plan.autoExits.length,
      skippedQuietHours: plan.skippedQuietHours,
      skippedNoPhone: plan.skippedNoPhone,
      logs: newLogs,
    });
  },
);

// GET /api/workflows/drips/export — OWASP formula-safe CSV export of drip logs
workflowsRouter.get("/drips/export", async (req, res) => {
  const b = biz(req);
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: LEAD_DRIP_RULE_TYPE } },
  });
  const config = normalizeDripConfig(rule?.config);
  const csv = formatDripLogsCsv(config.recentLogs);

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-drip-sequences.csv"');
  res.send(csv);
});

// GET /api/workflows/recovery — Automated Low-Rating Recovery dashboard payload
workflowsRouter.get("/recovery", async (req, res) => {
  const b = biz(req);
  const [rule, googleReviews, funnelResponses] = await Promise.all([
    prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: LOW_RATING_RECOVERY_RULE_TYPE } },
    }),
    prisma.googleReview.findMany({
      where: { businessId: b.id, rating: { lte: 3 } },
      select: {
        id: true,
        author: true,
        rating: true,
        text: true,
        reviewedAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.reviewFunnelResponse.findMany({
      where: { businessId: b.id, rating: { lte: 3 }, resolved: false },
      select: {
        id: true,
        customerName: true,
        customerPhone: true,
        rating: true,
        feedbackText: true,
        resolved: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
  ]);

  const config = normalizeRecoveryConfig(rule?.config);
  const pendingSignals = detectLowRatingSignals({
    config,
    businessName: b.name,
    businessPhone: b.phone,
    googleReviews,
    funnelResponses,
  });
  const summary = computeRecoverySummary(config, pendingSignals);

  res.json({
    config: {
      enabled: config.enabled,
      starThreshold: config.starThreshold,
      slaHours: config.slaHours,
      includeCoupon: config.includeCoupon,
      couponPrefix: config.couponPrefix,
      discountPct: config.discountPct,
      autoNotifyOwner: config.autoNotifyOwner,
      language: config.language,
      template: config.template,
    },
    summary,
    pendingSignals,
    cases: config.cases.slice(0, 50),
    defaultTemplates: DEFAULT_RECOVERY_TEMPLATES,
  });
});

// PUT /api/workflows/recovery/config — update low-rating recovery workflow settings
workflowsRouter.put(
  "/recovery/config",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const body = recoveryConfigUpdateSchema.parse(req.body ?? {});
    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: LOW_RATING_RECOVERY_RULE_TYPE } },
    });
    const current = normalizeRecoveryConfig(existing?.config);
    const merged = normalizeRecoveryConfig({ ...current, ...body });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: LOW_RATING_RECOVERY_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: LOW_RATING_RECOVERY_RULE_TYPE,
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
        action: "LOW_RATING_RECOVERY_CONFIG_UPDATED",
        targetType: "AutomationRule",
        meta: {
          enabled: merged.enabled,
          starThreshold: merged.starThreshold,
          slaHours: merged.slaHours,
          includeCoupon: merged.includeCoupon,
          discountPct: merged.discountPct,
        },
        ip: req.ip,
      },
    });

    res.json({ config: merged });
  },
);

// POST /api/workflows/recovery/run — dry-run preview or execute low-rating recovery cases
workflowsRouter.post(
  "/recovery/run",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const body = runRecoverySchema.parse(req.body ?? {});
    const dryRun = Boolean(body.dryRun);
    const maxCases = body.maxCases ?? 25;

    const [rule, googleReviews, funnelResponses] = await Promise.all([
      prisma.automationRule.findUnique({
        where: { businessId_type: { businessId: b.id, type: LOW_RATING_RECOVERY_RULE_TYPE } },
      }),
      prisma.googleReview.findMany({
        where: { businessId: b.id, rating: { lte: 3 } },
        select: {
          id: true,
          author: true,
          rating: true,
          text: true,
          reviewedAt: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.reviewFunnelResponse.findMany({
        where: { businessId: b.id, rating: { lte: 3 }, resolved: false },
        select: {
          id: true,
          customerName: true,
          customerPhone: true,
          rating: true,
          feedbackText: true,
          resolved: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    ]);

    const current = normalizeRecoveryConfig(rule?.config);
    const signals = detectLowRatingSignals({
      config: current,
      businessName: b.name,
      businessPhone: b.phone,
      googleReviews,
      funnelResponses,
    }).slice(0, maxCases);

    const now = new Date();
    const nowIso = now.toISOString();
    const newCases: RecoveryCase[] = [];
    const newKeys: string[] = [];
    let messagesSent = 0;

    for (const s of signals) {
      let sent = false;
      if (!dryRun && s.customerPhone) {
        await prisma.messageLog.create({
          data: {
            businessId: b.id,
            channel: "WHATSAPP",
            kind: "LOW_RATING_RECOVERY",
            to: s.customerPhone,
            body: s.renderedMessage,
            status: "SENT",
            provider: "low_rating_recovery",
            automated: true,
          },
        });
        sent = true;
        messagesSent += 1;
      }

      if (!dryRun && current.autoNotifyOwner) {
        await prisma.notification.create({
          data: {
            businessId: b.id,
            title: `${s.rating}-star alert: ${s.customerName}`,
            body: s.slaBreached
              ? `SLA breached (${s.hoursElapsed}h). ${sent ? "Apology WhatsApp sent." : "Follow up manually."}`
              : `Low-rating recovery case opened. ${sent ? "Apology WhatsApp sent." : "No phone on file."}`,
            type: "WARNING",
            link: "/automation",
          },
        });
      }

      newKeys.push(s.signalKey);
      newCases.push({
        id: `rec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        signalKey: s.signalKey,
        source: s.source,
        sourceId: s.sourceId,
        customerName: s.customerName,
        customerPhone: s.customerPhone,
        rating: s.rating,
        feedbackText: s.feedbackText,
        couponCode: s.couponCode,
        messageSent: sent || dryRun ? s.renderedMessage : null,
        status: sent ? "CONTACTED" : "OPEN",
        slaBreached: s.slaBreached,
        createdAt: nowIso,
        resolvedAt: null,
      });
    }

    if (!dryRun && newCases.length > 0) {
      const nextConfig = normalizeRecoveryConfig({
        ...current,
        recoveredKeys: [...current.recoveredKeys, ...newKeys],
        cases: [...newCases, ...current.cases].slice(0, 200),
      });
      await prisma.automationRule.upsert({
        where: { businessId_type: { businessId: b.id, type: LOW_RATING_RECOVERY_RULE_TYPE } },
        create: {
          businessId: b.id,
          type: LOW_RATING_RECOVERY_RULE_TYPE,
          enabled: true,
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
          action: "LOW_RATING_RECOVERY_EXECUTED",
          targetType: "AutomationRule",
          meta: { casesCreated: newCases.length, messagesSent },
          ip: req.ip,
        },
      });
    }

    res.status(201).json({
      dryRun,
      casesCreated: newCases.length,
      messagesSent,
      cases: newCases,
    });
  },
);

// POST /api/workflows/recovery/cases/:caseId/resolve — mark a recovery case resolved
workflowsRouter.post(
  "/recovery/cases/:caseId/resolve",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const caseId = param(req, "caseId");
    const body = resolveRecoveryCaseSchema.parse(req.body ?? {});

    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: LOW_RATING_RECOVERY_RULE_TYPE } },
    });
    const current = normalizeRecoveryConfig(existing?.config);
    const target = current.cases.find((c) => c.id === caseId);
    if (!target) throw new HttpError(404, "Recovery case not found");

    const now = new Date();
    const updatedCases = current.cases.map((c) =>
      c.id === caseId
        ? {
            ...c,
            status: "RESOLVED" as const,
            resolvedAt: now.toISOString(),
            resolutionNote: body.resolutionNote || "Resolved by workspace team.",
          }
        : c,
    );

    const nextConfig = normalizeRecoveryConfig({ ...current, cases: updatedCases });
    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: LOW_RATING_RECOVERY_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: LOW_RATING_RECOVERY_RULE_TYPE,
        enabled: true,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
      update: { config: nextConfig as unknown as Prisma.InputJsonValue },
    });

    if (target.source === "REVIEW_FUNNEL") {
      await prisma.reviewFunnelResponse.updateMany({
        where: { id: target.sourceId, businessId: b.id },
        data: { resolved: true, resolvedAt: now },
      });
    }

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "LOW_RATING_CASE_RESOLVED",
        targetType: "AutomationRule",
        meta: { caseId, source: target.source, sourceId: target.sourceId },
        ip: req.ip,
      },
    });

    res.json({ ok: true });
  },
);

// GET /api/workflows/recovery/export — OWASP formula-safe CSV export of recovery cases
workflowsRouter.get("/recovery/export", async (req, res) => {
  const b = biz(req);
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: LOW_RATING_RECOVERY_RULE_TYPE } },
  });
  const config = normalizeRecoveryConfig(rule?.config);
  const csv = formatRecoveryCsv(config.cases);

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-low-rating-recovery.csv"');
  res.send(csv);
});

// GET /api/workflows/guardrails — global frequency caps, IST quiet hours, goal exits & DND registry
workflowsRouter.get("/guardrails", async (req, res) => {
  const b = biz(req);
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 3_600_000);
  const [rule, recentAutomatedMessages] = await Promise.all([
    prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: AUTOMATION_GUARDRAILS_RULE_TYPE } },
    }),
    prisma.messageLog.findMany({
      where: { businessId: b.id, automated: true, createdAt: { gte: sevenDaysAgo } },
      select: { to: true, createdAt: true },
      take: 1000,
    }),
  ]);

  const config = normalizeGuardrailsConfig(rule?.config);
  const quietHoursStatus = isQuietHoursIst(
    new Date(),
    config.quietHoursStartIst,
    config.quietHoursEndIst,
  );
  const summary = computeGuardrailsSummary(config, recentAutomatedMessages);

  res.json({
    config: {
      enabled: config.enabled,
      maxMessagesPerDay: config.maxMessagesPerDay,
      maxMessagesPerWeek: config.maxMessagesPerWeek,
      minGapMinutes: config.minGapMinutes,
      respectQuietHours: config.respectQuietHours,
      quietHoursStartIst: config.quietHoursStartIst,
      quietHoursEndIst: config.quietHoursEndIst,
      enabledGoalExits: config.enabledGoalExits,
    },
    quietHoursStatus,
    summary,
    goalCatalog: GOAL_EXIT_CATALOG,
    suppressedPhones: config.suppressedPhones,
    recentDecisions: config.recentDecisions.slice(0, 50),
  });
});

// PUT /api/workflows/guardrails/config — update frequency caps, quiet hours & goal-based exit triggers
workflowsRouter.put(
  "/guardrails/config",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const body = guardrailsConfigUpdateSchema.parse(req.body ?? {});
    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: AUTOMATION_GUARDRAILS_RULE_TYPE } },
    });
    const current = normalizeGuardrailsConfig(existing?.config);
    const merged = normalizeGuardrailsConfig({ ...current, ...body });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: AUTOMATION_GUARDRAILS_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: AUTOMATION_GUARDRAILS_RULE_TYPE,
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
        action: "AUTOMATION_GUARDRAILS_UPDATED",
        targetType: "AutomationRule",
        meta: {
          enabled: merged.enabled,
          maxMessagesPerDay: merged.maxMessagesPerDay,
          maxMessagesPerWeek: merged.maxMessagesPerWeek,
          minGapMinutes: merged.minGapMinutes,
          enabledGoalExits: merged.enabledGoalExits,
        },
        ip: req.ip,
      },
    });

    res.json({ config: merged });
  },
);

// POST /api/workflows/guardrails/suppressions — add a phone number to the DND suppression registry
workflowsRouter.post(
  "/guardrails/suppressions",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const body = addSuppressionSchema.parse(req.body ?? {});
    const phone = normalizePhoneKey(body.phone);
    if (phone.length < 10) {
      throw new HttpError(400, "Enter a valid 10-digit phone number.");
    }

    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: AUTOMATION_GUARDRAILS_RULE_TYPE } },
    });
    const current = normalizeGuardrailsConfig(existing?.config);
    const filtered = current.suppressedPhones.filter((s) => s.phone !== phone);
    const nextConfig = normalizeGuardrailsConfig({
      ...current,
      suppressedPhones: [
        {
          phone,
          reason: body.reason || "Customer requested opt-out / DND",
          addedAt: new Date().toISOString(),
        },
        ...filtered,
      ],
    });

    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: AUTOMATION_GUARDRAILS_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: AUTOMATION_GUARDRAILS_RULE_TYPE,
        enabled: nextConfig.enabled,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
      update: { config: nextConfig as unknown as Prisma.InputJsonValue },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "AUTOMATION_DND_ADDED",
        targetType: "AutomationRule",
        meta: { phone, reason: body.reason ?? null },
        ip: req.ip,
      },
    });

    res.status(201).json({ phone, suppressedCount: nextConfig.suppressedPhones.length });
  },
);

// DELETE /api/workflows/guardrails/suppressions/:phone — remove a phone number from the DND registry
workflowsRouter.delete(
  "/guardrails/suppressions/:phone",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const phone = normalizePhoneKey(param(req, "phone"));
    const existing = await prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: AUTOMATION_GUARDRAILS_RULE_TYPE } },
    });
    const current = normalizeGuardrailsConfig(existing?.config);
    const remaining = current.suppressedPhones.filter((s) => s.phone !== phone);
    if (remaining.length === current.suppressedPhones.length) {
      throw new HttpError(404, "Phone number not found in suppression list");
    }

    const nextConfig = normalizeGuardrailsConfig({ ...current, suppressedPhones: remaining });
    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: AUTOMATION_GUARDRAILS_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: AUTOMATION_GUARDRAILS_RULE_TYPE,
        enabled: nextConfig.enabled,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
      update: { config: nextConfig as unknown as Prisma.InputJsonValue },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.userId,
        businessId: b.id,
        action: "AUTOMATION_DND_REMOVED",
        targetType: "AutomationRule",
        meta: { phone },
        ip: req.ip,
      },
    });

    res.json({ ok: true, suppressedCount: nextConfig.suppressedPhones.length });
  },
);

// POST /api/workflows/guardrails/check — evaluate contact eligibility against live MessageLog & policy
workflowsRouter.post(
  "/guardrails/check",
  requireWorkspacePermission("workspace.marketing.manage"),
  async (req, res) => {
    const b = biz(req);
    const body = checkEligibilitySchema.parse(req.body ?? {});
    const phoneKey = normalizePhoneKey(body.phone);
    if (phoneKey.length < 10) {
      throw new HttpError(400, "Enter a valid 10-digit phone number.");
    }

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 3_600_000);
    const [existing, logs] = await Promise.all([
      prisma.automationRule.findUnique({
        where: { businessId_type: { businessId: b.id, type: AUTOMATION_GUARDRAILS_RULE_TYPE } },
      }),
      prisma.messageLog.findMany({
        where: {
          businessId: b.id,
          automated: true,
          createdAt: { gte: sevenDaysAgo },
          to: { contains: phoneKey },
        },
        select: { createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
    ]);

    const current = normalizeGuardrailsConfig(existing?.config);
    const evaluation = checkContactEligibility({
      config: current,
      phone: phoneKey,
      recentSentTimestamps: logs.map((l) => l.createdAt),
      achievedGoals: body.achievedGoals,
      ignoreQuietHours: Boolean(body.ignoreQuietHours),
    });

    const entry: GuardrailDecisionLog = {
      id: `grd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      phone: evaluation.normalizedPhone,
      contactName: body.contactName || "Contact",
      channel: body.channel ?? "WHATSAPP",
      status: evaluation.status,
      reason: evaluation.reason,
      sentLast24h: evaluation.sentLast24h,
      sentLast7d: evaluation.sentLast7d,
      goalEvent: body.achievedGoals?.[0] ?? null,
      checkedAt: new Date().toISOString(),
    };

    const nextConfig = normalizeGuardrailsConfig({
      ...current,
      recentDecisions: [entry, ...current.recentDecisions].slice(0, 150),
    });
    await prisma.automationRule.upsert({
      where: { businessId_type: { businessId: b.id, type: AUTOMATION_GUARDRAILS_RULE_TYPE } },
      create: {
        businessId: b.id,
        type: AUTOMATION_GUARDRAILS_RULE_TYPE,
        enabled: nextConfig.enabled,
        config: nextConfig as unknown as Prisma.InputJsonValue,
      },
      update: { config: nextConfig as unknown as Prisma.InputJsonValue },
    });

    res.json(evaluation);
  },
);

// GET /api/workflows/guardrails/export — OWASP formula-safe CSV export of guardrail decisions
workflowsRouter.get("/guardrails/export", async (req, res) => {
  const b = biz(req);
  const rule = await prisma.automationRule.findUnique({
    where: { businessId_type: { businessId: b.id, type: AUTOMATION_GUARDRAILS_RULE_TYPE } },
  });
  const config = normalizeGuardrailsConfig(rule?.config);
  const csv = formatGuardrailsCsv(config.recentDecisions);

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-automation-guardrails.csv"');
  res.send(csv);
});

async function loadWorkspaceAnalyticsReport(businessId: string, rawDays: unknown) {
  const windowDays = normalizeAnalyticsWindow(rawDays);
  const since = new Date(Date.now() - windowDays * 86_400_000);

  const [workflows, runs, messages, leads, paidInvoices, orders] = await Promise.all([
    prisma.marketingWorkflow.findMany({
      where: { businessId, status: { not: "ARCHIVED" } },
      select: { id: true, name: true, triggerType: true, status: true },
    }),
    prisma.workflowRun.findMany({
      where: { businessId, createdAt: { gte: since } },
      select: { id: true, workflowId: true, status: true, contactPhone: true, createdAt: true },
      take: 2000,
    }),
    prisma.messageLog.findMany({
      where: { businessId, automated: true, createdAt: { gte: since } },
      select: { id: true, channel: true, kind: true, to: true, status: true, createdAt: true },
      take: 3000,
    }),
    prisma.crmLead.findMany({
      where: { businessId, updatedAt: { gte: since } },
      select: { id: true, phone: true, status: true, lastContactedAt: true, updatedAt: true },
      take: 1000,
    }),
    prisma.invoice.findMany({
      where: { businessId, status: "PAID", updatedAt: { gte: since } },
      select: { total: true, updatedAt: true, customer: { select: { phone: true } } },
      take: 1000,
    }),
    prisma.order.findMany({
      where: { businessId, createdAt: { gte: since }, status: { not: "CANCELLED" } },
      select: { total: true, customerPhone: true, createdAt: true },
      take: 1000,
    }),
  ]);

  const revenueEvents = [
    ...paidInvoices.map((inv) => ({
      phone: inv.customer?.phone ?? null,
      amountPaise: inv.total,
      paidAt: inv.updatedAt,
    })),
    ...orders.map((ord) => ({
      phone: ord.customerPhone,
      amountPaise: ord.total,
      paidAt: ord.createdAt,
    })),
  ];

  return buildAutomationAnalyticsReport({
    windowDays,
    workflows,
    runs,
    messages,
    leads,
    revenueEvents,
  });
}

// GET /api/workflows/analytics — 7/30/90-day automation analytics & conversion funnel
workflowsRouter.get("/analytics", async (req, res) => {
  const b = biz(req);
  const report = await loadWorkspaceAnalyticsReport(b.id, req.query.days);
  res.json(report);
});

// GET /api/workflows/analytics/export — OWASP formula-safe CSV export of automation analytics
workflowsRouter.get("/analytics/export", async (req, res) => {
  const b = biz(req);
  const report = await loadWorkspaceAnalyticsReport(b.id, req.query.days);
  const csv = formatAutomationAnalyticsCsv(report);

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "AUTOMATION_ANALYTICS_EXPORTED",
      targetType: "MarketingWorkflow",
      meta: { windowDays: report.windowDays, totalRuns: report.kpis.totalRuns },
      ip: req.ip,
    },
  });

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="depioro-automation-analytics-${report.windowDays}d.csv"`,
  );
  res.send(csv);
});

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
workflowsRouter.post("/", requireWorkspacePermission("workspace.marketing.manage"), requirePlanQuota("workflows"), async (req, res) => {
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
