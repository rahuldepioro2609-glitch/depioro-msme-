import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  EXPO_PUSH_BATCH_LIMIT,
  MAX_PUSH_DEVICES_PER_USER,
  buildPushPayload,
  chunkPushMessages,
  defaultPushPreferences,
  isValidPushToken,
  isWithinQuietHoursIst,
  normalizePushPreferences,
  registerDeviceToken,
  shouldDeliverPush,
  summarizePushDeliveryTickets,
} from "./pushNotifications.js";

describe("Phase 162 — Push Notifications Engine (Expo Push + FCM/APNs)", () => {
  it("validates EXPO, FCM, and APNS tokens, deduplicates devices, and caps per-user device count", () => {
    assert.equal(isValidPushToken("EXPO", "ExponentPushToken[abc123XYZ_-7890]"), true);
    assert.equal(isValidPushToken("EXPO", "not-a-valid-token"), false);
    assert.equal(isValidPushToken("APNS", "a".repeat(64)), true);
    assert.equal(isValidPushToken("APNS", "xyz"), false);
    assert.equal(isValidPushToken("FCM", "fcm_token_sample:APA91b" + "X".repeat(32)), true);

    const first = registerDeviceToken([], {
      token: "ExponentPushToken[deviceOne_12345]",
      provider: "EXPO",
      platform: "android",
      deviceLabel: "Owner Pixel",
    });
    assert.equal(first.valid, true);
    assert.equal(first.devices.length, 1);

    const deduped = registerDeviceToken(first.devices, {
      token: "ExponentPushToken[deviceOne_12345]",
      provider: "EXPO",
      platform: "android",
      deviceLabel: "Owner Pixel 9",
    });
    assert.equal(deduped.devices.length, 1);
    assert.equal(deduped.device?.deviceLabel, "Owner Pixel 9");

    let list = deduped.devices;
    for (let i = 0; i < MAX_PUSH_DEVICES_PER_USER + 4; i++) {
      const res = registerDeviceToken(list, {
        token: `ExponentPushToken[batchDevice_${String(i).padStart(4, "0")}]`,
        provider: "EXPO",
        platform: "ios",
      });
      list = res.devices;
    }
    assert.equal(list.length, MAX_PUSH_DEVICES_PER_USER);
  });

  it("enforces IST quiet hours, category muting, and critical alert bypasses", () => {
    // 2026-12-20T17:00:00Z == 22:30 IST (inside 21:00–09:00 quiet hours)
    const lateNightIstMs = Date.parse("2026-12-20T17:00:00.000Z");
    // 2026-12-20T06:00:00Z == 11:30 IST (outside quiet hours)
    const middayIstMs = Date.parse("2026-12-20T06:00:00.000Z");

    assert.equal(isWithinQuietHoursIst(lateNightIstMs, 21, 9), true);
    assert.equal(isWithinQuietHoursIst(middayIstMs, 21, 9), false);

    const prefs = defaultPushPreferences();
    assert.deepEqual(shouldDeliverPush(prefs, "REVIEW_ALERT", lateNightIstMs), {
      deliver: false,
      reason: "QUIET_HOURS_IST",
    });
    assert.equal(shouldDeliverPush(prefs, "BILLING_ALERT", lateNightIstMs).deliver, true);
    assert.equal(shouldDeliverPush(prefs, "SLA_WARNING", lateNightIstMs).deliver, true);
    assert.equal(shouldDeliverPush(prefs, "REVIEW_ALERT", middayIstMs).deliver, true);

    const muted = normalizePushPreferences({ categories: { ORDER_ALERT: false } });
    assert.deepEqual(shouldDeliverPush(muted, "ORDER_ALERT", middayIstMs), {
      deliver: false,
      reason: "CATEGORY_MUTED",
    });
  });

  it("builds payloads with validated P161 deep links and chunks batches at 100 messages", () => {
    const validPayload = buildPushPayload({
      to: "ExponentPushToken[abc123XYZ_-7890]",
      category: "LEAD_ALERT",
      title: "New Hot Lead",
      body: "Ravi Sharma requested a quote",
      deepLink: "/customers/cust_77",
      businessId: "biz_1",
    });
    assert.equal(validPayload.priority, "high");
    assert.equal(validPayload.data.path, "/customers/cust_77");
    assert.equal(validPayload.data.deepLink, "depioro://customers/cust_77");

    const unsafePayload = buildPushPayload({
      to: "ExponentPushToken[abc123XYZ_-7890]",
      category: "SYSTEM_ANNOUNCEMENT",
      title: "Notice",
      body: "Unsafe link should fallback",
      deepLink: "javascript:alert(1)",
    });
    assert.equal(unsafePayload.priority, "default");
    assert.equal(unsafePayload.data.path, "/home");
    assert.equal(unsafePayload.data.deepLink, "depioro://home");

    const msgs = Array.from({ length: 245 }, (_, i) => ({ to: `tok_${i}` }));
    const chunks = chunkPushMessages(msgs);
    assert.equal(chunks.length, 3);
    assert.equal(chunks[0]?.length, EXPO_PUSH_BATCH_LIMIT);
    assert.equal(chunks[2]?.length, 45);
  });

  it("summarizes delivery tickets and extracts DeviceNotRegistered stale tokens", () => {
    const messages = [{ to: "tok_ok" }, { to: "tok_stale" }, { to: "tok_rate" }];
    const summary = summarizePushDeliveryTickets(messages, [
      { status: "ok", id: "rec_1" },
      { status: "error", message: "Device not registered", details: { error: "DeviceNotRegistered" } },
      { status: "error", message: "MessageRateExceeded", details: { error: "MessageRateExceeded" } },
    ]);
    assert.equal(summary.total, 3);
    assert.equal(summary.accepted, 1);
    assert.equal(summary.failed, 2);
    assert.deepEqual(summary.staleTokens, ["tok_stale"]);
  });
});
