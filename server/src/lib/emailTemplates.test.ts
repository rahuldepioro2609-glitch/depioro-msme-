import assert from "node:assert/strict";
import test from "node:test";
import { createEmailProvider } from "../providers/email.js";
import {
  escapeHtml,
  passwordChangedTemplate,
  passwordResetTemplate,
  securityAlertTemplate,
  verifyEmailTemplate,
} from "./emailTemplates.js";

test("email templates escape HTML entities and render links plus plain text", () => {
  assert.equal(escapeHtml('<b>"A & B"</b>'), "&lt;b&gt;&quot;A &amp; B&quot;&lt;/b&gt;");

  const verify = verifyEmailTemplate({ name: "<Owner>", verifyUrl: "https://example.com/verify" });
  assert.ok(verify.html.includes("&lt;Owner&gt;"));
  assert.ok(!verify.html.includes("<Owner>"));
  assert.ok(verify.html.includes("https://example.com/verify"));
  assert.ok(verify.text.includes("https://example.com/verify"));

  const reset = passwordResetTemplate({ name: "Owner", resetUrl: "https://example.com/reset" });
  assert.ok(reset.subject.toLowerCase().includes("reset"));
  assert.ok(reset.html.includes("https://example.com/reset"));

  const changed = passwordChangedTemplate({ name: "Owner", ip: "127.0.0.1", settingsUrl: "https://example.com/settings" });
  assert.ok(changed.html.includes("127.0.0.1"));

  const alert = securityAlertTemplate({
    name: "Owner",
    eventTitle: "Session token reuse detected",
    deviceLabel: "Chrome on macOS",
    ip: "10.0.0.1",
    settingsUrl: "https://example.com/settings",
  });
  assert.ok(alert.subject.includes("Security Alert"));
  assert.ok(alert.html.includes("Chrome on macOS"));
});

test("createEmailProvider uses mock mode by default and stores outbox entries", async () => {
  const provider = createEmailProvider({ provider: "auto", from: "DEPIORO <noreply@example.com>", resendApiKey: "" });
  assert.equal(provider.name, "mock");

  const tpl = verifyEmailTemplate({ name: "Owner", verifyUrl: "https://example.com/verify" });
  const res = await provider.send({ to: "owner@example.com", ...tpl });
  assert.equal(res.ok, true);
  assert.equal(res.provider, "mock");
  assert.ok(res.id?.startsWith("mock_email_"));
  assert.equal(provider.getRecentOutbox().length, 1);
  assert.equal(provider.getRecentOutbox()[0].to, "owner@example.com");
});

test("createEmailProvider dispatches via HTTP provider when configured and handles non-2xx errors", async () => {
  const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
  const okFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    requests.push({
      url: String(url),
      body: JSON.parse(String(init?.body ?? "{}")),
    });
    return new Response(JSON.stringify({ id: "msg_12345" }), { status: 200 });
  }) as unknown as typeof fetch;

  const provider = createEmailProvider({
    provider: "auto",
    from: "DEPIORO AI <noreply@example.com>",
    replyTo: "support@example.com",
    resendApiKey: "test-value",
    fetchImpl: okFetch,
  });
  assert.equal(provider.name, "resend");

  const tpl = passwordResetTemplate({ name: "Owner", resetUrl: "https://example.com/reset" });
  const okRes = await provider.send({ to: "owner@example.com", ...tpl });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.id, "msg_12345");
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0].body.to, ["owner@example.com"]);

  const failFetch = (async () => new Response(JSON.stringify({ message: "Unauthorized" }), { status: 401 })) as unknown as typeof fetch;
  const failProvider = createEmailProvider({
    provider: "resend",
    from: "DEPIORO AI <noreply@example.com>",
    resendApiKey: "test-value",
    fetchImpl: failFetch,
  });
  const failRes = await failProvider.send({ to: "owner@example.com", ...tpl });
  assert.equal(failRes.ok, false);
  assert.equal(failRes.error, "Unauthorized");
});
