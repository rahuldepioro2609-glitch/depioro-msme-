/**
 * Phase 169 — Web PWA Certification Engine.
 * Zero-dependency validators and routing rules for Web App Manifest,
 * Service Worker caching strategies, and installability readiness checks.
 */

export interface PwaIconSpec {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}

export interface PwaShortcutSpec {
  name: string;
  short_name?: string;
  url: string;
  icons?: PwaIconSpec[];
}

export interface PwaManifestSpec {
  name: string;
  short_name: string;
  start_url: string;
  scope: string;
  display: "standalone" | "fullscreen" | "minimal-ui" | "browser";
  theme_color: string;
  background_color: string;
  description?: string;
  icons: PwaIconSpec[];
  shortcuts?: PwaShortcutSpec[];
}

export type SwCacheStrategy = "NETWORK_ONLY" | "CACHE_FIRST" | "STALE_WHILE_REVALIDATE" | "NAVIGATION_FALLBACK";

export interface PwaAuditResult {
  score: number;
  installable: boolean;
  missing: string[];
  has192Icon: boolean;
  has512Icon: boolean;
  hasMaskableIcon: boolean;
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function hasIconSize(icons: PwaIconSpec[], targetSize: string): boolean {
  return icons.some((icon) => icon.sizes.split(/\s+/).includes(targetSize) && icon.src.startsWith("/"));
}

export function validatePwaManifest(manifest: Partial<PwaManifestSpec> | null | undefined): PwaAuditResult {
  const missing: string[] = [];
  if (!manifest) {
    return {
      score: 0,
      installable: false,
      missing: ["manifest"],
      has192Icon: false,
      has512Icon: false,
      hasMaskableIcon: false,
    };
  }

  if (!manifest.name?.trim()) missing.push("name");
  if (!manifest.short_name?.trim()) missing.push("short_name");
  if (!manifest.start_url?.startsWith("/")) missing.push("start_url");
  if (!manifest.scope?.startsWith("/")) missing.push("scope");
  if (!manifest.display || !["standalone", "fullscreen", "minimal-ui"].includes(manifest.display)) missing.push("display");
  if (!manifest.theme_color || !HEX_COLOR_RE.test(manifest.theme_color)) missing.push("theme_color");
  if (!manifest.background_color || !HEX_COLOR_RE.test(manifest.background_color)) missing.push("background_color");

  const icons = Array.isArray(manifest.icons) ? manifest.icons : [];
  const has192Icon = hasIconSize(icons, "192x192");
  const has512Icon = hasIconSize(icons, "512x512");
  const hasMaskableIcon = icons.some((icon) => (icon.purpose ?? "").split(/\s+/).includes("maskable"));

  if (!has192Icon) missing.push("icon:192x192");
  if (!has512Icon) missing.push("icon:512x512");
  if (!hasMaskableIcon) missing.push("icon:maskable");

  const totalChecks = 10;
  const score = Math.max(0, Math.round(((totalChecks - missing.length) / totalChecks) * 100));
  const installable =
    Boolean(manifest.name?.trim()) &&
    Boolean(manifest.short_name?.trim()) &&
    Boolean(manifest.start_url?.startsWith("/")) &&
    manifest.display !== "browser" &&
    has192Icon &&
    has512Icon;

  return { score, installable, missing, has192Icon, has512Icon, hasMaskableIcon };
}

/**
 * Classifies a request into its Service Worker cache strategy.
 * API and non-GET requests are strictly NETWORK_ONLY so auth/billing data is never stale-served.
 */
export function classifyServiceWorkerRequest(input: {
  method: string;
  pathname: string;
  mode?: string;
  sameOrigin: boolean;
}): SwCacheStrategy {
  if (input.method.toUpperCase() !== "GET" || !input.sameOrigin) return "NETWORK_ONLY";
  if (input.pathname.startsWith("/api/") || input.pathname === "/api") return "NETWORK_ONLY";
  if (input.mode === "navigate") return "NAVIGATION_FALLBACK";
  if (input.pathname.startsWith("/assets/")) return "CACHE_FIRST";
  if (/\.(png|jpg|jpeg|webp|svg|ico|woff2?|css|js|webmanifest)$/i.test(input.pathname)) {
    return "STALE_WHILE_REVALIDATE";
  }
  return "NETWORK_ONLY";
}

export function shouldShowInstallPrompt(state: {
  standalone: boolean;
  dismissedAt: number | null;
  now?: number;
  cooldownMs?: number;
  hasDeferredPrompt: boolean;
  isIosSafari: boolean;
}): boolean {
  if (state.standalone) return false;
  if (!state.hasDeferredPrompt && !state.isIosSafari) return false;
  const now = state.now ?? Date.now();
  const cooldownMs = state.cooldownMs ?? 7 * 24 * 60 * 60 * 1000;
  if (state.dismissedAt && now - state.dismissedAt < cooldownMs) return false;
  return true;
}
