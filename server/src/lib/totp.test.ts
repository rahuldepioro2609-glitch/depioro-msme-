import test from "node:test";
import assert from "node:assert/strict";
import {
  base32Encode,
  buildOtpAuthUri,
  consumeRecoveryCode,
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  generateTotpCode,
  generateTotpSecret,
  verifyTotpCode,
} from "./totp.js";

test("TOTP matches RFC 6238 SHA-1 test vector and verifies within +/-1 step window", () => {
  // RFC 6238 Appendix B test key: ASCII "12345678901234567890"
  const rfcSecret = base32Encode(Buffer.from("12345678901234567890", "ascii"));
  assert.equal(generateTotpCode(rfcSecret, 59_000), "287082");

  const secret = generateTotpSecret();
  const now = 1_700_000_000_000;
  const currentCode = generateTotpCode(secret, now);
  const prevStepCode = generateTotpCode(secret, now - 30_000);
  const staleCode = generateTotpCode(secret, now - 120_000);

  assert.equal(verifyTotpCode(secret, currentCode, { timeMs: now }), true);
  assert.equal(verifyTotpCode(secret, prevStepCode, { timeMs: now }), true);
  assert.equal(verifyTotpCode(secret, staleCode, { timeMs: now }), false);

  const uri = buildOtpAuthUri({ secret, accountLabel: "owner@example.com" });
  assert.ok(uri.startsWith("otpauth://totp/"));
  assert.ok(uri.includes(`secret=${secret}`));
});

test("TOTP secret encryption round-trips and recovery codes are single-use", () => {
  const key = "unit-test-encryption-key-value";
  const secret = generateTotpSecret();
  const encrypted = encryptTotpSecret(secret, key);
  assert.notEqual(encrypted, secret);
  assert.equal(decryptTotpSecret(encrypted, key), secret);

  const { codes, hashes } = generateRecoveryCodes(4, key);
  assert.equal(codes.length, 4);
  assert.equal(hashes.length, 4);

  const firstUse = consumeRecoveryCode(codes[1].toLowerCase(), hashes, key);
  assert.equal(firstUse.matched, true);
  assert.equal(firstUse.remainingHashes.length, 3);

  // Replaying same recovery code must fail
  const replay = consumeRecoveryCode(codes[1], firstUse.remainingHashes, key);
  assert.equal(replay.matched, false);
  assert.equal(replay.remainingHashes.length, 3);
});
