import assert from "node:assert/strict";
import test from "node:test";
import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { signToken } from "./auth.js";
import {
  ACCESS_TOKEN_TTL_SECONDS,
  evaluateSessionState,
  generateOpaqueToken,
  hashRefreshToken,
  parseDeviceLabel,
} from "./sessions.js";

test("parseDeviceLabel identifies desktop browsers, mobile apps, and unknown agents", () => {
  assert.equal(
    parseDeviceLabel("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36"),
    "Chrome on macOS",
  );
  assert.equal(
    parseDeviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1"),
    "Safari on iOS",
  );
  assert.equal(parseDeviceLabel("Expo/2.30.0 CFNetwork/1496.0.7"), "DEPIORO Mobile on iOS");
  assert.equal(parseDeviceLabel("okhttp/4.12.0 Android"), "DEPIORO Mobile on Android");
  assert.equal(parseDeviceLabel(""), "Unknown device");
});

test("hashRefreshToken produces deterministic HMAC-SHA256 digests and unique opaque tokens", () => {
  const a = generateOpaqueToken();
  const b = generateOpaqueToken();
  assert.notEqual(a, b);
  assert.equal(hashRefreshToken(a), hashRefreshToken(a));
  assert.notEqual(hashRefreshToken(a), hashRefreshToken(b));
  assert.equal(hashRefreshToken(a).length, 64);
});

test("evaluateSessionState distinguishes VALID, MISSING, REUSED, and EXPIRED sessions", () => {
  const now = new Date("2026-12-13T10:00:00Z");
  assert.equal(evaluateSessionState(null, now), "MISSING");
  assert.equal(
    evaluateSessionState({ revokedAt: new Date("2026-12-13T09:00:00Z"), expiresAt: new Date("2026-12-20T10:00:00Z") }, now),
    "REUSED",
  );
  assert.equal(
    evaluateSessionState({ revokedAt: null, expiresAt: new Date("2026-12-13T09:59:59Z") }, now),
    "EXPIRED",
  );
  assert.equal(
    evaluateSessionState({ revokedAt: null, expiresAt: new Date("2026-12-20T10:00:00Z") }, now),
    "VALID",
  );
});

test("signToken issues short-lived 15m access JWT with optional sessionId claim", () => {
  const token = signToken("user_99", "sess_abc");
  const decoded = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
  assert.equal(decoded.sub, "user_99");
  assert.equal(decoded.sid, "sess_abc");
  assert.equal(decoded.typ, "access");
  assert.ok(typeof decoded.exp === "number" && typeof decoded.iat === "number");
  assert.equal(decoded.exp - decoded.iat, ACCESS_TOKEN_TTL_SECONDS);
});
