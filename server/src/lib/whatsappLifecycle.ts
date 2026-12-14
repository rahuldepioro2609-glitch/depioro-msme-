import { decrypt, encrypt } from "./crypto.js";

export const WHATSAPP_CLOUD_CONFIG_RULE_TYPE = "WHATSAPP_CLOUD_CONFIG";
export const WHATSAPP_TEMPLATE_REGISTRY_RULE_TYPE = "WHATSAPP_TEMPLATE_REGISTRY";

export const WHATSAPP_TEMPLATE_CATEGORIES = ["UTILITY", "MARKETING", "AUTHENTICATION"] as const;
export type WhatsAppTemplateCategory = (typeof WHATSAPP_TEMPLATE_CATEGORIES)[number];

export const WHATSAPP_TEMPLATE_STATUSES = ["DRAFT", "SUBMITTED", "APPROVED", "REJECTED", "PAUSED"] as const;
export type WhatsAppTemplateStatus = (typeof WHATSAPP_TEMPLATE_STATUSES)[number];

export const WHATSAPP_API_VERSIONS = ["v21.0", "v20.0", "v19.0"] as const;

export type WhatsAppTokenEncryptionState = "NONE" | "ENCRYPTED" | "PLAINTEXT_LEGACY";

export type WhatsAppConnectionState =
  | "MOCK_MODE"
  | "DISCONNECTED"
  | "NEEDS_PHONE_ID"
  | "RECONNECT_REQUIRED"
  | "CONNECTED";

export interface StoredWhatsAppCloudConfig {
  mode: "workspace" | "platform";
  encryptedAccessToken: string | null;
  phoneNumberId: string | null;
  wabaId: string | null;
  displayPhone: string | null;
  verifiedName: string | null;
  apiVersion: string;
  defaultTemplateName: string | null;
  defaultTemplateLang: string;
  lastHealthCheckAt: string | null;
  lastHealthOk: boolean | null;
  lastHealthError: string | null;
}

export interface WhatsAppWebhookReadiness {
  callbackUrl: string;
  hmacVerificationEnabled: boolean;
  verifyTokenConfigured: boolean;
  idempotentDedupEnabled: boolean;
  score: number;
  issues: string[];
}

export interface WhatsAppGraphErrorClassification {
  code: string;
  retryable: boolean;
  reconnectRequired: boolean;
  userMessage: string;
}

export interface WhatsAppTemplate {
  id: string;
  name: string;
  category: WhatsAppTemplateCategory;
  language: string;
  status: WhatsAppTemplateStatus;
  headerText: string | null;
  bodyText: string;
  footerText: string | null;
  ctaLabel: string | null;
  ctaUrl: string | null;
  sampleParams: string[];
  variableCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface WhatsAppTemplateRegistryStore {
  templates: WhatsAppTemplate[];
}

// ---------------------------------------------------------------- Token Encryption (AES-256-GCM)

export function isEncryptedWhatsAppToken(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const parts = raw.split(".");
  return parts.length === 4 && parts[0] === "v1" && Boolean(parts[1] && parts[2] && parts[3]);
}

export function encryptWhatsAppToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error("WhatsApp access token cannot be empty");
  if (isEncryptedWhatsAppToken(trimmed)) return trimmed;
  return encrypt(trimmed);
}

export function decryptWhatsAppToken(
  stored: string | null | undefined,
): { token: string | null; wasPlaintext: boolean } {
  if (!stored || !stored.trim()) return { token: null, wasPlaintext: false };
  const trimmed = stored.trim();
  if (isEncryptedWhatsAppToken(trimmed)) {
    return { token: decrypt(trimmed), wasPlaintext: false };
  }
  return { token: trimmed, wasPlaintext: true };
}

export function getWhatsAppTokenEncryptionState(
  stored: string | null | undefined,
): WhatsAppTokenEncryptionState {
  if (!stored || !stored.trim()) return "NONE";
  return isEncryptedWhatsAppToken(stored.trim()) ? "ENCRYPTED" : "PLAINTEXT_LEGACY";
}

// ---------------------------------------------------------------- Config & Connection State

export function normalizeWhatsAppCloudConfig(raw: unknown): StoredWhatsAppCloudConfig {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const apiVersion =
    typeof obj.apiVersion === "string" && /^v\d+\.\d+$/.test(obj.apiVersion.trim())
      ? obj.apiVersion.trim()
      : "v21.0";
  const strOrNull = (v: unknown, max = 160) =>
    typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;

  return {
    mode: obj.mode === "workspace" ? "workspace" : "platform",
    encryptedAccessToken:
      typeof obj.encryptedAccessToken === "string" && obj.encryptedAccessToken.trim()
        ? obj.encryptedAccessToken.trim()
        : null,
    phoneNumberId: strOrNull(obj.phoneNumberId, 40),
    wabaId: strOrNull(obj.wabaId, 40),
    displayPhone: strOrNull(obj.displayPhone, 32),
    verifiedName: strOrNull(obj.verifiedName, 120),
    apiVersion,
    defaultTemplateName: strOrNull(obj.defaultTemplateName, 64),
    defaultTemplateLang: strOrNull(obj.defaultTemplateLang, 16) ?? "en",
    lastHealthCheckAt: strOrNull(obj.lastHealthCheckAt, 40),
    lastHealthOk: typeof obj.lastHealthOk === "boolean" ? obj.lastHealthOk : null,
    lastHealthError: strOrNull(obj.lastHealthError, 240),
  };
}

export function computeWhatsAppConnectionState(input: {
  provider: string;
  hasToken: boolean;
  hasPhoneNumberId: boolean;
  lastHealthOk?: boolean | null;
}): WhatsAppConnectionState {
  if (input.provider !== "meta" && !input.hasToken) {
    return "MOCK_MODE";
  }
  if (!input.hasToken) return "DISCONNECTED";
  if (!input.hasPhoneNumberId) return "NEEDS_PHONE_ID";
  if (input.lastHealthOk === false) return "RECONNECT_REQUIRED";
  return "CONNECTED";
}

export function evaluateWebhookReadiness(input: {
  appSecretConfigured: boolean;
  verifyTokenConfigured: boolean;
  publicApiUrl: string;
}): WhatsAppWebhookReadiness {
  const base = input.publicApiUrl.replace(/\/+$/, "");
  const callbackUrl = `${base}/api/webhooks/whatsapp`;
  const issues: string[] = [];
  let score = 30; // base for monotonic status tracker + idempotent PaymentWebhookEvent dedup

  if (input.verifyTokenConfigured) {
    score += 30;
  } else {
    issues.push("Set WHATSAPP_WEBHOOK_VERIFY_TOKEN to enable Meta webhook handshake verification.");
  }

  if (input.appSecretConfigured) {
    score += 40;
  } else {
    issues.push("Set WHATSAPP_APP_SECRET to enforce HMAC-SHA256 x-hub-signature-256 verification on webhook deliveries.");
  }

  return {
    callbackUrl,
    hmacVerificationEnabled: input.appSecretConfigured,
    verifyTokenConfigured: input.verifyTokenConfigured,
    idempotentDedupEnabled: true,
    score,
    issues,
  };
}

// ---------------------------------------------------------------- Meta WhatsApp Graph Error Classifier

export function classifyWhatsAppGraphError(
  errorCode?: number,
  rawMessage?: string,
): WhatsAppGraphErrorClassification {
  const msg = rawMessage?.trim() || "WhatsApp Cloud API request failed";
  switch (errorCode) {
    case 190:
      return {
        code: "TOKEN_EXPIRED",
        retryable: false,
        reconnectRequired: true,
        userMessage: "WhatsApp Cloud access token is invalid or expired. Rotate your System User token and reconnect.",
      };
    case 131026:
      return {
        code: "UNDELIVERABLE_RECIPIENT",
        retryable: false,
        reconnectRequired: false,
        userMessage: "Recipient number is not registered on WhatsApp or has not accepted the latest WhatsApp Terms.",
      };
    case 131047:
      return {
        code: "REENGAGEMENT_WINDOW_CLOSED",
        retryable: false,
        reconnectRequired: false,
        userMessage: "24-hour customer service window closed. Use an approved WhatsApp template message to re-engage.",
      };
    case 132000:
    case 132001:
      return {
        code: "TEMPLATE_PARAM_MISMATCH",
        retryable: false,
        reconnectRequired: false,
        userMessage: "Template parameter count mismatch or template is not approved in Meta Business Manager.",
      };
    case 131056:
    case 130429:
    case 80007:
      return {
        code: "RATE_LIMITED",
        retryable: true,
        reconnectRequired: false,
        userMessage: "WhatsApp Cloud API rate limit reached. Message will be retried with backoff.",
      };
    default:
      return {
        code: "GRAPH_API_ERROR",
        retryable: errorCode === undefined || errorCode >= 500,
        reconnectRequired: /expired|invalid oauth|access token/i.test(msg),
        userMessage: msg,
      };
  }
}

// ---------------------------------------------------------------- Template Registry & Validation

export function extractTemplateVariables(bodyText: string): {
  indices: number[];
  sequential: boolean;
  variableCount: number;
} {
  const matches = [...bodyText.matchAll(/\{\{(\d+)\}\}/g)];
  const unique = Array.from(new Set(matches.map((m) => Number(m[1])))).sort((a, b) => a - b);
  if (unique.length === 0) {
    return { indices: [], sequential: true, variableCount: 0 };
  }
  const sequential = unique.every((n, idx) => n === idx + 1);
  return {
    indices: unique,
    sequential,
    variableCount: sequential ? unique.length : unique[unique.length - 1],
  };
}

export function sanitizeWhatsAppParam(value: string): string {
  return value.replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 200);
}

export function interpolateWhatsAppTemplate(bodyText: string, params: string[]): string {
  return bodyText.replace(/\{\{(\d+)\}\}/g, (_match, numStr) => {
    const idx = Number(numStr) - 1;
    const raw = params[idx];
    if (typeof raw === "string" && raw.trim()) {
      return sanitizeWhatsAppParam(raw);
    }
    return `{{${numStr}}}`;
  });
}

export interface TemplateValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  variableCount: number;
  normalizedName: string;
}

export function validateWhatsAppTemplateInput(input: {
  name: string;
  category: WhatsAppTemplateCategory;
  language?: string;
  headerText?: string | null;
  bodyText: string;
  footerText?: string | null;
  sampleParams?: string[];
}): TemplateValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const normalizedName = input.name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");

  if (!/^[a-z][a-z0-9_]{2,63}$/.test(normalizedName)) {
    errors.push("Template name must be 3-64 chars, start with a letter, and use lowercase letters, digits, or underscores.");
  }

  const body = input.bodyText.trim();
  if (body.length < 10) {
    errors.push("Template body must be at least 10 characters.");
  }
  if (body.length > 1024) {
    errors.push("Template body exceeds Meta's 1,024-character limit.");
  }

  if (input.headerText && input.headerText.trim().length > 60) {
    errors.push("Template header cannot exceed 60 characters.");
  }
  if (input.footerText && input.footerText.trim().length > 60) {
    errors.push("Template footer cannot exceed 60 characters.");
  }

  const vars = extractTemplateVariables(body);
  if (!vars.sequential) {
    errors.push("Template variables must be sequential starting at {{1}} (no skipped numbers).");
  }

  if (vars.variableCount > 0 && /^\s*\{\{\d+\}\}\s*$/.test(body)) {
    errors.push("Meta rejects templates whose body consists solely of a variable.");
  }

  const samples = (input.sampleParams ?? []).map(sanitizeWhatsAppParam).filter(Boolean);
  if (vars.variableCount > 0 && samples.length < vars.variableCount) {
    warnings.push(`Provide ${vars.variableCount} sample value(s) for smooth Meta template review.`);
  }
  if (input.category === "MARKETING" && !input.footerText?.trim()) {
    warnings.push("Adding an opt-out footer (e.g. 'Reply STOP to opt out') improves Meta Marketing template approval.");
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    variableCount: vars.variableCount,
    normalizedName,
  };
}

export function buildStarterWhatsAppTemplates(businessName: string): WhatsAppTemplate[] {
  const shop = businessName.trim() || "Our Store";
  const now = new Date().toISOString();
  return [
    {
      id: "tpl-order-confirm",
      name: "order_confirmation_in",
      category: "UTILITY",
      language: "en",
      status: "APPROVED",
      headerText: `Order Confirmed — ${shop.slice(0, 38)}`,
      bodyText:
        "Namaste {{1}} ji! Your order #{{2}} of Rs {{3}} at {{4}} is confirmed. We will notify you as soon as it is ready.",
      footerText: "Thank you for shopping local",
      ctaLabel: null,
      ctaUrl: null,
      sampleParams: ["Rahul", "ORD-1042", "850", shop],
      variableCount: 4,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "tpl-payment-reminder",
      name: "payment_reminder_gentle",
      category: "UTILITY",
      language: "en",
      status: "APPROVED",
      headerText: "Payment Reminder",
      bodyText:
        "Namaste {{1}} ji, a gentle reminder from {{2}} regarding your pending balance of Rs {{3}}. Please share confirmation once paid.",
      footerText: "Ignore if already paid",
      ctaLabel: null,
      ctaUrl: null,
      sampleParams: ["Priya", shop, "1,200"],
      variableCount: 3,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "tpl-festival-offer",
      name: "festival_offer_broadcast",
      category: "MARKETING",
      language: "en",
      status: "DRAFT",
      headerText: "Festive Special Offer",
      bodyText:
        "Namaste {{1}} ji! Celebrate {{2}} with {{3}} at {{4}}. Visit our store or browse online before {{5}}.",
      footerText: "Reply STOP to opt out",
      ctaLabel: null,
      ctaUrl: null,
      sampleParams: ["Amit", "Diwali", "Flat 15% OFF", shop, "Sunday 9 PM"],
      variableCount: 5,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "tpl-review-request",
      name: "review_request_visit",
      category: "MARKETING",
      language: "en",
      status: "DRAFT",
      headerText: "How was your experience?",
      bodyText:
        "Namaste {{1}} ji! Thank you for visiting {{2}}. Your 30-second Google review helps our local business grow: {{3}}",
      footerText: "Reply STOP to opt out",
      ctaLabel: null,
      ctaUrl: null,
      sampleParams: ["Sneha", shop, "g.page/r/your-shop"],
      variableCount: 3,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function normalizeTemplateRegistry(raw: unknown): WhatsAppTemplateRegistryStore {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const list = Array.isArray(obj.templates) ? obj.templates : [];
  const templates: WhatsAppTemplate[] = [];
  const seenNames = new Set<string>();

  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const t = item as Record<string, unknown>;
    const name = typeof t.name === "string" ? t.name.trim().toLowerCase() : "";
    const bodyText = typeof t.bodyText === "string" ? t.bodyText.trim() : "";
    if (!name || !bodyText || seenNames.has(name)) continue;
    seenNames.add(name);

    const category = WHATSAPP_TEMPLATE_CATEGORIES.includes(t.category as WhatsAppTemplateCategory)
      ? (t.category as WhatsAppTemplateCategory)
      : "UTILITY";
    const status = WHATSAPP_TEMPLATE_STATUSES.includes(t.status as WhatsAppTemplateStatus)
      ? (t.status as WhatsAppTemplateStatus)
      : "DRAFT";
    const vars = extractTemplateVariables(bodyText);

    templates.push({
      id: typeof t.id === "string" && t.id.trim() ? t.id.trim() : `tpl-${name}`,
      name,
      category,
      language: typeof t.language === "string" && t.language.trim() ? t.language.trim() : "en",
      status,
      headerText: typeof t.headerText === "string" && t.headerText.trim() ? t.headerText.trim() : null,
      bodyText,
      footerText: typeof t.footerText === "string" && t.footerText.trim() ? t.footerText.trim() : null,
      ctaLabel: typeof t.ctaLabel === "string" && t.ctaLabel.trim() ? t.ctaLabel.trim() : null,
      ctaUrl: typeof t.ctaUrl === "string" && t.ctaUrl.trim() ? t.ctaUrl.trim() : null,
      sampleParams: Array.isArray(t.sampleParams)
        ? t.sampleParams.filter((v): v is string => typeof v === "string").map(sanitizeWhatsAppParam)
        : [],
      variableCount: vars.variableCount,
      createdAt: typeof t.createdAt === "string" ? t.createdAt : new Date().toISOString(),
      updatedAt: typeof t.updatedAt === "string" ? t.updatedAt : new Date().toISOString(),
    });
  }

  return { templates: templates.slice(0, 50) };
}

export function summarizeTemplateRegistry(templates: WhatsAppTemplate[]) {
  const byCategory: Record<WhatsAppTemplateCategory, number> = {
    UTILITY: 0,
    MARKETING: 0,
    AUTHENTICATION: 0,
  };
  let approved = 0;
  let draft = 0;
  let submitted = 0;
  let rejected = 0;

  for (const t of templates) {
    byCategory[t.category] = (byCategory[t.category] ?? 0) + 1;
    if (t.status === "APPROVED") approved++;
    else if (t.status === "DRAFT") draft++;
    else if (t.status === "SUBMITTED") submitted++;
    else if (t.status === "REJECTED") rejected++;
  }

  return {
    total: templates.length,
    approved,
    draft,
    submitted,
    rejected,
    byCategory,
  };
}
