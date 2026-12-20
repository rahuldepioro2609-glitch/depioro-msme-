export type ProviderCertStatus = "LIVE_READY" | "SANDBOX_OR_MOCK" | "NOT_CONFIGURED";

export interface ProviderCertItem {
  provider: string;
  status: ProviderCertStatus;
  missingVars: string[];
  notes: string;
}

export interface ProviderCertificationReport {
  readyForPublicLaunch: boolean;
  score: number;
  maxScore: number;
  providers: ProviderCertItem[];
}

export interface ProviderCertInput {
  metaAppId?: string;
  metaAppSecret?: string;
  whatsappProvider?: string;
  whatsappToken?: string;
  whatsappPhoneNumberId?: string;
  whatsappAppSecret?: string;
  googleClientId?: string;
  googleClientSecret?: string;
  googlePlacesKey?: string;
  razorpayKeyId?: string;
  razorpayKeySecret?: string;
  razorpayWebhookSecret?: string;
  stripeSecretKey?: string;
  stripeWebhookSecret?: string;
  resendApiKey?: string;
  geminiApiKey?: string;
  anthropicConfigured?: boolean;
}

export function evaluateProviderCertification(input: ProviderCertInput): ProviderCertificationReport {
  const providers: ProviderCertItem[] = [];

  // 1. Meta Social & WhatsApp Cloud
  const metaMissing: string[] = [];
  if (!input.metaAppId) metaMissing.push("META_APP_ID");
  if (!input.metaAppSecret) metaMissing.push("META_APP_SECRET");
  if (!input.whatsappToken) metaMissing.push("WHATSAPP_TOKEN");
  if (!input.whatsappPhoneNumberId) metaMissing.push("WHATSAPP_PHONE_NUMBER_ID");
  if (!input.whatsappAppSecret) metaMissing.push("WHATSAPP_APP_SECRET");
  providers.push({
    provider: "Meta (Social + WhatsApp Cloud)",
    status:
      metaMissing.length === 0 && input.whatsappProvider !== "mock"
        ? "LIVE_READY"
        : metaMissing.length < 5
          ? "SANDBOX_OR_MOCK"
          : "NOT_CONFIGURED",
    missingVars: metaMissing,
    notes: "Requires Meta App Review approval for pages_manage_posts, instagram_content_publish, and whatsapp_business_messaging.",
  });

  // 2. Google OAuth & GBP
  const googleMissing: string[] = [];
  if (!input.googleClientId) googleMissing.push("GOOGLE_CLIENT_ID");
  if (!input.googleClientSecret) googleMissing.push("GOOGLE_CLIENT_SECRET");
  if (!input.googlePlacesKey) googleMissing.push("GOOGLE_PLACES_API_KEY");
  providers.push({
    provider: "Google (OAuth + Business Profile + Places)",
    status: googleMissing.length === 0 ? "LIVE_READY" : googleMissing.length < 3 ? "SANDBOX_OR_MOCK" : "NOT_CONFIGURED",
    missingVars: googleMissing,
    notes: "Requires GBP API quota approval and OAuth consent screen verification.",
  });

  // 3. Razorpay Billing
  const rzpMissing: string[] = [];
  if (!input.razorpayKeyId) rzpMissing.push("RAZORPAY_KEY_ID");
  if (!input.razorpayKeySecret) rzpMissing.push("RAZORPAY_KEY_SECRET");
  if (!input.razorpayWebhookSecret) rzpMissing.push("RAZORPAY_WEBHOOK_SECRET");
  const isRzpLive = Boolean(input.razorpayKeyId?.startsWith("rzp_live_"));
  providers.push({
    provider: "Razorpay (INR Subscriptions & Top-Ups)",
    status: rzpMissing.length === 0 && isRzpLive ? "LIVE_READY" : rzpMissing.length < 3 ? "SANDBOX_OR_MOCK" : "NOT_CONFIGURED",
    missingVars: rzpMissing,
    notes: isRzpLive ? "Live key prefix detected." : "Using test key or unset; switch to rzp_live_ for production.",
  });

  // 4. Resend Transactional Email
  providers.push({
    provider: "Resend (Transactional Email)",
    status: input.resendApiKey ? "LIVE_READY" : "NOT_CONFIGURED",
    missingVars: input.resendApiKey ? [] : ["RESEND_API_KEY"],
    notes: "Verify SPF, DKIM, and DMARC records on sending domain.",
  });

  // 5. AI Provider
  const aiLive = Boolean(input.geminiApiKey || input.anthropicConfigured);
  providers.push({
    provider: "AI Inference (Gemini / Claude)",
    status: aiLive ? "LIVE_READY" : "SANDBOX_OR_MOCK",
    missingVars: aiLive ? [] : ["GEMINI_API_KEY or ANTHROPIC_API_KEY"],
    notes: aiLive ? "Live LLM provider key configured." : "Running deterministic mock fallback.",
  });

  const liveCount = providers.filter((p) => p.status === "LIVE_READY").length;
  const score = Math.round((liveCount / providers.length) * 100);

  return {
    readyForPublicLaunch: liveCount === providers.length,
    score,
    maxScore: 100,
    providers,
  };
}
