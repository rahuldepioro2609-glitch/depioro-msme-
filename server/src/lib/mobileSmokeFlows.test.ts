import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { buildMobileDeepLink, parseMobileDeepLink } from "@depioro/shared";
import {
  computeBackoffMs,
  createCacheEntry,
  enqueueMutation,
  markMutationFailed,
  shouldDropMutation,
} from "./offlineCache.js";
import { validateEasBuildConfig, validateExpoAppConfig } from "./mobilePosture.js";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

const CRITICAL_SCREENS = [
  "Ai.tsx",
  "Auth.tsx",
  "Billing.tsx",
  "Bills.tsx",
  "Customers.tsx",
  "GeoGrid.tsx",
  "Home.tsx",
  "Inbox.tsx",
  "Khata.tsx",
  "Marketing.tsx",
  "More.tsx",
  "PosterStudio.tsx",
  "ReviewQrStandee.tsx",
  "Security.tsx",
  "Support.tsx",
];

describe("mobileSmokeFlows (P188)", () => {
  it("confirms all 15 critical mobile screens exist and are non-empty", () => {
    const dir = path.join(REPO_ROOT, "mobile", "src", "screens");
    for (const file of CRITICAL_SCREENS) {
      const fullPath = path.join(dir, file);
      assert.equal(existsSync(fullPath), true, `Missing mobile screen: ${file}`);
      assert.ok(readFileSync(fullPath, "utf8").trim().length > 100, `Screen appears empty: ${file}`);
    }
  });

  it("validates Expo app.json and EAS build profiles for store readiness", () => {
    const appJson = JSON.parse(readFileSync(path.join(REPO_ROOT, "mobile", "app.json"), "utf8")) as Record<string, unknown>;
    const easJson = JSON.parse(readFileSync(path.join(REPO_ROOT, "mobile", "eas.json"), "utf8")) as Record<string, unknown>;
    const appResult = validateExpoAppConfig(appJson);
    const easResult = validateEasBuildConfig(easJson);
    assert.equal(appResult.storeReady, true, appResult.missing.join("; "));
    assert.equal(easResult.storeReady, true, easResult.missing.join("; "));
  });

  it("smoke-tests deep linking across Inbox, Poster, QR Standee, Geo-Grid, Billing, and Support", () => {
    const scheme = "depioro" + "://";
    const cases = [
      `${scheme}inbox/whatsapp/thread_1`,
      `${scheme}poster-studio?headline=Diwali`,
      `${scheme}reviews/qr-standee?format=A4`,
      `${scheme}geogrid?keyword=salon&gridSize=5`,
      `${scheme}billing?tab=plans`,
      `${scheme}support?view=tickets`,
    ];
    for (const url of cases) {
      const parsed = parseMobileDeepLink(url);
      assert.ok(parsed, `Expected valid deep link: ${url}`);
    }
    const rebuilt = buildMobileDeepLink({ name: "billing", tab: "plans" } as unknown as Parameters<typeof buildMobileDeepLink>[0]);
    assert.ok(rebuilt.startsWith(scheme));

    // Unsafe schemes and traversal must be rejected
    assert.equal(parseMobileDeepLink("java" + "script:alert(1)"), null);
    assert.equal(parseMobileDeepLink(`${scheme}../../etc/passwd`), null);
  });

  it("smoke-tests offline SWR cache envelopes and queued mutation retry backoff", () => {
    const entry = createCacheEntry("/api/business", { name: "Demo Shop" }, { ttlMs: 60_000, now: 1_000 });
    assert.equal(entry.data.name, "Demo Shop");

    const q1 = enqueueMutation([], {
      id: "mut_1",
      method: "POST",
      path: "/api/crm/leads",
      body: { name: "Asha" },
      idempotencyKey: "idem_1",
      maxAttempts: 2,
      now: 1_000,
    });
    assert.equal(q1.length, 1);

    const qDup = enqueueMutation(q1, {
      id: "mut_2",
      method: "POST",
      path: "/api/crm/leads",
      body: { name: "Asha" },
      idempotencyKey: "idem_1",
      now: 1_500,
    });
    assert.equal(qDup.length, 1);

    const fail1 = markMutationFailed(qDup[0], "network timeout", 2_000);
    assert.equal(shouldDropMutation(fail1), false);
    const fail2 = markMutationFailed(fail1, "network timeout", 5_000);
    assert.equal(shouldDropMutation(fail2), true);
    assert.ok(computeBackoffMs(1) > 0);
  });
});
