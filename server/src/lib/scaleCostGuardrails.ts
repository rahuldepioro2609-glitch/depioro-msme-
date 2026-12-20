import type { BillingPlanCode } from "./annualBundlePerk.js";

export interface PlanScaleGuardrail {
  monthlyAiCredits: number;
  maxAiRequestsPerMinute: number;
  maxApiRequestsPerMinute: number;
  maxConcurrentJobs: number;
}

export const SCALE_GUARDRAILS_5K: Record<BillingPlanCode, PlanScaleGuardrail> = {
  FREE: {
    monthlyAiCredits: 50,
    maxAiRequestsPerMinute: 4,
    maxApiRequestsPerMinute: 40,
    maxConcurrentJobs: 1,
  },
  STARTER: {
    monthlyAiCredits: 600,
    maxAiRequestsPerMinute: 12,
    maxApiRequestsPerMinute: 120,
    maxConcurrentJobs: 3,
  },
  PROFESSIONAL: {
    monthlyAiCredits: 1500,
    maxAiRequestsPerMinute: 25,
    maxApiRequestsPerMinute: 240,
    maxConcurrentJobs: 6,
  },
  BUSINESS: {
    monthlyAiCredits: 5000,
    maxAiRequestsPerMinute: 50,
    maxApiRequestsPerMinute: 480,
    maxConcurrentJobs: 12,
  },
};

export interface TenantGuardrailCheckInput {
  planCode: BillingPlanCode;
  creditsUsedThisMonth: number;
  bonusCreditsAvailable?: number;
  aiRequestsLastMinute: number;
  apiRequestsLastMinute: number;
  requestedAiCredits?: number;
}

export interface TenantGuardrailDecision {
  allowed: boolean;
  reason: "OK" | "API_RATE_LIMITED" | "AI_RATE_LIMITED" | "AI_CREDITS_EXHAUSTED";
  remainingCredits: number;
  retryAfterSeconds: number;
}

export function evaluateTenantScaleGuardrail(
  input: TenantGuardrailCheckInput
): TenantGuardrailDecision {
  const limits = SCALE_GUARDRAILS_5K[input.planCode];
  const totalBudget = limits.monthlyAiCredits + Math.max(0, input.bonusCreditsAvailable ?? 0);
  const remainingCredits = Math.max(0, totalBudget - Math.max(0, input.creditsUsedThisMonth));
  const needed = Math.max(0, input.requestedAiCredits ?? 0);

  if (input.apiRequestsLastMinute >= limits.maxApiRequestsPerMinute) {
    return { allowed: false, reason: "API_RATE_LIMITED", remainingCredits, retryAfterSeconds: 60 };
  }

  if (needed > 0 && input.aiRequestsLastMinute >= limits.maxAiRequestsPerMinute) {
    return { allowed: false, reason: "AI_RATE_LIMITED", remainingCredits, retryAfterSeconds: 60 };
  }

  if (needed > 0 && remainingCredits < needed) {
    return { allowed: false, reason: "AI_CREDITS_EXHAUSTED", remainingCredits, retryAfterSeconds: 0 };
  }

  return { allowed: true, reason: "OK", remainingCredits, retryAfterSeconds: 0 };
}
