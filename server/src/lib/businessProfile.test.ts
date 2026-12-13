import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_BUSINESS_HOURS,
  getOpenStatus,
  normalizeBusinessHours,
  normalizeSocialLinks,
  validateBrandImageDataUrl,
} from "./businessProfile.js";

test("normalizeBusinessHours validates time ordering and fills defaults", () => {
  const normalized = normalizeBusinessHours({
    mon: { open: "10:00", close: "20:00", closed: false },
    sun: { open: "10:00", close: "14:00", closed: true },
  });
  assert.equal(normalized.mon.open, "10:00");
  assert.equal(normalized.mon.close, "20:00");
  assert.equal(normalized.tue.open, DEFAULT_BUSINESS_HOURS.tue.open);
  assert.equal(normalized.sun.closed, true);

  assert.throws(
    () => normalizeBusinessHours({ mon: { open: "21:00", close: "09:00", closed: false } }),
    /Closing time must be after opening time/,
  );
});

test("getOpenStatus computes open and closed windows accurately in Asia/Kolkata", () => {
  const hours = normalizeBusinessHours(DEFAULT_BUSINESS_HOURS);
  // Monday 2026-12-14 at 12:00 IST = 06:30 UTC
  const openTime = new Date("2026-12-14T06:30:00Z");
  const statusOpen = getOpenStatus(hours, openTime, "Asia/Kolkata");
  assert.equal(statusOpen?.isOpen, true);
  assert.match(statusOpen?.label ?? "", /Open now/);

  // Sunday 2026-12-13 at 12:00 IST = 06:30 UTC (closed on Sunday)
  const sundayTime = new Date("2026-12-13T06:30:00Z");
  const statusClosed = getOpenStatus(hours, sundayTime, "Asia/Kolkata");
  assert.equal(statusClosed?.isOpen, false);
  assert.match(statusClosed?.label ?? "", /Opens Mon 09:30/);
});

test("normalizeSocialLinks handles @handles and rejects non-http protocols", () => {
  const links = normalizeSocialLinks({
    instagram: "@demo_shop",
    facebook: "shop.local/page",
    youtube: "",
  });
  assert.equal(links.instagram, "https://instagram.com/demo_shop");
  assert.equal(links.facebook, "https://shop.local/page");
  assert.equal(links.youtube, null);

  assert.throws(
    () => normalizeSocialLinks({ facebook: "ftp://shop.local/page" }),
    /Invalid|http\(s\)/i,
  );
});

test("validateBrandImageDataUrl accepts PNG/JPEG/WebP and rejects SVG payloads", () => {
  const tinyPng = Buffer.alloc(64, 1).toString("base64");
  const parsed = validateBrandImageDataUrl(`data:image/png;base64,${tinyPng}`);
  assert.equal(parsed.mime, "image/png");
  assert.equal(parsed.ext, "png");
  assert.equal(parsed.buffer.length, 64);

  assert.throws(
    () => validateBrandImageDataUrl("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="),
    /PNG, JPEG, or WebP/,
  );
});
