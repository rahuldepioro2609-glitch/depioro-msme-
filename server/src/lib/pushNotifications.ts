import { randomUUID } from "node:crypto";
import { buildMobileDeepLink, parseMobileDeepLink } from "@depioro/shared";

export type PushProvider = "EXPO" | "FCM" | "APNS";
export type PushPlatform = "ios" | "android" | "web";

export const PUSH_CATEGORIES = [
  "REVIEW_ALERT",
  "LEAD_ALERT",
  "ORDER_ALERT",
  "SUPPORT_REPLY",
  "SLA_WARNING",
  "BILLING_ALERT",
  "SYSTEM_ANNOUNCEMENT",
] as const;

export type PushCategory = (typeof PUSH_CATEGORIES)[number];

export interface RegisteredPushDevice {
  id: string;
  token: string;
  provider: PushProvider;
  platform: PushPlatform;
  deviceLabel: string;
  appVersion?: string;
  createdAt: string;
  lastSeenAt: string;
}

export interface PushPreferences {
  enabled: boolean;
  quietHoursEnabled: boolean;
  quietStartHourIst: number; // 0..23
  quietEndHourIst: number; // 0..23
  categories: Record<PushCategory, boolean>;
  updatedAt: string;
}

export interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  sound: "default" | null;
  priority: "default" | "high";
  channelId: string;
  data: {
    category: PushCategory;
    deepLink: string;
    path: string;
    businessId?: string;
    [key: string]: unknown;
  };
}

export interface ExpoPushTicket {
  status: "ok" | "error";
  id?: string;
  message?: string;
  details?: { error?: string };
}

export interface PushTicketSummary {
  total: number;
  accepted: number;
  failed: number;
  staleTokens: string[];
  errors: string[];
}

export const EXPO_PUSH_BATCH_LIMIT = 100;
export const MAX_PUSH_DEVICES_PER_USER = 10;
const IST_OFFSET_MS = 330 * 60_000;

export function pushDevicesSettingKey(userId: string): string {
  return `push_devices:${userId}`;
}

export function pushPrefsSettingKey(userId: string): string {
  return `push_prefs:${userId}`;
}

export function isValidExpoPushToken(token: string): boolean {
  if (typeof token !== "string") return false;
  return /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9\-_]{10,128}\]$/.test(token.trim());
}

export function isValidPushToken(provider: PushProvider, token: string): boolean {
  const trimmed = typeof token === "string" ? token.trim() : "";
  if (!trimmed || trimmed.length > 512) return false;
  if (provider === "EXPO") return isValidExpoPushToken(trimmed);
  if (provider === "APNS") return /^[a-fA-F0-9]{64,200}$/.test(trimmed);
  // FCM registration tokens are URL-safe base64/colon strings typically 100–300 chars
  return /^[A-Za-z0-9\-_:]{20,512}$/.test(trimmed);
}

export function defaultPushPreferences(nowIso = new Date().toISOString()): PushPreferences {
  return {
    enabled: true,
    quietHoursEnabled: true,
    quietStartHourIst: 21,
    quietEndHourIst: 9,
    categories: {
      REVIEW_ALERT: true,
      LEAD_ALERT: true,
      ORDER_ALERT: true,
      SUPPORT_REPLY: true,
      SLA_WARNING: true,
      BILLING_ALERT: true,
      SYSTEM_ANNOUNCEMENT: true,
    },
    updatedAt: nowIso,
  };
}

function clampHour(raw: unknown, fallback: number): number {
  const n = typeof raw === "number" ? Math.floor(raw) : fallback;
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(23, n));
}

export function normalizePushPreferences(raw: unknown, nowIso = new Date().toISOString()): PushPreferences {
  const base = defaultPushPreferences(nowIso);
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;
  const rawCats = obj.categories && typeof obj.categories === "object" ? (obj.categories as Record<string, unknown>) : {};
  const categories = { ...base.categories };
  for (const key of PUSH_CATEGORIES) {
    if (typeof rawCats[key] === "boolean") categories[key] = rawCats[key] as boolean;
  }
  return {
    enabled: typeof obj.enabled === "boolean" ? obj.enabled : base.enabled,
    quietHoursEnabled: typeof obj.quietHoursEnabled === "boolean" ? obj.quietHoursEnabled : base.quietHoursEnabled,
    quietStartHourIst: clampHour(obj.quietStartHourIst, base.quietStartHourIst),
    quietEndHourIst: clampHour(obj.quietEndHourIst, base.quietEndHourIst),
    categories,
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : nowIso,
  };
}

export function isWithinQuietHoursIst(nowMs: number, startHourIst: number, endHourIst: number): boolean {
  const istHour = new Date(nowMs + IST_OFFSET_MS).getUTCHours();
  const s = clampHour(startHourIst, 21);
  const e = clampHour(endHourIst, 9);
  if (s === e) return false;
  if (s > e) {
    // Overnight window, e.g. 21:00 -> 09:00
    return istHour >= s || istHour < e;
  }
  return istHour >= s && istHour < e;
}

export function shouldDeliverPush(
  prefs: PushPreferences,
  category: PushCategory,
  nowMs = Date.now(),
): { deliver: boolean; reason?: string } {
  if (!prefs.enabled) return { deliver: false, reason: "PUSH_DISABLED" };
  if (!prefs.categories[category]) return { deliver: false, reason: "CATEGORY_MUTED" };
  const criticalBypass = category === "BILLING_ALERT" || category === "SLA_WARNING";
  if (prefs.quietHoursEnabled && !criticalBypass && isWithinQuietHoursIst(nowMs, prefs.quietStartHourIst, prefs.quietEndHourIst)) {
    return { deliver: false, reason: "QUIET_HOURS_IST" };
  }
  return { deliver: true };
}

export function normalizePushDevices(raw: unknown): RegisteredPushDevice[] {
  if (!Array.isArray(raw)) return [];
  const valid: RegisteredPushDevice[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const provider: PushProvider = obj.provider === "FCM" || obj.provider === "APNS" ? obj.provider : "EXPO";
    const platform: PushPlatform = obj.platform === "ios" || obj.platform === "web" ? obj.platform : "android";
    const token = typeof obj.token === "string" ? obj.token.trim() : "";
    if (!isValidPushToken(provider, token)) continue;
    valid.push({
      id: typeof obj.id === "string" && obj.id ? obj.id : `dev_${randomUUID().slice(0, 8)}`,
      token,
      provider,
      platform,
      deviceLabel: typeof obj.deviceLabel === "string" && obj.deviceLabel.trim() ? obj.deviceLabel.trim().slice(0, 60) : `${platform.toUpperCase()} Device`,
      appVersion: typeof obj.appVersion === "string" ? obj.appVersion.slice(0, 32) : undefined,
      createdAt: typeof obj.createdAt === "string" ? obj.createdAt : new Date().toISOString(),
      lastSeenAt: typeof obj.lastSeenAt === "string" ? obj.lastSeenAt : new Date().toISOString(),
    });
  }
  return valid.slice(0, MAX_PUSH_DEVICES_PER_USER);
}

export function registerDeviceToken(
  existing: RegisteredPushDevice[],
  input: {
    token: string;
    provider?: PushProvider;
    platform: PushPlatform;
    deviceLabel?: string;
    appVersion?: string;
  },
  nowIso = new Date().toISOString(),
  maxDevices = MAX_PUSH_DEVICES_PER_USER,
): { valid: boolean; error?: string; devices: RegisteredPushDevice[]; device?: RegisteredPushDevice } {
  const provider: PushProvider = input.provider ?? "EXPO";
  const token = input.token.trim();
  if (!isValidPushToken(provider, token)) {
    return { valid: false, error: `Invalid ${provider} push token format`, devices: existing };
  }
  const label = input.deviceLabel?.trim().slice(0, 60) || `${input.platform.toUpperCase()} Device`;
  const match = existing.find((d) => d.token === token);
  let device: RegisteredPushDevice;
  let next: RegisteredPushDevice[];
  if (match) {
    device = {
      ...match,
      provider,
      platform: input.platform,
      deviceLabel: label,
      appVersion: input.appVersion?.slice(0, 32) ?? match.appVersion,
      lastSeenAt: nowIso,
    };
    next = [device, ...existing.filter((d) => d.token !== token)];
  } else {
    device = {
      id: `dev_${randomUUID().slice(0, 8)}`,
      token,
      provider,
      platform: input.platform,
      deviceLabel: label,
      appVersion: input.appVersion?.slice(0, 32),
      createdAt: nowIso,
      lastSeenAt: nowIso,
    };
    next = [device, ...existing];
  }
  return { valid: true, devices: next.slice(0, Math.max(1, maxDevices)), device };
}

export function buildPushPayload(input: {
  to: string;
  category: PushCategory;
  title: string;
  body: string;
  deepLink?: string;
  businessId?: string;
  extra?: Record<string, unknown>;
}): ExpoPushMessage {
  const parsedLink = input.deepLink ? parseMobileDeepLink(input.deepLink) : null;
  const fallbackLink = buildMobileDeepLink({ tab: "home" }, "scheme");
  const safeDeepLink = parsedLink
    ? parsedLink.route
      ? buildMobileDeepLink({ route: parsedLink.route }, "scheme")
      : buildMobileDeepLink({ tab: parsedLink.tab }, "scheme")
    : fallbackLink;
  const safePath = parsedLink ? parsedLink.path : "/home";

  const highPriority =
    input.category === "BILLING_ALERT" ||
    input.category === "SLA_WARNING" ||
    input.category === "LEAD_ALERT" ||
    input.category === "ORDER_ALERT";

  return {
    to: input.to.trim(),
    title: input.title.trim().slice(0, 80) || "DEPIORO AI",
    body: input.body.trim().slice(0, 220),
    sound: "default",
    priority: highPriority ? "high" : "default",
    channelId: input.category.toLowerCase(),
    data: {
      ...(input.extra ?? {}),
      category: input.category,
      deepLink: safeDeepLink,
      path: safePath,
      ...(input.businessId ? { businessId: input.businessId } : {}),
    },
  };
}

export function chunkPushMessages<T>(messages: T[], chunkSize = EXPO_PUSH_BATCH_LIMIT): T[][] {
  const size = Math.max(1, Math.min(EXPO_PUSH_BATCH_LIMIT, Math.floor(chunkSize)));
  const out: T[][] = [];
  for (let i = 0; i < messages.length; i += size) {
    out.push(messages.slice(i, i + size));
  }
  return out;
}

export function summarizePushDeliveryTickets(messages: { to: string }[], tickets: ExpoPushTicket[]): PushTicketSummary {
  let accepted = 0;
  let failed = 0;
  const staleTokens: string[] = [];
  const errors: string[] = [];

  for (let i = 0; i < tickets.length; i++) {
    const ticket = tickets[i];
    if (!ticket) continue;
    if (ticket.status === "ok") {
      accepted++;
    } else {
      failed++;
      const errCode = ticket.details?.error;
      if (errCode === "DeviceNotRegistered" && messages[i]?.to) {
        staleTokens.push(messages[i].to);
      }
      if (ticket.message) errors.push(ticket.message);
    }
  }

  return { total: tickets.length, accepted, failed, staleTokens, errors };
}

export function maskPushToken(token: string): string {
  const t = token.trim();
  if (t.length <= 16) return "***";
  return `${t.slice(0, 10)}...${t.slice(-6)}`;
}
