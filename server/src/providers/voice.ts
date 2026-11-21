import { config } from "../config.js";
import type { SendResult } from "./whatsapp.js";

export interface VoiceProvider {
  name: string;
  /** Place an automated call that reads `script` aloud (Hindi text-to-speech). */
  call(toE164: string, script: string): Promise<SendResult>;
}

class MockVoice implements VoiceProvider {
  name = "mock";
  async call(to: string, script: string): Promise<SendResult> {
    console.log(`\n[call:mock] ☎ ${to}\n"${script}"\n`);
    return { ok: true, provider: this.name, ref: `mock-call-${Date.now()}` };
  }
}

const escapeXml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Twilio Programmable Voice with inline TwiML.
 * Docs: https://www.twilio.com/docs/voice/api/call-resource#create-a-call-resource
 * The message is spoken twice in Hindi using Amazon Polly's "Aditi" voice.
 */
class TwilioVoice implements VoiceProvider {
  name = "twilio";
  async call(to: string, script: string): Promise<SendResult> {
    const { accountSid, authToken, fromNumber } = config.twilio;
    if (!accountSid || !authToken || !fromNumber) {
      return { ok: false, provider: this.name, error: "Twilio credentials not set" };
    }
    const say = `<Say voice="Polly.Aditi" language="hi-IN">${escapeXml(script)}</Say>`;
    const twiml = `<Response>${say}<Pause length="1"/>${say}</Response>`;
    const body = new URLSearchParams({ To: to, From: fromNumber, Twiml: twiml });
    try {
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Calls.json`, {
        method: "POST",
        headers: {
          Authorization: "Basic " + Buffer.from(`${accountSid}:${authToken}`).toString("base64"),
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
      });
      const data = (await res.json().catch(() => ({}))) as { sid?: string; message?: string };
      if (!res.ok) return { ok: false, provider: this.name, error: data.message ?? `HTTP ${res.status}` };
      return { ok: true, provider: this.name, ref: data.sid };
    } catch (e) {
      return { ok: false, provider: this.name, error: (e as Error).message };
    }
  }
}

export const voice: VoiceProvider = config.voiceProvider === "twilio" ? new TwilioVoice() : new MockVoice();
