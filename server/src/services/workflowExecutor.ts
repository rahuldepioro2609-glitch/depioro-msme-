/**
 * Phase 111 — Event-Driven Marketing Automation Runtime Executor
 *
 * Executes persisted MarketingWorkflow definitions into WorkflowRun + WorkflowStepLog records,
 * enforcing SHA-256 idempotency, per-contact daily frequency caps, and IST quiet hours.
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "../db.js";
import {
  buildEventIdempotencyKey,
  evaluateConditionStep,
  evaluateIstQuietHours,
  interpolateWorkflowTemplate,
  matchesTriggerConfig,
  normalizeTriggerConfig,
  normalizeWorkflowSteps,
  type WorkflowEventPayload,
  type WorkflowStepDefinition,
  type WorkflowTriggerType,
} from "../lib/workflowEngine.js";

export interface ExecuteWorkflowOptions {
  workflowId: string;
  businessId: string;
  businessName: string;
  triggerEvent: string;
  payload: WorkflowEventPayload;
  dryRun?: boolean;
  ignoreQuietHours?: boolean;
}

export async function executeWorkflowById(opts: ExecuteWorkflowOptions) {
  const workflow = await prisma.marketingWorkflow.findFirst({
    where: { id: opts.workflowId, businessId: opts.businessId },
  });
  if (!workflow) {
    throw new Error("Workflow not found");
  }

  const now = new Date();
  const contactPhone = opts.payload.contactPhone?.trim() || null;
  const contactName = opts.payload.contactName?.trim() || "Customer";
  const contactKey =
    opts.payload.contactKey?.trim() ||
    contactPhone ||
    opts.payload.leadId ||
    opts.payload.customerId ||
    `manual_${now.getTime()}`;

  const idempotencyKey = opts.payload.eventId
    ? buildEventIdempotencyKey({
        workflowId: workflow.id,
        triggerEvent: opts.triggerEvent,
        contactKey,
        eventId: opts.payload.eventId,
      })
    : null;

  // 1. Idempotency check
  if (idempotencyKey) {
    const existing = await prisma.workflowRun.findUnique({
      where: { workflowId_idempotencyKey: { workflowId: workflow.id, idempotencyKey } },
      include: { stepLogs: { orderBy: { stepIndex: "asc" } } },
    });
    if (existing) {
      return { deduplicated: true, run: existing };
    }
  }

  // 2. Per-contact daily frequency cap (skip on dryRun/manual test)
  if (!opts.dryRun && workflow.maxRunsPerContactPerDay > 0 && contactKey) {
    const dayStart = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const recentCount = await prisma.workflowRun.count({
      where: {
        workflowId: workflow.id,
        contactKey,
        status: { in: ["COMPLETED", "RUNNING", "WAITING"] },
        createdAt: { gte: dayStart },
      },
    });
    if (recentCount >= workflow.maxRunsPerContactPerDay) {
      const skippedRun = await prisma.workflowRun.create({
        data: {
          businessId: opts.businessId,
          workflowId: workflow.id,
          triggerEvent: opts.triggerEvent,
          idempotencyKey,
          contactKey,
          contactName,
          contactPhone,
          status: "SKIPPED",
          error: `Daily contact frequency cap reached (${workflow.maxRunsPerContactPerDay}/day).`,
          context: opts.payload as unknown as Prisma.InputJsonValue,
          completedAt: now,
        },
        include: { stepLogs: true },
      });
      return { deduplicated: false, run: skippedRun };
    }
  }

  const parsedSteps = normalizeWorkflowSteps(workflow.steps);
  const steps: WorkflowStepDefinition[] = parsedSteps.steps;

  const context: Record<string, unknown> = {
    ...(opts.payload.extra ?? {}),
    contactName,
    contactPhone: contactPhone ?? "",
    businessName: opts.payload.businessName || opts.businessName,
    source: opts.payload.source ?? "",
    stageSlug: opts.payload.stageSlug ?? "",
    tag: opts.payload.tag ?? "",
    amountPaise: opts.payload.amountPaise ?? (opts.payload.amountInr ? Math.round(opts.payload.amountInr * 100) : 0),
    amountInr:
      opts.payload.amountInr ??
      (typeof opts.payload.amountPaise === "number" ? Math.round(opts.payload.amountPaise / 100) : 0),
    rating: opts.payload.rating ?? "",
    orderNumber: opts.payload.orderNumber ?? "",
    invoiceNumber: opts.payload.invoiceNumber ?? "",
    leadId: opts.payload.leadId ?? "",
    customerId: opts.payload.customerId ?? "",
  };

  // 3. Create initial RUNNING workflow run
  const run = await prisma.workflowRun.create({
    data: {
      businessId: opts.businessId,
      workflowId: workflow.id,
      triggerEvent: opts.triggerEvent,
      idempotencyKey,
      contactKey,
      contactName,
      contactPhone,
      status: "RUNNING",
      currentStepIndex: 0,
      context: context as Prisma.InputJsonValue,
      startedAt: now,
    },
  });

  // 4. IST Quiet Hours deferral check (if enabled and not bypassed)
  if (workflow.respectQuietHours && !opts.ignoreQuietHours && !opts.dryRun) {
    const quiet = evaluateIstQuietHours(now);
    if (quiet.isQuiet) {
      await prisma.workflowStepLog.create({
        data: {
          businessId: opts.businessId,
          runId: run.id,
          workflowId: workflow.id,
          stepId: "quiet_hours_guard",
          stepIndex: 0,
          stepType: "DELAY",
          status: "WAITING",
          output: {
            reason: "Deferred due to IST quiet hours (21:00–09:00 IST)",
            resumeAt: quiet.nextAllowedAt.toISOString(),
          },
          durationMs: 0,
        },
      });
      const deferred = await prisma.workflowRun.update({
        where: { id: run.id },
        data: { status: "WAITING", nextResumeAt: quiet.nextAllowedAt },
        include: { stepLogs: { orderBy: { stepIndex: "asc" } } },
      });
      await prisma.marketingWorkflow.update({
        where: { id: workflow.id },
        data: { totalRuns: { increment: 1 }, lastTriggeredAt: now },
      });
      return { deduplicated: false, run: deferred };
    }
  }

  let finalStatus: "COMPLETED" | "WAITING" | "FAILED" = "COMPLETED";
  let finalError: string | null = null;
  let nextResumeAt: Date | null = null;
  let lastStepIndex = 0;

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    lastStepIndex = i;
    const t0 = Date.now();

    try {
      if (step.type === "CONDITION") {
        const passed = evaluateConditionStep(step.config, context);
        await prisma.workflowStepLog.create({
          data: {
            businessId: opts.businessId,
            runId: run.id,
            workflowId: workflow.id,
            stepId: step.id,
            stepIndex: i,
            stepType: step.type,
            status: passed ? "SUCCESS" : "SKIPPED",
            input: step.config as Prisma.InputJsonValue,
            output: { matched: passed, field: step.config.field, actual: context[step.config.field ?? ""] ?? null } as Prisma.InputJsonValue,
            durationMs: Date.now() - t0,
          },
        });
        if (!passed) {
          // Stop journey cleanly when condition does not match
          break;
        }
        continue;
      }

      if (step.type === "DELAY") {
        const mins = step.config.delayMinutes ?? 15;
        const resumeAt = new Date(Date.now() + mins * 60 * 1000);
        await prisma.workflowStepLog.create({
          data: {
            businessId: opts.businessId,
            runId: run.id,
            workflowId: workflow.id,
            stepId: step.id,
            stepIndex: i,
            stepType: step.type,
            status: opts.dryRun ? "SUCCESS" : "WAITING",
            input: { delayMinutes: mins },
            output: {
              resumeAt: resumeAt.toISOString(),
              dryRunSimulated: Boolean(opts.dryRun),
            },
            durationMs: Date.now() - t0,
          },
        });
        if (!opts.dryRun) {
          finalStatus = "WAITING";
          nextResumeAt = resumeAt;
          lastStepIndex = i + 1;
          break;
        }
        continue;
      }

      if (step.type === "SEND_WHATSAPP" || step.type === "SEND_SMS") {
        const body = interpolateWorkflowTemplate(step.config.message ?? "", context);
        const channel = step.type === "SEND_SMS" ? "SMS" : "WHATSAPP";
        let messageLogId: string | null = null;
        if (!opts.dryRun && contactPhone) {
          const msg = await prisma.messageLog.create({
            data: {
              businessId: opts.businessId,
              customerId: opts.payload.customerId || null,
              channel,
              kind: "WORKFLOW",
              to: contactPhone,
              body,
              status: "SENT",
              provider: "workflow_engine",
              automated: true,
            },
          });
          messageLogId = msg.id;
        }
        await prisma.workflowStepLog.create({
          data: {
            businessId: opts.businessId,
            runId: run.id,
            workflowId: workflow.id,
            stepId: step.id,
            stepIndex: i,
            stepType: step.type,
            status: "SUCCESS",
            input: { to: contactPhone ?? "(none)", channel },
            output: { renderedBody: body, messageLogId, dryRun: Boolean(opts.dryRun) },
            durationMs: Date.now() - t0,
          },
        });
        continue;
      }

      if (step.type === "CREATE_NOTIFICATION") {
        const title = interpolateWorkflowTemplate(step.config.notificationTitle ?? "Automation Alert", context);
        const body = interpolateWorkflowTemplate(step.config.message ?? "", context);
        let notificationId: string | null = null;
        if (!opts.dryRun) {
          const n = await prisma.notification.create({
            data: {
              businessId: opts.businessId,
              title,
              body,
              type: step.config.notificationType ?? "INFO",
              link: "/automation",
            },
          });
          notificationId = n.id;
        }
        await prisma.workflowStepLog.create({
          data: {
            businessId: opts.businessId,
            runId: run.id,
            workflowId: workflow.id,
            stepId: step.id,
            stepIndex: i,
            stepType: step.type,
            status: "SUCCESS",
            output: { title, body, notificationId, dryRun: Boolean(opts.dryRun) },
            durationMs: Date.now() - t0,
          },
        });
        continue;
      }

      if (step.type === "ADD_CRM_TAG") {
        const tag = step.config.tag ?? "";
        let updatedLead = false;
        let updatedCustomer = false;
        if (!opts.dryRun && tag) {
          if (opts.payload.leadId) {
            const lead = await prisma.crmLead.findFirst({
              where: { id: opts.payload.leadId, businessId: opts.businessId },
              select: { id: true, tags: true },
            });
            if (lead && !lead.tags.includes(tag)) {
              await prisma.crmLead.update({
                where: { id: lead.id },
                data: { tags: [...lead.tags, tag] },
              });
              updatedLead = true;
            }
          }
          if (opts.payload.customerId) {
            const cust = await prisma.customer.findFirst({
              where: { id: opts.payload.customerId, businessId: opts.businessId },
              select: { id: true, tags: true },
            });
            if (cust && !cust.tags.includes(tag)) {
              await prisma.customer.update({
                where: { id: cust.id },
                data: { tags: [...cust.tags, tag] },
              });
              updatedCustomer = true;
            }
          }
        }
        await prisma.workflowStepLog.create({
          data: {
            businessId: opts.businessId,
            runId: run.id,
            workflowId: workflow.id,
            stepId: step.id,
            stepIndex: i,
            stepType: step.type,
            status: "SUCCESS",
            output: { tag, updatedLead, updatedCustomer, dryRun: Boolean(opts.dryRun) },
            durationMs: Date.now() - t0,
          },
        });
        continue;
      }

      if (step.type === "CREATE_FOLLOWUP_TASK") {
        const title = interpolateWorkflowTemplate(step.config.taskTitle ?? "Follow up", context);
        const dueAt = new Date(Date.now() + (step.config.dueInHours ?? 24) * 60 * 60 * 1000);
        if (!opts.dryRun && opts.payload.leadId) {
          await prisma.crmLead.updateMany({
            where: { id: opts.payload.leadId, businessId: opts.businessId },
            data: { nextFollowUpAt: dueAt },
          });
          await prisma.crmLeadActivity.create({
            data: {
              businessId: opts.businessId,
              leadId: opts.payload.leadId,
              type: "TASK",
              title: `[Workflow] ${title}`,
              body: `Scheduled for ${dueAt.toISOString()}`,
            },
          });
        }
        await prisma.workflowStepLog.create({
          data: {
            businessId: opts.businessId,
            runId: run.id,
            workflowId: workflow.id,
            stepId: step.id,
            stepIndex: i,
            stepType: step.type,
            status: "SUCCESS",
            output: { title, dueAt: dueAt.toISOString(), dryRun: Boolean(opts.dryRun) },
            durationMs: Date.now() - t0,
          },
        });
        continue;
      }

      if (step.type === "WEBHOOK") {
        await prisma.workflowStepLog.create({
          data: {
            businessId: opts.businessId,
            runId: run.id,
            workflowId: workflow.id,
            stepId: step.id,
            stepIndex: i,
            stepType: step.type,
            status: "SUCCESS",
            input: { url: step.config.webhookUrl },
            output: { queued: true, dryRun: Boolean(opts.dryRun) },
            durationMs: Date.now() - t0,
          },
        });
      }
    } catch (err) {
      finalStatus = "FAILED";
      finalError = err instanceof Error ? err.message : "Step execution error";
      await prisma.workflowStepLog.create({
        data: {
          businessId: opts.businessId,
          runId: run.id,
          workflowId: workflow.id,
          stepId: step.id,
          stepIndex: i,
          stepType: step.type,
          status: "FAILED",
          error: finalError,
          durationMs: Date.now() - t0,
        },
      });
      break;
    }
  }

  const finishedRun = await prisma.workflowRun.update({
    where: { id: run.id },
    data: {
      status: finalStatus,
      currentStepIndex: lastStepIndex,
      nextResumeAt,
      error: finalError,
      completedAt: finalStatus === "WAITING" ? null : new Date(),
    },
    include: { stepLogs: { orderBy: { stepIndex: "asc" } } },
  });

  await prisma.marketingWorkflow.update({
    where: { id: workflow.id },
    data: {
      totalRuns: { increment: 1 },
      completedRuns: finalStatus === "COMPLETED" ? { increment: 1 } : undefined,
      failedRuns: finalStatus === "FAILED" ? { increment: 1 } : undefined,
      lastTriggeredAt: now,
    },
  });

  return { deduplicated: false, run: finishedRun };
}

/**
 * Dispatches a workspace business event to all ACTIVE MarketingWorkflows
 * matching the triggerType and triggerConfig filter.
 */
export async function dispatchAutomationEvent(
  businessId: string,
  businessName: string,
  triggerType: WorkflowTriggerType,
  payload: WorkflowEventPayload,
) {
  const workflows = await prisma.marketingWorkflow.findMany({
    where: { businessId, triggerType, status: "ACTIVE" },
    orderBy: { createdAt: "asc" },
  });

  const results = [];
  for (const wf of workflows) {
    const cfg = normalizeTriggerConfig(wf.triggerConfig);
    if (!matchesTriggerConfig(cfg, payload)) continue;
    const res = await executeWorkflowById({
      workflowId: wf.id,
      businessId,
      businessName,
      triggerEvent: triggerType,
      payload,
    });
    results.push(res);
  }
  return results;
}
