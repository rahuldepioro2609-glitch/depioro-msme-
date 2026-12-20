import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  getMobileStage17Posture,
  STAGE_17_CONTROLS,
  validateEasBuildConfig,
  validateExpoAppConfig,
  type EasConfigLike,
  type ExpoAppConfigLike,
} from "./mobilePosture.js";

function readJson<T>(relativeFromRepo: string): T {
  const full = path.resolve(process.cwd(), "..", relativeFromRepo);
  return JSON.parse(fs.readFileSync(full, "utf8")) as T;
}

describe("mobilePosture (Phase 170 — Stage 17 QA)", () => {
  it("validates the live mobile/app.json for iOS App Store & Google Play readiness", () => {
    const appJson = readJson<ExpoAppConfigLike>("mobile/app.json");
    const result = validateExpoAppConfig(appJson);
    assert.equal(result.storeReady, true);
    assert.equal(result.score, 100);
    assert.deepEqual(result.missing, []);
  });

  it("validates the live mobile/eas.json build and submit pipeline", () => {
    const easJson = readJson<EasConfigLike>("mobile/eas.json");
    const result = validateEasBuildConfig(easJson);
    assert.equal(result.storeReady, true);
    assert.equal(result.score, 100);
    assert.deepEqual(result.missing, []);
  });

  it("flags invalid bundle identifiers, missing versionCode, and non-store production builds", () => {
    const badApp = validateExpoAppConfig({
      expo: { name: "Demo", version: "1.0", ios: { bundleIdentifier: "bad" }, android: { package: "bad", versionCode: 0 } },
    });
    assert.equal(badApp.storeReady, false);
    assert.ok(badApp.missing.includes("expo.version"));
    assert.ok(badApp.missing.includes("expo.ios.bundleIdentifier"));
    assert.ok(badApp.missing.includes("expo.android.package"));
    assert.ok(badApp.missing.includes("expo.android.versionCode"));

    const badEas = validateEasBuildConfig({
      build: { production: { android: { buildType: "apk" }, ios: { distribution: "internal" } } },
    });
    assert.equal(badEas.storeReady, false);
    assert.ok(badEas.missing.includes("build.development"));
    assert.ok(badEas.missing.includes("build.preview"));
    assert.ok(badEas.missing.includes("build.production.android.app-bundle"));
    assert.ok(badEas.missing.includes("build.production.ios.store"));
    assert.ok(badEas.missing.includes("submit.production"));
  });

  it("reports 100/100 Stage 17 posture across all 10 controls", () => {
    const appJson = readJson<ExpoAppConfigLike>("mobile/app.json");
    const easJson = readJson<EasConfigLike>("mobile/eas.json");
    const posture = getMobileStage17Posture({ appConfig: appJson, easConfig: easJson });
    assert.equal(posture.stage, 17);
    assert.equal(posture.score, 100);
    assert.equal(posture.controlsVerified, STAGE_17_CONTROLS.length);
    assert.equal(posture.appReady, true);
    assert.equal(posture.easReady, true);
    assert.deepEqual(posture.missing, []);
  });
});
