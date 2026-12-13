import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  classifyGbpError,
  computeGbpConnectionState,
  consumeGbpStateNonce,
  createGbpOAuthState,
  filterGbpLocations,
  verifyGbpOAuthState,
} from "./gbpLifecycle.js";

describe("gbpLifecycle", () => {
  it("signs, verifies, and enforces single-use consumption of GBP OAuth state tokens", async () => {
    const { state, nonce } = createGbpOAuthState("biz_123", "user_456");
    const parsed = verifyGbpOAuthState(state);
    assert.ok(parsed);
    assert.equal(parsed.bid, "biz_123");
    assert.equal(parsed.uid, "user_456");
    assert.equal(parsed.nonce, nonce);

    assert.equal(await consumeGbpStateNonce(nonce), true);
    assert.equal(await consumeGbpStateNonce(nonce), false);
    assert.equal(verifyGbpOAuthState("tampered.jwt.token"), null);
  });

  it("classifies Google OAuth and API errors accurately for reconnect guidance", () => {
    const revoked = classifyGbpError(new Error("Google sign-in failed: invalid_grant"));
    assert.equal(revoked.code, "TOKEN_REVOKED");
    assert.equal(revoked.reconnectRequired, true);

    const quota = classifyGbpError(new Error("HTTP 429 quota exceeded"));
    assert.equal(quota.code, "QUOTA_EXCEEDED");
    assert.equal(quota.reconnectRequired, false);

    const denied = classifyGbpError(new Error("Google denied access: 403"));
    assert.equal(denied.code, "API_ACCESS_DENIED");
    assert.equal(denied.reconnectRequired, false);
  });

  it("computes canonical GBP connection states across setup lifecycle", () => {
    assert.equal(
      computeGbpConnectionState({ configured: false, hasRefreshToken: false, hasLocation: false }),
      "NOT_CONFIGURED",
    );
    assert.equal(
      computeGbpConnectionState({ configured: true, hasRefreshToken: false, hasLocation: false }),
      "NOT_CONNECTED",
    );
    assert.equal(
      computeGbpConnectionState({ configured: true, hasRefreshToken: true, hasLocation: false }),
      "NEEDS_LOCATION",
    );
    assert.equal(
      computeGbpConnectionState({ configured: true, hasRefreshToken: true, hasLocation: true, tokenRevoked: true }),
      "TOKEN_EXPIRED",
    );
    assert.equal(
      computeGbpConnectionState({ configured: true, hasRefreshToken: true, hasLocation: true }),
      "CONNECTED",
    );
  });

  it("filters multi-location GBP lists across title, address, and account name", () => {
    const sample = [
      {
        account: "accounts/1",
        accountName: "Depioro Group",
        location: "locations/101",
        title: "Depioro Cafe Vijay Nagar",
        address: "AB Road, Indore, 452010",
        placeId: "ChIJ_1",
        mapsUri: null,
      },
      {
        account: "accounts/1",
        accountName: "Depioro Group",
        location: "locations/102",
        title: "Depioro Roastery Palasia",
        address: "MG Road, Indore, 452001",
        placeId: "ChIJ_2",
        mapsUri: null,
      },
    ];

    assert.equal(filterGbpLocations(sample, "").length, 2);
    assert.equal(filterGbpLocations(sample, "palasia").length, 1);
    assert.equal(filterGbpLocations(sample, "452010")[0]?.location, "locations/101");
    assert.equal(filterGbpLocations(sample, "mumbai").length, 0);
  });
});
