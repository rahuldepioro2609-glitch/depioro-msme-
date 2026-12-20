import "dotenv/config";
import { tryNormalizePhone } from "./lib/phone.js";

function env(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined) throw new Error(`Missing environment variable ${name}`);
  return value;
}

/**
 * The app's own public address. Hosting platforms tell us this themselves
 * (Render: RENDER_EXTERNAL_URL, Railway: RAILWAY_PUBLIC_DOMAIN), so WEB_URL is only needed for a custom domain.
 */
const platformUrl = process.env.RENDER_EXTERNAL_URL || (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : "");
const webUrl = env("WEB_URL", platformUrl || "http://localhost:5173").replace(/\/$/, "");
const isProd = env("NODE_ENV", "development") === "production";

export const config = {
  port: Number(env("PORT", "4000")),
  isProd,
  jwtSecret: env("JWT_SECRET"),
  webUrl,
  /** The host's own address (e.g. https://depioro.onrender.com); still works after a custom domain is added. */
  platformUrl,
  /** Folder for poster images. On a host, point it at a persistent disk so posters survive redeploys. */
  uploadDir: env("UPLOAD_DIR", "uploads"),
  corsOrigins: env("CORS_ORIGINS", "http://localhost:5173")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  /** Phone numbers of the Depioro team that may open the admin panel. Empty = nobody. */
  adminPhones: new Set(
    env("ADMIN_PHONES", "")
      .split(",")
      .map((s) => tryNormalizePhone(s))
      .filter((s): s is string => s !== null),
  ),
  smsProvider: env("SMS_PROVIDER", "mock"),
  whatsapp: {
    provider: env("WHATSAPP_PROVIDER", "mock"),
    token: env("WHATSAPP_TOKEN", ""),
    phoneNumberId: env("WHATSAPP_PHONE_NUMBER_ID", ""),
    apiVersion: env("WHATSAPP_API_VERSION", "v21.0"),
    templateName: env("WHATSAPP_TEMPLATE_NAME", ""),
    templateLang: env("WHATSAPP_TEMPLATE_LANG", "en"),
    appSecret: env("WHATSAPP_APP_SECRET", ""),
    webhookVerifyToken: env("WHATSAPP_WEBHOOK_VERIFY_TOKEN", ""),
  },
  voiceProvider: env("VOICE_PROVIDER", "mock"),
  twilio: {
    accountSid: env("TWILIO_ACCOUNT_SID", ""),
    authToken: env("TWILIO_AUTH_TOKEN", ""),
    fromNumber: env("TWILIO_FROM_NUMBER", ""),
  },
  automationCron: env("AUTOMATION_CRON", "*/15 * * * *"),
  workerEnabled: env("WORKER_ENABLED", "true").toLowerCase() !== "false",
  /** Public base URL of this API (used for poster image links that Facebook/Instagram must download). */
  // in production the API and the web app share one address
  publicApiUrl: env("PUBLIC_API_URL", isProd ? webUrl : `http://localhost:${process.env.PORT ?? "4000"}`).replace(/\/$/, ""),
  ai: {
    // "auto" = hybrid when both GEMINI_API_KEY & ANTHROPIC_API_KEY are set, else Gemini, else Claude, else templates
    provider: env("AI_PROVIDER", "auto"),
    geminiApiKey: env("GEMINI_API_KEY", ""),
    geminiModel: env("GEMINI_MODEL", "gemini-2.5-flash"),
    model: env("AI_MODEL", "claude-sonnet-4-5"),
    maxCallsPerHour: Number(env("AI_MAX_CALLS_PER_HOUR", "60")),
  },
  googlePlacesKey: env("GOOGLE_PLACES_API_KEY", ""),
  /** Google OAuth app (Google Cloud → APIs & Services → Credentials → OAuth client). Shared for GBP & Sign-In. */
  google: {
    clientId: env("GOOGLE_CLIENT_ID", ""),
    clientSecret: env("GOOGLE_CLIENT_SECRET", ""),
    redirectUri: env("GOOGLE_OAUTH_REDIRECT", ""), // default: {PUBLIC_API_URL}/api/google/oauth/callback
    authRedirectUri: env("GOOGLE_AUTH_REDIRECT", ""), // default: {PUBLIC_API_URL}/api/auth/google/callback
    mobileClientIds: env("GOOGLE_MOBILE_CLIENT_IDS", "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  },
  /** Key used to encrypt stored OAuth tokens (falls back to JWT_SECRET). */
  tokenKey: env("TOKEN_ENCRYPTION_KEY", "") || env("JWT_SECRET"),
  /** Optional previous encryption key kept temporarily during zero-downtime key rotation. */
  tokenKeyPrevious: env("TOKEN_ENCRYPTION_KEY_PREVIOUS", ""),
  social: {
    // mock = posts are only logged; meta = real Facebook Page + Instagram publishing
    provider: env("SOCIAL_PROVIDER", "mock"),
    graphVersion: env("META_GRAPH_VERSION", "v21.0"),
    metaAppId: env("META_APP_ID", ""),
    metaAppSecret: env("META_APP_SECRET", ""),
    metaRedirectUri: env("META_OAUTH_REDIRECT", ""), // default: {PUBLIC_API_URL}/api/meta-social/oauth/callback
  },
  razorpay: {
    keyId: env("RAZORPAY_KEY_ID", ""),
    keySecret: env("RAZORPAY_KEY_SECRET", ""),
    webhookSecret: env("RAZORPAY_WEBHOOK_SECRET", ""),
  },
  stripe: {
    secretKey: env("STRIPE_SECRET_KEY", ""),
    publishableKey: env("STRIPE_PUBLISHABLE_KEY", ""),
    webhookSecret: env("STRIPE_WEBHOOK_SECRET", ""),
  },
  email: {
    provider: env("EMAIL_PROVIDER", "auto"), // auto | resend | mock
    from: env("EMAIL_FROM", "DEPIORO AI <noreply@depioro.ai>"),
    replyTo: env("EMAIL_REPLY_TO", "support@depioro.ai"),
    resendApiKey: env("RESEND_API_KEY", ""),
  },
  redis: {
    url: env("REDIS_URL", ""),
    restUrl: env("UPSTASH_REDIS_REST_URL", "").replace(/\/$/, ""),
    restToken: env("UPSTASH_REDIS_REST_TOKEN", ""),
    keyPrefix: env("REDIS_KEY_PREFIX", "depioro:"),
  },
  storage: {
    endpoint: env("S3_ENDPOINT", "").replace(/\/$/, ""),
    region: env("S3_REGION", "auto"),
    bucket: env("S3_BUCKET", ""),
    accessKeyId: env("S3_ACCESS_KEY_ID", ""),
    secretAccessKey: env("S3_SECRET_ACCESS_KEY", ""),
    publicBaseUrl: env("S3_PUBLIC_BASE_URL", "").replace(/\/$/, ""),
  },
  observability: {
    serviceName: env("OTEL_SERVICE_NAME", "depioro-api"),
    otlpEndpoint: env("OTEL_EXPORTER_OTLP_ENDPOINT", "").replace(/\/$/, ""),
    sentryDsn: env("SENTRY_DSN", ""),
    metricsToken: env("METRICS_TOKEN", ""),
  },
};

export function activeAiProvider(): "hybrid" | "gemini" | "claude" | "mock" {
  const hasGemini = Boolean(config.ai.geminiApiKey);
  const hasClaude = Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
  const p = config.ai.provider.toLowerCase();
  if (p === "mock") return "mock";
  if (p === "gemini") return hasGemini ? "gemini" : "mock";
  if (p === "claude") return hasClaude ? "claude" : "mock";
  if (p === "hybrid") {
    if (hasGemini && hasClaude) return "hybrid";
    if (hasClaude) return "claude";
    if (hasGemini) return "gemini";
    return "mock";
  }
  if (hasGemini && hasClaude) return "hybrid";
  if (hasGemini) return "gemini";
  if (hasClaude) return "claude";
  return "mock";
}

export const aiLive = () => activeAiProvider() !== "mock";

if (config.isProd && config.jwtSecret.length < 32) {
  throw new Error("JWT_SECRET must be at least 32 characters in production");
}
