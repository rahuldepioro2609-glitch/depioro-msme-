import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  classifyServiceWorkerRequest,
  hasIconSize,
  shouldShowInstallPrompt,
  validatePwaManifest,
  type PwaManifestSpec,
} from "./pwaManifest.js";

const VALID_MANIFEST: PwaManifestSpec = {
  name: "DEPIORO AI — Local Business Growth OS",
  short_name: "DEPIORO AI",
  start_url: "/",
  scope: "/",
  display: "standalone",
  theme_color: "#10172d",
  background_color: "#f8fafc",
  icons: [
    { src: "/brand/pwa-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/brand/pwa-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
  ],
};

describe("pwaManifest (Phase 169)", () => {
  it("validates a complete installable PWA manifest with 100 score", () => {
    const res = validatePwaManifest(VALID_MANIFEST);
    assert.equal(res.score, 100);
    assert.equal(res.installable, true);
    assert.deepEqual(res.missing, []);
    assert.equal(res.has192Icon, true);
    assert.equal(res.has512Icon, true);
    assert.equal(res.hasMaskableIcon, true);
  });

  it("flags missing icons, bad colors, and browser display mode", () => {
    const res = validatePwaManifest({
      name: "Demo",
      short_name: "Demo",
      start_url: "/",
      scope: "/",
      display: "browser",
      theme_color: "blue",
      background_color: "#ffffff",
      icons: [{ src: "/brand/favicon.png", sizes: "64x64", type: "image/png" }],
    });
    assert.equal(res.installable, false);
    assert.ok(res.missing.includes("display"));
    assert.ok(res.missing.includes("theme_color"));
    assert.ok(res.missing.includes("icon:192x192"));
    assert.ok(res.missing.includes("icon:512x512"));
    assert.ok(res.missing.includes("icon:maskable"));
    assert.equal(hasIconSize(VALID_MANIFEST.icons, "512x512"), true);
    assert.equal(hasIconSize(VALID_MANIFEST.icons, "256x256"), false);
  });

  it("classifies Service Worker fetch strategies safely", () => {
    assert.equal(
      classifyServiceWorkerRequest({ method: "GET", pathname: "/api/billing/overview", sameOrigin: true }),
      "NETWORK_ONLY",
    );
    assert.equal(
      classifyServiceWorkerRequest({ method: "POST", pathname: "/assets/app.js", sameOrigin: true }),
      "NETWORK_ONLY",
    );
    assert.equal(
      classifyServiceWorkerRequest({ method: "GET", pathname: "/assets/index-abc.js", sameOrigin: true }),
      "CACHE_FIRST",
    );
    assert.equal(
      classifyServiceWorkerRequest({ method: "GET", pathname: "/brand/pwa-192.png", sameOrigin: true }),
      "STALE_WHILE_REVALIDATE",
    );
    assert.equal(
      classifyServiceWorkerRequest({ method: "GET", pathname: "/reviews", mode: "navigate", sameOrigin: true }),
      "NAVIGATION_FALLBACK",
    );
    assert.equal(
      classifyServiceWorkerRequest({ method: "GET", pathname: "/foo.png", sameOrigin: false }),
      "NETWORK_ONLY",
    );
  });

  it("gates install prompt visibility by standalone mode, dismissal cooldown, and platform", () => {
    const t0 = 1_700_000_000_000;
    assert.equal(
      shouldShowInstallPrompt({ standalone: true, dismissedAt: null, hasDeferredPrompt: true, isIosSafari: false, now: t0 }),
      false,
    );
    assert.equal(
      shouldShowInstallPrompt({ standalone: false, dismissedAt: null, hasDeferredPrompt: true, isIosSafari: false, now: t0 }),
      true,
    );
    assert.equal(
      shouldShowInstallPrompt({ standalone: false, dismissedAt: t0 - 1_000, hasDeferredPrompt: true, isIosSafari: false, now: t0 }),
      false,
    );
    assert.equal(
      shouldShowInstallPrompt({ standalone: false, dismissedAt: null, hasDeferredPrompt: false, isIosSafari: true, now: t0 }),
      true,
    );
  });
});
