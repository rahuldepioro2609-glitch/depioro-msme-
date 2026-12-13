import test from "node:test";
import assert from "node:assert/strict";
import { MemoryCacheStore } from "./cache.js";
import { createOtpRequestGuard, deliverOtp } from "./otpPolicy.js";

test("createOtpRequestGuard enforces resend cooldown and per-phone / per-IP flood limits", async () => {
  const store = new MemoryCacheStore("test_otp_guard:");
  const guard = createOtpRequestGuard(store, {
    cooldownMs: 30_000,
    windowMs: 60_000,
    maxPerPhone: 2,
    maxPerIp: 3,
  });

  const first = await guard.checkAndConsume("+919876543210", "203.0.113.10");
  assert.equal(first.allowed, true);

  // Immediate second request blocked by cooldown
  const second = await guard.checkAndConsume("+919876543210", "203.0.113.10");
  assert.equal(second.allowed, false);
  assert.equal(second.reason, "cooldown");
  assert.ok(second.retryAfterSeconds > 0);

  // Clearing cooldown allows second request, third exceeds per-phone limit
  await guard.clearCooldown("+919876543210");
  assert.equal((await guard.checkAndConsume("+919876543210", "203.0.113.10")).allowed, true);

  await guard.clearCooldown("+919876543210");
  const third = await guard.checkAndConsume("+919876543210", "203.0.113.10");
  assert.equal(third.allowed, false);
  assert.equal(third.reason, "phone_limit");

  // Different phone from same IP still allowed until IP quota hits 3
  assert.equal((await guard.checkAndConsume("+919876543211", "203.0.113.10")).allowed, true);
  const ipBlocked = await guard.checkAndConsume("+919876543212", "203.0.113.10");
  assert.equal(ipBlocked.allowed, false);
  assert.equal(ipBlocked.reason, "ip_limit");
});

test("deliverOtp automatically fails over between SMS and WhatsApp", async () => {
  const failingSms = {
    name: "twilio",
    async send() {
      return { ok: false, provider: "twilio", error: "SMS gateway down" };
    },
  };
  const okWa = {
    name: "meta",
    async sendText() {
      return { ok: true, provider: "meta", ref: "wa_123" };
    },
  };

  const res = await deliverOtp("+919876543210", "123456", "auto", {
    smsProvider: failingSms,
    whatsappProvider: okWa,
  });
  assert.equal(res.ok, true);
  assert.equal(res.channelUsed, "whatsapp");
  assert.equal(res.fallbackUsed, true);

  const okSms = {
    name: "mock",
    async send() {
      return { ok: true, provider: "mock" };
    },
  };
  const waPreferred = await deliverOtp("+919876543210", "654321", "whatsapp", {
    smsProvider: okSms,
    whatsappProvider: okWa,
  });
  assert.equal(waPreferred.ok, true);
  assert.equal(waPreferred.channelUsed, "whatsapp");
  assert.equal(waPreferred.fallbackUsed, false);
});
