import { randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { cacheStore } from "./cache.js";
import { decrypt, encrypt } from "./crypto.js";

/**
 * Stage 09 (Phase 81) — Hardened Meta Graph OAuth Lifecycle & AES-256-GCM Token Encryption (SEC-01).
 *
 * All Meta Page / User access tokens are encrypted with AES-256-GCM (`v1.<iv>.<tag>.<data>`)
 * before persisting in `Business.metaAccessToken`. Reads remain backward-compatible with any
 * legacy plaintext token rows and flag them for automatic re-encryption on health checks or saves.
 */

export type MetaConnectionState =
  | "MOCK_MODE"
  | "NOT_CONNECTED"
  | "NEEDS_ACCOUNT"
  | "TOKEN_EXPIRED"
  | "CONNECTED";

export type MetaTokenEncryptionState = "ENCRYPTED" | "LEGACY_PLAINTEXT" | "NONE";

export type MetaErrorCode =
  | "TOKEN_EXPIRED"
  | "PERMISSION_DENIED"
  | "RATE_LIMITED"
  | "INVALID_MEDIA"
  | "TRANSIENT_ERROR";

export interface MetaOAuthStatePayload {
  bid: string;
  uid: string;
  nonce: string;
  p: "meta_oauth";
}

export interface MetaDiscoveredPage {
  pageId: string;
  pageName: string;
  category: string;
  pageAccessToken?: string;
  igUserId: string | null;
  igUsername: string | null;
  igName: string | null;
  igFollowersCount: number | null;
}

export const META_REQUIRED_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_posts",
  "instagram_basic",
  "instagram_content_publish",
] as const;

const STATE_TTL_SEC = 15 * 60;
const ENCRYPTED_ENVELOPE_RE = /^v1\.[A-Za-z0-9+/=]{12,}\.[A-Za-z0-9+/=]{16,}\.[A-Za-z0-9+/=]{4,}$/;

export function isEncryptedMetaToken(value?: string | null): boolean {
  if (!value) return false;
  return ENCRYPTED_ENVELOPE_RE.test(value.trim());
}

export function getMetaTokenEncryptionState(value?: string | null): MetaTokenEncryptionState {
  if (!value || !value.trim()) return "NONE";
  return isEncryptedMetaToken(value) ? "ENCRYPTED" : "LEGACY_PLAINTEXT";
}

/** Encrypts a Meta access token using AES-256-GCM. Idempotent if already encrypted. */
export function encryptMetaToken(rawToken: string): string {
  const trimmed = rawToken.trim();
  if (!trimmed) throw new Error("Meta access token cannot be empty");
  if (isEncryptedMetaToken(trimmed)) return trimmed;
  return encrypt(trimmed);
}

/**
 * Decrypts a stored Meta access token.
 * Supports zero-downtime fallback for legacy plaintext rows while signaling `wasPlaintext: true`
 * so callers can lazily re-encrypt them at rest.
 */
export function decryptMetaToken(stored?: string | null): { token: string | null; wasPlaintext: boolean } {
  if (!stored || !stored.trim()) return { token: null, wasPlaintext: false };
  const trimmed = stored.trim();
  if (isEncryptedMetaToken(trimmed)) {
    return { token: decrypt(trimmed), wasPlaintext: false };
  }
  return { token: trimmed, wasPlaintext: true };
}

/** Returns a safe masked preview (never the full secret) for diagnostics. */
export function maskMetaToken(rawToken?: string | null): string | null {
  if (!rawToken || !rawToken.trim()) return null;
  const s = rawToken.trim();
  if (s.length <= 10) return "••••••";
  return `${s.slice(0, 6)}…${s.slice(-4)}`;
}

export function createMetaOAuthState(businessId: string, userId: string): { state: string; nonce: string } {
  const nonce = randomBytes(16).toString("hex");
  const payload: MetaOAuthStatePayload = {
    bid: businessId,
    uid: userId,
    nonce,
    p: "meta_oauth",
  };
  const state = jwt.sign(payload, config.jwtSecret, { expiresIn: STATE_TTL_SEC });
  return { state, nonce };
}

export function verifyMetaOAuthState(rawState: string): MetaOAuthStatePayload | null {
  try {
    const decoded = jwt.verify(rawState, config.jwtSecret) as Partial<MetaOAuthStatePayload>;
    if (
      decoded?.p !== "meta_oauth" ||
      typeof decoded.bid !== "string" ||
      !decoded.bid ||
      typeof decoded.uid !== "string" ||
      !decoded.uid ||
      typeof decoded.nonce !== "string" ||
      decoded.nonce.length < 16
    ) {
      return null;
    }
    return decoded as MetaOAuthStatePayload;
  } catch {
    return null;
  }
}

/** Single-use nonce consumption via distributed cacheStore (prevents OAuth replay). */
export async function consumeMetaStateNonce(nonce: string): Promise<boolean> {
  const key = `meta:oauth:nonce:${nonce}`;
  const existing = await cacheStore.get(key);
  if (existing) return false;
  await cacheStore.set(key, "1", STATE_TTL_SEC * 1000);
  return true;
}

export function classifyMetaError(
  err: unknown,
  graphErrorCode?: number | null,
): {
  code: MetaErrorCode;
  reconnectRequired: boolean;
  message: string;
} {
  const msg = err instanceof Error ? err.message : String(err ?? "Meta Graph API request failed");
  const lower = msg.toLowerCase();

  if (
    graphErrorCode === 190 ||
    graphErrorCode === 102 ||
    lower.includes("error validating access token") ||
    lower.includes("session has expired") ||
    lower.includes("invalid oauth access token") ||
    lower.includes("token has been invalidated") ||
    lower.includes("401")
  ) {
    return {
      code: "TOKEN_EXPIRED",
      reconnectRequired: true,
      message: "Meta access token expired or was revoked. Reconnect Facebook & Instagram to resume publishing.",
    };
  }

  if (
    graphErrorCode === 200 ||
    graphErrorCode === 10 ||
    lower.includes("permission") ||
    lower.includes("pages_manage_posts") ||
    lower.includes("instagram_content_publish") ||
    lower.includes("403")
  ) {
    return {
      code: "PERMISSION_DENIED",
      reconnectRequired: true,
      message: "Missing required Meta permissions (pages_manage_posts / instagram_content_publish). Re-authorize your Page.",
    };
  }

  if (
    graphErrorCode === 4 ||
    graphErrorCode === 17 ||
    graphErrorCode === 32 ||
    graphErrorCode === 613 ||
    lower.includes("rate limit") ||
    lower.includes("too many calls") ||
    lower.includes("429")
  ) {
    return {
      code: "RATE_LIMITED",
      reconnectRequired: false,
      message: "Meta Graph API rate limit reached. Scheduled publishing will retry automatically.",
    };
  }

  if (
    lower.includes("image") ||
    lower.includes("media") ||
    lower.includes("aspect ratio") ||
    lower.includes("only photo or video")
  ) {
    return {
      code: "INVALID_MEDIA",
      reconnectRequired: false,
      message: msg,
    };
  }

  return {
    code: "TRANSIENT_ERROR",
    reconnectRequired: false,
    message: msg,
  };
}

export function computeMetaConnectionState(input: {
  provider: string;
  hasToken: boolean;
  hasPageId: boolean;
  hasIgUserId: boolean;
  tokenExpired?: boolean;
}): MetaConnectionState {
  if (input.provider !== "meta") return "MOCK_MODE";
  if (!input.hasToken) return "NOT_CONNECTED";
  if (input.tokenExpired) return "TOKEN_EXPIRED";
  if (!input.hasPageId && !input.hasIgUserId) return "NEEDS_ACCOUNT";
  return "CONNECTED";
}

export function filterMetaPages<T extends MetaDiscoveredPage>(pages: T[], query?: string): T[] {
  const q = (query ?? "").trim().toLowerCase();
  if (!q) return pages;
  return pages.filter((p) => {
    const haystack = `${p.pageName} ${p.category} ${p.pageId} ${p.igUsername ?? ""} ${p.igName ?? ""} ${p.igUserId ?? ""}`.toLowerCase();
    return haystack.includes(q);
  });
}
