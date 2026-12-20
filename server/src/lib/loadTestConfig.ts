export type LoadScenarioKey = "smoke" | "load" | "stress" | "spike";

export interface LoadStage {
  duration: string;
  targetVus: number;
}

export interface LoadScenarioSpec {
  key: LoadScenarioKey;
  label: string;
  description: string;
  stages: LoadStage[];
  maxVus: number;
  endpoints: string[];
}

export interface LoadSloThresholds {
  p95Ms: number;
  p99Ms: number;
  errorRateMax: number;
  minRps: number;
}

export interface LoadTestMetricsInput {
  totalRequests: number;
  failedRequests: number;
  durationSeconds: number;
  latenciesMs: number[];
}

export interface LoadTestEvaluation {
  passed: boolean;
  rps: number;
  errorRate: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  violations: string[];
  grade: "A" | "B" | "C" | "D";
}

export const DEFAULT_LOAD_SLO: LoadSloThresholds = {
  p95Ms: 400,
  p99Ms: 900,
  errorRateMax: 0.01,
  minRps: 20,
};

export const LOAD_SCENARIOS: Record<LoadScenarioKey, LoadScenarioSpec> = {
  smoke: {
    key: "smoke",
    label: "Smoke Check",
    description: "Minimal sanity check confirming core endpoints respond cleanly under light load.",
    stages: [{ duration: "30s", targetVus: 2 }],
    maxVus: 2,
    endpoints: ["/api/health", "/api/ready", "/api/meta"],
  },
  load: {
    key: "load",
    label: "Steady Load",
    description: "Simulates expected peak Indian MSME traffic across public and cached API routes.",
    stages: [
      { duration: "1m", targetVus: 25 },
      { duration: "3m", targetVus: 25 },
      { duration: "1m", targetVus: 0 },
    ],
    maxVus: 25,
    endpoints: ["/api/health", "/api/meta", "/api/openapi.json"],
  },
  stress: {
    key: "stress",
    label: "Stress Ramp",
    description: "Pushes API beyond nominal capacity to identify DB pool, CPU, or cache saturation.",
    stages: [
      { duration: "1m", targetVus: 40 },
      { duration: "2m", targetVus: 80 },
      { duration: "2m", targetVus: 120 },
      { duration: "1m", targetVus: 0 },
    ],
    maxVus: 120,
    endpoints: ["/api/health", "/api/ready", "/api/meta", "/api/openapi.json"],
  },
  spike: {
    key: "spike",
    label: "Traffic Spike",
    description: "Simulates a sudden festival-campaign burst to verify rate limits and auto-recovery.",
    stages: [
      { duration: "15s", targetVus: 10 },
      { duration: "30s", targetVus: 150 },
      { duration: "1m", targetVus: 150 },
      { duration: "30s", targetVus: 10 },
      { duration: "30s", targetVus: 0 },
    ],
    maxVus: 150,
    endpoints: ["/api/health", "/api/meta"],
  },
};

export function computePercentile(samples: number[], percentile: number): number {
  if (!samples.length) return 0;
  const clamped = Math.max(0, Math.min(100, percentile));
  const sorted = [...samples].filter((n) => Number.isFinite(n) && n >= 0).sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const idx = Math.ceil((clamped / 100) * sorted.length) - 1;
  return Math.round(sorted[Math.max(0, Math.min(sorted.length - 1, idx))] * 100) / 100;
}

export function evaluateLoadTestSummary(
  metrics: LoadTestMetricsInput,
  slo: LoadSloThresholds = DEFAULT_LOAD_SLO,
): LoadTestEvaluation {
  const total = Math.max(0, Math.floor(metrics.totalRequests));
  const failed = Math.max(0, Math.min(total, Math.floor(metrics.failedRequests)));
  const duration = Math.max(0.001, metrics.durationSeconds);

  const rps = Math.round((total / duration) * 100) / 100;
  const errorRate = total > 0 ? Math.round((failed / total) * 10_000) / 10_000 : 0;
  const p50Ms = computePercentile(metrics.latenciesMs, 50);
  const p95Ms = computePercentile(metrics.latenciesMs, 95);
  const p99Ms = computePercentile(metrics.latenciesMs, 99);

  const violations: string[] = [];
  if (p95Ms > slo.p95Ms) violations.push(`p95 ${p95Ms}ms exceeds ${slo.p95Ms}ms SLO`);
  if (p99Ms > slo.p99Ms) violations.push(`p99 ${p99Ms}ms exceeds ${slo.p99Ms}ms SLO`);
  if (errorRate > slo.errorRateMax) {
    violations.push(`error rate ${(errorRate * 100).toFixed(2)}% exceeds ${(slo.errorRateMax * 100).toFixed(2)}% SLO`);
  }
  if (total > 0 && rps < slo.minRps) {
    violations.push(`throughput ${rps} rps below ${slo.minRps} rps minimum`);
  }

  const passed = violations.length === 0;
  const grade: "A" | "B" | "C" | "D" = passed
    ? p95Ms <= slo.p95Ms * 0.6 && errorRate === 0
      ? "A"
      : "B"
    : violations.length === 1
      ? "C"
      : "D";

  return { passed, rps, errorRate, p50Ms, p95Ms, p99Ms, violations, grade };
}

export function generateK6ThresholdsSnippet(slo: LoadSloThresholds = DEFAULT_LOAD_SLO): string {
  return JSON.stringify(
    {
      http_req_duration: [`p(95)<${slo.p95Ms}`, `p(99)<${slo.p99Ms}`],
      http_req_failed: [`rate<${slo.errorRateMax}`],
    },
    null,
    2,
  );
}
