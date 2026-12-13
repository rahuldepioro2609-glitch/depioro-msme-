import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { cacheStore } from "./cache.js";
import { HttpError } from "./http.js";
import { createLockoutGuard } from "./lockout.js";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const TOTP_STEP_SECONDS = 30;
const TOTP_DIGITS = 6;
const CHALLENGE_TTL_SECONDS = 5 * 60;

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[\s=-]+/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) throw new Error("Invalid Base32 character");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(byteLength = 20): string {
  return base32Encode(randomBytes(byteLength));
}

/** RFC 6238 TOTP (HMAC-SHA1, 30s step, 6 digits). */
export function generateTotpCode(
  secretBase32: string,
  timeMs = Date.now(),
  stepSeconds = TOTP_STEP_SECONDS,
  digits = TOTP_DIGITS,
): string {
  const key = base32Decode(secretBase32);
  const counter = Math.floor(timeMs / 1000 / stepSeconds);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter), 0);

  const hmac = createHmac("sha1", key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  const mod = 10 ** digits;
  return String(binary % mod).padStart(digits, "0");
}

export function verifyTotpCode(
  secretBase32: string,
  inputCode: string,
  opts: { window?: number; timeMs?: number } = {},
): boolean {
  const normalized = inputCode.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(normalized)) return false;
  const window = opts.window ?? 1;
  const now = opts.timeMs ?? Date.now();
  const provided = Buffer.from(normalized, "utf8");

  for (let delta = -window; delta <= window; delta += 1) {
    const candidate = generateTotpCode(secretBase32, now + delta * TOTP_STEP_SECONDS * 1000);
    const expected = Buffer.from(candidate, "utf8");
    if (provided.length === expected.length && timingSafeEqual(provided, expected)) {
      return true;
    }
  }
  return false;
}

export function buildOtpAuthUri(opts: {
  secret: string;
  accountLabel: string;
  issuer?: string;
}): string {
  const issuer = opts.issuer ?? "DEPIORO AI";
  const label = encodeURIComponent(`${issuer}:${opts.accountLabel}`);
  const params = new URLSearchParams({
    secret: opts.secret,
    issuer,
    algorithm: "SHA1",
    digits: String(TOTP_DIGITS),
    period: String(TOTP_STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

function aesKey(secret = config.tokenKey): Buffer {
  return createHash("sha256").update(`totp_aes:${secret}`).digest();
}

export function encryptTotpSecret(plaintext: string, keyMaterial = config.tokenKey): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", aesKey(keyMaterial), iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${enc.toString("base64url")}`;
}

export function decryptTotpSecret(payload: string, keyMaterial = config.tokenKey): string {
  const parts = payload.split(".");
  if (parts.length !== 3) throw new Error("Invalid encrypted 2FA secret");
  const [ivB64, tagB64, encB64] = parts;
  const decipher = createDecipheriv("aes-256-gcm", aesKey(keyMaterial), Buffer.from(ivB64, "base64url"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(encB64, "base64url")), decipher.final()]).toString("utf8");
}

function normalizeRecoveryCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function hashRecoveryCode(raw: string, secret = config.jwtSecret): string {
  return createHmac("sha256", `${secret}:recovery_code`).update(normalizeRecoveryCode(raw)).digest("hex");
}

export function generateRecoveryCodes(count = 8, secret = config.jwtSecret): { codes: string[]; hashes: string[] } {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // avoids ambiguous 0/O/1/I
  const codes: string[] = [];
  const hashes: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const bytes = randomBytes(8);
    let raw = "";
    for (let j = 0; j < 8; j += 1) {
      raw += alphabet[bytes[j] % alphabet.length];
    }
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
    codes.push(formatted);
    hashes.push(hashRecoveryCode(formatted, secret));
  }
  return { codes, hashes };
}

export function consumeRecoveryCode(
  input: string,
  storedHashes: string[],
  secret = config.jwtSecret,
): { matched: boolean; remainingHashes: string[] } {
  const normalized = normalizeRecoveryCode(input);
  if (normalized.length < 6) return { matched: false, remainingHashes: storedHashes };
  const candidate = Buffer.from(hashRecoveryCode(normalized, secret), "hex");
  let matchIdx = -1;
  for (let i = 0; i < storedHashes.length; i += 1) {
    const target = Buffer.from(storedHashes[i], "hex");
    if (target.length === candidate.length && timingSafeEqual(target, candidate)) {
      matchIdx = i;
      break;
    }
  }
  if (matchIdx === -1) return { matched: false, remainingHashes: storedHashes };
  return {
    matched: true,
    remainingHashes: storedHashes.filter((_, idx) => idx !== matchIdx),
  };
}

export function signTwoFactorChallenge(userId: string): string {
  return jwt.sign({ sub: userId, typ: "2fa_challenge", purpose: "2fa_challenge" }, config.jwtSecret, {
    expiresIn: CHALLENGE_TTL_SECONDS,
  });
}

export function verifyTwoFactorChallenge(token: string): string {
  try {
    const payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
    if (payload.purpose !== "2fa_challenge" || typeof payload.sub !== "string") {
      throw new HttpError(401, "Invalid two-factor challenge token");
    }
    return payload.sub;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(401, "Two-factor verification session expired. Please sign in again.");
  }
}

export const twoFactorLockout = createLockoutGuard(cacheStore, {
  namespace: "auth_2fa_lockout",
  maxAttempts: 5,
  windowMs: 15 * 60_000,
  lockoutMs: 15 * 60_000,
});
