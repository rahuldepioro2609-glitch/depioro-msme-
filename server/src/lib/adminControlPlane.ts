/**
 * Phase 151 — Super Admin Control Plane (Tenant Directory, Plan Overrides & Audited Impersonation)
 *
 * Zero-dependency domain engine providing:
 * - Deterministic tenant health scoring (0–100, Grade A–D) & risk flags
 * - Validated plan/status/credit/feature override rules with mandatory audit reason
 * - HMAC-SHA256 signed, time-boxed, reason-gated impersonation tokens (dp_imp_*)
 * - Constant-time token verification blocking self-impersonation & SUPER_ADMIN targets
 * - OWASP formula-safe RFC-4180 CSV export for the tenant directory
 */

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export type TenantHealthGrade = "A" | "B" | "C" | "D";
export type TenantHealthFilter = "ALL" | "ACTIVE" | "ARCHIVED" | "LOW_CREDITS" | "PAID" | "FREE" | "AT_RISK";
export type TenantPlanCode = "FREE" | "STARTER" | "PROFESSIONAL" | "BUSINESS";
export type TenantSubStatus = "ACTIVE" | "TRIALING" | "PAST_DUE" | "CANCELLED";

export const IMPERSONATION_SETTING_KEY = "admin_impersonation_sessions";
export const IMPERSONATION_MAX_TTL_MINUTES = 60;
export const IMPERSONATION_DEFAULT_TTL_MINUTES = 30;
export const IMPERSONATION_MAX_HISTORY = 50;
export const MAX_OVERRIDE_CREDIT_DELTA = 50_000;

export interface TenantHealthInput {
  aiCredits: number;
  planCode: string;
  subscriptionStatus: string;
  archivedAt: Date | string | null;
  ownerSuspended: boolean;
  googleConnected: boolean;
  facebookConnected: boolean;
  instagramConnected: boolean;
  counts: {
    customers: number;
    products: number;
    orders: number;
    reviews: number;
    messages: number;
    posts: number;
  };
}

export interface TenantHealthResult {
  score: number;
  grade: TenantHealthGrade;
  flags: string[];
  isAtRisk: boolean;
}

export function evaluateTenantHealth(input: TenantHealthInput): TenantHealthResult {
  const flags: string[] = [];
  let score = 0;

  if (input.archivedAt) flags.push("ARCHIVED");
  if (input.ownerSuspended) flags.push("OWNER_SUSPENDED");
  if (input.subscriptionStatus === "PAST_DUE") flags.push("PAST_DUE");
  if (input.subscriptionStatus === "CANCELLED") flags.push("CANCELLED");
  if (input.aiCredits <= 10) flags.push("LOW_CREDITS");

  const channelsConnected = [input.googleConnected, input.facebookConnected, input.instagramConnected].filter(Boolean).length;
  if (channelsConnected === 0) flags.push("NO_CHANNELS");

  // 1. Account & billing standing (35 pts)
  if (!input.archivedAt && !input.ownerSuspended) {
    score += 20;
    if (input.subscriptionStatus === "ACTIVE" || input.subscriptionStatus === "TRIALING") {
      score += input.planCode !== "FREE" ? 15 : 10;
    }
  }

  // 2. Credit runway (15 pts)
  if (input.aiCredits >= 100) score += 15;
  else if (input.aiCredits >= 25) score += 10;
  else if (input.aiCredits > 10) score += 5;

  // 3. Connected channels (25 pts)
  if (input.googleConnected) score += 13;
  if (input.facebookConnected) score += 6;
  if (input.instagramConnected) score += 6;

  // 4. Activity depth (25 pts)
  const totalActivity =
    input.counts.customers +
    input.counts.products +
    input.counts.orders +
    input.counts.reviews +
    input.counts.messages +
    input.counts.posts;
  if (totalActivity >= 50) score += 25;
  else if (totalActivity >= 15) score += 18;
  else if (totalActivity >= 5) score += 10;
  else if (totalActivity > 0) score += 5;

  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const grade: TenantHealthGrade = clamped >= 80 ? "A" : clamped >= 60 ? "B" : clamped >= 40 ? "C" : "D";
  const isAtRisk =
    Boolean(input.archivedAt) ||
    input.ownerSuspended ||
    input.subscriptionStatus === "PAST_DUE" ||
    clamped < 40;

  return { score: clamped, grade, flags, isAtRisk };
}

export interface PlanOverrideInput {
  planCode?: TenantPlanCode;
  status?: TenantSubStatus;
  billingCycle?: "MONTHLY" | "ANNUAL";
  creditDelta?: number;
  featureOverrides?: Record<string, boolean>;
  reason: string;
}

export function validatePlanOverride(input: PlanOverrideInput): {
  valid: boolean;
  error?: string;
  normalizedReason: string;
} {
  const normalizedReason = (input.reason ?? "").trim();
  if (normalizedReason.length < 6) {
    return {
      valid: false,
      error: "Audit reason must be at least 6 characters.",
      normalizedReason,
    };
  }
  if (normalizedReason.length > 300) {
    return {
      valid: false,
      error: "Audit reason cannot exceed 300 characters.",
      normalizedReason,
    };
  }

  const hasChange =
    input.planCode !== undefined ||
    input.status !== undefined ||
    input.billingCycle !== undefined ||
    (input.creditDelta !== undefined && input.creditDelta !== 0) ||
    (input.featureOverrides !== undefined && Object.keys(input.featureOverrides).length > 0);

  if (!hasChange) {
    return {
      valid: false,
      error: "Specify at least one override (plan, status, billing cycle, credits, or feature flag).",
      normalizedReason,
    };
  }

  if (input.creditDelta !== undefined) {
    if (!Number.isInteger(input.creditDelta) || Math.abs(input.creditDelta) > MAX_OVERRIDE_CREDIT_DELTA) {
      return {
        valid: false,
        error: `Credit adjustment must be an integer between -${MAX_OVERRIDE_CREDIT_DELTA} and +${MAX_OVERRIDE_CREDIT_DELTA}.`,
        normalizedReason,
      };
    }
  }

  if (input.featureOverrides) {
    const entries = Object.entries(input.featureOverrides);
    if (entries.length > 30) {
      return {
        valid: false,
        error: "Too many feature overrides in a single request (max 30).",
        normalizedReason,
      };
    }
    for (const [key, val] of entries) {
      if (!/^[a-zA-Z0-9._-]{2,64}$/.test(key) || typeof val !== "boolean") {
        return {
          valid: false,
          error: `Invalid feature override entry: ${key}`,
          normalizedReason,
        };
      }
    }
  }

  return { valid: true, normalizedReason };
}

export interface ImpersonationSessionRecord {
  sessionId: string;
  actorUserId: string;
  actorLabel: string;
  targetUserId: string;
  targetBusinessId: string;
  targetBusinessName: string;
  reason: string;
  ttlMinutes: number;
  issuedAt: string;
  expiresAt: string;
  revokedAt: string | null;
  revokedById: string | null;
}

export interface ImpersonationTokenPayload {
  sid: string;
  act: string;
  sub: string;
  bid: string;
  iat: number;
  exp: number;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, "base64url").toString("utf8");
}

function signPayload(data: string, secret: string): string {
  return createHmac("sha256", secret).update(data).digest("base64url");
}

export function evaluateImpersonationGuard(params: {
  actorUserId: string;
  targetUserId: string;
  targetUserRole: string;
  reason: string;
  ttlMinutes?: number;
}): {
  allowed: boolean;
  code?: "SELF_IMPERSONATION" | "PRIVILEGED_TARGET" | "INVALID_REASON" | "INVALID_TTL";
  error?: string;
  ttlMinutes: number;
  normalizedReason: string;
} {
  const normalizedReason = (params.reason ?? "").trim();
  const ttlMinutes = params.ttlMinutes ?? IMPERSONATION_DEFAULT_TTL_MINUTES;

  if (params.actorUserId === params.targetUserId) {
    return {
      allowed: false,
      code: "SELF_IMPERSONATION",
      error: "You cannot impersonate your own admin account.",
      ttlMinutes,
      normalizedReason,
    };
  }
  if (params.targetUserRole === "SUPER_ADMIN") {
    return {
      allowed: false,
      code: "PRIVILEGED_TARGET",
      error: "Impersonation of another SUPER_ADMIN account is forbidden.",
      ttlMinutes,
      normalizedReason,
    };
  }
  if (normalizedReason.length < 8) {
    return {
      allowed: false,
      code: "INVALID_REASON",
      error: "Impersonation reason must be at least 8 characters for audit compliance.",
      ttlMinutes,
      normalizedReason,
    };
  }
  if (!Number.isInteger(ttlMinutes) || ttlMinutes < 5 || ttlMinutes > IMPERSONATION_MAX_TTL_MINUTES) {
    return {
      allowed: false,
      code: "INVALID_TTL",
      error: `Impersonation TTL must be between 5 and ${IMPERSONATION_MAX_TTL_MINUTES} minutes.`,
      ttlMinutes,
      normalizedReason,
    };
  }

  return { allowed: true, ttlMinutes, normalizedReason };
}

export function issueImpersonationToken(params: {
  actorUserId: string;
  targetUserId: string;
  targetBusinessId: string;
  ttlMinutes: number;
  secret: string;
  nowMs?: number;
}): {
  sessionId: string;
  token: string;
  issuedAt: string;
  expiresAt: string;
} {
  const nowMs = params.nowMs ?? Date.now();
  const iat = Math.floor(nowMs / 1000);
  const exp = iat + params.ttlMinutes * 60;
  const sessionId = `imp_${randomBytes(8).toString("hex")}`;

  const payload: ImpersonationTokenPayload = {
    sid: sessionId,
    act: params.actorUserId,
    sub: params.targetUserId,
    bid: params.targetBusinessId,
    iat,
    exp,
  };

  const encoded = base64UrlEncode(JSON.stringify(payload));
  const sig = signPayload(encoded, params.secret);
  const token = `dp_imp_${encoded}.${sig}`;

  return {
    sessionId,
    token,
    issuedAt: new Date(iat * 1000).toISOString(),
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

export function verifyImpersonationToken(
  token: string,
  secret: string,
  nowMs: number = Date.now(),
): { valid: true; payload: ImpersonationTokenPayload } | { valid: false; reason: string } {
  if (!token || !token.startsWith("dp_imp_")) {
    return { valid: false, reason: "INVALID_PREFIX" };
  }
  const rest = token.slice("dp_imp_".length);
  const parts = rest.split(".");
  if (parts.length !== 2) {
    return { valid: false, reason: "MALFORMED_TOKEN" };
  }
  const [encoded, providedSig] = parts;
  const expectedSig = signPayload(encoded, secret);

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { valid: false, reason: "BAD_SIGNATURE" };
  }

  let payload: ImpersonationTokenPayload;
  try {
    payload = JSON.parse(base64UrlDecode(encoded)) as ImpersonationTokenPayload;
  } catch {
    return { valid: false, reason: "INVALID_PAYLOAD" };
  }

  if (!payload.sid || !payload.act || !payload.sub || !payload.bid || typeof payload.exp !== "number") {
    return { valid: false, reason: "MISSING_CLAIMS" };
  }

  const nowSec = Math.floor(nowMs / 1000);
  if (nowSec >= payload.exp) {
    return { valid: false, reason: "EXPIRED" };
  }

  return { valid: true, payload };
}

export function normalizeImpersonationHistory(raw: unknown): ImpersonationSessionRecord[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is ImpersonationSessionRecord => {
      return (
        typeof item === "object" &&
        item !== null &&
        typeof (item as ImpersonationSessionRecord).sessionId === "string" &&
        typeof (item as ImpersonationSessionRecord).targetBusinessId === "string"
      );
    })
    .slice(0, IMPERSONATION_MAX_HISTORY);
}

function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export interface TenantCsvRow {
  id: string;
  name: string;
  city: string | null;
  category: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  ownerPhone: string | null;
  planCode: string;
  subscriptionStatus: string;
  aiCredits: number;
  healthScore: number;
  healthGrade: TenantHealthGrade;
  flags: string[];
  archived: boolean;
  createdAt: string;
}

export function formatTenantDirectoryCsv(rows: TenantCsvRow[]): string {
  const header = [
    "business_id",
    "name",
    "city",
    "category",
    "owner_name",
    "owner_email",
    "owner_phone",
    "plan_code",
    "subscription_status",
    "ai_credits",
    "health_score",
    "health_grade",
    "flags",
    "archived",
    "created_at",
  ];
  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.id,
        r.name,
        r.city ?? "",
        r.category ?? "",
        r.ownerName ?? "",
        r.ownerEmail ?? "",
        r.ownerPhone ?? "",
        r.planCode,
        r.subscriptionStatus,
        r.aiCredits,
        r.healthScore,
        r.healthGrade,
        r.flags.join("|"),
        r.archived ? "YES" : "NO",
        r.createdAt,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  return lines.join("\n");
}
