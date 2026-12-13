import { cacheStore, type CacheStore } from "./cache.js";
import { createLockoutGuard } from "./lockout.js";
import { sms, type SmsProvider } from "../providers/sms.js";
import { whatsapp, type WhatsAppProvider } from "../providers/whatsapp.js";

export type OtpChannelPreference = "auto" | "sms" | "whatsapp";
export type OtpChannelUsed = "sms" | "whatsapp";

export const OTP_COOLDOWN_SECONDS = 60;
export const OTP_WINDOW_MS = 15 * 60_000;
export const OTP_MAX_PER_PHONE = 5;
export const OTP_MAX_PER_IP = 15;

export interface OtpQuotaResult {
  allowed: boolean;
  reason?: "cooldown" | "phone_limit" | "ip_limit";
  retryAfterSeconds: number;
}

export interface OtpDeliveryResult {
  ok: boolean;
  channelUsed: OtpChannelUsed;
  provider: string;
  fallbackUsed: boolean;
  error?: string;
}

export function createOtpRequestGuard(
  store: CacheStore,
  opts: {
    cooldownMs?: number;
    windowMs?: number;
    maxPerPhone?: number;
    maxPerIp?: number;
  } = {},
) {
  const cooldownMs = opts.cooldownMs ?? OTP_COOLDOWN_SECONDS * 1000;
  const windowMs = opts.windowMs ?? OTP_WINDOW_MS;
  const maxPerPhone = opts.maxPerPhone ?? OTP_MAX_PER_PHONE;
  const maxPerIp = opts.maxPerIp ?? OTP_MAX_PER_IP;

  const cooldownKey = (phone: string) => `auth_otp_cooldown:${phone}`;
  const phoneQuotaKey = (phone: string) => `auth_otp_quota_phone:${phone}`;
  const ipQuotaKey = (ip: string) => `auth_otp_quota_ip:${ip}`;

  return {
    async checkAndConsume(phone: string, ip?: string | null): Promise<OtpQuotaResult> {
      const cooldownUntil = await store.get<number>(cooldownKey(phone));
      if (cooldownUntil && cooldownUntil > Date.now()) {
        return {
          allowed: false,
          reason: "cooldown",
          retryAfterSeconds: Math.max(1, Math.ceil((cooldownUntil - Date.now()) / 1000)),
        };
      }

      const phoneCounter = await store.increment(phoneQuotaKey(phone), windowMs);
      if (phoneCounter.count > maxPerPhone) {
        return {
          allowed: false,
          reason: "phone_limit",
          retryAfterSeconds: Math.max(1, Math.ceil((phoneCounter.resetAt - Date.now()) / 1000)),
        };
      }

      if (ip) {
        const ipCounter = await store.increment(ipQuotaKey(ip), windowMs);
        if (ipCounter.count > maxPerIp) {
          return {
            allowed: false,
            reason: "ip_limit",
            retryAfterSeconds: Math.max(1, Math.ceil((ipCounter.resetAt - Date.now()) / 1000)),
          };
        }
      }

      await store.set(cooldownKey(phone), Date.now() + cooldownMs, cooldownMs);
      return { allowed: true, retryAfterSeconds: Math.ceil(cooldownMs / 1000) };
    },

    async clearCooldown(phone: string): Promise<void> {
      await store.del(cooldownKey(phone));
    },
  };
}

export const otpRequestGuard = createOtpRequestGuard(cacheStore);

export const otpVerifyLockout = createLockoutGuard(cacheStore, {
  namespace: "auth_otp_verify_lockout",
  maxAttempts: 5,
  windowMs: OTP_WINDOW_MS,
  lockoutMs: OTP_WINDOW_MS,
});

export async function deliverOtp(
  phone: string,
  code: string,
  preference: OtpChannelPreference = "auto",
  providers: { smsProvider?: SmsProvider; whatsappProvider?: WhatsAppProvider } = {},
): Promise<OtpDeliveryResult> {
  const smsImpl = providers.smsProvider ?? sms;
  const waImpl = providers.whatsappProvider ?? whatsapp;
  const message = `${code} is your DEPIORO AI login OTP. Valid for 5 minutes. Do not share it with anyone.`;

  const order: OtpChannelUsed[] = preference === "whatsapp" ? ["whatsapp", "sms"] : ["sms", "whatsapp"];

  let lastError: string | undefined;
  let lastProvider = "unknown";
  for (let i = 0; i < order.length; i += 1) {
    const channel = order[i];
    const res =
      channel === "sms" ? await smsImpl.send(phone, message) : await waImpl.sendText(phone, message);
    lastProvider = res.provider;
    if (res.ok) {
      return {
        ok: true,
        channelUsed: channel,
        provider: res.provider,
        fallbackUsed: i > 0,
      };
    }
    lastError = res.error;
  }

  return {
    ok: false,
    channelUsed: order[order.length - 1],
    provider: lastProvider,
    fallbackUsed: true,
    error: lastError ?? "All OTP delivery channels failed",
  };
}
