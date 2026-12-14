import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  classifyMetaError,
  computeMetaConnectionState,
  consumeMetaStateNonce,
  createMetaOAuthState,
  decryptMetaToken,
  encryptMetaToken,
  filterMetaPages,
  getMetaTokenEncryptionState,
  isEncryptedMetaToken,
  maskMetaToken,
  verifyMetaOAuthState,
} from "./metaLifecycle.js";

describe("metaLifecycle (Phase 81 — SEC-01 encryption & Meta Graph OAuth)", () => {
  it("encrypts Meta tokens with AES-256-GCM idempotently and supports legacy plaintext fallback", () => {
    const raw = "EAAGm0PX4ZCpsBA_sample_meta_page_token_1234567890";
    assert.equal(getMetaTokenEncryptionState(null), "NONE");
    assert.equal(getMetaTokenEncryptionState(raw), "LEGACY_PLAINTEXT");
    assert.equal(isEncryptedMetaToken(raw), false);

    const encrypted = encryptMetaToken(raw);
    assert.notEqual(encrypted, raw);
    assert.equal(isEncryptedMetaToken(encrypted), true);
    assert.equal(getMetaTokenEncryptionState(encrypted), "ENCRYPTED");

    // Idempotent when called on an already-encrypted token
    assert.equal(encryptMetaToken(encrypted), encrypted);

    // Decrypts AES-256-GCM ciphertext cleanly
    const dec = decryptMetaToken(encrypted);
    assert.equal(dec.token, raw);
    assert.equal(dec.wasPlaintext, false);

    // Zero-downtime fallback for legacy plaintext rows
    const legacy = decryptMetaToken(raw);
    assert.equal(legacy.token, raw);
    assert.equal(legacy.wasPlaintext, true);

    assert.equal(maskMetaToken(raw), "EAAGm0…7890");
  });

  it("signs, verifies, and enforces single-use consumption on Meta OAuth state nonces", async () => {
    const { state, nonce } = createMetaOAuthState("biz_123", "user_456");
    const verified = verifyMetaOAuthState(state);
    assert.ok(verified);
    assert.equal(verified?.bid, "biz_123");
    assert.equal(verified?.uid, "user_456");
    assert.equal(verified?.nonce, nonce);
    assert.equal(verified?.p, "meta_oauth");

    // Rejects tampered state
    assert.equal(verifyMetaOAuthState(`${state}tampered`), null);

    // Single-use nonce enforcement
    const firstUse = await consumeMetaStateNonce(nonce);
    const replayUse = await consumeMetaStateNonce(nonce);
    assert.equal(firstUse, true);
    assert.equal(replayUse, false);
  });

  it("classifies Meta Graph error codes into actionable reconnect or retry states", () => {
    const expired = classifyMetaError(new Error("Error validating access token: Session has expired"), 190);
    assert.equal(expired.code, "TOKEN_EXPIRED");
    assert.equal(expired.reconnectRequired, true);

    const denied = classifyMetaError(new Error("(#200) Requires pages_manage_posts permission"), 200);
    assert.equal(denied.code, "PERMISSION_DENIED");
    assert.equal(denied.reconnectRequired, true);

    const limited = classifyMetaError(new Error("Application request limit reached"), 4);
    assert.equal(limited.code, "RATE_LIMITED");
    assert.equal(limited.reconnectRequired, false);

    const transient = classifyMetaError(new Error("Meta Graph timeout"));
    assert.equal(transient.code, "TRANSIENT_ERROR");
    assert.equal(transient.reconnectRequired, false);
  });

  it("computes canonical Meta connection state and filters discovered Pages & Instagram accounts", () => {
    assert.equal(
      computeMetaConnectionState({ provider: "mock", hasToken: false, hasPageId: false, hasIgUserId: false }),
      "MOCK_MODE",
    );
    assert.equal(
      computeMetaConnectionState({ provider: "meta", hasToken: false, hasPageId: false, hasIgUserId: false }),
      "NOT_CONNECTED",
    );
    assert.equal(
      computeMetaConnectionState({ provider: "meta", hasToken: true, hasPageId: false, hasIgUserId: false }),
      "NEEDS_ACCOUNT",
    );
    assert.equal(
      computeMetaConnectionState({ provider: "meta", hasToken: true, hasPageId: true, hasIgUserId: false, tokenExpired: true }),
      "TOKEN_EXPIRED",
    );
    assert.equal(
      computeMetaConnectionState({ provider: "meta", hasToken: true, hasPageId: true, hasIgUserId: true }),
      "CONNECTED",
    );

    const pages = [
      {
        pageId: "1001",
        pageName: "Indore Royal Mithai",
        category: "Sweet Shop",
        igUserId: "17841401",
        igUsername: "indoreroyalmithai",
        igName: "Indore Royal Mithai",
        igFollowersCount: 4200,
      },
      {
        pageId: "1002",
        pageName: "Vijay Nagar Cafe",
        category: "Coffee Shop",
        igUserId: null,
        igUsername: null,
        igName: null,
        igFollowersCount: null,
      },
    ];
    assert.equal(filterMetaPages(pages, "").length, 2);
    assert.equal(filterMetaPages(pages, "mithai").length, 1);
    assert.equal(filterMetaPages(pages, "17841401")[0]?.pageId, "1001");
    assert.equal(filterMetaPages(pages, "coffee")[0]?.pageId, "1002");
  });
});
