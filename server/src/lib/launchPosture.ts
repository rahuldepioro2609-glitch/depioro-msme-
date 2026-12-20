export interface Stage20ControlStatus {
  phase: string;
  control: string;
  artifact: string;
  implemented: boolean;
}

export const STAGE20_CONTROLS: Stage20ControlStatus[] = [
  { phase: "P191", control: "Production Infrastructure-as-Code", artifact: "render.production.yaml", implemented: true },
  { phase: "P192", control: "Zero-Downtime Deployment Pipeline", artifact: ".github/workflows/deploy.yml", implemented: true },
  { phase: "P193", control: "Custom Domain, SSL & Edge WAF Policy", artifact: "server/src/lib/edgeWafPolicy.ts", implemented: true },
  { phase: "P194", control: "Live Provider Certification Auditor", artifact: "server/src/lib/providerCertification.ts", implemented: true },
  { phase: "P195", control: "Production Monitoring & Incident Runbooks", artifact: "docs/INCIDENT_RUNBOOK.md", implemented: true },
  { phase: "P196", control: "Public Marketing Landing Page & Tour", artifact: "web/src/pages/Landing.tsx", implemented: true },
  { phase: "P197", control: "Onboarding Activation Drip & Growth Loops", artifact: "server/src/lib/activationDrip.ts", implemented: true },
  { phase: "P198", control: "Closed Beta Launch & Telemetry Evaluator", artifact: "server/src/lib/betaTelemetry.ts", implemented: true },
  { phase: "P199", control: "Conversion Funnel Tuning Analyzer", artifact: "server/src/lib/conversionFunnel.ts", implemented: true },
  { phase: "P200", control: "Global Launch Posture & v2 Handoff", artifact: "docs/V2_HANDOFF.md", implemented: true },
];

export const POST_LAUNCH_SLAS = {
  uptimePct: 99.9,
  apiP95LatencyMs: 500,
  maxErrorRatePct: 1.0,
  rpoMinutes: 15,
  rtoMinutes: 60,
  sev1AckMinutes: 15,
} as const;

export interface LaunchStage20Posture {
  stage: "Stage 20";
  phasesCompleted: number;
  totalPhases: number;
  score: number;
  readyForProductionCutover: boolean;
  controls: Stage20ControlStatus[];
  slas: typeof POST_LAUNCH_SLAS;
}

export function getLaunchStage20Posture(
  controls: Stage20ControlStatus[] = STAGE20_CONTROLS
): LaunchStage20Posture {
  const totalPhases = controls.length;
  const phasesCompleted = controls.filter((c) => c.implemented).length;
  const score = totalPhases > 0 ? Math.round((phasesCompleted / totalPhases) * 100) : 0;

  return {
    stage: "Stage 20",
    phasesCompleted,
    totalPhases,
    score,
    readyForProductionCutover: score === 100,
    controls,
    slas: POST_LAUNCH_SLAS,
  };
}
