import { createHash, timingSafeEqual } from "node:crypto";

export interface BackupPolicy {
  rpoMinutes: number;
  rtoMinutes: number;
  retentionDays: number;
  pitrWindowDays: number;
  minVerifiedBackups: number;
  requireChecksum: boolean;
}

export interface BackupManifest {
  backupId: string;
  createdAt: string;
  format: "pg_dump_custom" | "sql_gzip";
  sizeBytes: number;
  sha256: string;
  schemaVersion: string;
  verified: boolean;
}

export interface RestoreDrillTableCheck {
  table: string;
  expectedRows: number;
  restoredRows: number;
}

export interface RestoreDrillInput {
  drillId: string;
  backup: BackupManifest;
  checksumMatched: boolean;
  restoreDurationSec: number;
  pitrTargetLagMinutes: number;
  tableChecks: RestoreDrillTableCheck[];
}

export interface RestoreDrillEvaluation {
  drillId: string;
  passed: boolean;
  rtoPassed: boolean;
  rpoPassed: boolean;
  checksumPassed: boolean;
  rowParityPassed: boolean;
  mismatchedTables: string[];
  grade: "A" | "B" | "C" | "D";
  findings: string[];
}

export const CRITICAL_RESTORE_TABLES = [
  "User",
  "Business",
  "Customer",
  "Invoice",
  "Order",
  "Payment",
  "AiCreditLedger",
  "Subscription",
  "AuditLog",
] as const;

export const DEFAULT_BACKUP_POLICY: BackupPolicy = {
  rpoMinutes: 15,
  rtoMinutes: 60,
  retentionDays: 30,
  pitrWindowDays: 7,
  minVerifiedBackups: 3,
  requireChecksum: true,
};

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function normalizeBackupPolicy(input: Partial<BackupPolicy> = {}): BackupPolicy {
  return {
    rpoMinutes: clampInt(input.rpoMinutes, DEFAULT_BACKUP_POLICY.rpoMinutes, 1, 1440),
    rtoMinutes: clampInt(input.rtoMinutes, DEFAULT_BACKUP_POLICY.rtoMinutes, 5, 1440),
    retentionDays: clampInt(input.retentionDays, DEFAULT_BACKUP_POLICY.retentionDays, 7, 365),
    pitrWindowDays: clampInt(input.pitrWindowDays, DEFAULT_BACKUP_POLICY.pitrWindowDays, 1, 35),
    minVerifiedBackups: clampInt(input.minVerifiedBackups, DEFAULT_BACKUP_POLICY.minVerifiedBackups, 1, 30),
    requireChecksum: input.requireChecksum ?? DEFAULT_BACKUP_POLICY.requireChecksum,
  };
}

export function computeSha256Hex(payload: Buffer | string): string {
  return createHash("sha256").update(payload).digest("hex");
}

export function createBackupManifest(input: {
  backupId: string;
  payload: Buffer | string;
  format?: BackupManifest["format"];
  schemaVersion: string;
  createdAt?: string;
}): BackupManifest {
  const buf = typeof input.payload === "string" ? Buffer.from(input.payload, "utf8") : input.payload;
  return {
    backupId: input.backupId,
    createdAt: input.createdAt ?? new Date().toISOString(),
    format: input.format ?? "pg_dump_custom",
    sizeBytes: buf.byteLength,
    sha256: computeSha256Hex(buf),
    schemaVersion: input.schemaVersion,
    verified: buf.byteLength > 0,
  };
}

export function verifyBackupPayloadChecksum(payload: Buffer | string, expectedSha256: string): boolean {
  const actual = computeSha256Hex(payload);
  const a = Buffer.from(actual, "utf8");
  const b = Buffer.from(String(expectedSha256 ?? "").trim().toLowerCase(), "utf8");
  if (a.byteLength !== b.byteLength) return false;
  return timingSafeEqual(a, b);
}

export function evaluateRestoreDrill(
  input: RestoreDrillInput,
  policy: BackupPolicy = DEFAULT_BACKUP_POLICY,
): RestoreDrillEvaluation {
  const findings: string[] = [];
  const rtoBudgetSec = policy.rtoMinutes * 60;
  const rtoPassed = input.restoreDurationSec > 0 && input.restoreDurationSec <= rtoBudgetSec;
  const rpoPassed = input.pitrTargetLagMinutes >= 0 && input.pitrTargetLagMinutes <= policy.rpoMinutes;
  const checksumPassed = !policy.requireChecksum || (input.checksumMatched && input.backup.sizeBytes > 0);

  const mismatchedTables: string[] = [];
  for (const t of input.tableChecks) {
    if (t.expectedRows !== t.restoredRows) {
      mismatchedTables.push(`${t.table} (expected ${t.expectedRows}, got ${t.restoredRows})`);
    }
  }
  const rowParityPassed = input.tableChecks.length > 0 && mismatchedTables.length === 0;

  if (!checksumPassed) findings.push("Backup SHA-256 checksum verification failed or artifact is empty.");
  if (!rtoPassed) {
    findings.push(
      `Restore duration (${input.restoreDurationSec}s) exceeded RTO target (${rtoBudgetSec}s).`,
    );
  }
  if (!rpoPassed) {
    findings.push(
      `PITR recovery lag (${input.pitrTargetLagMinutes}m) exceeded RPO target (${policy.rpoMinutes}m).`,
    );
  }
  if (!rowParityPassed) {
    findings.push(
      input.tableChecks.length === 0
        ? "No table row-count parity checks were recorded."
        : `Row count mismatch on: ${mismatchedTables.join(", ")}.`,
    );
  }

  const passed = checksumPassed && rtoPassed && rpoPassed && rowParityPassed;
  let grade: "A" | "B" | "C" | "D" = "A";
  if (!checksumPassed || !rowParityPassed) {
    grade = "D";
  } else if (!rtoPassed && !rpoPassed) {
    grade = "C";
  } else if (!rtoPassed || !rpoPassed) {
    grade = "B";
  }

  return {
    drillId: input.drillId,
    passed,
    rtoPassed,
    rpoPassed,
    checksumPassed,
    rowParityPassed,
    mismatchedTables,
    grade,
    findings,
  };
}

export function selectExpiredBackups(
  manifests: BackupManifest[],
  policy: BackupPolicy = DEFAULT_BACKUP_POLICY,
  nowMs = Date.now(),
): { keep: BackupManifest[]; expire: BackupManifest[] } {
  const sortedNewestFirst = [...manifests].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
  const cutoffMs = nowMs - policy.retentionDays * 86_400_000;
  const keep: BackupManifest[] = [];
  const expire: BackupManifest[] = [];
  let verifiedKept = 0;

  for (const m of sortedNewestFirst) {
    const ts = Date.parse(m.createdAt);
    const isExpired = Number.isFinite(ts) && ts < cutoffMs;
    if (!isExpired || (m.verified && verifiedKept < policy.minVerifiedBackups)) {
      keep.push(m);
      if (m.verified) verifiedKept += 1;
    } else {
      expire.push(m);
    }
  }

  return { keep, expire };
}
