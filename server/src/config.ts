import "dotenv/config";

function env(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export const config = {
  port: Number(env("PORT", "4000")),
  isProd: env("NODE_ENV", "development") === "production",
  jwtSecret: env("JWT_SECRET"),
  webUrl: env("WEB_URL", "http://localhost:5173").replace(/\/$/, ""),
  corsOrigins: env("CORS_ORIGINS", "http://localhost:5173")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  smsProvider: env("SMS_PROVIDER", "mock"),
  whatsapp: {
    provider: env("WHATSAPP_PROVIDER", "mock"),
    token: env("WHATSAPP_TOKEN", ""),
    phoneNumberId: env("WHATSAPP_PHONE_NUMBER_ID", ""),
    apiVersion: env("WHATSAPP_API_VERSION", "v21.0"),
    templateName: env("WHATSAPP_TEMPLATE_NAME", ""),
    templateLang: env("WHATSAPP_TEMPLATE_LANG", "en"),
  },
  voiceProvider: env("VOICE_PROVIDER", "mock"),
  twilio: {
    accountSid: env("TWILIO_ACCOUNT_SID", ""),
    authToken: env("TWILIO_AUTH_TOKEN", ""),
    fromNumber: env("TWILIO_FROM_NUMBER", ""),
  },
  automationCron: env("AUTOMATION_CRON", "*/15 * * * *"),
};

if (config.isProd && config.jwtSecret.length < 32) {
  throw new Error("JWT_SECRET must be at least 32 characters in production");
}
