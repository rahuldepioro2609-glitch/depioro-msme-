import { config } from "../config.js";
import { waDigits } from "../lib/phone.js";
import {
  classifyWhatsAppGraphError,
  sanitizeWhatsAppParam,
} from "../lib/whatsappLifecycle.js";

const WA_FETCH_TIMEOUT_MS = 10_000;

export interface SendResult {
  ok: boolean;
  provider: string;
  ref?: string;
  error?: string;
  errorCode?: string;
  retryable?: boolean;
}

export interface WhatsAppCloudCredentials {
  accessToken: string;
  phoneNumberId: string;
  apiVersion?: string;
  templateName?: string;
  templateLang?: string;
}

export interface WhatsAppHealthResult {
  ok: boolean;
  provider: string;
  phoneNumberId: string | null;
  displayPhone: string | null;
  verifiedName: string | null;
  qualityRating: string | null;
  reconnectRequired: boolean;
  code?: string;
  error?: string;
}

export interface WhatsAppProvider {
  name: string;
  sendText(toE164: string, body: string): Promise<SendResult>;
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WA_FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Logs messages instead of sending them. Default for local development. */
class MockWhatsApp implements WhatsAppProvider {
  name = "mock";
  async sendText(to: string, body: string): Promise<SendResult> {
    console.log(`\n[whatsapp:mock] → ${to}\n${body}\n`);
    return { ok: true, provider: this.name, ref: `mock-${Date.now()}` };
  }
}

/**
 * WhatsApp Business Cloud API (Meta).
 * Docs: https://developers.facebook.com/docs/whatsapp/cloud-api/reference/messages
 *
 * Note: Meta only delivers free-form text inside a 24h customer-service window.
 * For business-initiated messages (reminders, broadcasts) set WHATSAPP_TEMPLATE_NAME
 * to an approved template with a single body variable {{1}}; the full message is passed into it.
 */
class MetaCloudWhatsApp implements WhatsAppProvider {
  name = "meta";
  async sendText(to: string, body: string): Promise<SendResult> {
    const { token, phoneNumberId, apiVersion, templateName, templateLang } = config.whatsapp;
    if (!token || !phoneNumberId) {
      return { ok: false, provider: this.name, error: "WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID not set" };
    }
    const payload = templateName
      ? {
          messaging_product: "whatsapp",
          to: waDigits(to),
          type: "template",
          template: {
            name: templateName,
            language: { code: templateLang },
            // Template params cannot contain newlines or more than 4 consecutive spaces
            components: [{ type: "body", parameters: [{ type: "text", text: body.replace(/\s*\n+\s*/g, " | ") }] }],
          },
        }
      : { messaging_product: "whatsapp", to: waDigits(to), type: "text", text: { preview_url: true, body } };

    try {
      const res = await fetchWithTimeout(`https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        messages?: { id: string }[];
        error?: { code?: number; message?: string };
      };
      if (!res.ok) {
        const classified = classifyWhatsAppGraphError(data.error?.code, data.error?.message ?? `HTTP ${res.status}`);
        return {
          ok: false,
          provider: this.name,
          error: classified.userMessage,
          errorCode: classified.code,
          retryable: classified.retryable,
        };
      }
      return { ok: true, provider: this.name, ref: data.messages?.[0]?.id };
    } catch (e) {
      return { ok: false, provider: this.name, error: (e as Error).message, retryable: true };
    }
  }
}

export const whatsapp: WhatsAppProvider =
  config.whatsapp.provider === "meta" ? new MetaCloudWhatsApp() : new MockWhatsApp();

/**
 * Verifies WhatsApp Cloud API phone number health & quality rating via Meta Graph API.
 * In mock mode (when no live token is provided and WHATSAPP_PROVIDER !== "meta"), returns a deterministic mock check.
 */
export async function verifyWhatsAppHealth(
  creds?: Partial<WhatsAppCloudCredentials>,
): Promise<WhatsAppHealthResult> {
  const token = creds?.accessToken?.trim() || config.whatsapp.token;
  const phoneNumberId = creds?.phoneNumberId?.trim() || config.whatsapp.phoneNumberId;
  const apiVersion = creds?.apiVersion?.trim() || config.whatsapp.apiVersion || "v21.0";

  if (!token && config.whatsapp.provider !== "meta") {
    return {
      ok: true,
      provider: "mock",
      phoneNumberId: phoneNumberId || "mock-phone-id",
      displayPhone: "+91 98765 00000",
      verifiedName: "Depioro Sandbox WhatsApp",
      qualityRating: "GREEN",
      reconnectRequired: false,
    };
  }

  if (!token || !phoneNumberId) {
    return {
      ok: false,
      provider: "meta",
      phoneNumberId: phoneNumberId || null,
      displayPhone: null,
      verifiedName: null,
      qualityRating: null,
      reconnectRequired: true,
      code: "MISSING_CREDENTIALS",
      error: "Both Access Token and Phone Number ID are required to verify WhatsApp Cloud API health.",
    };
  }

  try {
    const url = `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating`;
    const res = await fetchWithTimeout(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json().catch(() => ({}))) as {
      display_phone_number?: string;
      verified_name?: string;
      quality_rating?: string;
      error?: { code?: number; message?: string };
    };
    if (!res.ok) {
      const classified = classifyWhatsAppGraphError(data.error?.code, data.error?.message ?? `HTTP ${res.status}`);
      return {
        ok: false,
        provider: "meta",
        phoneNumberId,
        displayPhone: null,
        verifiedName: null,
        qualityRating: null,
        reconnectRequired: classified.reconnectRequired,
        code: classified.code,
        error: classified.userMessage,
      };
    }
    return {
      ok: true,
      provider: "meta",
      phoneNumberId,
      displayPhone: data.display_phone_number ?? null,
      verifiedName: data.verified_name ?? null,
      qualityRating: data.quality_rating ?? "UNKNOWN",
      reconnectRequired: false,
    };
  } catch (e) {
    return {
      ok: false,
      provider: "meta",
      phoneNumberId,
      displayPhone: null,
      verifiedName: null,
      qualityRating: null,
      reconnectRequired: false,
      code: "NETWORK_TIMEOUT",
      error: e instanceof Error ? e.message : "Network error contacting Meta Graph API",
    };
  }
}

/**
 * Sends a structured Meta WhatsApp Template message using either workspace-scoped encrypted
 * credentials or global platform credentials, falling back to mock delivery in local dev.
 */
export async function sendWhatsAppTemplateMessage(
  toE164: string,
  template: { name: string; language: string; params: string[]; previewBody: string },
  creds?: Partial<WhatsAppCloudCredentials>,
): Promise<SendResult> {
  const token = creds?.accessToken?.trim() || config.whatsapp.token;
  const phoneNumberId = creds?.phoneNumberId?.trim() || config.whatsapp.phoneNumberId;
  const apiVersion = creds?.apiVersion?.trim() || config.whatsapp.apiVersion || "v21.0";

  if ((!token || !phoneNumberId) && config.whatsapp.provider !== "meta") {
    console.log(`\n[whatsapp:mock:template:${template.name}] → ${toE164}\n${template.previewBody}\n`);
    return { ok: true, provider: "mock", ref: `mock-tpl-${Date.now()}` };
  }

  if (!token || !phoneNumberId) {
    return {
      ok: false,
      provider: "meta",
      error: "WhatsApp Cloud API credentials are not configured.",
      errorCode: "MISSING_CREDENTIALS",
      retryable: false,
    };
  }

  const sanitizedParams = template.params.map((p) => ({
    type: "text" as const,
    text: sanitizeWhatsAppParam(p) || "-",
  }));

  const payload = {
    messaging_product: "whatsapp",
    to: waDigits(toE164),
    type: "template",
    template: {
      name: template.name,
      language: { code: template.language || "en" },
      ...(sanitizedParams.length > 0
        ? { components: [{ type: "body", parameters: sanitizedParams }] }
        : {}),
    },
  };

  try {
    const res = await fetchWithTimeout(
      `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    );
    const data = (await res.json().catch(() => ({}))) as {
      messages?: { id: string }[];
      error?: { code?: number; message?: string };
    };
    if (!res.ok) {
      const classified = classifyWhatsAppGraphError(data.error?.code, data.error?.message ?? `HTTP ${res.status}`);
      return {
        ok: false,
        provider: "meta",
        error: classified.userMessage,
        errorCode: classified.code,
        retryable: classified.retryable,
      };
    }
    return { ok: true, provider: "meta", ref: data.messages?.[0]?.id };
  } catch (e) {
    return {
      ok: false,
      provider: "meta",
      error: e instanceof Error ? e.message : "Network error sending WhatsApp template",
      errorCode: "NETWORK_TIMEOUT",
      retryable: true,
    };
  }
}

/**
 * Sends a free-form text message inside an active 24-hour customer service window using
 * workspace-scoped encrypted credentials or platform credentials, with mock fallback in local dev.
 */
export async function sendWhatsAppTextMessage(
  toE164: string,
  body: string,
  creds?: Partial<WhatsAppCloudCredentials>,
): Promise<SendResult> {
  const token = creds?.accessToken?.trim() || config.whatsapp.token;
  const phoneNumberId = creds?.phoneNumberId?.trim() || config.whatsapp.phoneNumberId;
  const apiVersion = creds?.apiVersion?.trim() || config.whatsapp.apiVersion || "v21.0";

  if ((!token || !phoneNumberId) && config.whatsapp.provider !== "meta") {
    console.log(`\n[whatsapp:mock:reply] → ${toE164}\n${body}\n`);
    return { ok: true, provider: "mock", ref: `mock-reply-${Date.now()}` };
  }

  if (!token || !phoneNumberId) {
    return {
      ok: false,
      provider: "meta",
      error: "WhatsApp Cloud API credentials are not configured.",
      errorCode: "MISSING_CREDENTIALS",
      retryable: false,
    };
  }

  try {
    const res = await fetchWithTimeout(
      `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: waDigits(toE164),
          type: "text",
          text: { preview_url: true, body },
        }),
      },
    );
    const data = (await res.json().catch(() => ({}))) as {
      messages?: { id: string }[];
      error?: { code?: number; message?: string };
    };
    if (!res.ok) {
      const classified = classifyWhatsAppGraphError(data.error?.code, data.error?.message ?? `HTTP ${res.status}`);
      return {
        ok: false,
        provider: "meta",
        error: classified.userMessage,
        errorCode: classified.code,
        retryable: classified.retryable,
      };
    }
    return { ok: true, provider: "meta", ref: data.messages?.[0]?.id };
  } catch (e) {
    return {
      ok: false,
      provider: "meta",
      error: e instanceof Error ? e.message : "Network error sending WhatsApp reply",
      errorCode: "NETWORK_TIMEOUT",
      retryable: true,
    };
  }
}

/** Free click-to-chat link. Opens the shop owner's own WhatsApp with the message pre-filled. */
export function waLink(toE164: string, body: string): string {
  return `https://wa.me/${waDigits(toE164)}?text=${encodeURIComponent(body)}`;
}
