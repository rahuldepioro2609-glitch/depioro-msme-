import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { HttpError } from "../lib/http.js";
import { logger } from "../lib/logger.js";
import { normalizePhone } from "../lib/phone.js";
import {
  applyConsentCommand,
  detectConsentCommand,
  normalizeComplianceStore,
  WHATSAPP_COMPLIANCE_RULE_TYPE,
} from "../lib/whatsappBroadcastCompliance.js";
import {
  evaluateChatbotReply,
  normalizeChatbotStore,
  WHATSAPP_CHATBOT_RULE_TYPE,
} from "../lib/whatsappChatbot.js";
import {
  appendOutboundMessage,
  normalizeWhatsAppInboxStore,
  upsertInboundMessage,
  WHATSAPP_INBOX_RULE_TYPE,
} from "../lib/whatsappInbox.js";
import {
  decryptWhatsAppToken,
  normalizeWhatsAppCloudConfig,
  WHATSAPP_CLOUD_CONFIG_RULE_TYPE,
} from "../lib/whatsappLifecycle.js";
import { captureLeadIntoCrm } from "../services/crmCapture.js";
import { sendWhatsAppTextMessage } from "../providers/whatsapp.js";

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

const inboundMessageSchema = z.object({
  id: z.string().min(1),
  from: z.string().min(6),
  timestamp: z.string().optional(),
  type: z.string().optional(),
  text: z.object({ body: z.string() }).optional(),
  button: z.object({ text: z.string() }).optional(),
  interactive: z
    .object({
      button_reply: z.object({ title: z.string() }).optional(),
      list_reply: z.object({ title: z.string() }).optional(),
    })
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
              metadata: z
                .object({
                  phone_number_id: z.string().optional(),
                  display_phone_number: z.string().optional(),
                })
                .optional(),
              contacts: z
                .array(
                  z.object({
                    wa_id: z.string().optional(),
                    profile: z.object({ name: z.string().optional() }).optional(),
                  }),
                )
                .optional(),
              statuses: z.array(statusSchema).optional(),
              messages: z.array(inboundMessageSchema).optional(),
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

export interface ParsedWhatsAppInbound {
  id: string;
  from: string;
  contactName: string | null;
  body: string;
  timestamp: string;
  phoneNumberId: string | null;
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

export function parseWhatsAppInboundMessages(payload: unknown): ParsedWhatsAppInbound[] | null {
  const parsed = webhookPayloadSchema.safeParse(payload);
  if (!parsed.success) return null;

  const messages: ParsedWhatsAppInbound[] = [];
  for (const entry of parsed.data.entry) {
    for (const change of entry.changes) {
      const value = change.value;
      const phoneNumberId = value?.metadata?.phone_number_id ?? null;
      const contactByWaId = new Map<string, string>();
      for (const c of value?.contacts ?? []) {
        if (c.wa_id && c.profile?.name) {
          contactByWaId.set(c.wa_id, c.profile.name);
        }
      }
      for (const m of value?.messages ?? []) {
        const textBody =
          m.text?.body ??
          m.button?.text ??
          m.interactive?.button_reply?.title ??
          m.interactive?.list_reply?.title ??
          `[${m.type ?? "media"} message]`;
        const tsNum = Number(m.timestamp);
        const timestamp =
          Number.isFinite(tsNum) && tsNum > 1_000_000_000
            ? new Date(tsNum * 1000).toISOString()
            : new Date().toISOString();
        messages.push({
          id: m.id,
          from: m.from,
          contactName: contactByWaId.get(m.from) ?? null,
          body: textBody,
          timestamp,
          phoneNumberId,
        });
      }
    }
  }
  return messages;
}

async function resolveBusinessIdForWebhook(phoneNumberId: string | null): Promise<string | null> {
  if (phoneNumberId) {
    const rules = await prisma.automationRule.findMany({
      where: { type: WHATSAPP_CLOUD_CONFIG_RULE_TYPE },
      select: { businessId: true, config: true },
    });
    const match = rules.find((r) => {
      const cfg = r.config as Record<string, unknown> | null;
      return cfg?.phoneNumberId === phoneNumberId;
    });
    if (match) return match.businessId;
  }

  // Fallback for single-workspace deployments using platform WHATSAPP_PHONE_NUMBER_ID
  const active = await prisma.business.findMany({
    where: { archivedAt: null },
    select: { id: true },
    take: 2,
  });
  return active.length === 1 ? active[0].id : null;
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

// Meta WhatsApp Cloud API Delivery Status & Inbound Message Webhook (idempotent)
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
  const inboundMessages = parseWhatsAppInboundMessages(req.body);
  if (events === null || inboundMessages === null) {
    throw new HttpError(400, "Malformed WhatsApp webhook payload");
  }

  let processed = 0;
  let duplicates = 0;
  let inboundIngested = 0;
  let autoReplied = 0;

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

  for (const inMsg of inboundMessages) {
    const eventId = `WA:IN:${inMsg.id}`;
    const existing = await prisma.paymentWebhookEvent.findUnique({ where: { eventId } });
    if (existing) {
      duplicates += 1;
      continue;
    }

    await prisma.paymentWebhookEvent.create({
      data: {
        provider: "WHATSAPP",
        eventId,
        eventType: "message.inbound",
        payload: {
          id: inMsg.id,
          from: inMsg.from,
          phoneNumberId: inMsg.phoneNumberId,
        },
      },
    });

    const businessId = await resolveBusinessIdForWebhook(inMsg.phoneNumberId);
    if (businessId) {
      const normalized = normalizePhone(inMsg.from) ?? `+${inMsg.from.replace(/\D/g, "")}`;
      const customer = await prisma.customer.findFirst({
        where: { businessId, phone: normalized },
        select: { id: true, name: true },
      });

      const rule = await prisma.automationRule.findUnique({
        where: { businessId_type: { businessId, type: WHATSAPP_INBOX_RULE_TYPE } },
        select: { config: true },
      });
      const store = normalizeWhatsAppInboxStore(rule?.config);
      const { store: nextStore, thread: updatedThread } = upsertInboundMessage(store, {
        phone: normalized,
        contactName: customer?.name ?? inMsg.contactName ?? normalized,
        customerId: customer?.id ?? null,
        body: inMsg.body,
        externalId: inMsg.id,
        timestamp: inMsg.timestamp,
      });

      let latestInboxStore = nextStore;

      await prisma.automationRule.upsert({
        where: { businessId_type: { businessId, type: WHATSAPP_INBOX_RULE_TYPE } },
        create: {
          businessId,
          type: WHATSAPP_INBOX_RULE_TYPE,
          enabled: true,
          config: latestInboxStore as unknown as object,
        },
        update: {
          config: latestInboxStore as unknown as object,
        },
      });

      // Sync STOP / START consent commands directly into the Broadcast Opt-Out Registry
      const consentCmd = detectConsentCommand(inMsg.body);
      if (consentCmd) {
        const compRule = await prisma.automationRule.findUnique({
          where: { businessId_type: { businessId, type: WHATSAPP_COMPLIANCE_RULE_TYPE } },
          select: { config: true },
        });
        const compStore = normalizeComplianceStore(compRule?.config);
        const { store: nextComp, changed } = applyConsentCommand(compStore, normalized, consentCmd, "WEBHOOK");
        if (changed) {
          await prisma.automationRule.upsert({
            where: { businessId_type: { businessId, type: WHATSAPP_COMPLIANCE_RULE_TYPE } },
            create: {
              businessId,
              type: WHATSAPP_COMPLIANCE_RULE_TYPE,
              enabled: true,
              config: nextComp as unknown as object,
            },
            update: {
              config: nextComp as unknown as object,
            },
          });
        }
      }

      await prisma.messageLog.create({
        data: {
          businessId,
          customerId: customer?.id ?? null,
          channel: "WHATSAPP",
          kind: "INBOUND",
          provider: "meta",
          to: normalized,
          body: inMsg.body.slice(0, 2000),
          status: "DELIVERED",
          providerRef: inMsg.id,
        },
      });
      inboundIngested += 1;

      // Phase 104: Automatically capture/update WhatsApp inbound inquiry into CRM Pipeline
      if (!consentCmd) {
        captureLeadIntoCrm(businessId, {
          channel: "WHATSAPP",
          name: customer?.name ?? inMsg.contactName ?? normalized,
          phone: normalized,
          notes: inMsg.body.slice(0, 400),
          externalRef: inMsg.id,
        }).catch(() => {});
      }

      // Automated Chatbot Flows, Keyword Auto-Responders & IST Away Rules (Phase 94)
      if (!consentCmd && !updatedThread.optedOut) {
        const [botRule, bizRow, cloudRule] = await Promise.all([
          prisma.automationRule.findUnique({
            where: { businessId_type: { businessId, type: WHATSAPP_CHATBOT_RULE_TYPE } },
            select: { config: true },
          }),
          prisma.business.findUnique({
            where: { id: businessId },
            select: { name: true, storeSlug: true, address: true, phone: true },
          }),
          prisma.automationRule.findUnique({
            where: { businessId_type: { businessId, type: WHATSAPP_CLOUD_CONFIG_RULE_TYPE } },
            select: { config: true },
          }),
        ]);

        const botStore = normalizeChatbotStore(botRule?.config);
        const inboundCount = updatedThread.messages.filter((m) => m.direction === "INBOUND").length;
        const storeUrl = bizRow?.storeSlug ? `${config.webUrl.replace(/\/$/, "")}/s/${bizRow.storeSlug}` : null;

        const evalRes = evaluateChatbotReply({
          store: botStore,
          inboundText: inMsg.body,
          isFirstInboundInThread: inboundCount <= 1,
          businessName: bizRow?.name ?? "Our Store",
          storeUrl,
          address: bizRow?.address ?? null,
          phone: bizRow?.phone ?? null,
        });

        if (evalRes.matched && evalRes.replyText) {
          const cloudCfg = normalizeWhatsAppCloudConfig(cloudRule?.config);
          const { token } = decryptWhatsAppToken(cloudCfg.encryptedAccessToken);
          const sendRes = await sendWhatsAppTextMessage(normalized, evalRes.replyText, {
            accessToken: token ?? undefined,
            phoneNumberId: cloudCfg.phoneNumberId ?? undefined,
            apiVersion: cloudCfg.apiVersion,
          });

          const outAppend = appendOutboundMessage(latestInboxStore, updatedThread.id, {
            body: evalRes.replyText,
            status: sendRes.ok ? "SENT" : "FAILED",
            providerRef: sendRes.ref ?? null,
          });
          latestInboxStore = outAppend.store;

          await prisma.automationRule.upsert({
            where: { businessId_type: { businessId, type: WHATSAPP_INBOX_RULE_TYPE } },
            create: {
              businessId,
              type: WHATSAPP_INBOX_RULE_TYPE,
              enabled: true,
              config: latestInboxStore as unknown as object,
            },
            update: {
              config: latestInboxStore as unknown as object,
            },
          });

          if (evalRes.flowId) {
            const nextFlows = botStore.flows.map((f) =>
              f.id === evalRes.flowId ? { ...f, hitCount: f.hitCount + 1 } : f,
            );
            await prisma.automationRule.upsert({
              where: { businessId_type: { businessId, type: WHATSAPP_CHATBOT_RULE_TYPE } },
              create: {
                businessId,
                type: WHATSAPP_CHATBOT_RULE_TYPE,
                enabled: true,
                config: { ...botStore, flows: nextFlows } as unknown as object,
              },
              update: {
                config: { ...botStore, flows: nextFlows } as unknown as object,
              },
            });
          }

          await prisma.messageLog.create({
            data: {
              businessId,
              customerId: customer?.id ?? null,
              channel: "WHATSAPP",
              kind: "CHATBOT_AUTO_REPLY",
              provider: sendRes.provider,
              to: normalized,
              body: evalRes.replyText.slice(0, 2000),
              status: sendRes.ok ? "SENT" : "FAILED",
              providerRef: sendRes.ref ?? null,
              error: sendRes.error ?? null,
              automated: true,
            },
          });

          if (sendRes.ok) autoReplied += 1;
        }
      }
    }

    processed += 1;
  }

  res.json({ ok: true, processed, duplicates, inboundIngested, autoReplied });
});
