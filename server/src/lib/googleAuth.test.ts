import test from "node:test";
import assert from "node:assert/strict";
import {
  createGoogleAuthState,
  sanitizeReturnTo,
  verifyGoogleAuthState,
  verifyGoogleIdToken,
} from "./googleAuth.js";

test("createGoogleAuthState and verifyGoogleAuthState sign, verify, and block tampering", () => {
  const secret = "unit-test-hmac-value-for-oauth-state";
  const state = createGoogleAuthState({ returnTo: "/settings" }, secret);
  const parsed = verifyGoogleAuthState(state, secret);
  assert.equal(parsed.returnTo, "/settings");
  assert.ok(parsed.nonce.length >= 16);

  assert.throws(() => verifyGoogleAuthState(`${state}x`, secret), /signature mismatch/i);

  assert.equal(sanitizeReturnTo("https://external.example"), "/");
  assert.equal(sanitizeReturnTo("//external.example"), "/");
  assert.equal(sanitizeReturnTo("/billing"), "/billing");
});

test("verifyGoogleIdToken accepts valid Google token and rejects wrong audience or unverified email", async () => {
  const validExp = Math.floor(Date.now() / 1000) + 3600;
  const okFetch = (async () =>
    new Response(
      JSON.stringify({
        sub: "google-user-123",
        aud: "test-web-client-id",
        iss: "https://accounts.google.com",
        exp: String(validExp),
        email: "Owner@Example.com",
        email_verified: "true",
        name: "Test Owner",
        picture: "https://example.com/avatar.png",
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    )) as unknown as typeof fetch;

  const identity = await verifyGoogleIdToken("sample-token-value", {
    allowedClientIds: ["test-web-client-id"],
    fetchImpl: okFetch,
  });
  assert.equal(identity.googleId, "google-user-123");
  assert.equal(identity.email, "owner@example.com");
  assert.equal(identity.emailVerified, true);
  assert.equal(identity.name, "Test Owner");

  await assert.rejects(
    () =>
      verifyGoogleIdToken("sample-token-value", {
        allowedClientIds: ["different-client-id"],
        fetchImpl: okFetch,
      }),
    /audience/i,
  );

  const unverifiedFetch = (async () =>
    new Response(
      JSON.stringify({
        sub: "google-user-123",
        aud: "test-web-client-id",
        iss: "https://accounts.google.com",
        exp: String(validExp),
        email: "owner@example.com",
        email_verified: "false",
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    )) as unknown as typeof fetch;

  await assert.rejects(
    () =>
      verifyGoogleIdToken("sample-token-value", {
        allowedClientIds: ["test-web-client-id"],
        fetchImpl: unverifiedFetch,
      }),
    /verified/i,
  );
});
