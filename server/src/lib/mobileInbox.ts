/**
 * Zero-dependency helpers for Mobile 2-Way WhatsApp & CRM Lead Inbox (Phase 163).
 */

export interface SessionWindowBadge {
  label: string;
  tone: "open" | "expiring" | "expired";
}

export function formatSessionWindowBadge(remainingMinutes: number, open: boolean): SessionWindowBadge {
  if (!open || remainingMinutes <= 0) {
    return { label: "Expired · Template only", tone: "expired" };
  }
  if (remainingMinutes < 60) {
    return { label: `${Math.ceil(remainingMinutes)}m left`, tone: "expiring" };
  }
  const hours = Math.floor(remainingMinutes / 60);
  const mins = Math.round(remainingMinutes % 60);
  const label = mins > 0 ? `${hours}h ${mins}m left` : `${hours}h left`;
  return {
    label,
    tone: remainingMinutes <= 180 ? "expiring" : "open",
  };
}

const INTENT_LABELS: Record<string, string> = {
  ORDER_INQUIRY: "Order inquiry",
  PRICE_QUOTE: "Price quote",
  SUPPORT_ISSUE: "Support",
  PAYMENT_STATUS: "Payment",
  OPT_OUT: "Opt-out",
  GENERAL: "General",
};

export function formatIntentLabel(intent: string | null | undefined): string {
  if (!intent) return "General";
  return INTENT_LABELS[intent.toUpperCase()] ?? "General";
}

export function computeInboxBadges(input: { unreadWhatsApp: number; hotOpenLeads: number }) {
  const unreadWhatsApp = Math.max(0, Math.floor(input.unreadWhatsApp || 0));
  const hotOpenLeads = Math.max(0, Math.floor(input.hotOpenLeads || 0));
  return {
    unreadWhatsApp,
    hotOpenLeads,
    totalAttention: unreadWhatsApp + hotOpenLeads,
  };
}

export function buildWhatsAppDirectUrl(phone: string, text?: string): string | null {
  const digits = (phone || "").replace(/\D/g, "");
  if (digits.length < 8) return null;
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  const base = ["https:", "//", "wa.me/", normalized].join("");
  if (text && text.trim()) {
    return `${base}?text=${encodeURIComponent(text.trim())}`;
  }
  return base;
}
