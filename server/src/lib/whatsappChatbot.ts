export const WHATSAPP_CHATBOT_RULE_TYPE = "WHATSAPP_CHATBOT_FLOWS";

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export type ChatbotMatchType = "CONTAINS" | "EXACT" | "STARTS_WITH";

export interface ChatbotFlowRule {
  id: string;
  name: string;
  enabled: boolean;
  keywords: string[];
  matchType: ChatbotMatchType;
  priority: number; // 1..100 (higher wins)
  replyText: string;
  includeStoreLink: boolean;
  tagCustomer: string | null;
  hitCount: number;
  updatedAt: string;
}

export interface ChatbotSettings {
  enabled: boolean;
  welcomeEnabled: boolean;
  welcomeMessage: string;
  awayEnabled: boolean;
  awayMessage: string;
  businessStartHourIst: number; // 0-23, default 9 (9 AM IST)
  businessEndHourIst: number; // 0-23, default 21 (9 PM IST)
  cooldownMinutes: number; // 0-1440, default 30
}

export interface WhatsAppChatbotStore {
  settings: ChatbotSettings;
  flows: ChatbotFlowRule[];
}

export interface ChatbotEvalResult {
  matched: boolean;
  trigger: "KEYWORD_FLOW" | "AWAY_HOURS" | "WELCOME" | "NONE";
  flowId?: string;
  flowName?: string;
  matchedKeyword?: string;
  replyText?: string;
  tagCustomer?: string | null;
  reason?: string;
}

export const DEFAULT_CHATBOT_SETTINGS: ChatbotSettings = {
  enabled: true,
  welcomeEnabled: true,
  welcomeMessage:
    "Namaste! Welcome to {business}. Reply with PRICE, ORDER, TIMINGS, or browse our online store: {store}",
  awayEnabled: true,
  awayMessage:
    "Namaste! {business} is currently closed for the day. Leave your message here and our team will reply first thing during working hours. Online store: {store}",
  businessStartHourIst: 9,
  businessEndHourIst: 21,
  cooldownMinutes: 30,
};

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function normalizeChatbotStore(raw: unknown): WhatsAppChatbotStore {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const s = obj.settings && typeof obj.settings === "object" ? (obj.settings as Record<string, unknown>) : {};

  const settings: ChatbotSettings = {
    enabled: typeof s.enabled === "boolean" ? s.enabled : DEFAULT_CHATBOT_SETTINGS.enabled,
    welcomeEnabled:
      typeof s.welcomeEnabled === "boolean" ? s.welcomeEnabled : DEFAULT_CHATBOT_SETTINGS.welcomeEnabled,
    welcomeMessage:
      typeof s.welcomeMessage === "string" && s.welcomeMessage.trim()
        ? s.welcomeMessage.trim().slice(0, 1000)
        : DEFAULT_CHATBOT_SETTINGS.welcomeMessage,
    awayEnabled: typeof s.awayEnabled === "boolean" ? s.awayEnabled : DEFAULT_CHATBOT_SETTINGS.awayEnabled,
    awayMessage:
      typeof s.awayMessage === "string" && s.awayMessage.trim()
        ? s.awayMessage.trim().slice(0, 1000)
        : DEFAULT_CHATBOT_SETTINGS.awayMessage,
    businessStartHourIst: clampInt(s.businessStartHourIst, DEFAULT_CHATBOT_SETTINGS.businessStartHourIst, 0, 23),
    businessEndHourIst: clampInt(s.businessEndHourIst, DEFAULT_CHATBOT_SETTINGS.businessEndHourIst, 0, 23),
    cooldownMinutes: clampInt(s.cooldownMinutes, DEFAULT_CHATBOT_SETTINGS.cooldownMinutes, 0, 1440),
  };

  const rawFlows = Array.isArray(obj.flows) ? obj.flows : [];
  const flows: ChatbotFlowRule[] = [];
  const seenIds = new Set<string>();

  for (const item of rawFlows) {
    if (!item || typeof item !== "object") continue;
    const f = item as Record<string, unknown>;
    const name = typeof f.name === "string" ? f.name.trim().slice(0, 80) : "";
    const replyText = typeof f.replyText === "string" ? f.replyText.trim().slice(0, 1500) : "";
    const keywords = Array.isArray(f.keywords)
      ? Array.from(
          new Set(
            f.keywords
              .filter((k): k is string => typeof k === "string")
              .map((k) => k.trim().toLowerCase())
              .filter(Boolean),
          ),
        ).slice(0, 15)
      : [];
    if (!name || !replyText || keywords.length === 0) continue;

    const id = typeof f.id === "string" && f.id.trim() ? f.id.trim() : `flow-${flows.length + 1}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const matchType: ChatbotMatchType =
      f.matchType === "EXACT" || f.matchType === "STARTS_WITH" ? f.matchType : "CONTAINS";

    flows.push({
      id,
      name,
      enabled: typeof f.enabled === "boolean" ? f.enabled : true,
      keywords,
      matchType,
      priority: clampInt(f.priority, 50, 1, 100),
      replyText,
      includeStoreLink: typeof f.includeStoreLink === "boolean" ? f.includeStoreLink : false,
      tagCustomer: typeof f.tagCustomer === "string" && f.tagCustomer.trim() ? f.tagCustomer.trim().slice(0, 32) : null,
      hitCount: clampInt(f.hitCount, 0, 0, 1_000_000),
      updatedAt: typeof f.updatedAt === "string" ? f.updatedAt : new Date().toISOString(),
    });
  }

  flows.sort((a, b) => b.priority - a.priority);
  return { settings, flows: flows.slice(0, 30) };
}

export function buildStarterChatbotFlows(businessName: string): ChatbotFlowRule[] {
  const shop = businessName.trim() || "{business}";
  const now = new Date().toISOString();
  return [
    {
      id: "flow-starter-catalog",
      name: "Catalog & Price Menu",
      enabled: true,
      keywords: ["price", "rate", "menu", "catalog", "catalogue", "kitne", "cost"],
      matchType: "CONTAINS",
      priority: 90,
      replyText: `Namaste! Check latest prices and products at ${shop} here: {store}. Reply with any item name for bulk or custom rates.`,
      includeStoreLink: true,
      tagCustomer: "Price-Inquiry",
      hitCount: 0,
      updatedAt: now,
    },
    {
      id: "flow-starter-order",
      name: "Order & Delivery Desk",
      enabled: true,
      keywords: ["order", "delivery", "book", "chahiye", "home delivery", "pickup"],
      matchType: "CONTAINS",
      priority: 85,
      replyText: `Ji haan! You can place your order directly at {store} or reply here with item names + quantity. Call {phone} for urgent delivery.`,
      includeStoreLink: true,
      tagCustomer: "WhatsApp-Lead",
      hitCount: 0,
      updatedAt: now,
    },
    {
      id: "flow-starter-timings",
      name: "Store Timings & Address",
      enabled: true,
      keywords: ["timing", "timings", "open", "address", "location", "kaha"],
      matchType: "CONTAINS",
      priority: 75,
      replyText: `{business} is open 9 AM – 9 PM IST. Visit us at: {address}. Need help? Call {phone}.`,
      includeStoreLink: false,
      tagCustomer: null,
      hitCount: 0,
      updatedAt: now,
    },
    {
      id: "flow-starter-upi",
      name: "Payment & UPI Help",
      enabled: true,
      keywords: ["upi", "pay", "payment", "gpay", "phonepe", "paytm", "bill"],
      matchType: "CONTAINS",
      priority: 70,
      replyText: `For quick payment or invoice verification at {business}, please share your invoice number or UPI screenshot here and our team will confirm immediately.`,
      includeStoreLink: false,
      tagCustomer: null,
      hitCount: 0,
      updatedAt: now,
    },
  ];
}

export function isOutsideBusinessHoursIst(
  settings: Pick<ChatbotSettings, "businessStartHourIst" | "businessEndHourIst">,
  now = new Date(),
): { outside: boolean; currentIstHour: number } {
  const istDate = new Date(now.getTime() + IST_OFFSET_MS);
  const hour = istDate.getUTCHours();
  const start = settings.businessStartHourIst;
  const end = settings.businessEndHourIst;
  if (start === end) return { outside: false, currentIstHour: hour };
  const isOpen = start < end ? hour >= start && hour < end : hour >= start || hour < end;
  return { outside: !isOpen, currentIstHour: hour };
}

function interpolateBotTokens(
  template: string,
  ctx: { businessName: string; storeUrl?: string | null; address?: string | null; phone?: string | null },
): string {
  return template
    .replace(/\{business\}/gi, ctx.businessName.trim() || "our store")
    .replace(/\{store\}/gi, ctx.storeUrl?.trim() || "our online catalog")
    .replace(/\{address\}/gi, ctx.address?.trim() || "our store location")
    .replace(/\{phone\}/gi, ctx.phone?.trim() || "our support desk");
}

function matchesKeyword(textLower: string, keyword: string, matchType: ChatbotMatchType): boolean {
  if (matchType === "EXACT") return textLower === keyword;
  if (matchType === "STARTS_WITH") return textLower.startsWith(keyword);
  return textLower.includes(keyword);
}

export function evaluateChatbotReply(input: {
  store: WhatsAppChatbotStore;
  inboundText: string;
  isFirstInboundInThread?: boolean;
  businessName: string;
  storeUrl?: string | null;
  address?: string | null;
  phone?: string | null;
  now?: Date;
}): ChatbotEvalResult {
  if (!input.store.settings.enabled) {
    return { matched: false, trigger: "NONE", reason: "BOT_DISABLED" };
  }

  const textLower = input.inboundText.trim().toLowerCase();
  if (!textLower) {
    return { matched: false, trigger: "NONE", reason: "EMPTY_MESSAGE" };
  }

  const sortedFlows = [...input.store.flows]
    .filter((f) => f.enabled)
    .sort((a, b) => b.priority - a.priority);

  for (const flow of sortedFlows) {
    const hitKw = flow.keywords.find((kw) => matchesKeyword(textLower, kw, flow.matchType));
    if (hitKw) {
      let rendered = interpolateBotTokens(flow.replyText, input);
      if (flow.includeStoreLink && input.storeUrl && !rendered.includes(input.storeUrl)) {
        rendered = `${rendered}\n${input.storeUrl}`;
      }
      return {
        matched: true,
        trigger: "KEYWORD_FLOW",
        flowId: flow.id,
        flowName: flow.name,
        matchedKeyword: hitKw,
        replyText: rendered,
        tagCustomer: flow.tagCustomer,
      };
    }
  }

  const hours = isOutsideBusinessHoursIst(input.store.settings, input.now ?? new Date());
  if (input.store.settings.awayEnabled && hours.outside) {
    return {
      matched: true,
      trigger: "AWAY_HOURS",
      replyText: interpolateBotTokens(input.store.settings.awayMessage, input),
    };
  }

  if (input.store.settings.welcomeEnabled && input.isFirstInboundInThread) {
    return {
      matched: true,
      trigger: "WELCOME",
      replyText: interpolateBotTokens(input.store.settings.welcomeMessage, input),
    };
  }

  return { matched: false, trigger: "NONE", reason: "NO_RULE_MATCHED" };
}

export function summarizeChatbotStore(store: WhatsAppChatbotStore, now = new Date()) {
  const hours = isOutsideBusinessHoursIst(store.settings, now);
  return {
    botEnabled: store.settings.enabled,
    totalFlows: store.flows.length,
    enabledFlows: store.flows.filter((f) => f.enabled).length,
    totalHits: store.flows.reduce((sum, f) => sum + f.hitCount, 0),
    outsideBusinessHours: hours.outside,
    currentIstHour: hours.currentIstHour,
  };
}
