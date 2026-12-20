export const BETA_COHORT_BOUNDS = {
  minBusinesses: 10,
  maxBusinesses: 25,
  targetActivationPct: 60,
  maxErrorRatePct: 1.0,
  minCsatScore: 4.2,
  minWeek2RetentionPct: 55,
} as const;

export interface BetaCohortTelemetryInput {
  enrolledBusinesses: number;
  activeWeek2Businesses: number;
  avgActivationPct: number;
  apiErrorRatePct: number;
  avgCsatScore: number;
  openCriticalBugs: number;
}

export interface BetaGateCheck {
  key: string;
  passed: boolean;
  actual: number;
  target: string;
}

export interface BetaCohortEvaluation {
  status: "UNDER_ENROLLED" | "HEALTHY_FOR_GA" | "AT_RISK";
  week2RetentionPct: number;
  checks: BetaGateCheck[];
  blockers: string[];
}

export function evaluateBetaCohortHealth(input: BetaCohortTelemetryInput): BetaCohortEvaluation {
  const week2RetentionPct =
    input.enrolledBusinesses > 0
      ? Math.round((input.activeWeek2Businesses / input.enrolledBusinesses) * 100)
      : 0;

  const checks: BetaGateCheck[] = [
    {
      key: "cohort_size",
      passed:
        input.enrolledBusinesses >= BETA_COHORT_BOUNDS.minBusinesses &&
        input.enrolledBusinesses <= BETA_COHORT_BOUNDS.maxBusinesses,
      actual: input.enrolledBusinesses,
      target: `${BETA_COHORT_BOUNDS.minBusinesses}-${BETA_COHORT_BOUNDS.maxBusinesses}`,
    },
    {
      key: "activation_pct",
      passed: input.avgActivationPct >= BETA_COHORT_BOUNDS.targetActivationPct,
      actual: input.avgActivationPct,
      target: `>= ${BETA_COHORT_BOUNDS.targetActivationPct}%`,
    },
    {
      key: "week2_retention_pct",
      passed: week2RetentionPct >= BETA_COHORT_BOUNDS.minWeek2RetentionPct,
      actual: week2RetentionPct,
      target: `>= ${BETA_COHORT_BOUNDS.minWeek2RetentionPct}%`,
    },
    {
      key: "api_error_rate_pct",
      passed: input.apiErrorRatePct <= BETA_COHORT_BOUNDS.maxErrorRatePct,
      actual: input.apiErrorRatePct,
      target: `<= ${BETA_COHORT_BOUNDS.maxErrorRatePct}%`,
    },
    {
      key: "csat_score",
      passed: input.avgCsatScore >= BETA_COHORT_BOUNDS.minCsatScore,
      actual: input.avgCsatScore,
      target: `>= ${BETA_COHORT_BOUNDS.minCsatScore}`,
    },
    {
      key: "open_critical_bugs",
      passed: input.openCriticalBugs === 0,
      actual: input.openCriticalBugs,
      target: "0",
    },
  ];

  const blockers = checks
    .filter((check) => !check.passed)
    .map((check) => `${check.key} (${check.actual} vs target ${check.target})`);

  if (input.enrolledBusinesses < BETA_COHORT_BOUNDS.minBusinesses) {
    return { status: "UNDER_ENROLLED", week2RetentionPct, checks, blockers };
  }

  return {
    status: blockers.length === 0 ? "HEALTHY_FOR_GA" : "AT_RISK",
    week2RetentionPct,
    checks,
    blockers,
  };
}
