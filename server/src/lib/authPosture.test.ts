import assert from "node:assert/strict";
import test from "node:test";
import { signToken, verifyAccessToken } from "./auth.js";
import { getAuthSecurityPosture } from "./authPosture.js";
import {
  consumeRecoveryCode,
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  generateTotpCode,
  generateTotpSecret,
  signTwoFactorChallenge,
  verifyTotpCode,
  verifyTwoFactorChallenge,
} from "./totp.js";

test("Auth token separation and TOTP recovery lifecycle enforce strict isolation", () => {
  const challenge = signTwoFactorChallenge("user_2fa_1");
  assert.equal(verifyTwoFactorChallenge(challenge), "user_2fa_1");
  assert.equal(verifyAccessToken(challenge), null);

  const access = signToken("user_2fa_1", "sess_1");
  assert.equal(verifyAccessToken(access)?.sub, "user_2fa_1");
  assert.throws(() => verifyTwoFactorChallenge(access));

  const secret = generateTotpSecret();
  const encrypted = encryptTotpSecret(secret);
  const decrypted = decryptTotpSecret(encrypted);
  assert.equal(decrypted, secret);

  const now = Date.now();
  const liveCode = generateTotpCode(decrypted, now);
  assert.equal(verifyTotpCode(decrypted, liveCode, { timeMs: now }), true);

  const { codes, hashes } = generateRecoveryCodes(8);
  assert.equal(codes.length, 8);
  const firstUse = consumeRecoveryCode(codes[0], hashes);
  assert.equal(firstUse.matched, true);
  assert.equal(firstUse.remainingHashes.length, 7);
  const replay = consumeRecoveryCode(codes[0], firstUse.remainingHashes);
  assert.equal(replay.matched, false);
});

test("getAuthSecurityPosture reports Stage 03 core controls and bounded score", () => {
  const posture = getAuthSecurityPosture();
  assert.equal(posture.maxScore, 100);
  assert.ok(posture.score >= 85 && posture.score <= 100);
  assert.equal(posture.controls.shortLivedAccessJwt, true);
  assert.equal(posture.controls.rotatingRefreshSessions, true);
  assert.equal(posture.controls.refreshReuseDetection, true);
  assert.equal(posture.controls.httpOnlyRefreshCookie, true);
  assert.equal(posture.controls.csrfDoubleSubmit, true);
  assert.equal(posture.controls.passwordStrengthPolicy, true);
  assert.equal(posture.controls.bruteForceLockout, true);
  assert.equal(posture.controls.otpHardening, true);
  assert.equal(posture.controls.totpTwoFactor, true);
  assert.ok(Array.isArray(posture.warnings));
});
