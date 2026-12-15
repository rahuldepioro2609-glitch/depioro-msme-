import assert from "node:assert/strict";
import test from "node:test";
import {
  buildStarterChatbotFlows,
  DEFAULT_CHATBOT_SETTINGS,
  evaluateChatbotReply,
  normalizeChatbotStore,
  summarizeChatbotStore,
  type WhatsAppChatbotStore,
} from "./whatsappChatbot.js";

test("evaluateChatbotReply matches keyword flows by priority and interpolates business tokens", () => {
  const store: WhatsAppChatbotStore = {
    settings: DEFAULT_CHATBOT_SETTINGS,
    flows: buildStarterChatbotFlows("Indore Spice House"),
  };

  const res = evaluateChatbotReply({
    store,
    inboundText: "Bhaiya Diwali box ka price kitna hai?",
    businessName: "Indore Spice House",
    storeUrl: "/s/indore-spice-house",
    phone: "+919826011122",
    now: new Date("2026-12-15T08:30:00.000Z"), // 14:00 IST (open)
  });

  assert.equal(res.matched, true);
  assert.equal(res.trigger, "KEYWORD_FLOW");
  assert.equal(res.flowName, "Catalog & Price Menu");
  assert.equal(res.tagCustomer, "Price-Inquiry");
  assert.ok(res.replyText?.includes("Indore Spice House"));
  assert.ok(res.replyText?.includes("/s/indore-spice-house"));
});

test("evaluateChatbotReply triggers AWAY_HOURS outside IST working window when no keyword matches", () => {
  const store: WhatsAppChatbotStore = {
    settings: { ...DEFAULT_CHATBOT_SETTINGS, businessStartHourIst: 9, businessEndHourIst: 21 },
    flows: buildStarterChatbotFlows("Malwa Mart"),
  };

  // 17:30 UTC = 23:00 IST (closed)
  const late = evaluateChatbotReply({
    store,
    inboundText: "Hello anyone there?",
    businessName: "Malwa Mart",
    storeUrl: "/s/malwa-mart",
    now: new Date("2026-12-15T17:30:00.000Z"),
  });
  assert.equal(late.matched, true);
  assert.equal(late.trigger, "AWAY_HOURS");
  assert.ok(late.replyText?.includes("Malwa Mart"));
});

test("evaluateChatbotReply triggers WELCOME on first message during open hours and respects BOT_DISABLED", () => {
  const store: WhatsAppChatbotStore = {
    settings: DEFAULT_CHATBOT_SETTINGS,
    flows: [],
  };

  const firstMsg = evaluateChatbotReply({
    store,
    inboundText: "Hi",
    isFirstInboundInThread: true,
    businessName: "Shree Sweets",
    now: new Date("2026-12-15T06:00:00.000Z"), // 11:30 IST
  });
  assert.equal(firstMsg.matched, true);
  assert.equal(firstMsg.trigger, "WELCOME");

  const secondMsg = evaluateChatbotReply({
    store,
    inboundText: "Okay thanks",
    isFirstInboundInThread: false,
    businessName: "Shree Sweets",
    now: new Date("2026-12-15T06:00:00.000Z"),
  });
  assert.equal(secondMsg.matched, false);
  assert.equal(secondMsg.trigger, "NONE");

  const disabled = evaluateChatbotReply({
    store: { ...store, settings: { ...store.settings, enabled: false } },
    inboundText: "Hi",
    isFirstInboundInThread: true,
    businessName: "Shree Sweets",
  });
  assert.equal(disabled.matched, false);
  assert.equal(disabled.reason, "BOT_DISABLED");
});

test("normalizeChatbotStore and summarizeChatbotStore compute flow counts and hits", () => {
  const normalized = normalizeChatbotStore({
    settings: { businessStartHourIst: 10, businessEndHourIst: 20 },
    flows: [
      { id: "f1", name: "Low", keywords: ["hi"], replyText: "Hello", priority: 20, hitCount: 3 },
      { id: "f2", name: "High", keywords: ["price"], replyText: "Prices here", priority: 95, hitCount: 12 },
    ],
  });
  assert.equal(normalized.flows[0].id, "f2");
  const summary = summarizeChatbotStore(normalized, new Date("2026-12-15T08:00:00.000Z")); // 13:30 IST
  assert.equal(summary.totalFlows, 2);
  assert.equal(summary.enabledFlows, 2);
  assert.equal(summary.totalHits, 15);
  assert.equal(summary.outsideBusinessHours, false);
});
