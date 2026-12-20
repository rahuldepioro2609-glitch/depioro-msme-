import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  auditSecretsConfiguration,
  decryptWithKeyring,
  encryptWithKeyring,
  fingerprintKey,
  isVersionedCiphertext,
  reencryptIfNeeded,
} from "./keyRotation.js";

describe("keyRotation (P182)", () => {
  const keyOld = "old-encryption-key-material-32-chars-minimum-0001";
  const keyNew = "new-encryption-key-material-32-chars-minimum-0002";

  it("encrypts and decrypts with versioned AES-256-GCM envelopes and random IVs", () => {
    const c1 = encryptWithKeyring("secret-token-value", keyOld, "v1");
    const c2 = encryptWithKeyring("secret-token-value", keyOld, "v1");
    assert.ok(isVersionedCiphertext(c1));
    assert.notEqual(c1, c2);

    const out = decryptWithKeyring(c1, [keyOld]);
    assert.equal(out.plaintext, "secret-token-value");
    assert.equal(out.keyVersion, "v1");
    assert.equal(out.usedKeyIndex, 0);
    assert.equal(out.needsReencrypt, false);
  });

  it("supports zero-downtime dual-key rotation and transparent re-encryption", () => {
    const legacyCiphertext = encryptWithKeyring("meta-page-access-token", keyOld, "v1");

    const decrypted = decryptWithKeyring(legacyCiphertext, [keyNew, keyOld]);
    assert.equal(decrypted.plaintext, "meta-page-access-token");
    assert.equal(decrypted.usedKeyIndex, 1);
    assert.equal(decrypted.needsReencrypt, true);

    const rotated = reencryptIfNeeded(legacyCiphertext, keyNew, [keyOld], "v2");
    assert.equal(rotated.rotated, true);
    assert.equal(rotated.plaintext, "meta-page-access-token");

    const verifyNewOnly = decryptWithKeyring(rotated.value, [keyNew]);
    assert.equal(verifyNewOnly.plaintext, "meta-page-access-token");
    assert.equal(verifyNewOnly.keyVersion, "v2");
    assert.equal(verifyNewOnly.needsReencrypt, false);
  });

  it("rejects tampered ciphertext envelopes and wrong keys", () => {
    const ct = encryptWithKeyring("important", keyOld, "v1");
    const parts = ct.split(":");
    parts[4] = parts[4].slice(0, -2) + (parts[4].endsWith("AA") ? "BB" : "AA");
    assert.throws(() => decryptWithKeyring(parts.join(":"), [keyOld]));
    assert.throws(() => decryptWithKeyring(ct, [keyNew]));
  });

  it("generates deterministic, non-reversible key fingerprints", () => {
    const fp1 = fingerprintKey(keyOld);
    const fp2 = fingerprintKey(keyOld);
    const fp3 = fingerprintKey(keyNew);
    assert.equal(fp1, fp2);
    assert.notEqual(fp1, fp3);
    assert.equal(fp1.length, 12);
    assert.equal(fp1.includes(keyOld.slice(0, 8)), false);
  });

  it("audits secret separation and flags reused or weak keys without leaking values", () => {
    const weak = auditSecretsConfiguration({
      jwtSecret: "short",
      tokenEncryptionKey: "short",
      isProd: true,
    });
    assert.equal(weak.grade, "D");
    assert.ok(weak.warnings.length >= 3);
    assert.equal(JSON.stringify(weak).includes("short"), false);

    const strong = auditSecretsConfiguration({
      jwtSecret: "a".repeat(40),
      tokenEncryptionKey: "b".repeat(40),
      tokenEncryptionKeyPrevious: "c".repeat(40),
      razorpayWebhookSecret: "rzp_whsec_test",
      metricsToken: "metrics_tok_test",
      isProd: true,
    });
    assert.equal(strong.score, 100);
    assert.equal(strong.grade, "A");
    assert.equal(strong.rotationKeyConfigured, true);
    assert.equal(strong.warnings.length, 0);
  });
});
