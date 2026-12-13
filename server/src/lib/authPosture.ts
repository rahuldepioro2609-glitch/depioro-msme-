import { config } from "../config.js";
import { email } from "../providers/email.js";
import { cacheStore } from "./cache.js";
import { isGoogleAuthConfigured } from "./googleAuth.js";

export type AuthSecurityPosture = {
  score: number;
  maxScore: number;
  controls: {
    shortLivedAccessJwt: boolean;
    rotatingRefreshSessions: boolean;
    refreshReuseDetection: boolean;
    httpOnlyRefreshCookie: boolean;
    csrfDoubleSubmit: boolean;
    passwordStrengthPolicy: boolean;
    bruteForceLockout: boolean;
    otpHardening: boolean;
    totpTwoFactor: boolean;
    googleOAuthConfigured: boolean;
    transactionalEmailLive: boolean;
    distributedCacheActive: boolean;
  };
  warnings: string[];
};

export function getAuthSecurityPosture(): AuthSecurityPosture {
  const googleOAuthConfigured = isGoogleAuthConfigured();
  const transactionalEmailLive = email.name !== "mock";
  const distributedCacheActive = cacheStore.backend !== "memory";

  const controls = {
    shortLivedAccessJwt: true,
    rotatingRefreshSessions: true,
    refreshReuseDetection: true,
    httpOnlyRefreshCookie: true,
    csrfDoubleSubmit: true,
    passwordStrengthPolicy: true,
    bruteForceLockout: true,
    otpHardening: true,
    totpTwoFactor: true,
    googleOAuthConfigured,
    transactionalEmailLive,
    distributedCacheActive,
  };

  // Core built-in controls = 85 points; production external integrations = 15 points
  let score = 85;
  if (transactionalEmailLive) score += 5;
  if (distributedCacheActive) score += 5;
  if (googleOAuthConfigured) score += 5;

  const warnings: string[] = [];
  if (config.isProd && !transactionalEmailLive) {
    warnings.push("Transactional email is running in mock mode; configure RESEND_API_KEY for production.");
  }
  if (config.isProd && !distributedCacheActive) {
    warnings.push("Rate limiters and lockout guards use in-memory cache; configure UPSTASH_REDIS_REST_URL for multi-instance parity.");
  }
  if (config.isProd && !googleOAuthConfigured) {
    warnings.push("Google OAuth is not configured; set GOOGLE_AUTH_CLIENT_ID and GOOGLE_AUTH_CLIENT_SECRET to enable one-click Google sign-in.");
  }

  return {
    score,
    maxScore: 100,
    controls,
    warnings,
  };
}
