export interface EdgeWafRule {
  id: string;
  pathPrefix: string;
  action: "RATE_LIMIT" | "BYPASS_BOT_CHALLENGE" | "BLOCK_EXTERNAL";
  limitPerWindow?: number;
  windowSeconds?: number;
  reason: string;
}

export const EDGE_TLS_POLICY = {
  sslMode: "FULL_STRICT",
  minTlsVersion: "1.2",
  tls13Enabled: true,
  hstsMaxAgeSeconds: 31_536_000,
  hstsIncludeSubDomains: true,
  hstsPreload: true,
} as const;

export const EDGE_WAF_RULES: readonly EdgeWafRule[] = [
  {
    id: "edge_auth_rate_limit",
    pathPrefix: "/api/auth",
    action: "RATE_LIMIT",
    limitPerWindow: 30,
    windowSeconds: 900,
    reason: "Mitigate credential stuffing and OTP flooding at the edge",
  },
  {
    id: "edge_public_rate_limit",
    pathPrefix: "/api/public",
    action: "RATE_LIMIT",
    limitPerWindow: 120,
    windowSeconds: 60,
    reason: "Protect public storefronts, funnels, and audit links",
  },
  {
    id: "edge_webhook_razorpay",
    pathPrefix: "/api/billing/webhook",
    action: "BYPASS_BOT_CHALLENGE",
    reason: "Allow HMAC-signed Razorpay webhook deliveries",
  },
  {
    id: "edge_webhook_stripe",
    pathPrefix: "/api/billing/stripe/webhook",
    action: "BYPASS_BOT_CHALLENGE",
    reason: "Allow HMAC-signed Stripe webhook deliveries",
  },
  {
    id: "edge_webhook_whatsapp",
    pathPrefix: "/api/webhooks/whatsapp",
    action: "BYPASS_BOT_CHALLENGE",
    reason: "Allow HMAC-signed Meta WhatsApp webhook deliveries",
  },
  {
    id: "edge_metrics_lock",
    pathPrefix: "/api/metrics",
    action: "BLOCK_EXTERNAL",
    reason: "Restrict Prometheus scrape endpoint from anonymous edge traffic",
  },
] as const;

export function getEdgeWafPolicySummary() {
  return {
    tls: EDGE_TLS_POLICY,
    ruleCount: EDGE_WAF_RULES.length,
    rateLimitRules: EDGE_WAF_RULES.filter((r) => r.action === "RATE_LIMIT").length,
    webhookBypassRules: EDGE_WAF_RULES.filter((r) => r.action === "BYPASS_BOT_CHALLENGE").length,
    blockedExternalRules: EDGE_WAF_RULES.filter((r) => r.action === "BLOCK_EXTERNAL").length,
  };
}
