export const WHATSAPP_INBOX_RULE_TYPE = "WHATSAPP_CONVERSATION_INBOX";

export const WHATSAPP_SESSION_WINDOW_MS = 24 * 60 * 60 * 1000;

export type WhatsAppConversationIntent =
  | "ORDER_INQUIRY"
  | "PRICE_QUOTE"
  | "SUPPORT_ISSUE"
  | "PAYMENT_STATUS"
  | "OPT_OUT"
  | "GENERAL";

export type WhatsAppThreadStatus = "OPEN" | "PENDING" | "RESOLVED";

export interface WhatsAppInboxMessage {
  id: string;
  externalId?: string | null;
  direction: "INBOUND" | "OUTBOUND";
  body: string;
  timestamp: string;
  status: "RECEIVED" | "SENT" | "DELIVERED" | "READ" | "FAILED";
  templateName?: string | null;
  providerRef?: string | null;
}

export interface WhatsAppConversationThread {
  id: string;
  phone: string;
  contactName: string;
  customerId: string | null;
  status: WhatsAppThreadStatus;
  intent: WhatsAppConversationIntent;
  unreadCount: number;
  lastInboundAt: string | null;
  lastMessageAt: string;
  lastMessagePreview: string;
  optedOut: boolean;
  aiDraft: string | null;
  messages: WhatsAppInboxMessage[];
}

export interface WhatsAppInboxStore {
  threads: WhatsAppConversationThread[];
}

export interface SessionWindowState {
  open: boolean;
  requiresTemplate: boolean;
  remainingMinutes: number;
  expiresAt: string | null;
}

export function evaluateSessionWindow(
  lastInboundAt: string | null | undefined,
  now = new Date(),
): SessionWindowState {
  if (!lastInboundAt) {
    return { open: false, requiresTemplate: true, remainingMinutes: 0, expiresAt: null };
  }
  const inboundMs = Date.parse(lastInboundAt);
  if (Number.isNaN(inboundMs)) {
    return { open: false, requiresTemplate: true, remainingMinutes: 0, expiresAt: null };
  }
  const expiresMs = inboundMs + WHATSAPP_SESSION_WINDOW_MS;
  const diffMs = expiresMs - now.getTime();
  if (diffMs <= 0) {
    return {
      open: false,
      requiresTemplate: true,
      remainingMinutes: 0,
      expiresAt: new Date(expiresMs).toISOString(),
    };
  }
  return {
    open: true,
    requiresTemplate: false,
    remainingMinutes: Math.ceil(diffMs / 60_000),
    expiresAt: new Date(expiresMs).toISOString(),
  };
}

export function classifyInboundIntent(text: string): WhatsAppConversationIntent {
  const lower = text.trim().toLowerCase();
  if (!lower) return "GENERAL";

  if (/^(stop|unsubscribe|cancel messages|opt out|band karo|mat bhejo)\b/.test(lower)) {
    return "OPT_OUT";
  }
  if (/\b(complaint|damaged|broken|wrong item|refund|missing|late|kharab|galat|problem|issue)\b/.test(lower)) {
    return "SUPPORT_ISSUE";
  }
  if (/\b(payment|paid|upi|gpay|phonepe|paytm|bill|invoice|receipt|balance|due|udhaar)\b/.test(lower)) {
    return "PAYMENT_STATUS";
  }
  if (/\b(price|rate|cost|kitne|kitna|quote|quotation|discount|offer|charge|mrp)\b/.test(lower)) {
    return "PRICE_QUOTE";
  }
  if (/\b(order|delivery|deliver|available|stock|book|booking|chahiye|bhej do|pickup|timing|open)\b/.test(lower)) {
    return "ORDER_INQUIRY";
  }
  return "GENERAL";
}

export function draftWhatsAppSmartReply(input: {
  thread: Pick<WhatsAppConversationThread, "contactName" | "intent" | "lastMessagePreview">;
  businessName: string;
  city?: string | null;
  phone?: string | null;
  language?: "hinglish" | "hindi" | "english";
}): string {
  const name = input.thread.contactName.trim().split(/\s+/)[0] || "Sir/Ma'am";
  const shop = input.businessName.trim() || "our store";
  const lang = input.language ?? "hinglish";
  const contactLine = input.phone ? ` Call/WhatsApp: ${input.phone}.` : "";

  if (input.thread.intent === "OPT_OUT") {
    return `Understood ${name} ji — we have unsubscribed your number from promotional updates from ${shop}.`;
  }

  if (lang === "english") {
    switch (input.thread.intent) {
      case "PRICE_QUOTE":
        return `Hello ${name}, thank you for contacting ${shop}! Could you share the item name or quantity you need? We will send you our best price right away.${contactLine}`;
      case "ORDER_INQUIRY":
        return `Hello ${name}, yes! We are taking orders at ${shop}${input.city ? ` (${input.city})` : ""}. Please share your required items and preferred delivery/pickup time so we can confirm immediately.`;
      case "PAYMENT_STATUS":
        return `Hello ${name}, thank you for checking in with ${shop}. Please share your invoice or UPI reference number and we will verify your payment status right away.`;
      case "SUPPORT_ISSUE":
        return `Hello ${name}, we sincerely apologize for the inconvenience from ${shop}. Please share your order number or a quick photo so our team can resolve this on priority.${contactLine}`;
      default:
        return `Hello ${name}, thank you for messaging ${shop}! How can we help you today?`;
    }
  }

  if (lang === "hindi") {
    switch (input.thread.intent) {
      case "PRICE_QUOTE":
        return `नमस्ते ${name} जी! ${shop} से संपर्क करने के लिए धन्यवाद। कृपया प्रोडक्ट का नाम या मात्रा बताएं, हम आपको तुरंत सबसे अच्छा रेट भेजते हैं।`;
      case "ORDER_INQUIRY":
        return `नमस्ते ${name} जी! ${shop} पर ऑर्डर उपलब्ध हैं। कृपया अपनी ज़रूरत के आइटम और डिलीवरी/पिकअप समय बताएं, हम अभी कन्फर्म करते हैं।`;
      case "PAYMENT_STATUS":
        return `नमस्ते ${name} जी! कृपया अपना बिल नंबर या UPI रेफरेंस साझा करें, ${shop} टीम तुरंत पेमेंट स्टेटस चेक करके बताएगी।`;
      case "SUPPORT_ISSUE":
        return `नमस्ते ${name} जी, असुविधा के लिए क्षमा चाहते हैं। कृपया अपना ऑर्डर नंबर बताएं ताकि ${shop} टीम इसे प्राथमिकता पर हल कर सके।`;
      default:
        return `नमस्ते ${name} जी! ${shop} में आपका स्वागत है। बताइए आज हम आपकी क्या मदद कर सकते हैं?`;
    }
  }

  // Default: Hinglish
  switch (input.thread.intent) {
    case "PRICE_QUOTE":
      return `Namaste ${name} ji! ${shop} par message karne ke liye dhanyavaad. Kripya item ka naam ya quantity batayein, hum aapko abhi best rate bhej dete hain.${contactLine}`;
    case "ORDER_INQUIRY":
      return `Namaste ${name} ji! Ji haan, ${shop}${input.city ? ` (${input.city})` : ""} par order available hai. Apna item aur delivery/pickup time share karein, hum turant confirm kar denge.`;
    case "PAYMENT_STATUS":
      return `Namaste ${name} ji! Kripya apna bill number ya UPI screenshot/reference share karein, ${shop} team abhi verify karke update degi.`;
    case "SUPPORT_ISSUE":
      return `Namaste ${name} ji, aapko hui asuvidha ke liye hum maafi chahte hain. Kripya order number ya photo bhejein, ${shop} team isse priority par solve karegi.${contactLine}`;
    default:
      return `Namaste ${name} ji! ${shop} mein aapka swagat hai. Batayein aaj hum aapki kya madad kar sakte hain?`;
  }
}

export function normalizeWhatsAppInboxStore(raw: unknown): WhatsAppInboxStore {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const list = Array.isArray(obj.threads) ? obj.threads : [];
  const threads: WhatsAppConversationThread[] = [];
  const seenPhones = new Set<string>();

  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const t = item as Record<string, unknown>;
    const phone = typeof t.phone === "string" ? t.phone.trim() : "";
    if (!phone || seenPhones.has(phone)) continue;
    seenPhones.add(phone);

    const rawMsgs = Array.isArray(t.messages) ? t.messages : [];
    const messages: WhatsAppInboxMessage[] = rawMsgs
      .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === "object"))
      .map((m, idx): WhatsAppInboxMessage => ({
        id: typeof m.id === "string" && m.id.trim() ? m.id.trim() : `msg-${idx}`,
        externalId: typeof m.externalId === "string" ? m.externalId : null,
        direction: m.direction === "OUTBOUND" ? "OUTBOUND" : "INBOUND",
        body: typeof m.body === "string" ? m.body : "",
        timestamp: typeof m.timestamp === "string" ? m.timestamp : new Date().toISOString(),
        status:
          m.status === "SENT" || m.status === "DELIVERED" || m.status === "READ" || m.status === "FAILED"
            ? m.status
            : "RECEIVED",
        templateName: typeof m.templateName === "string" ? m.templateName : null,
        providerRef: typeof m.providerRef === "string" ? m.providerRef : null,
      }))
      .slice(-40);

    const status: WhatsAppThreadStatus =
      t.status === "PENDING" || t.status === "RESOLVED" ? t.status : "OPEN";
    const intent: WhatsAppConversationIntent =
      t.intent === "ORDER_INQUIRY" ||
      t.intent === "PRICE_QUOTE" ||
      t.intent === "SUPPORT_ISSUE" ||
      t.intent === "PAYMENT_STATUS" ||
      t.intent === "OPT_OUT"
        ? t.intent
        : "GENERAL";

    threads.push({
      id: typeof t.id === "string" && t.id.trim() ? t.id.trim() : `thr-${phone.replace(/\D/g, "")}`,
      phone,
      contactName: typeof t.contactName === "string" && t.contactName.trim() ? t.contactName.trim() : phone,
      customerId: typeof t.customerId === "string" ? t.customerId : null,
      status,
      intent,
      unreadCount: typeof t.unreadCount === "number" && t.unreadCount >= 0 ? Math.floor(t.unreadCount) : 0,
      lastInboundAt: typeof t.lastInboundAt === "string" ? t.lastInboundAt : null,
      lastMessageAt:
        typeof t.lastMessageAt === "string"
          ? t.lastMessageAt
          : (messages[messages.length - 1]?.timestamp ?? new Date().toISOString()),
      lastMessagePreview:
        typeof t.lastMessagePreview === "string"
          ? t.lastMessagePreview
          : (messages[messages.length - 1]?.body.slice(0, 140) ?? ""),
      optedOut: Boolean(t.optedOut),
      aiDraft: typeof t.aiDraft === "string" ? t.aiDraft : null,
      messages,
    });
  }

  threads.sort((a, b) => Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt));
  return { threads: threads.slice(0, 100) };
}

export function upsertInboundMessage(
  store: WhatsAppInboxStore,
  input: {
    phone: string;
    contactName?: string | null;
    customerId?: string | null;
    body: string;
    externalId?: string | null;
    timestamp?: string;
  },
): { store: WhatsAppInboxStore; thread: WhatsAppConversationThread; duplicate: boolean } {
  const ts = input.timestamp || new Date().toISOString();
  const body = input.body.trim().slice(0, 2000);
  const threads = store.threads.map((t) => ({ ...t, messages: [...t.messages] }));
  const existingIdx = threads.findIndex((t) => t.phone === input.phone);

  if (existingIdx !== -1 && input.externalId) {
    const dup = threads[existingIdx].messages.some((m) => m.externalId === input.externalId);
    if (dup) {
      return { store, thread: threads[existingIdx], duplicate: true };
    }
  }

  const intent = classifyInboundIntent(body);
  const newMsg: WhatsAppInboxMessage = {
    id: `in-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    externalId: input.externalId ?? null,
    direction: "INBOUND",
    body,
    timestamp: ts,
    status: "RECEIVED",
  };

  let thread: WhatsAppConversationThread;
  if (existingIdx !== -1) {
    const prev = threads[existingIdx];
    thread = {
      ...prev,
      contactName: input.contactName?.trim() || prev.contactName,
      customerId: input.customerId ?? prev.customerId,
      status: intent === "OPT_OUT" ? "RESOLVED" : "OPEN",
      intent,
      unreadCount: prev.unreadCount + 1,
      lastInboundAt: ts,
      lastMessageAt: ts,
      lastMessagePreview: body.slice(0, 140),
      optedOut: intent === "OPT_OUT" ? true : prev.optedOut,
      messages: [...prev.messages, newMsg].slice(-40),
    };
    threads.splice(existingIdx, 1);
  } else {
    thread = {
      id: `thr-${input.phone.replace(/\D/g, "") || Date.now().toString(36)}`,
      phone: input.phone,
      contactName: input.contactName?.trim() || input.phone,
      customerId: input.customerId ?? null,
      status: intent === "OPT_OUT" ? "RESOLVED" : "OPEN",
      intent,
      unreadCount: 1,
      lastInboundAt: ts,
      lastMessageAt: ts,
      lastMessagePreview: body.slice(0, 140),
      optedOut: intent === "OPT_OUT",
      aiDraft: null,
      messages: [newMsg],
    };
  }

  const nextThreads = [thread, ...threads]
    .sort((a, b) => Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt))
    .slice(0, 100);

  return { store: { threads: nextThreads }, thread, duplicate: false };
}

export function appendOutboundMessage(
  store: WhatsAppInboxStore,
  threadId: string,
  msg: {
    body: string;
    status: "SENT" | "FAILED";
    templateName?: string | null;
    providerRef?: string | null;
    timestamp?: string;
  },
): { store: WhatsAppInboxStore; thread: WhatsAppConversationThread | null } {
  const idx = store.threads.findIndex((t) => t.id === threadId);
  if (idx === -1) return { store, thread: null };

  const ts = msg.timestamp || new Date().toISOString();
  const threads = store.threads.map((t) => ({ ...t, messages: [...t.messages] }));
  const prev = threads[idx];
  const outMsg: WhatsAppInboxMessage = {
    id: `out-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    direction: "OUTBOUND",
    body: msg.body,
    timestamp: ts,
    status: msg.status,
    templateName: msg.templateName ?? null,
    providerRef: msg.providerRef ?? null,
  };

  const updated: WhatsAppConversationThread = {
    ...prev,
    unreadCount: 0,
    aiDraft: null,
    lastMessageAt: ts,
    lastMessagePreview: msg.body.slice(0, 140),
    messages: [...prev.messages, outMsg].slice(-40),
  };

  threads.splice(idx, 1);
  const nextThreads = [updated, ...threads].sort(
    (a, b) => Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt),
  );
  return { store: { threads: nextThreads }, thread: updated };
}

export function buildDemoInboundMessages(businessName: string, now = new Date()) {
  const shop = businessName.trim() || "your store";
  return [
    {
      phone: "+919826011122",
      contactName: "Rohan Verma",
      body: `Namaste! ${shop} par festive combo ka price kitna hai? 5 packs chahiye.`,
      externalId: "demo-in-price-1",
      timestamp: new Date(now.getTime() - 25 * 60_000).toISOString(),
    },
    {
      phone: "+919826033344",
      contactName: "Anjali Sharma",
      body: "Hi, is home delivery available today evening around 6 PM?",
      externalId: "demo-in-order-2",
      timestamp: new Date(now.getTime() - 2 * 60 * 60_000).toISOString(),
    },
    {
      phone: "+919826055566",
      contactName: "Vikas Patidar",
      body: "Sir I paid via UPI yesterday for invoice #104, please confirm payment status.",
      externalId: "demo-in-pay-3",
      // 27 hours ago so teams can immediately see the 24h expired window -> template enforcement!
      timestamp: new Date(now.getTime() - 27 * 60 * 60_000).toISOString(),
    },
  ];
}

export function summarizeWhatsAppInbox(
  threads: WhatsAppConversationThread[],
  filters?: { status?: string; intent?: string; window?: string; q?: string },
  now = new Date(),
) {
  let openThreads = 0;
  let unreadThreads = 0;
  let activeWindow24h = 0;
  let windowExpired = 0;
  let optedOutCount = 0;
  let highIntentLeads = 0;

  const enriched = threads.map((t) => {
    const sessionWindow = evaluateSessionWindow(t.lastInboundAt, now);
    if (t.status === "OPEN") openThreads++;
    if (t.unreadCount > 0) unreadThreads++;
    if (sessionWindow.open) activeWindow24h++;
    else windowExpired++;
    if (t.optedOut) optedOutCount++;
    if ((t.intent === "PRICE_QUOTE" || t.intent === "ORDER_INQUIRY") && t.status !== "RESOLVED") {
      highIntentLeads++;
    }
    return { ...t, sessionWindow };
  });

  const statusFilter = filters?.status?.trim().toUpperCase() || "";
  const intentFilter = filters?.intent?.trim().toUpperCase() || "";
  const windowFilter = filters?.window?.trim().toLowerCase() || "";
  const q = filters?.q?.trim().toLowerCase() || "";

  const filtered = enriched.filter((t) => {
    if (statusFilter && t.status !== statusFilter) return false;
    if (intentFilter && t.intent !== intentFilter) return false;
    if (windowFilter === "open" && !t.sessionWindow.open) return false;
    if (windowFilter === "expired" && t.sessionWindow.open) return false;
    if (
      q &&
      !t.contactName.toLowerCase().includes(q) &&
      !t.phone.toLowerCase().includes(q) &&
      !t.lastMessagePreview.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  return {
    kpis: {
      totalThreads: threads.length,
      openThreads,
      unreadThreads,
      activeWindow24h,
      windowExpired,
      optedOutCount,
      highIntentLeads,
    },
    threads: filtered,
  };
}

function escapeCsvCell(raw: unknown): string {
  const s = String(raw ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function formatWhatsAppInboxCsv(
  threads: WhatsAppConversationThread[],
  now = new Date(),
): string {
  const header = [
    "Contact Name",
    "Phone",
    "Status",
    "Intent",
    "Unread",
    "24h Window",
    "Opted Out",
    "Messages",
    "Last Message At",
    "Last Message Preview",
  ].join(",");

  const rows = threads.map((t) => {
    const win = evaluateSessionWindow(t.lastInboundAt, now);
    return [
      t.contactName,
      t.phone,
      t.status,
      t.intent,
      t.unreadCount,
      win.open ? `OPEN (${win.remainingMinutes}m left)` : "EXPIRED (Template Only)",
      t.optedOut ? "YES" : "NO",
      t.messages.length,
      t.lastMessageAt,
      t.lastMessagePreview,
    ]
      .map(escapeCsvCell)
      .join(",");
  });

  return [header, ...rows].join("\n");
}
