import { createHmac, randomBytes } from "node:crypto";
import { config } from "../config.js";

export const API_KEY_PREFIX = "dp_live_";
export const MAX_ACTIVE_API_KEYS_PER_WORKSPACE = 20;

export const API_KEY_SCOPES = [
  "customers:read",
  "customers:write",
  "orders:read",
  "orders:write",
  "invoices:read",
  "products:read",
  "marketing:write",
  "analytics:read",
] as const;

export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

export const API_KEY_SCOPE_META: Record<ApiKeyScope, { label: string; description: string }> = {
  "customers:read": { label: "Read Customers", description: "List and view customer profiles & balances." },
  "customers:write": { label: "Write Customers", description: "Create or update customer records & khata." },
  "orders:read": { label: "Read Orders", description: "Fetch online store orders and statuses." },
  "orders:write": { label: "Manage Orders", description: "Update store order fulfillment statuses." },
  "invoices:read": { label: "Read Invoices", description: "Read GST bills and payment statuses." },
  "products:read": { label: "Read Catalog", description: "Fetch products, pricing, and stock levels." },
  "marketing:write": { label: "Marketing Automation", description: "Trigger AI posts and review replies." },
  "analytics:read": { label: "Read Analytics", description: "Read storefront performance and reports." },
};

const VALID_SCOPE_SET = new Set<string>(API_KEY_SCOPES);

export function isDepioroApiKey(token: string): boolean {
  return typeof token === "string" && token.startsWith(API_KEY_PREFIX) && token.length >= 24;
}

export function hashApiKey(rawKey: string): string {
  return createHmac("sha256", config.jwtSecret).update(`apikey:${rawKey}`).digest("hex");
}

export function generateApiKey(): { rawKey: string; keyPrefix: string; keyHash: string } {
  const secretPart = randomBytes(24).toString("base64url");
  const rawKey = `${API_KEY_PREFIX}${secretPart}`;
  const keyPrefix = rawKey.slice(0, API_KEY_PREFIX.length + 6);
  const keyHash = hashApiKey(rawKey);
  return { rawKey, keyPrefix, keyHash };
}

export function normalizeApiKeyScopes(input: string[]): { scopes: ApiKeyScope[]; invalid: string[] } {
  const unique = new Set<ApiKeyScope>();
  const invalid: string[] = [];
  for (const raw of input) {
    const clean = raw.trim().toLowerCase();
    if (!clean) continue;
    if (VALID_SCOPE_SET.has(clean)) {
      unique.add(clean as ApiKeyScope);
    } else {
      invalid.push(raw);
    }
  }
  return { scopes: Array.from(unique), invalid };
}

export function computeApiKeyExpiry(expiresInDays?: number | null, nowMs = Date.now()): Date | null {
  if (expiresInDays == null) return null;
  const days = Math.floor(expiresInDays);
  if (!Number.isFinite(days) || days < 1 || days > 365) {
    throw new Error("expiresInDays must be between 1 and 365");
  }
  return new Date(nowMs + days * 24 * 60 * 60 * 1000);
}

export type ApiKeyStateResult =
  | { ok: true }
  | { ok: false; code: "REVOKED" | "EXPIRED" | "INSUFFICIENT_SCOPE"; message: string };

export function evaluateApiKeyState(input: {
  revokedAt: Date | null;
  expiresAt: Date | null;
  scopes: string[];
  requiredScope?: ApiKeyScope;
  nowMs?: number;
}): ApiKeyStateResult {
  if (input.revokedAt) {
    return { ok: false, code: "REVOKED", message: "This API key has been revoked." };
  }
  const now = input.nowMs ?? Date.now();
  if (input.expiresAt && input.expiresAt.getTime() <= now) {
    return { ok: false, code: "EXPIRED", message: "This API key has expired." };
  }
  if (input.requiredScope && !input.scopes.includes(input.requiredScope)) {
    return {
      ok: false,
      code: "INSUFFICIENT_SCOPE",
      message: `API key is missing required scope: ${input.requiredScope}.`,
    };
  }
  return { ok: true };
}
