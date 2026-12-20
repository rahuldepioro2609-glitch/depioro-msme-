import { DEFAULT_SLA_POLICY, type SupportPriority, type SupportSlaPolicy } from "./adminSupportDesk.js";

export const CUSTOMER_STATUS_FILTERS = ["ALL", "ACTIVE", "AWAITING_REPLY", "CLOSED"] as const;
export type CustomerStatusFilter = (typeof CUSTOMER_STATUS_FILTERS)[number];

export type PublicMessageLike = {
  id?: string;
  isAdmin: boolean;
  isInternal?: boolean;
  body: string;
  createdAt: Date | string;
  attachmentName?: string | null;
  attachmentUrl?: string | null;
};

export type CustomerLastMessage = {
  body: string;
  isAdmin: boolean;
  createdAt: string;
};

export type CustomerTicketSummary<T extends Record<string, unknown> = Record<string, unknown>> = T & {
  publicMessageCount: number;
  awaitingReply: boolean;
  lastMessage: CustomerLastMessage | null;
  responseTargetMinutes: number;
  responseTargetLabel: string;
  slaStateLabel: "WAITING_CUSTOMER" | "RESOLVED" | "TARGET_SET";
};

function asPriority(value: string): SupportPriority {
  const upper = value.toUpperCase();
  if (upper === "URGENT" || upper === "HIGH" || upper === "MEDIUM" || upper === "LOW") return upper;
  return "MEDIUM";
}

export function formatResponseTargetLabel(minutes: number): string {
  const safe = Math.max(1, Math.round(minutes));
  if (safe < 60) return `${safe}m`;
  if (safe % 1440 === 0) return `${safe / 1440}d`;
  if (safe % 60 === 0) return `${safe / 60}h`;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${m}m`;
}

function truncatePreview(text: string, max = 120): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= max) return normalized;
  return `${normalized.slice(0, max - 1).trimEnd()}…`;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function enrichCustomerTicketSummary<
  T extends {
    priority: string;
    status: string;
    _count?: { messages?: number };
    messages?: PublicMessageLike[];
  },
>(ticket: T, policy: SupportSlaPolicy = DEFAULT_SLA_POLICY): CustomerTicketSummary<Omit<T, "messages">> {
  const publicMessages = (ticket.messages ?? []).filter((m) => m.isInternal !== true);
  const sortedDesc = [...publicMessages].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  const latest = sortedDesc[0];

  const priority = asPriority(ticket.priority);
  const responseTargetMinutes = (policy[priority] ?? DEFAULT_SLA_POLICY.MEDIUM).firstResponseMinutes;
  const responseTargetLabel = formatResponseTargetLabel(responseTargetMinutes);

  const awaitingReply = ticket.status === "WAITING_FOR_CUSTOMER";
  const isClosed = ticket.status === "RESOLVED" || ticket.status === "CLOSED";

  const { messages: _omitMessages, ...rest } = ticket;
  const publicMessageCount =
    typeof ticket._count?.messages === "number" ? ticket._count.messages : publicMessages.length;

  return {
    ...rest,
    publicMessageCount,
    awaitingReply,
    lastMessage: latest
      ? {
          body: truncatePreview(latest.body),
          isAdmin: Boolean(latest.isAdmin),
          createdAt: toIso(latest.createdAt),
        }
      : null,
    responseTargetMinutes,
    responseTargetLabel,
    slaStateLabel: isClosed ? "RESOLVED" : awaitingReply ? "WAITING_CUSTOMER" : "TARGET_SET",
  };
}

export function sanitizeCustomerThreadView<
  T extends {
    priority: string;
    status: string;
    messages?: PublicMessageLike[];
  },
>(
  ticket: T,
  policy: SupportSlaPolicy = DEFAULT_SLA_POLICY,
): Omit<T, "messages"> & {
  messages: PublicMessageLike[];
  publicMessageCount: number;
  awaitingReply: boolean;
  responseTargetMinutes: number;
  responseTargetLabel: string;
  firstAdminReplyAt: string | null;
} {
  const publicMessages = (ticket.messages ?? [])
    .filter((m) => m.isInternal !== true)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  const firstAdmin = publicMessages.find((m) => m.isAdmin);
  const priority = asPriority(ticket.priority);
  const responseTargetMinutes = (policy[priority] ?? DEFAULT_SLA_POLICY.MEDIUM).firstResponseMinutes;

  return {
    ...ticket,
    messages: publicMessages,
    publicMessageCount: publicMessages.length,
    awaitingReply: ticket.status === "WAITING_FOR_CUSTOMER",
    responseTargetMinutes,
    responseTargetLabel: formatResponseTargetLabel(responseTargetMinutes),
    firstAdminReplyAt: firstAdmin ? toIso(firstAdmin.createdAt) : null,
  };
}

export function filterCustomerTickets<
  T extends {
    ticketNumber: string;
    subject: string;
    category: string;
    status: string;
  },
>(tickets: T[], opts: { status?: string; q?: string } = {}): T[] {
  const statusFilter = (opts.status ?? "ALL").trim().toUpperCase();
  const query = (opts.q ?? "").trim().toLowerCase();

  return tickets.filter((t) => {
    if (statusFilter === "ACTIVE") {
      if (t.status === "RESOLVED" || t.status === "CLOSED") return false;
    } else if (statusFilter === "AWAITING_REPLY") {
      if (t.status !== "WAITING_FOR_CUSTOMER") return false;
    } else if (statusFilter === "CLOSED") {
      if (t.status !== "RESOLVED" && t.status !== "CLOSED") return false;
    }

    if (query) {
      const hay = `${t.ticketNumber} ${t.subject} ${t.category}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });
}

export function validateCustomerStatusTransition(
  currentStatus: string,
  nextStatus: string,
): { valid: true; changed: boolean; reopened: boolean } | { valid: false; reason: string } {
  const next = nextStatus.toUpperCase();
  if (next !== "OPEN" && next !== "CLOSED") {
    return { valid: false, reason: "Customers can only set ticket status to OPEN or CLOSED" };
  }
  if (currentStatus === next) {
    return { valid: true, changed: false, reopened: false };
  }
  const reopened =
    next === "OPEN" &&
    (currentStatus === "CLOSED" || currentStatus === "RESOLVED" || currentStatus === "WAITING_FOR_CUSTOMER");
  return { valid: true, changed: true, reopened };
}
