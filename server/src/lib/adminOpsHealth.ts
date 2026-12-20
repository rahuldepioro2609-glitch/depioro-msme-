// Zero-dependency Queue, Webhook & Integration Health domain engine (P155).

export const OPS_HEALTH_WINDOWS_HOURS = [24, 168, 720] as const;
export type OpsHealthWindowHours = (typeof OPS_HEALTH_WINDOWS_HOURS)[number];

export type HealthSeverity = "HEALTHY" | "DEGRADED" | "CRITICAL";

export interface QueueStatsInput {
  backend: string;
  completed: number;
  skippedLocked: number;
  failed: number;
  deadLetterCount: number;
  recentDeadLetters: { jobName: string; failedAt: string; attempts: number; error: string }[];
}

export interface WebhookDeliverySample {
  id: string;
  event: string;
  ok: boolean;
  statusCode: number | null;
  durationMs: number | null;
  error: string | null;
  createdAt: Date;
}

export interface IntegrationServiceSample {
  key: string;
  name: string;
  configured: boolean;
  detail: string;
  critical?: boolean;
}

export interface QueueHealthSummary {
  backend: string;
  completed: number;
  skippedLocked: number;
  failed: number;
  deadLetterCount: number;
  failureRatePct: number;
  status: HealthSeverity;
  recentDeadLetters: { jobName: string; failedAt: string; attempts: number; error: string }[];
}

export interface WebhookHealthSummary {
  totalDeliveries: number;
  succeeded: number;
  failed: number;
  successRatePct: number;
  avgDurationMs: number;
  paymentEventsCount: number;
  status: HealthSeverity;
}

export interface IntegrationHealthSummary {
  total: number;
  configured: number;
  fallback: number;
  score: number;
  status: HealthSeverity;
  services: IntegrationServiceSample[];
}

export interface OpsHealthSnapshot {
  windowHours: OpsHealthWindowHours;
  generatedAt: string;
  overallStatus: HealthSeverity;
  queue: QueueHealthSummary;
  webhooks: WebhookHealthSummary;
  integrations: IntegrationHealthSummary;
  failedJobs: {
    socialPostsFailed: number;
    googlePostsFailed: number;
    messagesFailed: number;
  };
}

function pct(part: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.round((part / total) * 1000) / 10;
}

export function normalizeOpsHealthWindow(raw: unknown): OpsHealthWindowHours {
  const n = Number(raw);
  if (n === 168 || n === 720) return n;
  return 24;
}

export function evaluateQueueHealth(input: QueueStatsInput): QueueHealthSummary {
  const totalRuns = input.completed + input.failed;
  const failureRatePct = totalRuns > 0 ? pct(input.failed, totalRuns) : 0;
  let status: HealthSeverity = "HEALTHY";
  if (input.deadLetterCount >= 5 || failureRatePct >= 25) {
    status = "CRITICAL";
  } else if (input.deadLetterCount > 0 || failureRatePct >= 5) {
    status = "DEGRADED";
  }

  return {
    backend: input.backend,
    completed: input.completed,
    skippedLocked: input.skippedLocked,
    failed: input.failed,
    deadLetterCount: input.deadLetterCount,
    failureRatePct,
    status,
    recentDeadLetters: input.recentDeadLetters,
  };
}

export function evaluateWebhookDeliveryHealth(params: {
  deliveries: WebhookDeliverySample[];
  paymentEventsCount: number;
}): WebhookHealthSummary {
  const totalDeliveries = params.deliveries.length;
  let succeeded = 0;
  let failed = 0;
  let durationSum = 0;
  let durationCount = 0;

  for (const d of params.deliveries) {
    if (d.ok) succeeded += 1;
    else failed += 1;
    if (typeof d.durationMs === "number" && Number.isFinite(d.durationMs) && d.durationMs >= 0) {
      durationSum += d.durationMs;
      durationCount += 1;
    }
  }

  const successRatePct = totalDeliveries > 0 ? pct(succeeded, totalDeliveries) : 100;
  const avgDurationMs = durationCount > 0 ? Math.round(durationSum / durationCount) : 0;

  let status: HealthSeverity = "HEALTHY";
  if (totalDeliveries >= 3 && successRatePct < 75) {
    status = "CRITICAL";
  } else if (failed > 0 && successRatePct < 98) {
    status = "DEGRADED";
  }

  return {
    totalDeliveries,
    succeeded,
    failed,
    successRatePct,
    avgDurationMs,
    paymentEventsCount: params.paymentEventsCount,
    status,
  };
}

export function evaluateIntegrationHealth(services: IntegrationServiceSample[]): IntegrationHealthSummary {
  const total = services.length;
  const configured = services.filter((s) => s.configured).length;
  const fallback = total - configured;
  const score = total > 0 ? Math.round((configured / total) * 100) : 100;
  const missingCritical = services.some((s) => s.critical && !s.configured);

  let status: HealthSeverity = "HEALTHY";
  if (missingCritical || score < 40) {
    status = "CRITICAL";
  } else if (score < 75) {
    status = "DEGRADED";
  }

  return { total, configured, fallback, score, status, services };
}

export function computeOpsHealthOverallStatus(statuses: HealthSeverity[]): HealthSeverity {
  if (statuses.includes("CRITICAL")) return "CRITICAL";
  if (statuses.includes("DEGRADED")) return "DEGRADED";
  return "HEALTHY";
}

function escapeCsvCell(value: unknown): string {
  let str = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatOpsHealthCsv(snapshot: OpsHealthSnapshot): string {
  const lines: string[] = [];
  const pushRow = (cells: unknown[]) => lines.push(cells.map(escapeCsvCell).join(","));

  pushRow(["Section", "Component", "Status", "Metric", "Detail"]);
  pushRow(["OVERALL", "Platform Ops", snapshot.overallStatus, `${snapshot.windowHours}h`, snapshot.generatedAt]);
  pushRow(["QUEUE", snapshot.queue.backend, snapshot.queue.status, `${snapshot.queue.failureRatePct}% fail`, `Done=${snapshot.queue.completed}, Failed=${snapshot.queue.failed}, DLQ=${snapshot.queue.deadLetterCount}`]);
  pushRow(["WEBHOOKS", "Outbound + Payment", snapshot.webhooks.status, `${snapshot.webhooks.successRatePct}% ok`, `Total=${snapshot.webhooks.totalDeliveries}, Failed=${snapshot.webhooks.failed}, AvgMs=${snapshot.webhooks.avgDurationMs}`]);
  pushRow(["FAILED_JOBS", "Content/Messaging", snapshot.failedJobs.messagesFailed + snapshot.failedJobs.socialPostsFailed > 0 ? "DEGRADED" : "HEALTHY", `${snapshot.failedJobs.socialPostsFailed + snapshot.failedJobs.googlePostsFailed + snapshot.failedJobs.messagesFailed}`, `Social=${snapshot.failedJobs.socialPostsFailed}, GBP=${snapshot.failedJobs.googlePostsFailed}, Msg=${snapshot.failedJobs.messagesFailed}`]);

  for (const s of snapshot.integrations.services) {
    pushRow(["INTEGRATION", s.name, s.configured ? "CONNECTED" : "FALLBACK", s.key, s.detail]);
  }
  for (const d of snapshot.queue.recentDeadLetters) {
    pushRow(["DEAD_LETTER", d.jobName, "FAILED", `${d.attempts} attempts`, d.error]);
  }
  return `${lines.join("\n")}\n`;
}
