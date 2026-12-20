import { api, post } from "./api";

export type PushProvider = "EXPO" | "FCM" | "APNS";
export type PushPlatform = "ios" | "android" | "web";
export type PushCategory =
  | "REVIEW_ALERT"
  | "LEAD_ALERT"
  | "ORDER_ALERT"
  | "SUPPORT_REPLY"
  | "SLA_WARNING"
  | "BILLING_ALERT"
  | "SYSTEM_ANNOUNCEMENT";

export interface PushDevice {
  id: string;
  maskedToken: string;
  provider: PushProvider;
  platform: PushPlatform;
  deviceLabel: string;
  lastSeenAt: string;
}

export interface PushPreferences {
  enabled: boolean;
  quietHoursEnabled: boolean;
  quietStartHourIst: number;
  quietEndHourIst: number;
  categories: Record<PushCategory, boolean>;
  updatedAt: string;
}

export interface PushStateResponse {
  devices: PushDevice[];
  preferences: PushPreferences;
  categories: PushCategory[];
  liveDispatchEnabled: boolean;
}

export function fetchPushState() {
  return api<PushStateResponse>("/push/devices");
}

export function registerPushDevice(input: {
  token: string;
  provider?: PushProvider;
  platform: PushPlatform;
  deviceLabel?: string;
  appVersion?: string;
}) {
  return post<{ device: PushDevice; totalDevices: number }>("/push/devices", input);
}

export function removePushDevice(deviceId: string) {
  return api<{ ok: boolean; remaining: number }>(`/push/devices/${encodeURIComponent(deviceId)}`, {
    method: "DELETE",
  });
}

export function updatePushPreferences(patch: Partial<PushPreferences>) {
  return api<{ preferences: PushPreferences }>("/push/preferences", {
    method: "PUT",
    body: JSON.stringify(patch),
  });
}

export function sendTestPush(input?: {
  category?: PushCategory;
  title?: string;
  body?: string;
  deepLink?: string;
}) {
  return post<{
    mode: "live" | "mock" | "no_devices";
    deliverable: boolean;
    gateReason: string | null;
    summary: { total: number; accepted: number; failed: number };
  }>("/push/test", input ?? {});
}
