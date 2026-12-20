import { config } from "../config.js";
import { dbPoolConfig } from "../db.js";
import { cacheStore } from "./cache.js";
import { objectStorage } from "./objectStorage.js";

export type ProcessRole = "web-only" | "worker-only" | "combined";

export interface ScalingCheckItem {
  key: string;
  label: string;
  passed: boolean;
  severity: "REQUIRED" | "RECOMMENDED";
  detail: string;
}

export interface HorizontalScalingPosture {
  processRole: ProcessRole;
  statelessReady: boolean;
  multiReplicaReady: boolean;
  score: number;
  checks: ScalingCheckItem[];
}

export function resolveProcessRole(
  options: { httpEnabled: boolean; workerEnabled: boolean },
): ProcessRole {
  if (options.httpEnabled && options.workerEnabled) return "combined";
  if (options.httpEnabled) return "web-only";
  return "worker-only";
}

export function evaluateHorizontalScalingReadiness(input: {
  httpEnabled: boolean;
  workerEnabled: boolean;
  cacheBackend: "memory" | "redis-rest";
  objectStorageEnabled: boolean;
  dbConnectionLimit: number;
  pgBouncer: boolean;
  trustProxy: boolean;
}): HorizontalScalingPosture {
  const processRole = resolveProcessRole({
    httpEnabled: input.httpEnabled,
    workerEnabled: input.workerEnabled,
  });

  const checks: ScalingCheckItem[] = [
    {
      key: "stateless_auth",
      label: "Stateless JWT + DB-backed rotating RefreshSession",
      passed: true,
      severity: "REQUIRED",
      detail: "No in-memory HTTP session store; any web replica validates JWTs & Postgres RefreshSessions.",
    },
    {
      key: "distributed_cache_and_locks",
      label: "Distributed Redis cache, rate-limits & job locks",
      passed: input.cacheBackend === "redis-rest",
      severity: "REQUIRED",
      detail:
        input.cacheBackend === "redis-rest"
          ? "Upstash Redis REST active for shared rate limits, L2 cache, and distributed cron locks."
          : "In-memory cache active; set UPSTASH_REDIS_REST_URL & UPSTASH_REDIS_REST_TOKEN before multi-pod scale-out.",
    },
    {
      key: "external_object_storage",
      label: "Shared S3/R2 object storage (no local disk dependency)",
      passed: input.objectStorageEnabled,
      severity: "REQUIRED",
      detail: input.objectStorageEnabled
        ? "S3/R2 object storage enabled for posters & media across replicas."
        : "Using Postgres StoredImage fallback; configure S3_* env vars to offload media from DB/disk.",
    },
    {
      key: "separated_worker_role",
      label: "Dedicated worker process separation",
      passed: processRole !== "combined",
      severity: "RECOMMENDED",
      detail:
        processRole === "combined"
          ? "Web + worker combined in one process; set WORKER_ENABLED=false on web pods and run `npm run start:worker` separately."
          : `Process running in dedicated "${processRole}" role.`,
    },
    {
      key: "db_connection_pooling",
      label: "Bounded Prisma connection pool",
      passed: input.dbConnectionLimit >= 1 && input.dbConnectionLimit <= 50,
      severity: "REQUIRED",
      detail: `connection_limit=${input.dbConnectionLimit}, pgBouncer=${input.pgBouncer ? "enabled" : "disabled"}.`,
    },
    {
      key: "reverse_proxy_headers",
      label: "Reverse-proxy IP & TLS header trust",
      passed: input.trustProxy,
      severity: "REQUIRED",
      detail: input.trustProxy
        ? "Express trust proxy enabled for accurate client IPs behind load balancers."
        : "trust proxy disabled.",
    },
  ];

  const requiredChecks = checks.filter((c) => c.severity === "REQUIRED");
  const passedCount = checks.filter((c) => c.passed).length;
  const score = Math.round((passedCount / checks.length) * 100);
  const multiReplicaReady = requiredChecks.every((c) => c.passed);
  const statelessReady = checks
    .filter((c) => c.key === "stateless_auth" || c.key === "db_connection_pooling" || c.key === "reverse_proxy_headers")
    .every((c) => c.passed);

  return {
    processRole,
    statelessReady,
    multiReplicaReady,
    score,
    checks,
  };
}

export function getHorizontalScalingPosture(): HorizontalScalingPosture {
  return evaluateHorizontalScalingReadiness({
    httpEnabled: true,
    workerEnabled: config.workerEnabled,
    cacheBackend: cacheStore.backend,
    objectStorageEnabled: objectStorage.isEnabled,
    dbConnectionLimit: dbPoolConfig.connectionLimit,
    pgBouncer: dbPoolConfig.pgBouncer,
    trustProxy: true,
  });
}
