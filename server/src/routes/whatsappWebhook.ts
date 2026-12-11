import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { HttpError } from "../lib/http.js";
import { logger } from "../lib/logger.js";

export const whatsappWebhookRouter = Router();

const STATUS_RANK: Record<string, number> = {
  QUEUED: 0,
  SENT: 1,
  FAILED: 1,
  DELIVERED: 2,
  READ: 3,
};

const statusSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["sent", "delivered", "read", "failed"]),
  timestamp: z.string().optional(),
  errors: z
    .array(
      z.object({
        code: z.number().optional(),
        title: z.string().optional(),
        message: z.string().optional(),
      }),
    )
    .optional(),
});

const webhookPayloadSchema = z.object({
  object: z.string().optional(),
  entry: z.array(
    z.object({
      changes: z.array(
        z.object({
          field: z.string().optional(),
          value: z
            .object({
              statuses: z.array(statusSchema).optional(),
            })
            .optional(),
        }),
      ),
    }),
  ),
});

export interface ParsedWhatsAppStatus {
  id: string;
  status: "sent" | "delivered" | "read" | "failed";
  mappedStatus: "SENT" | "DELIVERED" | "READ" | "FAILED";
  errorCode?: number;
  errorTitle?: string;
}

export function verifyMetaSignature(rawBody: Buffer, headerSignature: string, appSecret: string): boolean {
  if (!appSecret || !headerSignature.startsWith("sha256=")) return false;
  const providedHex = headerSignature.slice("sha256=".length);
  const expectedHex = crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex");
  try {
    const a = Buffer.from(expectedHex, "utf8");
    const b = Buffer.from(providedHex, "utf8");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function timingSafeEqualText(expected: string, provided: string): boolean {
  if (!expected) return false;
  try {
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(provided, "utf8");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function parseWhatsAppStatusEvents(payload: unknown): ParsedWhatsAppStatus[] | null {
  const parsed = webhookPayloadSchema.safeParse(payload);
  if (!parsed.success) return null;

  const events: ParsedWhatsAppStatus[] = [];
  for (const entry of parsed.data.entry) {
    for (const change of entry.changes) {
      for (const st of change.value?.statuses ?? []) {
        const mappedStatus = st.status.toUpperCase() as "SENT" | "DELIVERED" | "READ" | "FAILED";
        const firstErr = st.errors?.[0];
        events.push({
          id: st.id,
          status: st.status,
          mappedStatus,
          errorCode: firstErr?.code,
          errorTitle: firstErr?.title ?? firstErr?.message,
        });
      }
    }
  }
  return events;
}

// Meta WhatsApp Cloud API Webhook Verification
whatsappWebhookRouter.get("/", (req, res) => {
  const mode = String(req.query["hub.mode"] ?? "");
  const token = String(req.query["hub.verify_token"] ?? "");
  const challenge = typeof req.query["hub.challenge"] === "string" ? req.query["hub.challenge"] : "";

  if (
    mode === "subscribe" &&
    challenge &&
    timingSafeEqualText(config.whatsapp.webhookVerifyToken, token)
  ) {
    return res.status(200).type("text/plain").send(challenge);
  }

  return res.status(403).json({ error: "WhatsApp webhook verification failed" });
});

// Meta WhatsApp Cloud API Delivery Status Webhook (idempotent)
whatsappWebhookRouter.post("/", async (req, res) => {
  const signature = String(req.headers["x-hub-signature-256"] ?? "");
  const rawBody = (req as typeof req & { rawBody?: Buffer }).rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));

  if (config.whatsapp.appSecret) {
    if (!verifyMetaSignature(rawBody, signature, config.whatsapp.appSecret)) {
      throw new HttpError(401, "Invalid Meta webhook signature");
    }
  } else if (config.isProd) {
    throw new HttpError(503, "WHATSAPP_APP_SECRET is not configured");
  }

  const events = parseWhatsAppStatusEvents(req.body);
  if (events === null) {
    throw new HttpError(400, "Malformed WhatsApp webhook payload");
  }

  let processed = 0;
  let duplicates = 0;

  for (const ev of events) {
    const eventId = `WA:${ev.id}:${ev.status}`;
    const existing = await prisma.paymentWebhookEvent.findUnique({ where: { eventId } });
    if (existing) {
      duplicates += 1;
      continue;
    }

    await prisma.paymentWebhookEvent.create({
      data: {
        provider: "WHATSAPP",
        eventId,
        eventType: `status.${ev.status}`,
        payload: {
          id: ev.id,
          status: ev.status,
          ...(ev.errorCode !== undefined ? { errorCode: ev.errorCode } : {}),
        },
      },
    });

    const msg = await prisma.messageLog.findFirst({ where: { providerRef: ev.id } });
    if (msg) {
      const currentRank = STATUS_RANK[msg.status] ?? 0;
      const nextRank = STATUS_RANK[ev.mappedStatus] ?? 0;

      if (ev.mappedStatus === "FAILED" && currentRank < STATUS_RANK.DELIVERED) {
        const errText = [ev.errorCode ? `Code ${ev.errorCode}` : null, ev.errorTitle].filter(Boolean).join(": ") || "Delivery failed";
        await prisma.messageLog.update({
          where: { id: msg.id },
          data: { status: "FAILED", error: errText.slice(0, 300) },
        });
        logger.error("whatsapp_delivery_failed", {
          messageLogId: msg.id,
          providerRef: ev.id,
          errorCode: ev.errorCode,
          errorTitle: ev.errorTitle,
        });
      } else if (nextRank > currentRank) {
        await prisma.messageLog.update({
          where: { id: msg.id },
          data: { status: ev.mappedStatus, ...(ev.mappedStatus !== "FAILED" ? { error: null } : {}) },
        });
      }
    }

    processed += 1;
  }

  res.json({ ok: true, processed, duplicates });
});
