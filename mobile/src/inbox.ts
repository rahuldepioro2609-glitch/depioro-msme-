import { api, post } from "./api";

// ---------- WhatsApp 2-Way Inbox ----------

export type WaThreadStatus = "OPEN" | "PENDING" | "RESOLVED";
export type WaReplyLanguage = "hinglish" | "hindi" | "english";

export interface WaSessionWindow {
  open: boolean;
  requiresTemplate: boolean;
  remainingMinutes: number;
  expiresAt: string | null;
}

export interface WaMessage {
  id: string;
  direction: "INBOUND" | "OUTBOUND";
  body: string;
  timestamp: string;
  status: "RECEIVED" | "SENT" | "DELIVERED" | "READ" | "FAILED";
  templateName?: string | null;
}

export interface WaThread {
  id: string;
  phone: string;
  contactName: string;
  customerId: string | null;
  status: WaThreadStatus;
  intent: string;
  unreadCount: number;
  lastInboundAt: string | null;
  lastMessageAt: string;
  lastMessagePreview: string;
  optedOut: boolean;
  aiDraft: string | null;
  messages: WaMessage[];
  sessionWindow: WaSessionWindow;
}

export interface WaInboxSummary {
  kpis: {
    totalThreads: number;
    openThreads: number;
    unreadThreads: number;
    activeWindow24h: number;
    windowExpired: number;
    optedOutCount: number;
    highIntentLeads: number;
  };
  threads: WaThread[];
}

export interface WaTemplate {
  id: string;
  name: string;
  category: string;
  language: string;
  status: string;
  bodyText: string;
  sampleParams: string[];
}

export function fetchWhatsAppInbox(filters?: { status?: string; q?: string }) {
  const params = new URLSearchParams();
  if (filters?.status && filters.status !== "ALL") params.set("status", filters.status);
  if (filters?.q?.trim()) params.set("q", filters.q.trim());
  const qs = params.toString();
  return api<WaInboxSummary>(`/whatsapp/inbox${qs ? `?${qs}` : ""}`);
}

export function simulateDemoWhatsAppInbound() {
  return post<WaInboxSummary & { ok: boolean; addedCount: number }>("/whatsapp/inbox/simulate-inbound", {
    seedDemo: true,
  });
}

export function draftWhatsAppReply(threadId: string, language: WaReplyLanguage = "hinglish") {
  return post<{ ok: boolean; draft: string; thread: WaThread }>(
    `/whatsapp/inbox/${encodeURIComponent(threadId)}/draft`,
    { language },
  );
}

export function sendWhatsAppReply(
  threadId: string,
  payload: { text?: string; templateId?: string; params?: string[] },
) {
  return post<{ ok: boolean; thread: WaThread; waLink: string }>(
    `/whatsapp/inbox/${encodeURIComponent(threadId)}/reply`,
    payload,
  );
}

export function updateWhatsAppThreadStatus(
  threadId: string,
  payload: { status?: WaThreadStatus; markRead?: boolean },
) {
  return api<{ ok: boolean; thread: WaThread }>(
    `/whatsapp/inbox/${encodeURIComponent(threadId)}/status`,
    { method: "PATCH", body: payload },
  );
}

export function fetchWhatsAppTemplates() {
  return api<{ templates: WaTemplate[] }>("/whatsapp/templates");
}

// ---------- CRM Leads ----------

export type CrmTemperature = "HOT" | "WARM" | "COLD";
export type CrmActivityType = "NOTE" | "CALL" | "WHATSAPP" | "EMAIL" | "TASK";

export interface CrmStage {
  id: string;
  name: string;
  slug: string;
  position: number;
  color: string;
  winProbability: number;
  isWon?: boolean;
  isLost?: boolean;
}

export interface CrmActivity {
  id: string;
  type: string;
  title: string;
  body?: string | null;
  createdAt: string;
}

export interface CrmLead {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  company: string | null;
  source: string;
  status: "OPEN" | "WON" | "LOST";
  temperature: CrmTemperature;
  estimatedValuePaise: number;
  score: number;
  tags: string[];
  notes: string | null;
  stageId: string;
  stage: CrmStage;
  pipeline?: { id: string; name: string; stages: CrmStage[] };
  activities?: CrmActivity[];
  _count?: { activities: number };
  updatedAt: string;
}

export interface CrmBootstrapResponse {
  activePipeline: { id: string; name: string; stages: CrmStage[] };
  leads: CrmLead[];
  summary: {
    totalLeads: number;
    openLeads: number;
    wonLeads: number;
    lostLeads: number;
    pipelineValuePaise: number;
    wonValuePaise: number;
  };
  sources: string[];
}

export function fetchCrmBootstrap() {
  return api<CrmBootstrapResponse>("/crm/bootstrap");
}

export function fetchCrmLeadDetail(leadId: string) {
  return api<{ lead: CrmLead }>(`/crm/leads/${encodeURIComponent(leadId)}`);
}

export function createCrmLead(payload: {
  name: string;
  phone?: string;
  company?: string;
  source?: string;
  temperature?: CrmTemperature;
  estimatedValuePaise?: number;
  notes?: string;
}) {
  return post<{ lead: CrmLead }>("/crm/leads", payload);
}

export function updateCrmLeadStage(leadId: string, stageId: string) {
  return api<{ lead: CrmLead }>(`/crm/leads/${encodeURIComponent(leadId)}`, {
    method: "PATCH",
    body: { stageId },
  });
}

export function logCrmLeadActivity(
  leadId: string,
  payload: { type: CrmActivityType; title: string; body?: string },
) {
  return post<{ activity: CrmActivity }>(`/crm/leads/${encodeURIComponent(leadId)}/activities`, payload);
}

// ---------- Local UI Formatting Helpers ----------

export function formatWindowBadge(win: WaSessionWindow): { label: string; color: string; bg: string } {
  if (!win.open || win.remainingMinutes <= 0) {
    return { label: "24h expired", color: "#b91c1c", bg: "#fee2e2" };
  }
  if (win.remainingMinutes < 60) {
    return { label: `${Math.ceil(win.remainingMinutes)}m left`, color: "#b45309", bg: "#fef3c7" };
  }
  const h = Math.floor(win.remainingMinutes / 60);
  const m = Math.round(win.remainingMinutes % 60);
  return {
    label: m > 0 ? `${h}h ${m}m left` : `${h}h left`,
    color: win.remainingMinutes <= 180 ? "#b45309" : "#047857",
    bg: win.remainingMinutes <= 180 ? "#fef3c7" : "#ecfdf5",
  };
}

export function formatIntentBadge(intent: string): string {
  switch (intent) {
    case "ORDER_INQUIRY":
      return "Order";
    case "PRICE_QUOTE":
      return "Price quote";
    case "SUPPORT_ISSUE":
      return "Support";
    case "PAYMENT_STATUS":
      return "Payment";
    case "OPT_OUT":
      return "Opt-out";
    default:
      return "General";
  }
}

export function buildWaUrl(phone: string, text?: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 8) return null;
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  const base = ["https:", "//", "wa.me/", normalized].join("");
  return text?.trim() ? `${base}?text=${encodeURIComponent(text.trim())}` : base;
}
