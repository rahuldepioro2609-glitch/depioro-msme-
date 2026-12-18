import type { BillingCycle, PlanCode } from "@prisma/client";
import { PLAN_TIER_ORDER } from "@depioro/shared";

export const SUBSCRIPTION_LIFECYCLE_RULE_TYPE = "BILLING_TRIAL_AND_DUNNING_STATE";
export const DEFAULT_TRIAL_DAYS = 14;
export const DUNNING_STAGE_HOURS = [0, 24, 72, 168] as const; // Day 0, Day 1, Day 3, Day 7

export type PlanChangeKind = "UPGRADE" | "DOWNGRADE" | "CYCLE_SWITCH" | "SAME_PLAN";
export type DunningStage =
  | "HEALTHY"
  | "DAY_0_RETRY"
  | "DAY_1_REMINDER"
  | "DAY_3_FINAL_WARNING"
  | "DAY_7_PAUSE_DOWNGRADE";

export interface ProrationPlanInput {
  code: PlanCode;
  name: string;
  monthlyPrice: number; // paise
  annualPrice: number; // paise
  monthlyCredits: number;
}

export interface ProrationQuote {
  kind: PlanChangeKind;
  currentPlanCode: PlanCode;
  currentPlanName: string;
  currentCycle: BillingCycle;
  targetPlanCode: PlanCode;
  targetPlanName: string;
  targetCycle: BillingCycle;
  totalDaysInCycle: number;
  daysRemaining: number;
  daysUsed: number;
  unusedCreditPaise: number;
  targetFullPricePaise: number;
  netDueNowPaise: number;
  creditCarryoverPaise: number;
  proratedAiCreditsDelta: number;
  applyTiming: "IMMEDIATE" | "PERIOD_END";
  summary: string;
}

export interface LifecycleEventRow {
  id: string;
  timestamp: string;
  event: string;
  detail: string;
  amountPaise: number;
  creditsDelta: number;
  stage: string;
}

export interface SubscriptionLifecycleState {
  trialUsed: boolean;
  trialPlanCode: PlanCode | null;
  trialStartedAt: string | null;
  trialEndsAt: string | null;
  scheduledDowngradePlanCode: PlanCode | null;
  scheduledDowngradeCycle: BillingCycle | null;
  scheduledDowngradeEffectiveAt: string | null;
  dunningStage: DunningStage;
  dunningAttempts: number;
  dunningStartedAt: string | null;
  nextRetryAt: string | null;
  lastFailureReason: string | null;
  history: LifecycleEventRow[];
}

export interface TrialEligibilityResult {
  eligible: boolean;
  reason: string;
  trialDays: number;
  trialActive: boolean;
  trialDaysRemaining: number;
}

export interface DunningEvaluation {
  stage: DunningStage;
  attemptNumber: number;
  graceDaysRemaining: number;
  shouldAutoDowngrade: boolean;
  notificationSeverity: "NONE" | "WARNING" | "ERROR";
  recommendedAction: string;
  nextRetryAt: string | null;
}

function csvSafeCell(value: unknown): string {
  const raw = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function normalizeLifecycleState(raw: unknown): SubscriptionLifecycleState {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const historyRaw = Array.isArray(obj.history) ? obj.history : [];
  const history: LifecycleEventRow[] = historyRaw
    .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === "object"))
    .slice(0, 50)
    .map((h) => ({
      id: String(h.id ?? ""),
      timestamp: String(h.timestamp ?? new Date().toISOString()),
      event: String(h.event ?? "EVENT"),
      detail: String(h.detail ?? ""),
      amountPaise: Number.isFinite(Number(h.amountPaise)) ? Math.round(Number(h.amountPaise)) : 0,
      creditsDelta: Number.isFinite(Number(h.creditsDelta)) ? Math.round(Number(h.creditsDelta)) : 0,
      stage: String(h.stage ?? "HEALTHY"),
    }));

  const validStages = new Set<DunningStage>([
    "HEALTHY",
    "DAY_0_RETRY",
    "DAY_1_REMINDER",
    "DAY_3_FINAL_WARNING",
    "DAY_7_PAUSE_DOWNGRADE",
  ]);
  const rawStage = String(obj.dunningStage ?? "HEALTHY") as DunningStage;

  const validPlans = new Set<PlanCode>(["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"]);
  const trialPlan = validPlans.has(obj.trialPlanCode as PlanCode) ? (obj.trialPlanCode as PlanCode) : null;
  const downPlan = validPlans.has(obj.scheduledDowngradePlanCode as PlanCode)
    ? (obj.scheduledDowngradePlanCode as PlanCode)
    : null;
  const downCycle: BillingCycle | null =
    obj.scheduledDowngradeCycle === "ANNUAL" || obj.scheduledDowngradeCycle === "MONTHLY"
      ? obj.scheduledDowngradeCycle
      : null;

  return {
    trialUsed: Boolean(obj.trialUsed),
    trialPlanCode: trialPlan,
    trialStartedAt: typeof obj.trialStartedAt === "string" ? obj.trialStartedAt : null,
    trialEndsAt: typeof obj.trialEndsAt === "string" ? obj.trialEndsAt : null,
    scheduledDowngradePlanCode: downPlan,
    scheduledDowngradeCycle: downCycle,
    scheduledDowngradeEffectiveAt:
      typeof obj.scheduledDowngradeEffectiveAt === "string" ? obj.scheduledDowngradeEffectiveAt : null,
    dunningStage: validStages.has(rawStage) ? rawStage : "HEALTHY",
    dunningAttempts: Math.max(0, Math.round(Number(obj.dunningAttempts ?? 0) || 0)),
    dunningStartedAt: typeof obj.dunningStartedAt === "string" ? obj.dunningStartedAt : null,
    nextRetryAt: typeof obj.nextRetryAt === "string" ? obj.nextRetryAt : null,
    lastFailureReason: typeof obj.lastFailureReason === "string" ? obj.lastFailureReason : null,
    history,
  };
}

/**
 * Exact integer minor-unit proration calculator for plan upgrades, downgrades, and cycle switches.
 */
export function calculateProrationQuote(input: {
  currentPlan: ProrationPlanInput;
  currentCycle: BillingCycle;
  currentPeriodStart: Date | string;
  currentPeriodEnd: Date | string;
  targetPlan: ProrationPlanInput;
  targetCycle: BillingCycle;
  now?: Date;
}): ProrationQuote {
  const now = input.now ?? new Date();
  const start = new Date(input.currentPeriodStart).getTime();
  const end = new Date(input.currentPeriodEnd).getTime();
  const totalDaysInCycle = input.currentCycle === "ANNUAL" ? 365 : 30;
  const msTotal = Math.max(86400_000, end > start ? end - start : totalDaysInCycle * 86400_000);
  const msRemaining = Math.max(0, Math.min(msTotal, end - now.getTime()));
  const daysRemaining = Math.round((msRemaining / 86400_000) * 10) / 10;
  const remainingRatio = Math.max(0, Math.min(1, msRemaining / msTotal));
  const daysUsed = Math.max(0, Math.round((totalDaysInCycle - daysRemaining) * 10) / 10);

  const currentFullPrice =
    input.currentCycle === "ANNUAL" ? input.currentPlan.annualPrice : input.currentPlan.monthlyPrice;
  const targetFullPrice =
    input.targetCycle === "ANNUAL" ? input.targetPlan.annualPrice : input.targetPlan.monthlyPrice;

  const unusedCreditPaise = input.currentPlan.code === "FREE" ? 0 : Math.round(currentFullPrice * remainingRatio);

  const curTier = PLAN_TIER_ORDER[input.currentPlan.code] ?? 0;
  const tgtTier = PLAN_TIER_ORDER[input.targetPlan.code] ?? 0;

  let kind: PlanChangeKind = "SAME_PLAN";
  if (input.currentPlan.code === input.targetPlan.code && input.currentCycle === input.targetCycle) {
    kind = "SAME_PLAN";
  } else if (tgtTier > curTier) {
    kind = "UPGRADE";
  } else if (tgtTier < curTier) {
    kind = "DOWNGRADE";
  } else {
    kind = "CYCLE_SWITCH";
  }

  const netRaw = targetFullPrice - unusedCreditPaise;
  const netDueNowPaise = kind === "DOWNGRADE" ? 0 : Math.max(0, netRaw);
  const creditCarryoverPaise = netRaw < 0 ? Math.abs(netRaw) : 0;

  const monthlyCreditsDiff = input.targetPlan.monthlyCredits - input.currentPlan.monthlyCredits;
  const proratedAiCreditsDelta =
    kind === "UPGRADE" ? Math.max(0, Math.round(monthlyCreditsDiff * Math.max(remainingRatio, 0.25))) : 0;

  const applyTiming: "IMMEDIATE" | "PERIOD_END" = kind === "DOWNGRADE" ? "PERIOD_END" : "IMMEDIATE";

  let summary = `Already on ${input.targetPlan.name} (${input.targetCycle}).`;
  if (kind === "UPGRADE") {
    summary = `Immediate upgrade to ${input.targetPlan.name} (${input.targetCycle}). Unused credit ₹${(unusedCreditPaise / 100).toFixed(2)} applied; pay ₹${(netDueNowPaise / 100).toFixed(2)} now and receive +${proratedAiCreditsDelta} prorated AI credits.`;
  } else if (kind === "DOWNGRADE") {
    summary = `Scheduled downgrade to ${input.targetPlan.name} (${input.targetCycle}) at period end so you keep all current features until renewal.`;
  } else if (kind === "CYCLE_SWITCH") {
    summary = `Switch billing cycle to ${input.targetCycle}. Unused credit ₹${(unusedCreditPaise / 100).toFixed(2)} applied toward ${input.targetPlan.name}.`;
  }

  return {
    kind,
    currentPlanCode: input.currentPlan.code,
    currentPlanName: input.currentPlan.name,
    currentCycle: input.currentCycle,
    targetPlanCode: input.targetPlan.code,
    targetPlanName: input.targetPlan.name,
    targetCycle: input.targetCycle,
    totalDaysInCycle,
    daysRemaining,
    daysUsed,
    unusedCreditPaise,
    targetFullPricePaise: targetFullPrice,
    netDueNowPaise,
    creditCarryoverPaise,
    proratedAiCreditsDelta,
    applyTiming,
    summary,
  };
}

export function evaluateTrialEligibility(input: {
  currentPlanCode: PlanCode;
  subscriptionStatus: string | null;
  state: SubscriptionLifecycleState;
  now?: Date;
}): TrialEligibilityResult {
  const now = input.now ?? new Date();
  const endsMs = input.state.trialEndsAt ? new Date(input.state.trialEndsAt).getTime() : 0;
  const trialActive = endsMs > now.getTime() && input.currentPlanCode !== "FREE";
  const trialDaysRemaining = trialActive ? Math.max(0, Math.ceil((endsMs - now.getTime()) / 86400_000)) : 0;

  if (trialActive) {
    return {
      eligible: false,
      reason: `Trial is currently active (${trialDaysRemaining} day(s) remaining).`,
      trialDays: DEFAULT_TRIAL_DAYS,
      trialActive: true,
      trialDaysRemaining,
    };
  }
  if (input.state.trialUsed) {
    return {
      eligible: false,
      reason: "This workspace has already used its free trial.",
      trialDays: DEFAULT_TRIAL_DAYS,
      trialActive: false,
      trialDaysRemaining: 0,
    };
  }
  if (input.currentPlanCode !== "FREE" && input.subscriptionStatus === "ACTIVE") {
    return {
      eligible: false,
      reason: "Free trial is available for workspaces on the Free plan.",
      trialDays: DEFAULT_TRIAL_DAYS,
      trialActive: false,
      trialDaysRemaining: 0,
    };
  }
  return {
    eligible: true,
    reason: `Eligible for a ${DEFAULT_TRIAL_DAYS}-day free trial with no card required.`,
    trialDays: DEFAULT_TRIAL_DAYS,
    trialActive: false,
    trialDaysRemaining: 0,
  };
}

/** Evaluates dunning stage & grace window based on consecutive renewal failures. */
export function evaluateDunningCase(state: SubscriptionLifecycleState, now: Date = new Date()): DunningEvaluation {
  const stage = state.dunningStage;
  if (stage === "HEALTHY" || !state.dunningStartedAt) {
    return {
      stage: "HEALTHY",
      attemptNumber: 0,
      graceDaysRemaining: 7,
      shouldAutoDowngrade: false,
      notificationSeverity: "NONE",
      recommendedAction: "Subscription payments are healthy.",
      nextRetryAt: null,
    };
  }

  const startedMs = new Date(state.dunningStartedAt).getTime();
  const elapsedDays = (now.getTime() - startedMs) / 86400_000;
  const graceDaysRemaining = Math.max(0, Math.ceil(7 - elapsedDays));

  if (stage === "DAY_0_RETRY") {
    return {
      stage,
      attemptNumber: state.dunningAttempts || 1,
      graceDaysRemaining,
      shouldAutoDowngrade: false,
      notificationSeverity: "WARNING",
      recommendedAction: "Automatic retry scheduled in 24h. Prompt owner to verify card/UPI mandate.",
      nextRetryAt: new Date(startedMs + DUNNING_STAGE_HOURS[1] * 3600_000).toISOString(),
    };
  }
  if (stage === "DAY_1_REMINDER") {
    return {
      stage,
      attemptNumber: state.dunningAttempts || 2,
      graceDaysRemaining,
      shouldAutoDowngrade: false,
      notificationSeverity: "WARNING",
      recommendedAction: "Send payment reminder email/WhatsApp; retry scheduled at 72h.",
      nextRetryAt: new Date(startedMs + DUNNING_STAGE_HOURS[2] * 3600_000).toISOString(),
    };
  }
  if (stage === "DAY_3_FINAL_WARNING") {
    return {
      stage,
      attemptNumber: state.dunningAttempts || 3,
      graceDaysRemaining,
      shouldAutoDowngrade: false,
      notificationSeverity: "ERROR",
      recommendedAction: "Final warning sent. Service pauses and downgrades to FREE at Day 7.",
      nextRetryAt: new Date(startedMs + DUNNING_STAGE_HOURS[3] * 3600_000).toISOString(),
    };
  }
  return {
    stage: "DAY_7_PAUSE_DOWNGRADE",
    attemptNumber: state.dunningAttempts || 4,
    graceDaysRemaining: 0,
    shouldAutoDowngrade: true,
    notificationSeverity: "ERROR",
    recommendedAction: "Grace period exhausted. Downgrade subscription to FREE until payment succeeds.",
    nextRetryAt: null,
  };
}

export function advanceDunningState(
  prev: SubscriptionLifecycleState,
  action: "TRIGGER_FAILURE" | "ADVANCE_STAGE" | "RECOVER",
  opts?: { reason?: string; now?: Date },
): SubscriptionLifecycleState {
  const now = opts?.now ?? new Date();
  const nowIso = now.toISOString();

  if (action === "RECOVER") {
    return {
      ...prev,
      dunningStage: "HEALTHY",
      dunningAttempts: 0,
      dunningStartedAt: null,
      nextRetryAt: null,
      lastFailureReason: null,
      history: [
        {
          id: `lc_${Date.now()}_rec`,
          timestamp: nowIso,
          event: "DUNNING_RECOVERED",
          detail: "Payment succeeded; subscription restored to healthy state.",
          amountPaise: 0,
          creditsDelta: 0,
          stage: "HEALTHY",
        },
        ...prev.history,
      ].slice(0, 50),
    };
  }

  const order: DunningStage[] = [
    "HEALTHY",
    "DAY_0_RETRY",
    "DAY_1_REMINDER",
    "DAY_3_FINAL_WARNING",
    "DAY_7_PAUSE_DOWNGRADE",
  ];
  const curIdx = order.indexOf(prev.dunningStage);
  const nextStage: DunningStage =
    action === "TRIGGER_FAILURE" && prev.dunningStage === "HEALTHY"
      ? "DAY_0_RETRY"
      : order[Math.min(order.length - 1, Math.max(1, curIdx + 1))];

  const startedAt = prev.dunningStartedAt ?? nowIso;
  const attempts = prev.dunningAttempts + 1;
  const reason = opts?.reason ?? prev.lastFailureReason ?? "Recurring renewal charge declined";
  const nextDraft: SubscriptionLifecycleState = {
    ...prev,
    dunningStage: nextStage,
    dunningAttempts: attempts,
    dunningStartedAt: startedAt,
    lastFailureReason: reason,
  };
  const evalRes = evaluateDunningCase(nextDraft, now);

  return {
    ...nextDraft,
    nextRetryAt: evalRes.nextRetryAt,
    history: [
      {
        id: `lc_${Date.now()}_dun`,
        timestamp: nowIso,
        event: nextStage === "DAY_7_PAUSE_DOWNGRADE" ? "DUNNING_EXHAUSTED" : "DUNNING_STAGE_ADVANCED",
        detail: `${nextStage}: ${reason}`,
        amountPaise: 0,
        creditsDelta: 0,
        stage: nextStage,
      },
      ...prev.history,
    ].slice(0, 50),
  };
}

export function formatLifecycleHistoryCsv(history: LifecycleEventRow[]): string {
  const header = ["Event ID", "Timestamp", "Event", "Stage", "Amount (INR)", "Credits Delta", "Detail"].join(",");
  const lines = history.map((row) =>
    [
      csvSafeCell(row.id),
      csvSafeCell(row.timestamp),
      csvSafeCell(row.event),
      csvSafeCell(row.stage),
      csvSafeCell((row.amountPaise / 100).toFixed(2)),
      csvSafeCell(row.creditsDelta),
      csvSafeCell(row.detail),
    ].join(","),
  );
  return [header, ...lines].join("\n");
}
