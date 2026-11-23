import "dotenv/config";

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
  smsProvider: env("SMS_PROVIDER", "mock"),
  /** How login OTPs are sent: sms (SMS_PROVIDER) or whatsapp (Meta authentication template) */
  otpChannel: env("OTP_CHANNEL", "sms") === "whatsapp" ? ("whatsapp" as const) : ("sms" as const),
  whatsapp: {
    provider: env("WHATSAPP_PROVIDER", "mock"),
    token: env("WHATSAPP_TOKEN", ""),
    phoneNumberId: env("WHATSAPP_PHONE_NUMBER_ID", ""),
    apiVersion: env("WHATSAPP_API_VERSION", "v21.0"),
    templateName: env("WHATSAPP_TEMPLATE_NAME", ""),
    templateLang: env("WHATSAPP_TEMPLATE_LANG", "en"),
    // Approved template of category AUTHENTICATION with a "Copy code" button, used for login OTPs
    otpTemplate: env("WHATSAPP_OTP_TEMPLATE", "depioro_login_otp"),
    otpTemplateLang: env("WHATSAPP_OTP_TEMPLATE_LANG", "en"),
  },
  voiceProvider: env("VOICE_PROVIDER", "mock"),
  twilio: {
    accountSid: env("TWILIO_ACCOUNT_SID", ""),
    authToken: env("TWILIO_AUTH_TOKEN", ""),
    fromNumber: env("TWILIO_FROM_NUMBER", ""),
  },
  automationCron: env("AUTOMATION_CRON", "*/15 * * * *"),
  /** Public base URL of this API (used for poster image links that Facebook/Instagram must download). */
  // in production the API and the web app share one address
  publicApiUrl: env("PUBLIC_API_URL", isProd ? webUrl : `http://localhost:${process.env.PORT ?? "4000"}`).replace(/\/$/, ""),
  ai: {
    // auto | claude | groq | mock
    // "auto" = Claude when ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN is set, else Groq when GROQ_API_KEY is set, else built-in templates
    provider: env("AI_PROVIDER", "auto"),
    // empty = the provider's default model (see aiModel below)
    model: env("AI_MODEL", ""),
    maxCallsPerHour: Number(env("AI_MAX_CALLS_PER_HOUR", "60")),
    // Groq (free tier, OpenAI-compatible API): https://console.groq.com/keys
    groqKey: env("GROQ_API_KEY", ""),
    groqBaseUrl: env("GROQ_BASE_URL", "https://api.groq.com/openai/v1").replace(/\/$/, ""),
  },
  googlePlacesKey: env("GOOGLE_PLACES_API_KEY", ""),
  /** Google Business Profile OAuth app (Google Cloud → APIs & Services → Credentials → OAuth client, type "Web application"). */
  google: {
    clientId: env("GOOGLE_CLIENT_ID", ""),
    clientSecret: env("GOOGLE_CLIENT_SECRET", ""),
    redirectUri: env("GOOGLE_OAUTH_REDIRECT", ""), // default: {PUBLIC_API_URL}/api/google/oauth/callback
  },
  /** Key used to encrypt stored OAuth tokens (falls back to JWT_SECRET). */
  tokenKey: env("TOKEN_ENCRYPTION_KEY", "") || env("JWT_SECRET"),
  social: {
    // mock = posts are only logged; meta = real Facebook Page + Instagram publishing
    provider: env("SOCIAL_PROVIDER", "mock"),
    graphVersion: env("META_GRAPH_VERSION", "v21.0"),
  },
};

export type AiProvider = "claude" | "groq" | "mock";

/** Which AI engine answers: an explicit AI_PROVIDER wins, otherwise the first key that is set. */
export function aiProvider(): AiProvider {
  const p = config.ai.provider;
  if (p === "claude" || p === "groq" || p === "mock") return p;
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) return "claude";
  if (config.ai.groqKey) return "groq";
  return "mock";
}

const DEFAULT_MODEL: Record<AiProvider, string> = { claude: "claude-opus-5-5", groq: "openai/gpt-oss-120b", mock: "templates" };
export const aiModel = () => config.ai.model || DEFAULT_MODEL[aiProvider()];

export const aiLive = () => aiProvider() !== "mock";

if (config.isProd && config.jwtSecret.length < 32) {
  throw new Error("JWT_SECRET must be at least 32 characters in production");
}
