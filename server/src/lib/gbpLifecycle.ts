import { randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { cacheStore } from "./cache.js";

export type GbpConnectionState =
  | "NOT_CONFIGURED"
  | "NOT_CONNECTED"
  | "NEEDS_LOCATION"
  | "TOKEN_EXPIRED"
  | "CONNECTED";

export type GbpErrorCode =
  | "TOKEN_REVOKED"
  | "API_ACCESS_DENIED"
  | "QUOTA_EXCEEDED"
  | "TRANSIENT_ERROR";

export interface GbpOAuthStatePayload {
  bid: string;
  uid: string;
  nonce: string;
  p: "gbp_oauth";
}

export interface GbpLocationLike {
  account: string;
  accountName: string;
  location: string;
  title: string;
  address: string;
  placeId: string | null;
  mapsUri: string | null;
}

const STATE_TTL_SEC = 15 * 60;

export function createGbpOAuthState(businessId: string, userId: string): { state: string; nonce: string } {
  const nonce = randomBytes(16).toString("hex");
  const payload: GbpOAuthStatePayload = {
    bid: businessId,
    uid: userId,
    nonce,
    p: "gbp_oauth",
  };
  const state = jwt.sign(payload, config.jwtSecret, { expiresIn: STATE_TTL_SEC });
  return { state, nonce };
}

export function verifyGbpOAuthState(rawState: string): GbpOAuthStatePayload | null {
  try {
    const decoded = jwt.verify(rawState, config.jwtSecret) as Partial<GbpOAuthStatePayload>;
    if (
      decoded?.p !== "gbp_oauth" ||
      typeof decoded.bid !== "string" ||
      !decoded.bid ||
      typeof decoded.uid !== "string" ||
      !decoded.uid ||
      typeof decoded.nonce !== "string" ||
      decoded.nonce.length < 16
    ) {
      return null;
    }
    return decoded as GbpOAuthStatePayload;
  } catch {
    return null;
  }
}

/** Returns true if this nonce has not been used yet, marking it consumed for the state TTL window. */
export async function consumeGbpStateNonce(nonce: string): Promise<boolean> {
  const key = `gbp:oauth:nonce:${nonce}`;
  const existing = await cacheStore.get(key);
  if (existing) return false;
  await cacheStore.set(key, "1", STATE_TTL_SEC * 1000);
  return true;
}

export function classifyGbpError(err: unknown): {
  code: GbpErrorCode;
  reconnectRequired: boolean;
  message: string;
} {
  const msg = err instanceof Error ? err.message : String(err ?? "Google Business Profile request failed");
  const lower = msg.toLowerCase();

  if (
    lower.includes("invalid_grant") ||
    lower.includes("token has been expired or revoked") ||
    lower.includes("invalid_rapt") ||
    lower.includes("unauthorized") ||
    lower.includes("401")
  ) {
    return {
      code: "TOKEN_REVOKED",
      reconnectRequired: true,
      message: "Google access expired or was revoked. Reconnect your Google account to resume syncing.",
    };
  }
  if (lower.includes("403") || lower.includes("denied access") || lower.includes("permission")) {
    return {
      code: "API_ACCESS_DENIED",
      reconnectRequired: false,
      message: msg,
    };
  }
  if (lower.includes("429") || lower.includes("quota") || lower.includes("rate limit")) {
    return {
      code: "QUOTA_EXCEEDED",
      reconnectRequired: false,
      message: "Google Business Profile API rate limit reached. Please retry in a few minutes.",
    };
  }
  return {
    code: "TRANSIENT_ERROR",
    reconnectRequired: false,
    message: msg,
  };
}

export function computeGbpConnectionState(input: {
  configured: boolean;
  hasRefreshToken: boolean;
  hasLocation: boolean;
  tokenRevoked?: boolean;
}): GbpConnectionState {
  if (!input.configured) return "NOT_CONFIGURED";
  if (!input.hasRefreshToken) return "NOT_CONNECTED";
  if (input.tokenRevoked) return "TOKEN_EXPIRED";
  if (!input.hasLocation) return "NEEDS_LOCATION";
  return "CONNECTED";
}

export function filterGbpLocations<T extends GbpLocationLike>(locations: T[], query?: string): T[] {
  const q = (query ?? "").trim().toLowerCase();
  if (!q) return locations;
  return locations.filter((loc) => {
    const haystack = `${loc.title} ${loc.address} ${loc.accountName} ${loc.placeId ?? ""}`.toLowerCase();
    return haystack.includes(q);
  });
}
