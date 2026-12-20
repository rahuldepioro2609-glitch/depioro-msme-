import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const ENVELOPE_PREFIX = "enc:";

export interface DecryptKeyringResult {
  plaintext: string;
  keyVersion: string;
  usedKeyIndex: number;
  needsReencrypt: boolean;
}

export interface SecretAuditCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface SecretsAuditReport {
  score: number;
  maxScore: number;
  grade: "A" | "B" | "C" | "D";
  primaryKeyId: string;
  rotationKeyConfigured: boolean;
  checks: SecretAuditCheck[];
  warnings: string[];
}

export function deriveAes256Key(material: string): Buffer {
  return createHash("sha256").update(material, "utf8").digest();
}

/** Non-reversible 12-char key fingerprint safe for logs, telemetry, and audit trails. */
export function fingerprintKey(material: string): string {
  if (!material) return "unset";
  return createHash("sha256").update(`depioro-kid:${material}`, "utf8").digest("hex").slice(0, 12);
}

/** Encrypts plaintext using AES-256-GCM into a versioned envelope `enc:<ver>:<iv>:<tag>:<data>`. */
export function encryptWithKeyring(plaintext: string, primaryKey: string, keyVersion = "v1"): string {
  if (!primaryKey) throw new Error("Primary encryption key is required.");
  const version = keyVersion.replace(/[^a-zA-Z0-9_-]/g, "") || "v1";
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveAes256Key(primaryKey), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENVELOPE_PREFIX}${version}:${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

export function isVersionedCiphertext(value: string): boolean {
  return value.startsWith(ENVELOPE_PREFIX) && value.split(":").length === 5;
}

/**
 * Decrypts a versioned AES-256-GCM envelope using an ordered keyring (primary first,
 * followed by previous keys). Signals `needsReencrypt` whenever a fallback key succeeded.
 */
export function decryptWithKeyring(ciphertext: string, keys: readonly string[]): DecryptKeyringResult {
  const validKeys = keys.filter(Boolean);
  if (validKeys.length === 0) throw new Error("At least one decryption key is required.");
  if (!isVersionedCiphertext(ciphertext)) {
    throw new Error("Invalid versioned ciphertext envelope.");
  }
  const [, keyVersion, ivB64, tagB64, dataB64] = ciphertext.split(":");
  const iv = Buffer.from(ivB64, "base64url");
  const tag = Buffer.from(tagB64, "base64url");
  const data = Buffer.from(dataB64, "base64url");

  let lastErr: unknown;
  for (let idx = 0; idx < validKeys.length; idx += 1) {
    try {
      const decipher = createDecipheriv("aes-256-gcm", deriveAes256Key(validKeys[idx]), iv);
      decipher.setAuthTag(tag);
      const plaintext = Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
      return {
        plaintext,
        keyVersion,
        usedKeyIndex: idx,
        needsReencrypt: idx > 0,
      };
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(
    `Failed to decrypt envelope with provided keyring (${validKeys.length} key(s) tried): ${
      lastErr instanceof Error ? lastErr.message : "auth error"
    }`,
  );
}

/**
 * Re-encrypts a ciphertext with the primary key if it was decrypted via a previous key
 * or if its envelope version differs from `targetVersion`.
 */
export function reencryptIfNeeded(
  ciphertext: string,
  primaryKey: string,
  previousKeys: readonly string[] = [],
  targetVersion = "v1",
): { value: string; rotated: boolean; plaintext: string } {
  const result = decryptWithKeyring(ciphertext, [primaryKey, ...previousKeys]);
  if (!result.needsReencrypt && result.keyVersion === targetVersion) {
    return { value: ciphertext, rotated: false, plaintext: result.plaintext };
  }
  return {
    value: encryptWithKeyring(result.plaintext, primaryKey, targetVersion),
    rotated: true,
    plaintext: result.plaintext,
  };
}

export function auditSecretsConfiguration(input: {
  jwtSecret: string;
  tokenEncryptionKey: string;
  tokenEncryptionKeyPrevious?: string;
  razorpayWebhookSecret?: string;
  whatsappAppSecret?: string;
  metricsToken?: string;
  isProd: boolean;
}): SecretsAuditReport {
  const checks: SecretAuditCheck[] = [];
  const warnings: string[] = [];

  const jwtStrong = input.jwtSecret.length >= 32;
  checks.push({
    id: "jwt_strength",
    label: "JWT_SECRET minimum entropy (>= 32 chars)",
    passed: jwtStrong,
    detail: jwtStrong ? "Meets >= 32 char policy" : `Only ${input.jwtSecret.length} chars`,
  });
  if (!jwtStrong) warnings.push("Rotate JWT_SECRET to at least 32 random bytes.");

  const hasDedicatedTokenKey = Boolean(input.tokenEncryptionKey) && input.tokenEncryptionKey !== input.jwtSecret;
  checks.push({
    id: "dedicated_token_key",
    label: "Dedicated TOKEN_ENCRYPTION_KEY separate from JWT_SECRET",
    passed: hasDedicatedTokenKey,
    detail: hasDedicatedTokenKey ? "Isolated encryption domain" : "Falling back to JWT_SECRET",
  });
  if (!hasDedicatedTokenKey) {
    warnings.push("Set a dedicated TOKEN_ENCRYPTION_KEY distinct from JWT_SECRET to isolate token encryption from session signing.");
  }

  const tokenKeyStrong = input.tokenEncryptionKey.length >= 32;
  checks.push({
    id: "token_key_strength",
    label: "TOKEN_ENCRYPTION_KEY minimum entropy (>= 32 chars)",
    passed: tokenKeyStrong,
    detail: tokenKeyStrong ? "Meets >= 32 char policy" : `Only ${input.tokenEncryptionKey.length} chars`,
  });

  const webhookSecretsReady = Boolean(input.razorpayWebhookSecret || input.whatsappAppSecret || !input.isProd);
  checks.push({
    id: "webhook_hmac",
    label: "Webhook HMAC signing secrets configured",
    passed: webhookSecretsReady,
    detail: webhookSecretsReady ? "Configured (or non-prod dev mode)" : "Missing production webhook signing secrets",
  });
  if (!webhookSecretsReady) {
    warnings.push("Configure RAZORPAY_WEBHOOK_SECRET and WHATSAPP_APP_SECRET in production.");
  }

  const metricsProtected = Boolean(input.metricsToken) || !input.isProd;
  checks.push({
    id: "metrics_token",
    label: "METRICS_TOKEN protects /api/metrics",
    passed: metricsProtected,
    detail: metricsProtected ? "Token configured (or non-prod)" : "METRICS_TOKEN unset in production",
  });
  if (!metricsProtected) {
    warnings.push("Set METRICS_TOKEN so /api/metrics cannot be left unconfigured in production.");
  }

  const passedCount = checks.filter((c) => c.passed).length;
  const score = Math.round((passedCount / checks.length) * 100);
  const grade: SecretsAuditReport["grade"] = score === 100 ? "A" : score >= 80 ? "B" : score >= 60 ? "C" : "D";

  return {
    score,
    maxScore: 100,
    grade,
    primaryKeyId: fingerprintKey(input.tokenEncryptionKey),
    rotationKeyConfigured: Boolean(input.tokenEncryptionKeyPrevious),
    checks,
    warnings,
  };
}
