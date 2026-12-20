import { createHash } from "node:crypto";

export const CONSENT_PURPOSES = [
  "TERMS_OF_SERVICE",
  "PRIVACY_POLICY",
  "MARKETING_EMAIL",
  "WHATSAPP_ALERTS",
  "ANALYTICS_TELEMETRY",
] as const;

export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number];

export const PRIVACY_EXPORT_REDACTED_FIELDS = new Set([
  "passwordHash",
  "password",
  "twoFactorSecret",
  "twoFactorRecoveryHashes",
  "googleRefreshToken",
  "metaAccessToken",
  "whatsappToken",
  "secretEncrypted",
  "secretHash",
  "tokenHash",
  "refreshTokenHash",
]);

export interface ConsentLogEntry {
  userId: string;
  businessId?: string;
  purpose: ConsentPurpose;
  granted: boolean;
  policyVersion: string;
  source: "WEB" | "MOBILE" | "API" | "ONBOARDING";
  ipHash: string;
  recordedAt: string;
}

export interface DeletionCascadePlan {
  mode: "BLOCKED_TRANSFER_OWNERSHIP" | "ANONYMIZE_USER" | "SOFT_DELETE_ARCHIVE";
  canProceed: boolean;
  blockers: string[];
  cascadeSteps: string[];
  retainedForCompliance: string[];
}

export interface PrivacyExportEnvelope<T extends Record<string, unknown> = Record<string, unknown>> {
  format: "depioro-privacy-export-v1";
  exportedAt: string;
  userId: string;
  businessId?: string;
  checksumSha256: string;
  data: T;
}

/** Recursively strips sensitive credentials and token hashes from exported user/workspace payloads. */
export function redactSensitiveExportFields<T>(value: T): T {
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Date) return value;
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveExportFields(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (PRIVACY_EXPORT_REDACTED_FIELDS.has(key)) continue;
    out[key] = redactSensitiveExportFields(entry);
  }
  return out as T;
}

/** Produces a non-reversible 16-char hash of a client IP for consent logs without storing raw IPs. */
export function hashClientIp(ip: string | undefined | null, salt = "depioro-privacy"): string {
  const normalized = (ip ?? "").trim();
  if (!normalized) return "unknown";
  return createHash("sha256").update(`${salt}:${normalized}`, "utf8").digest("hex").slice(0, 16);
}

export function buildConsentLogEntry(input: {
  userId: string;
  businessId?: string;
  purpose: ConsentPurpose;
  granted: boolean;
  policyVersion: string;
  source: ConsentLogEntry["source"];
  ip?: string | null;
  now?: Date;
}): ConsentLogEntry {
  return {
    userId: input.userId,
    ...(input.businessId ? { businessId: input.businessId } : {}),
    purpose: input.purpose,
    granted: input.granted,
    policyVersion: input.policyVersion.trim().slice(0, 32) || "1.0",
    source: input.source,
    ipHash: hashClientIp(input.ip),
    recordedAt: (input.now ?? new Date()).toISOString(),
  };
}

/**
 * Evaluates a safe account deletion cascade honoring multi-tenant ownership rules
 * and Indian GST statutory tax-invoice retention requirements.
 */
export function evaluateDeletionCascadePlan(input: {
  ownedActiveWorkspaces: number;
  ownedWorkspacesWithOtherMembers: number;
  hasTaxInvoices: boolean;
}): DeletionCascadePlan {
  const blockers: string[] = [];
  if (input.ownedWorkspacesWithOtherMembers > 0) {
    blockers.push(
      `Transfer ownership of ${input.ownedWorkspacesWithOtherMembers} active shared workspace(s) before deleting your account.`,
    );
  }

  const cascadeSteps = [
    "Revoke all active RefreshSession tokens and API keys",
    "Remove push notification device tokens",
    "Erase TOTP 2FA secrets and pending workspace invites",
    "Anonymize User profile (name, email, phone, avatarUrl)",
  ];
  if (input.ownedActiveWorkspaces > 0 && blockers.length === 0) {
    cascadeSteps.push("Archive solo owned workspace(s) with 30-day recovery window before hard purge");
  }

  const retainedForCompliance = [
    "Immutable security AuditLog entries (anonymized actor reference)",
  ];
  if (input.hasTaxInvoices) {
    retainedForCompliance.push("GST tax invoices & payment ledger retained for 8 financial years per statutory requirement");
  }

  if (blockers.length > 0) {
    return {
      mode: "BLOCKED_TRANSFER_OWNERSHIP",
      canProceed: false,
      blockers,
      cascadeSteps,
      retainedForCompliance,
    };
  }

  return {
    mode: input.ownedActiveWorkspaces > 0 ? "SOFT_DELETE_ARCHIVE" : "ANONYMIZE_USER",
    canProceed: true,
    blockers: [],
    cascadeSteps,
    retainedForCompliance,
  };
}

export function buildPrivacyExportEnvelope<T extends Record<string, unknown>>(input: {
  userId: string;
  businessId?: string;
  sections: T;
  now?: Date;
}): PrivacyExportEnvelope<T> {
  const sanitized = redactSensitiveExportFields(input.sections);
  const checksumSha256 = createHash("sha256").update(JSON.stringify(sanitized), "utf8").digest("hex");
  return {
    format: "depioro-privacy-export-v1",
    exportedAt: (input.now ?? new Date()).toISOString(),
    userId: input.userId,
    ...(input.businessId ? { businessId: input.businessId } : {}),
    checksumSha256,
    data: sanitized,
  };
}
