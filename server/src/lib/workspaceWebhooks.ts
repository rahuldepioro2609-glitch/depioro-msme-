import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { HttpError } from "./http.js";

export const WEBHOOK_SECRET_PREFIX = "whsec_";
export const MAX_WEBHOOKS_PER_WORKSPACE = 10;
export const MAX_CONSECUTIVE_WEBHOOK_FAILURES = 10;

export const WEBHOOK_EVENTS = [
  "order.created",
  "order.updated",
  "customer.created",
  "invoice.created",
  "review.received",
  "workspace.member.joined",
] as const;

export type WebhookEventType = (typeof WEBHOOK_EVENTS)[number];

export const WEBHOOK_EVENT_META: Record<WebhookEventType, { label: string; description: string }> = {
  "order.created": { label: "Order Created", description: "Fired when a customer places a new online store order." },
  "order.updated": { label: "Order Updated", description: "Fired when an order status changes (accepted, ready, delivered)." },
  "customer.created": { label: "Customer Created", description: "Fired when a new customer profile is added to CRM/Khata." },
  "invoice.created": { label: "Invoice Created", description: "Fired when a GST or regular bill is generated." },
  "review.received": { label: "Review Received", description: "Fired when a new Google review is synced or logged." },
  "workspace.member.joined": { label: "Team Member Joined", description: "Fired when an invited member accepts a workspace invite." },
};

const VALID_EVENTS = new Set<string>(WEBHOOK_EVENTS);

function encryptionKey(): Buffer {
  return createHash("sha256").update(`depioro-webhook:${config.jwtSecret}`).digest();
}

export function generateWebhookSecret(): { rawSecret: string; secretPrefix: string; secretEncrypted: string } {
  const rawSecret = `${WEBHOOK_SECRET_PREFIX}${randomBytes(24).toString("base64url")}`;
  const secretPrefix = rawSecret.slice(0, WEBHOOK_SECRET_PREFIX.length + 6);
  const secretEncrypted = encryptWebhookSecret(rawSecret);
  return { rawSecret, secretPrefix, secretEncrypted };
}

export function encryptWebhookSecret(rawSecret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(rawSecret, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptWebhookSecret(stored: string): string {
  const [ivB64, tagB64, dataB64] = stored.split(".");
  if (!ivB64 || !tagB64 || !dataB64) {
    throw new Error("Corrupted encrypted webhook secret");
  }
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivB64, "base64url"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(dataB64, "base64url")), decipher.final()]);
  return decrypted.toString("utf8");
}

function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".localhost")
  ) {
    return true;
  }
  // IPv4 private, loopback, link-local (incl. cloud metadata 169.254.169.254), and CGNAT ranges
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  // IPv6 unique local (fc00::/7) or link-local (fe80::/10)
  if (host.includes(":") && /^(fc|fd|fe[89ab])/i.test(host)) {
    return true;
  }
  return false;
}

export function validateWebhookUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new HttpError(400, "Enter a valid HTTPS webhook URL.");
  }
  if (parsed.protocol !== "https:") {
    throw new HttpError(400, "Webhook URLs must use https:// for transport security.");
  }
  if (parsed.username || parsed.password) {
    throw new HttpError(400, "Webhook URLs must not contain embedded credentials.");
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new HttpError(400, "Webhook URLs cannot target localhost, private networks, or internal metadata hosts.");
  }
  return parsed.toString();
}

export function normalizeWebhookEvents(input: string[]): { events: WebhookEventType[]; invalid: string[] } {
  const unique = new Set<WebhookEventType>();
  const invalid: string[] = [];
  for (const raw of input) {
    const clean = raw.trim().toLowerCase();
    if (!clean) continue;
    if (VALID_EVENTS.has(clean)) {
      unique.add(clean as WebhookEventType);
    } else {
      invalid.push(raw);
    }
  }
  return { events: Array.from(unique), invalid };
}

export function signWebhookPayload(secret: string, timestampSec: number, rawBody: string): string {
  const sig = createHmac("sha256", secret).update(`${timestampSec}.${rawBody}`).digest("hex");
  return `t=${timestampSec},v1=${sig}`;
}

export function verifyWebhookSignature(
  secret: string,
  signatureHeader: string,
  rawBody: string,
  nowSec = Math.floor(Date.now() / 1000),
  toleranceSec = 300,
): boolean {
  const parts = Object.fromEntries(
    signatureHeader
      .split(",")
      .map((p) => p.trim().split("="))
      .filter((kv): kv is [string, string] => kv.length === 2),
  );
  const ts = Number(parts.t);
  const provided = parts.v1;
  if (!Number.isFinite(ts) || !provided) return false;
  if (Math.abs(nowSec - ts) > toleranceSec) return false;

  const expected = createHmac("sha256", secret).update(`${ts}.${rawBody}`).digest("hex");
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(provided, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function deliverSingleWebhook(
  webhook: {
    id: string;
    businessId: string;
    url: string;
    secretEncrypted: string;
    failureCount: number;
  },
  event: string,
  data: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch,
) {
  const timestampSec = Math.floor(Date.now() / 1000);
  const envelope = {
    id: `evt_${randomBytes(10).toString("hex")}`,
    event,
    businessId: webhook.businessId,
    createdAt: new Date(timestampSec * 1000).toISOString(),
    data,
  };
  const rawBody = JSON.stringify(envelope);
  const secret = decryptWebhookSecret(webhook.secretEncrypted);
  const signature = signWebhookPayload(secret, timestampSec, rawBody);

  const startedAt = Date.now();
  let statusCode: number | null = null;
  let ok = false;
  let responseBody: string | null = null;
  let errorMsg: string | null = null;

  try {
    const res = await fetchImpl(webhook.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Depioro-Webhooks/1.0",
        "X-Depioro-Event": event,
        "X-Depioro-Delivery": envelope.id,
        "X-Depioro-Signature": signature,
      },
      body: rawBody,
      signal: AbortSignal.timeout(8000),
    });
    statusCode = res.status;
    ok = res.ok;
    const text = await res.text().catch(() => "");
    responseBody = text.slice(0, 500) || null;
    if (!ok) errorMsg = `Endpoint responded with HTTP ${res.status}`;
  } catch (err) {
    errorMsg = err instanceof Error ? err.message.slice(0, 240) : "Webhook delivery failed";
  }

  const durationMs = Date.now() - startedAt;
  const nextFailures = ok ? 0 : webhook.failureCount + 1;
  const shouldAutoPause = nextFailures >= MAX_CONSECUTIVE_WEBHOOK_FAILURES;

  const [delivery] = await prisma.$transaction([
    prisma.webhookDelivery.create({
      data: {
        webhookId: webhook.id,
        businessId: webhook.businessId,
        event,
        payload: envelope as unknown as Prisma.InputJsonValue,
        statusCode,
        ok,
        durationMs,
        responseBody,
        error: errorMsg,
      },
    }),
    prisma.workspaceWebhook.update({
      where: { id: webhook.id },
      data: {
        lastTriggeredAt: new Date(),
        lastStatusCode: statusCode,
        failureCount: nextFailures,
        ...(shouldAutoPause ? { enabled: false } : {}),
      },
    }),
  ]);

  return delivery;
}

/** Fire-and-forget fanout to all enabled workspace webhooks subscribed to an event. */
export async function emitWorkspaceWebhookEvent(
  businessId: string,
  event: WebhookEventType,
  data: Record<string, unknown>,
) {
  const hooks = await prisma.workspaceWebhook.findMany({
    where: { businessId, enabled: true, events: { has: event } },
    select: { id: true, businessId: true, url: true, secretEncrypted: true, failureCount: true },
  });
  await Promise.allSettled(hooks.map((hook) => deliverSingleWebhook(hook, event, data)));
}
