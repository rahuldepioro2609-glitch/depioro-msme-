import assert from "node:assert/strict";
import test from "node:test";
import {
  appendOutboundMessage,
  buildDemoInboundMessages,
  classifyInboundIntent,
  draftWhatsAppSmartReply,
  evaluateSessionWindow,
  formatWhatsAppInboxCsv,
  summarizeWhatsAppInbox,
  upsertInboundMessage,
  type WhatsAppInboxStore,
} from "./whatsappInbox.js";

test("evaluateSessionWindow enforces exact 24-hour Meta customer service window", () => {
  const now = new Date("2026-12-15T12:00:00.000Z");

  const recent = evaluateSessionWindow("2026-12-15T06:00:00.000Z", now);
  assert.equal(recent.open, true);
  assert.equal(recent.requiresTemplate, false);
  assert.equal(recent.remainingMinutes, 18 * 60);

  const expired = evaluateSessionWindow("2026-12-14T11:59:00.000Z", now);
  assert.equal(expired.open, false);
  assert.equal(expired.requiresTemplate, true);
  assert.equal(expired.remainingMinutes, 0);

  const none = evaluateSessionWindow(null, now);
  assert.equal(none.open, false);
  assert.equal(none.requiresTemplate, true);
});

test("classifyInboundIntent detects English and Hinglish MSME intents including opt-out", () => {
  assert.equal(classifyInboundIntent("STOP"), "OPT_OUT");
  assert.equal(classifyInboundIntent("band karo messages"), "OPT_OUT");
  assert.equal(classifyInboundIntent("Festive box ka price kitna hai?"), "PRICE_QUOTE");
  assert.equal(classifyInboundIntent("Home delivery available today?"), "ORDER_INQUIRY");
  assert.equal(classifyInboundIntent("I paid via UPI, please check invoice"), "PAYMENT_STATUS");
  assert.equal(classifyInboundIntent("Wrong item delivered, need refund"), "SUPPORT_ISSUE");
  assert.equal(classifyInboundIntent("Hello there"), "GENERAL");
});

test("upsertInboundMessage deduplicates by externalId, tracks opt-out, and appendOutboundMessage clears unread", () => {
  let store: WhatsAppInboxStore = { threads: [] };
  const first = upsertInboundMessage(store, {
    phone: "+919826011122",
    contactName: "Rohan Verma",
    body: "Kitne ka hai festive pack?",
    externalId: "wamid.101",
    timestamp: "2026-12-15T10:00:00.000Z",
  });
  assert.equal(first.duplicate, false);
  assert.equal(first.thread.intent, "PRICE_QUOTE");
  assert.equal(first.thread.unreadCount, 1);

  const dup = upsertInboundMessage(first.store, {
    phone: "+919826011122",
    contactName: "Rohan Verma",
    body: "Kitne ka hai festive pack?",
    externalId: "wamid.101",
  });
  assert.equal(dup.duplicate, true);
  assert.equal(dup.thread.unreadCount, 1);

  const draft = draftWhatsAppSmartReply({
    thread: first.thread,
    businessName: "Indore Sweets",
    language: "hinglish",
  });
  assert.ok(draft.includes("Rohan"));
  assert.ok(draft.includes("Indore Sweets"));

  const replied = appendOutboundMessage(first.store, first.thread.id, {
    body: draft,
    status: "SENT",
    providerRef: "wamid.out.1",
  });
  assert.equal(replied.thread?.unreadCount, 0);
  assert.equal(replied.thread?.messages.length, 2);
});

test("summarizeWhatsAppInbox computes KPIs/filters and exports OWASP formula-safe CSV", () => {
  const now = new Date("2026-12-15T12:00:00.000Z");
  let store: WhatsAppInboxStore = { threads: [] };
  for (const demo of buildDemoInboundMessages("Malwa Mart", now)) {
    store = upsertInboundMessage(store, demo).store;
  }
  store = upsertInboundMessage(store, {
    phone: "+919826099999",
    contactName: "=CMD('evil')",
    body: "=1+1 price please",
    externalId: "wamid.formula",
    timestamp: now.toISOString(),
  }).store;

  const summary = summarizeWhatsAppInbox(store.threads, undefined, now);
  assert.equal(summary.kpis.totalThreads, 4);
  assert.equal(summary.kpis.activeWindow24h, 3);
  assert.equal(summary.kpis.windowExpired, 1);
  assert.equal(summary.kpis.highIntentLeads, 3);

  const expiredOnly = summarizeWhatsAppInbox(store.threads, { window: "expired" }, now);
  assert.equal(expiredOnly.threads.length, 1);

  const csv = formatWhatsAppInboxCsv(store.threads, now);
  assert.ok(csv.includes("'=CMD('evil')"));
  assert.ok(csv.includes("'=1+1 price please"));
});
