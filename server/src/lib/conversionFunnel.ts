export const FUNNEL_STAGE_TARGETS = {
  visitToSignupPct: 8,
  signupToOnboardPct: 65,
  onboardToActivatedPct: 60,
  activatedToPaidPct: 12,
} as const;

export interface ConversionFunnelCounts {
  visits: number;
  signups: number;
  onboarded: number;
  activated: number;
  paid: number;
}

export interface FunnelStepMetric {
  key: keyof typeof FUNNEL_STAGE_TARGETS;
  from: string;
  to: string;
  ratePct: number;
  targetPct: number;
  belowTarget: boolean;
  dropOffCount: number;
}

export interface ConversionFunnelReport {
  overallVisitToPaidPct: number;
  steps: FunnelStepMetric[];
  biggestDropOffKey: FunnelStepMetric["key"] | null;
  recommendations: string[];
}

function pct(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.round((numerator / denominator) * 1000) / 10;
}

export function analyzeConversionFunnel(counts: ConversionFunnelCounts): ConversionFunnelReport {
  const steps: FunnelStepMetric[] = [
    {
      key: "visitToSignupPct",
      from: "visits",
      to: "signups",
      ratePct: pct(counts.signups, counts.visits),
      targetPct: FUNNEL_STAGE_TARGETS.visitToSignupPct,
      belowTarget: pct(counts.signups, counts.visits) < FUNNEL_STAGE_TARGETS.visitToSignupPct,
      dropOffCount: Math.max(0, counts.visits - counts.signups),
    },
    {
      key: "signupToOnboardPct",
      from: "signups",
      to: "onboarded",
      ratePct: pct(counts.onboarded, counts.signups),
      targetPct: FUNNEL_STAGE_TARGETS.signupToOnboardPct,
      belowTarget: pct(counts.onboarded, counts.signups) < FUNNEL_STAGE_TARGETS.signupToOnboardPct,
      dropOffCount: Math.max(0, counts.signups - counts.onboarded),
    },
    {
      key: "onboardToActivatedPct",
      from: "onboarded",
      to: "activated",
      ratePct: pct(counts.activated, counts.onboarded),
      targetPct: FUNNEL_STAGE_TARGETS.onboardToActivatedPct,
      belowTarget: pct(counts.activated, counts.onboarded) < FUNNEL_STAGE_TARGETS.onboardToActivatedPct,
      dropOffCount: Math.max(0, counts.onboarded - counts.activated),
    },
    {
      key: "activatedToPaidPct",
      from: "activated",
      to: "paid",
      ratePct: pct(counts.paid, counts.activated),
      targetPct: FUNNEL_STAGE_TARGETS.activatedToPaidPct,
      belowTarget: pct(counts.paid, counts.activated) < FUNNEL_STAGE_TARGETS.activatedToPaidPct,
      dropOffCount: Math.max(0, counts.activated - counts.paid),
    },
  ];

  const failing = steps.filter((s) => s.belowTarget);
  const biggest = failing.sort((a, b) => (b.targetPct - b.ratePct) - (a.targetPct - a.ratePct))[0] ?? null;

  const recommendationMap: Record<FunnelStepMetric["key"], string> = {
    visitToSignupPct: "Tighten hero value proposition and surface the interactive tour above the fold.",
    signupToOnboardPct: "Shorten initial setup form and defer optional fields until after workspace creation.",
    onboardToActivatedPct: "Trigger Day-1 GBP and Day-3 AI post nudges from the activation drip engine.",
    activatedToPaidPct: "Highlight plan ROI milestones and apply time-boxed WELCOME20 trial-to-paid prompts.",
  };

  return {
    overallVisitToPaidPct: pct(counts.paid, counts.visits),
    steps,
    biggestDropOffKey: biggest?.key ?? null,
    recommendations: failing.map((s) => recommendationMap[s.key]),
  };
}
