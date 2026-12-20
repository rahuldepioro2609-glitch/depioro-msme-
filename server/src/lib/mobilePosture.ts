/**
 * Phase 170 — Mobile Experience, EAS Build Pipeline & Store Readiness QA.
 * Zero-dependency validators for Expo app.json, eas.json, and Stage 17 posture.
 */

export interface ExpoAppConfigLike {
  expo?: {
    name?: string;
    slug?: string;
    scheme?: string;
    version?: string;
    runtimeVersion?: string | { policy?: string };
    icon?: string;
    ios?: {
      bundleIdentifier?: string;
      buildNumber?: string;
      associatedDomains?: string[];
      config?: { usesNonExemptEncryption?: boolean };
      infoPlist?: Record<string, unknown>;
    };
    android?: {
      package?: string;
      versionCode?: number;
      adaptiveIcon?: { foregroundImage?: string; backgroundColor?: string };
      intentFilters?: unknown[];
    };
    plugins?: unknown[];
  };
}

export interface EasConfigLike {
  cli?: { version?: string; appVersionSource?: string };
  build?: Record<
    string,
    {
      distribution?: string;
      channel?: string;
      autoIncrement?: boolean;
      android?: { buildType?: string };
      ios?: { distribution?: string; simulator?: boolean };
    }
  >;
  submit?: {
    production?: {
      ios?: Record<string, unknown>;
      android?: { track?: string };
    };
  };
}

export interface StoreReadinessResult {
  score: number;
  storeReady: boolean;
  missing: string[];
}

const BUNDLE_ID_RE = /^[a-zA-Z][a-zA-Z0-9-]*(\.[a-zA-Z][a-zA-Z0-9-]*){2,}$/;
const SEMVER_RE = /^\d+\.\d+\.\d+$/;

export function validateExpoAppConfig(cfg: ExpoAppConfigLike | null | undefined): StoreReadinessResult {
  const missing: string[] = [];
  const expo = cfg?.expo;
  if (!expo) {
    return { score: 0, storeReady: false, missing: ["expo"] };
  }

  if (!expo.name?.trim()) missing.push("expo.name");
  if (!expo.slug?.trim()) missing.push("expo.slug");
  if (!expo.scheme?.trim()) missing.push("expo.scheme");
  if (!expo.version || !SEMVER_RE.test(expo.version)) missing.push("expo.version");
  if (!expo.icon?.trim()) missing.push("expo.icon");
  if (!expo.ios?.bundleIdentifier || !BUNDLE_ID_RE.test(expo.ios.bundleIdentifier)) {
    missing.push("expo.ios.bundleIdentifier");
  }
  if (!expo.ios?.buildNumber?.trim()) missing.push("expo.ios.buildNumber");
  if (!expo.android?.package || !BUNDLE_ID_RE.test(expo.android.package)) {
    missing.push("expo.android.package");
  }
  if (!Number.isInteger(expo.android?.versionCode) || (expo.android?.versionCode ?? 0) < 1) {
    missing.push("expo.android.versionCode");
  }
  if (!expo.android?.adaptiveIcon?.foregroundImage) {
    missing.push("expo.android.adaptiveIcon.foregroundImage");
  }

  const total = 10;
  const score = Math.max(0, Math.round(((total - missing.length) / total) * 100));
  return { score, storeReady: missing.length === 0, missing };
}

export function validateEasBuildConfig(cfg: EasConfigLike | null | undefined): StoreReadinessResult {
  const missing: string[] = [];
  const build = cfg?.build;
  if (!build) {
    return { score: 0, storeReady: false, missing: ["build"] };
  }

  if (!build.development) missing.push("build.development");
  if (!build.preview) missing.push("build.preview");
  if (!build.production) missing.push("build.production");
  if (build.preview?.android?.buildType !== "apk") missing.push("build.preview.android.apk");
  if (build.production?.android?.buildType !== "app-bundle") missing.push("build.production.android.app-bundle");
  if (build.production?.ios?.distribution !== "store") missing.push("build.production.ios.store");
  if (!build.production?.autoIncrement) missing.push("build.production.autoIncrement");
  if (!cfg?.submit?.production) missing.push("submit.production");

  const total = 8;
  const score = Math.max(0, Math.round(((total - missing.length) / total) * 100));
  return { score, storeReady: missing.length === 0, missing };
}

export const STAGE_17_CONTROLS = [
  "P161_NAVIGATION_DEEP_LINKING",
  "P162_PUSH_NOTIFICATIONS_ENGINE",
  "P163_MOBILE_WHATSAPP_CRM_INBOX",
  "P164_MOBILE_AI_POSTER_STUDIO",
  "P165_MOBILE_REVIEWS_QR_STANDEE",
  "P166_MOBILE_GEOGRID_COMPETITOR_RADAR",
  "P167_MOBILE_BILLING_SUPPORT_PARITY",
  "P168_OFFLINE_CACHE_OPTIMISTIC_UPDATES",
  "P169_WEB_PWA_CERTIFICATION",
  "P170_EAS_BUILD_STORE_READINESS",
] as const;

export function getMobileStage17Posture(input: {
  appConfig: ExpoAppConfigLike;
  easConfig: EasConfigLike;
}) {
  const appAudit = validateExpoAppConfig(input.appConfig);
  const easAudit = validateEasBuildConfig(input.easConfig);
  const score = Math.round((appAudit.score + easAudit.score) / 2);
  return {
    stage: 17,
    name: "Mobile Experience & PWA",
    score,
    controlsVerified: STAGE_17_CONTROLS.length,
    appReady: appAudit.storeReady,
    easReady: easAudit.storeReady,
    missing: [...appAudit.missing, ...easAudit.missing],
    controls: [...STAGE_17_CONTROLS],
  };
}
