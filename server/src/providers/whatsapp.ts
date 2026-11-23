import { config } from "../config.js";
import { waDigits } from "../lib/phone.js";

export interface SendResult {
  ok: boolean;
  provider: string;
  ref?: string;
  error?: string;
}

export interface WhatsAppProvider {
  name: string;
  sendText(toE164: string, body: string): Promise<SendResult>;
  /** Login OTP. Meta: an approved AUTHENTICATION template with a copy-code button. */
  sendOtp(toE164: string, code: string): Promise<SendResult>;
}

/** Logs messages instead of sending them. Default for local development. */
class MockWhatsApp implements WhatsAppProvider {
  name = "mock";
  async sendText(to: string, body: string): Promise<SendResult> {
    console.log(`\n[whatsapp:mock] → ${to}\n${body}\n`);
    return { ok: true, provider: this.name, ref: `mock-${Date.now()}` };
  }
  async sendOtp(to: string, code: string): Promise<SendResult> {
    console.log(`[whatsapp:mock] → ${to}: ${code} is your Depioro login OTP.`);
    return { ok: true, provider: this.name, ref: `mock-otp-${Date.now()}` };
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
    const { templateName, templateLang } = config.whatsapp;
    return this.post({ messaging_product: "whatsapp", to: waDigits(to), ...this.textOrTemplate(body, templateName, templateLang) });
  }

  async sendOtp(to: string, code: string): Promise<SendResult> {
    const { otpTemplate, otpTemplateLang } = config.whatsapp;
    return this.post({
      messaging_product: "whatsapp",
      to: waDigits(to),
      type: "template",
      template: {
        name: otpTemplate,
        language: { code: otpTemplateLang },
        components: [
          { type: "body", parameters: [{ type: "text", text: code }] },
          // the "Copy code" button of an authentication template takes the same code
          { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
        ],
      },
    });
  }

  private textOrTemplate(body: string, templateName: string, templateLang: string) {
    return templateName
      ? {
          type: "template",
          template: {
            name: templateName,
            language: { code: templateLang },
            // Template params cannot contain newlines or more than 4 consecutive spaces
            components: [{ type: "body", parameters: [{ type: "text", text: body.replace(/\s*\n+\s*/g, " | ") }] }],
          },
        }
      : { type: "text", text: { preview_url: true, body } };
  }

  private async post(payload: Record<string, unknown>): Promise<SendResult> {
    const { token, phoneNumberId, apiVersion } = config.whatsapp;
    if (!token || !phoneNumberId) {
      return { ok: false, provider: this.name, error: "WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID not set" };
    }
    try {
      const res = await fetch(`https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        messages?: { id: string }[];
        error?: { message?: string };
      };
      if (!res.ok) return { ok: false, provider: this.name, error: data.error?.message ?? `HTTP ${res.status}` };
      return { ok: true, provider: this.name, ref: data.messages?.[0]?.id };
    } catch (e) {
      return { ok: false, provider: this.name, error: (e as Error).message };
    }
  }
}

export const whatsapp: WhatsAppProvider =
  config.whatsapp.provider === "meta" ? new MetaCloudWhatsApp() : new MockWhatsApp();

/** Free click-to-chat link. Opens the shop owner's own WhatsApp with the message pre-filled. */
export function waLink(toE164: string, body: string): string {
  return `https://wa.me/${waDigits(toE164)}?text=${encodeURIComponent(body)}`;
}
