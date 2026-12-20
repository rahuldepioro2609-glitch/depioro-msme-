export type AlertSeverity = "SEV1" | "SEV2" | "SEV3";

export interface TriggeredAlert {
  id: string;
  severity: AlertSeverity;
  message: string;
  runbookAnchor: string;
}

export interface MonitoringSnapshot {
  healthOk: boolean;
  errorRate5xx: number;
  p95LatencyMs: number;
  deadLetterCount: number;
  webhookFailureRate: number;
}

export function evaluateSloAlerts(snapshot: MonitoringSnapshot): TriggeredAlert[] {
  const alerts: TriggeredAlert[] = [];
  if (!snapshot.healthOk) {
    alerts.push({
      id: "api_down",
      severity: "SEV1",
      message: "/api/health probe is failing.",
      runbookAnchor: "docs/INCIDENT_RUNBOOK.md#api_down",
    });
  }
  if (snapshot.errorRate5xx > 0.01) {
    alerts.push({
      id: "error_rate_high",
      severity: "SEV1",
      message: `5xx error rate ${(snapshot.errorRate5xx * 100).toFixed(2)}% exceeds 1.00% SLO.`,
      runbookAnchor: "docs/INCIDENT_RUNBOOK.md#error_rate_high",
    });
  }
  if (snapshot.p95LatencyMs > 400) {
    alerts.push({
      id: "p95_latency_high",
      severity: "SEV2",
      message: `p95 latency ${snapshot.p95LatencyMs}ms exceeds 400ms SLO.`,
      runbookAnchor: "docs/INCIDENT_RUNBOOK.md#p95_latency_high",
    });
  }
  if (snapshot.deadLetterCount >= 5) {
    alerts.push({
      id: "worker_stalled",
      severity: "SEV2",
      message: `Job queue dead-letter count (${snapshot.deadLetterCount}) requires triage.`,
      runbookAnchor: "docs/INCIDENT_RUNBOOK.md#worker_stalled",
    });
  }
  if (snapshot.webhookFailureRate > 0.05) {
    alerts.push({
      id: "webhook_failures",
      severity: "SEV2",
      message: `Webhook failure rate ${(snapshot.webhookFailureRate * 100).toFixed(1)}% exceeds 5%.`,
      runbookAnchor: "docs/INCIDENT_RUNBOOK.md#webhook_failures",
    });
  }
  return alerts;
}
