import { config } from "../config.js";
import { logger } from "../lib/logger.js";

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  tags?: Array<{ name: string; value: string }>;
}

export interface EmailSendResult {
  ok: boolean;
  provider: "resend" | "mock";
  id?: string;
  error?: string;
}

export interface OutboxEntry {
  id: string;
  to: string;
  subject: string;
  text: string;
  sentAt: string;
}

export interface EmailProvider {
  readonly name: "resend" | "mock";
  send(msg: EmailMessage): Promise<EmailSendResult>;
  getRecentOutbox(): OutboxEntry[];
}

export interface EmailProviderOptions {
  provider: string;
  from: string;
  replyTo?: string;
  resendApiKey?: string;
  fetchImpl?: typeof fetch;
}

export function createEmailProvider(opts: EmailProviderOptions): EmailProvider {
  const mode = opts.provider.toLowerCase();
  const useResend = mode === "resend" || (mode === "auto" && Boolean(opts.resendApiKey));
  const outbox: OutboxEntry[] = [];
  const fetchFn = opts.fetchImpl ?? fetch;

  const recordOutbox = (id: string, msg: EmailMessage) => {
    outbox.unshift({ id, to: msg.to, subject: msg.subject, text: msg.text, sentAt: new Date().toISOString() });
    if (outbox.length > 20) outbox.length = 20;
  };

  if (useResend && opts.resendApiKey) {
    return {
      name: "resend",
      async send(msg) {
        try {
          const res = await fetchFn("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${opts.resendApiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from: opts.from,
              to: [msg.to],
              subject: msg.subject,
              html: msg.html,
              text: msg.text,
              reply_to: msg.replyTo ?? opts.replyTo,
              ...(msg.tags?.length ? { tags: msg.tags } : {}),
            }),
            signal: AbortSignal.timeout(10_000),
          });
          const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string; error?: string };
          if (!res.ok) {
            const error = data.message ?? data.error ?? `Resend HTTP ${res.status}`;
            logger.error("email_resend_failed", { to: msg.to, subject: msg.subject, status: res.status, error });
            return { ok: false, provider: "resend", error };
          }
          const id = data.id ?? `resend_${Date.now()}`;
          recordOutbox(id, msg);
          logger.info("email_sent", { provider: "resend", id, to: msg.to, subject: msg.subject });
          return { ok: true, provider: "resend", id };
        } catch (err) {
          const error = err instanceof Error ? err.message : String(err);
          logger.error("email_resend_error", { to: msg.to, subject: msg.subject, error });
          return { ok: false, provider: "resend", error };
        }
      },
      getRecentOutbox: () => [...outbox],
    };
  }

  return {
    name: "mock",
    async send(msg) {
      const id = `mock_email_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      recordOutbox(id, msg);
      logger.info("email_mock_sent", {
        provider: "mock",
        id,
        to: msg.to,
        subject: msg.subject,
        tags: msg.tags,
      });
      return { ok: true, provider: "mock", id };
    },
    getRecentOutbox: () => [...outbox],
  };
}

export const email = createEmailProvider({
  provider: config.email.provider,
  from: config.email.from,
  replyTo: config.email.replyTo,
  resendApiKey: config.email.resendApiKey,
});
