export interface InfraBlueprintAudit {
  passed: boolean;
  checks: Array<{ id: string; passed: boolean; detail: string }>;
}

const REQUIRED_PROD_MARKERS: Array<{ id: string; pattern: RegExp; detail: string }> = [
  { id: "web_service", pattern: /name:\s*depioro-prod-web/, detail: "Defines stateless production web service" },
  { id: "worker_service", pattern: /name:\s*depioro-prod-worker/, detail: "Defines dedicated background worker service" },
  { id: "worker_cmd", pattern: /dockerCommand:\s*node dist\/worker\.js/, detail: "Worker executes standalone dist/worker.js" },
  { id: "readiness_probe", pattern: /healthCheckPath:\s*\/api\/ready/, detail: "Web service checks /api/ready" },
  { id: "dedicated_token_key", pattern: /key:\s*TOKEN_ENCRYPTION_KEY/, detail: "Separates TOKEN_ENCRYPTION_KEY from JWT_SECRET" },
  { id: "metrics_token", pattern: /key:\s*METRICS_TOKEN/, detail: "Protects /api/metrics with METRICS_TOKEN" },
  { id: "managed_redis", pattern: /key:\s*UPSTASH_REDIS_REST_URL/, detail: "Configures managed Redis REST layer" },
  { id: "managed_r2", pattern: /key:\s*S3_BUCKET/, detail: "Configures S3/Cloudflare R2 object storage" },
  { id: "managed_postgres", pattern: /postgresMajorVersion:\s*["']?17["']?/, detail: "Provisions managed PostgreSQL 17" },
  { id: "observability", pattern: /key:\s*SENTRY_DSN/, detail: "Configures Sentry error tracking DSN" },
];

export function auditProductionBlueprint(yamlContent: string): InfraBlueprintAudit {
  const checks = REQUIRED_PROD_MARKERS.map((marker) => ({
    id: marker.id,
    passed: marker.pattern.test(yamlContent),
    detail: marker.detail,
  }));
  return {
    passed: checks.every((c) => c.passed),
    checks,
  };
}
