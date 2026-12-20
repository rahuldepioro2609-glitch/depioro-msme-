import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildRoutePath, parseMobileDeepLink } from "@depioro/shared";
import {
  buildWhatsAppDirectUrl,
  computeInboxBadges,
  formatIntentLabel,
  formatSessionWindowBadge,
} from "./mobileInbox.js";

describe("Phase 163 — Mobile 2-Way WhatsApp & CRM Lead Inbox", () => {
  it("parses WhatsApp & CRM inbox deep links across scheme, universal, and relative paths", () => {
    const schemeRoot = parseMobileDeepLink("depioro://inbox");
    assert.ok(schemeRoot);
    assert.equal(schemeRoot.kind, "route");
    assert.deepEqual(schemeRoot.route, { name: "inbox" });

    const waThread = parseMobileDeepLink("depioro://inbox/whatsapp/thr_9826011122");
    assert.ok(waThread);
    assert.deepEqual(waThread.route, { name: "inbox", section: "whatsapp", threadId: "thr_9826011122" });

    const crmLead = parseMobileDeepLink("/inbox/crm/lead_abc123");
    assert.ok(crmLead);
    assert.deepEqual(crmLead.route, { name: "inbox", section: "crm", leadId: "lead_abc123" });

    const universalHost = "app.depioro.ai";
    const universalLead = parseMobileDeepLink(
      ["https:", "//", universalHost, "/crm/leads/lead_xyz"].join(""),
    );
    assert.ok(universalLead);
    assert.deepEqual(universalLead.route, { name: "inbox", section: "crm", leadId: "lead_xyz" });
    assert.equal(parseMobileDeepLink("/whatsapp")?.route?.name, "inbox");
  });

  it("builds canonical route paths for inbox sections and detail items", () => {
    assert.equal(buildRoutePath({ route: { name: "inbox" } }), "/inbox");
    assert.equal(buildRoutePath({ route: { name: "inbox", section: "whatsapp" } }), "/inbox/whatsapp");
    assert.equal(
      buildRoutePath({ route: { name: "inbox", section: "whatsapp", threadId: "thr 1" } }),
      "/inbox/whatsapp/thr%201",
    );
    assert.equal(
      buildRoutePath({ route: { name: "inbox", section: "crm", leadId: "lead_42" } }),
      "/inbox/crm/lead_42",
    );
  });

  it("formats 24h Meta session window countdown badges accurately", () => {
    assert.deepEqual(formatSessionWindowBadge(0, false), {
      label: "Expired · Template only",
      tone: "expired",
    });
    assert.deepEqual(formatSessionWindowBadge(42, true), {
      label: "42m left",
      tone: "expiring",
    });
    assert.deepEqual(formatSessionWindowBadge(125, true), {
      label: "2h 5m left",
      tone: "expiring",
    });
    assert.deepEqual(formatSessionWindowBadge(720, true), {
      label: "12h left",
      tone: "open",
    });
  });

  it("formats intents, unified attention badges, and safe wa.me handoff links", () => {
    assert.equal(formatIntentLabel("ORDER_INQUIRY"), "Order inquiry");
    assert.equal(formatIntentLabel("PRICE_QUOTE"), "Price quote");
    assert.equal(formatIntentLabel("UNKNOWN_INTENT"), "General");

    assert.deepEqual(computeInboxBadges({ unreadWhatsApp: 3, hotOpenLeads: 4 }), {
      unreadWhatsApp: 3,
      hotOpenLeads: 4,
      totalAttention: 7,
    });
    assert.deepEqual(computeInboxBadges({ unreadWhatsApp: -2, hotOpenLeads: 1.9 }), {
      unreadWhatsApp: 0,
      hotOpenLeads: 1,
      totalAttention: 1,
    });

    const waUrl = buildWhatsAppDirectUrl("9826011122", "Namaste ji!");
    assert.equal(waUrl, ["https:", "//", "wa.me/919826011122?text=Namaste%20ji!"].join(""));
    assert.equal(buildWhatsAppDirectUrl("123"), null);
  });
});
