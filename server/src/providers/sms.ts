import { config } from "../config.js";
import type { SendResult } from "./whatsapp.js";

export interface SmsProvider {
  name: string;
  send(toE164: string, body: string): Promise<SendResult>;
}

class MockSms implements SmsProvider {
  name = "mock";
  async send(to: string, body: string): Promise<SendResult> {
    console.log(`[sms:mock] → ${to}: ${body}`);
    return { ok: true, provider: this.name };
  }
}

/** Twilio Messaging API. For India, DLT registration is required for production SMS. */
class TwilioSms implements SmsProvider {
  name = "twilio";
  async send(to: string, body: string): Promise<SendResult> {
    const { accountSid, authToken, fromNumber } = config.twilio;
    if (!accountSid || !authToken || !fromNumber) {
      return { ok: false, provider: this.name, error: "Twilio credentials not set" };
    }
    try {
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
        method: "POST",
        headers: {
          Authorization: "Basic " + Buffer.from(`${accountSid}:${authToken}`).toString("base64"),
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ To: to, From: fromNumber, Body: body }),
      });
      const data = (await res.json().catch(() => ({}))) as { sid?: string; message?: string };
      if (!res.ok) return { ok: false, provider: this.name, error: data.message ?? `HTTP ${res.status}` };
      return { ok: true, provider: this.name, ref: data.sid };
    } catch (e) {
      return { ok: false, provider: this.name, error: (e as Error).message };
    }
  }
}

export const sms: SmsProvider = config.smsProvider === "twilio" ? new TwilioSms() : new MockSms();
