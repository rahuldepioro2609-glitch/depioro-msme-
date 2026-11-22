import type { Business, Channel, MessageLog } from "@prisma/client";
import { prisma } from "../db.js";
import { voice } from "../providers/voice.js";
import { whatsapp } from "../providers/whatsapp.js";

interface SendArgs {
  business: Business;
  to: string;
  body: string;
  kind: "REMINDER" | "INVOICE" | "RECEIPT" | "CAMPAIGN" | "ORDER" | "STOCK_ALERT" | "REPORT" | "REVIEW_REQUEST";
  customerId?: string | null;
  campaignId?: string | null;
  automated?: boolean;
}

async function log(args: SendArgs, channel: Channel, result: Awaited<ReturnType<typeof whatsapp.sendText>>) {
  return prisma.messageLog.create({
    data: {
      businessId: args.business.id,
      customerId: args.customerId ?? null,
      campaignId: args.campaignId ?? null,
      channel,
      kind: args.kind,
      to: args.to,
      body: args.body,
      status: result.ok ? "SENT" : "FAILED",
      provider: result.provider,
      providerRef: result.ref ?? null,
      error: result.error ?? null,
      automated: args.automated ?? false,
    },
  });
}

export async function sendWhatsApp(args: SendArgs): Promise<MessageLog> {
  const result = await whatsapp.sendText(args.to, args.body);
  return log(args, "WHATSAPP", result);
}

export async function placeCall(args: SendArgs): Promise<MessageLog> {
  const result = await voice.call(args.to, args.body);
  return log(args, "CALL", result);
}

export async function send(channel: "WHATSAPP" | "CALL", args: SendArgs) {
  return channel === "CALL" ? placeCall(args) : sendWhatsApp(args);
}

export const providers = { whatsapp: whatsapp.name, voice: voice.name };
