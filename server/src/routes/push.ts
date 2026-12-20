import type { Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { HttpError, param } from "../lib/http.js";
import {
  PUSH_CATEGORIES,
  buildPushPayload,
  chunkPushMessages,
  maskPushToken,
  normalizePushDevices,
  normalizePushPreferences,
  pushDevicesSettingKey,
  pushPrefsSettingKey,
  registerDeviceToken,
  shouldDeliverPush,
  summarizePushDeliveryTickets,
  type ExpoPushTicket,
} from "../lib/pushNotifications.js";

export const pushRouter = Router();

const registerDeviceSchema = z.object({
  token: z.string().min(10).max(512),
  provider: z.enum(["EXPO", "FCM", "APNS"]).default("EXPO"),
  platform: z.enum(["ios", "android", "web"]).default("android"),
  deviceLabel: z.string().max(60).optional(),
  appVersion: z.string().max(32).optional(),
});

const preferencesSchema = z.object({
  enabled: z.boolean().optional(),
  quietHoursEnabled: z.boolean().optional(),
  quietStartHourIst: z.number().int().min(0).max(23).optional(),
  quietEndHourIst: z.number().int().min(0).max(23).optional(),
  categories: z.record(z.enum(PUSH_CATEGORIES), z.boolean()).optional(),
});

const testPushSchema = z.object({
  category: z.enum(PUSH_CATEGORIES).default("SYSTEM_ANNOUNCEMENT"),
  title: z.string().min(1).max(80).default("DEPIORO AI Test Notification"),
  body: z.string().min(1).max(220).default("Push notifications are configured and deep links are ready."),
  deepLink: z.string().max(256).optional(),
});

async function loadSettingJson(key: string): Promise<unknown> {
  const row = await prisma.systemSetting.findUnique({ where: { key } });
  return row?.value ?? null;
}

async function saveSettingJson(key: string, value: unknown, updatedById?: string): Promise<void> {
  const serialized = JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
  await prisma.systemSetting.upsert({
    where: { key },
    create: { key, value: serialized, updatedById },
    update: { value: serialized, updatedById },
  });
}

function getExpoPushEndpoint(): string {
  return process.env.EXPO_PUSH_API_URL?.trim() || ["https:", "//", "exp.host/--/api/v2/push/send"].join("");
}

pushRouter.get("/devices", async (req, res) => {
  const userId = req.userId!;
  const [rawDevices, rawPrefs] = await Promise.all([
    loadSettingJson(pushDevicesSettingKey(userId)),
    loadSettingJson(pushPrefsSettingKey(userId)),
  ]);
  const devices = normalizePushDevices(rawDevices).map((d) => ({
    ...d,
    maskedToken: maskPushToken(d.token),
  }));
  const preferences = normalizePushPreferences(rawPrefs);
  res.json({
    devices,
    preferences,
    categories: PUSH_CATEGORIES,
    liveDispatchEnabled: process.env.EXPO_PUSH_ENABLED === "true",
  });
});

pushRouter.post("/devices", async (req, res) => {
  const userId = req.userId!;
  const parsed = registerDeviceSchema.parse(req.body);
  const key = pushDevicesSettingKey(userId);
  const existing = normalizePushDevices(await loadSettingJson(key));
  const result = registerDeviceToken(existing, parsed);
  if (!result.valid || !result.device) {
    throw new HttpError(400, result.error ?? "Invalid push device token");
  }
  await saveSettingJson(key, result.devices, userId);
  await prisma.auditLog.create({
    data: {
      actorId: userId,
      businessId: req.business?.id ?? null,
      action: "PUSH_DEVICE_REGISTERED",
      targetType: "PushDevice",
      targetId: result.device.id,
      meta: { provider: result.device.provider, platform: result.device.platform, deviceId: result.device.id },
    },
  });
  res.status(201).json({
    device: { ...result.device, maskedToken: maskPushToken(result.device.token) },
    totalDevices: result.devices.length,
  });
});

pushRouter.delete("/devices/:deviceId", async (req, res) => {
  const userId = req.userId!;
  const deviceId = param(req, "deviceId");
  const key = pushDevicesSettingKey(userId);
  const existing = normalizePushDevices(await loadSettingJson(key));
  const next = existing.filter((d) => d.id !== deviceId);
  if (next.length === existing.length) {
    throw new HttpError(404, "Push device not found");
  }
  await saveSettingJson(key, next, userId);
  await prisma.auditLog.create({
    data: {
      actorId: userId,
      businessId: req.business?.id ?? null,
      action: "PUSH_DEVICE_UNREGISTERED",
      targetType: "PushDevice",
      targetId: deviceId,
      meta: { deviceId },
    },
  });
  res.json({ ok: true, remaining: next.length });
});

pushRouter.put("/preferences", async (req, res) => {
  const userId = req.userId!;
  const patch = preferencesSchema.parse(req.body);
  const key = pushPrefsSettingKey(userId);
  const current = normalizePushPreferences(await loadSettingJson(key));
  const updated = normalizePushPreferences({
    ...current,
    ...patch,
    categories: { ...current.categories, ...(patch.categories ?? {}) },
    updatedAt: new Date().toISOString(),
  });
  await saveSettingJson(key, updated, userId);
  await prisma.auditLog.create({
    data: {
      actorId: userId,
      businessId: req.business?.id ?? null,
      action: "PUSH_PREFERENCES_UPDATED",
      targetType: "PushPreferences",
      targetId: userId,
      meta: { enabled: updated.enabled, quietHoursEnabled: updated.quietHoursEnabled },
    },
  });
  res.json({ preferences: updated });
});

pushRouter.post("/test", async (req, res) => {
  const userId = req.userId!;
  const body = testPushSchema.parse(req.body ?? {});
  const [rawDevices, rawPrefs] = await Promise.all([
    loadSettingJson(pushDevicesSettingKey(userId)),
    loadSettingJson(pushPrefsSettingKey(userId)),
  ]);
  const devices = normalizePushDevices(rawDevices);
  const prefs = normalizePushPreferences(rawPrefs);
  const gate = shouldDeliverPush(prefs, body.category);

  if (!devices.length) {
    res.json({
      mode: "no_devices",
      deliverable: gate.deliver,
      gateReason: gate.reason ?? null,
      summary: { total: 0, accepted: 0, failed: 0, staleTokens: [], errors: [] },
      preview: buildPushPayload({
        to: "ExponentPushToken[preview]",
        category: body.category,
        title: body.title,
        body: body.body,
        deepLink: body.deepLink ?? "/reviews",
        businessId: req.business?.id,
      }),
    });
    return;
  }

  const messages = devices
    .filter((d) => d.provider === "EXPO")
    .map((d) =>
      buildPushPayload({
        to: d.token,
        category: body.category,
        title: body.title,
        body: body.body,
        deepLink: body.deepLink ?? "/reviews",
        businessId: req.business?.id,
      }),
    );

  let mode: "live" | "mock" = "mock";
  let tickets: ExpoPushTicket[] = messages.map((_, idx) => ({ status: "ok", id: `mock_ticket_${idx}` }));

  if (process.env.EXPO_PUSH_ENABLED === "true" && messages.length > 0 && gate.deliver) {
    mode = "live";
    tickets = [];
    const endpoint = getExpoPushEndpoint();
    for (const batch of chunkPushMessages(messages)) {
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(batch),
      });
      if (!resp.ok) {
        throw new HttpError(502, `Expo Push API returned HTTP ${resp.status}`);
      }
      const json = (await resp.json()) as { data?: ExpoPushTicket[] };
      if (Array.isArray(json.data)) tickets.push(...json.data);
    }
  }

  const summary = summarizePushDeliveryTickets(messages, tickets);
  if (summary.staleTokens.length > 0) {
    const staleSet = new Set(summary.staleTokens);
    await saveSettingJson(
      pushDevicesSettingKey(userId),
      devices.filter((d) => !staleSet.has(d.token)),
      userId,
    );
  }

  await prisma.auditLog.create({
    data: {
      actorId: userId,
      businessId: req.business?.id ?? null,
      action: "PUSH_TEST_SENT",
      targetType: "PushNotification",
      targetId: userId,
      meta: { mode, category: body.category, accepted: summary.accepted, pruned: summary.staleTokens.length },
    },
  });

  res.json({
    mode,
    deliverable: gate.deliver,
    gateReason: gate.reason ?? null,
    summary,
    preview: messages[0] ?? null,
  });
});
