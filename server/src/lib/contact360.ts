/**
 * Phase 103 — Unified Contact 360 Profile Engine
 *
 * Zero-dependency domain engine that unifies:
 * - Customer master record + linked CRM Leads/Deals
 * - Invoices, Store Orders, Khata Ledger Entries, WhatsApp/SMS/Call MessageLogs, and CRM Lead Activities
 * - Lifetime Value (LTV), Open Pipeline, Khata Balance, and 0–100 Relationship Health Score
 * - Unified Chronological Activity Timeline & OWASP formula-safe CSV export
 */

export type Contact360Tier = "CHAMPION" | "LOYAL" | "ACTIVE" | "AT_RISK" | "PROSPECT";

export type Contact360EventCategory = "CRM" | "INVOICE" | "ORDER" | "KHATA" | "MESSAGE";

export interface Contact360TimelineEvent {
  id: string;
  category: Contact360EventCategory;
  type: string;
  title: string;
  subtitle: string | null;
  amountPaise: number | null;
  status: string | null;
  timestamp: string;
}

export interface Contact360CustomerInput {
  id: string;
  name: string;
  phone?: string | null;
  address?: string | null;
  gstin?: string | null;
  balance: number; // paise (+ve = receivable)
  tags: string[];
  createdAt: Date | string;
}

export interface Contact360LeadInput {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  company?: string | null;
  source: string;
  status: string;
  temperature: string;
  estimatedValuePaise: number;
  score: number;
  tags: string[];
  stageName: string;
  stageColor: string;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface Contact360InvoiceInput {
  id: string;
  number: string;
  total: number;
  paidAmount: number;
  status: string;
  date: Date | string;
}

export interface Contact360OrderInput {
  id: string;
  orderNumber?: string | null;
  total: number;
  status: string;
  createdAt: Date | string;
}

export interface Contact360LedgerInput {
  id: string;
  type: string; // GAVE | GOT
  amount: number;
  note?: string | null;
  date: Date | string;
}

export interface Contact360MessageInput {
  id: string;
  channel: string;
  kind: string;
  body: string;
  status: string;
  createdAt: Date | string;
}

export interface Contact360LeadActivityInput {
  id: string;
  leadId: string;
  type: string;
  title: string;
  body?: string | null;
  createdAt: Date | string;
}

export interface Contact360Profile {
  displayName: string;
  phone: string | null;
  email: string | null;
  company: string | null;
  address: string | null;
  gstin: string | null;
  isLinkedCustomer: boolean;
  customerId: string | null;
  tags: string[];
  tier: Contact360Tier;
  healthScore: number;
  metrics: {
    lifetimeBilledPaise: number;
    paidBilledPaise: number;
    orderRevenuePaise: number;
    openPipelinePaise: number;
    wonDealsPaise: number;
    khataBalancePaise: number;
    totalDeals: number;
    openDeals: number;
    wonDeals: number;
    invoiceCount: number;
    orderCount: number;
    messageCount: number;
    activityCount: number;
  };
  lastInteractionAt: string | null;
  timeline: Contact360TimelineEvent[];
}

function toIso(d: Date | string | null | undefined): string {
  if (!d) return new Date(0).toISOString();
  return d instanceof Date ? d.toISOString() : new Date(d).toISOString();
}

export function buildContact360Profile(input: {
  customer?: Contact360CustomerInput | null;
  leads: Contact360LeadInput[];
  invoices: Contact360InvoiceInput[];
  orders: Contact360OrderInput[];
  ledgerEntries: Contact360LedgerInput[];
  messages: Contact360MessageInput[];
  leadActivities: Contact360LeadActivityInput[];
  now?: Date;
}): Contact360Profile {
  const now = input.now ?? new Date();
  const c = input.customer ?? null;
  const primaryLead = input.leads[0] ?? null;

  const displayName = c?.name || primaryLead?.name || "Unknown Contact";
  const phone = c?.phone ?? primaryLead?.phone ?? null;
  const email = primaryLead?.email ?? null;
  const company = primaryLead?.company ?? null;

  const tagSet = new Set<string>();
  for (const t of c?.tags ?? []) tagSet.add(t);
  for (const l of input.leads) {
    for (const t of l.tags) tagSet.add(t);
  }

  const lifetimeBilledPaise = input.invoices.reduce((s, i) => s + Math.max(0, i.total || 0), 0);
  const paidBilledPaise = input.invoices.reduce((s, i) => s + Math.max(0, i.paidAmount || 0), 0);
  const orderRevenuePaise = input.orders.reduce((s, o) => s + Math.max(0, o.total || 0), 0);

  let openPipelinePaise = 0;
  let wonDealsPaise = 0;
  let openDeals = 0;
  let wonDeals = 0;

  for (const l of input.leads) {
    if (l.status === "WON") {
      wonDeals += 1;
      wonDealsPaise += Math.max(0, l.estimatedValuePaise || 0);
    } else if (l.status === "OPEN") {
      openDeals += 1;
      openPipelinePaise += Math.max(0, l.estimatedValuePaise || 0);
    }
  }

  const khataBalancePaise = c?.balance ?? 0;

  // Build unified chronological timeline
  const timeline: Contact360TimelineEvent[] = [];

  for (const inv of input.invoices) {
    timeline.push({
      id: `inv_${inv.id}`,
      category: "INVOICE",
      type: "INVOICE",
      title: `Invoice ${inv.number}`,
      subtitle: `Paid ₹${Math.round((inv.paidAmount || 0) / 100).toLocaleString("en-IN")}`,
      amountPaise: inv.total,
      status: inv.status,
      timestamp: toIso(inv.date),
    });
  }

  for (const ord of input.orders) {
    timeline.push({
      id: `ord_${ord.id}`,
      category: "ORDER",
      type: "ORDER",
      title: `Store Order ${ord.orderNumber || ord.id.slice(-6).toUpperCase()}`,
      subtitle: null,
      amountPaise: ord.total,
      status: ord.status,
      timestamp: toIso(ord.createdAt),
    });
  }

  for (const ent of input.ledgerEntries) {
    timeline.push({
      id: `khata_${ent.id}`,
      category: "KHATA",
      type: ent.type,
      title: ent.type === "GAVE" ? "Khata Udhaar (Gave)" : "Khata Payment (Got)",
      subtitle: ent.note ?? null,
      amountPaise: ent.amount,
      status: ent.type,
      timestamp: toIso(ent.date),
    });
  }

  for (const msg of input.messages) {
    timeline.push({
      id: `msg_${msg.id}`,
      category: "MESSAGE",
      type: msg.channel,
      title: `${msg.channel} · ${msg.kind}`,
      subtitle: msg.body.slice(0, 140),
      amountPaise: null,
      status: msg.status,
      timestamp: toIso(msg.createdAt),
    });
  }

  for (const act of input.leadActivities) {
    timeline.push({
      id: `crm_${act.id}`,
      category: "CRM",
      type: act.type,
      title: act.title,
      subtitle: act.body ?? null,
      amountPaise: null,
      status: act.type,
      timestamp: toIso(act.createdAt),
    });
  }

  timeline.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  const lastInteractionAt = timeline[0]?.timestamp ?? null;

  // Deterministic 0–100 Relationship Health Score
  let score = 25;
  const totalTransactions = input.invoices.length + input.orders.length + wonDeals;
  if (totalTransactions >= 3) score += 25;
  else if (totalTransactions >= 1) score += 15;

  const totalMonetary = Math.max(lifetimeBilledPaise, orderRevenuePaise) + wonDealsPaise;
  if (totalMonetary >= 5_000_000) score += 20; // >= ₹50,000
  else if (totalMonetary >= 1_000_000) score += 12; // >= ₹10,000
  else if (totalMonetary > 0) score += 6;

  if (lastInteractionAt) {
    const daysSince = (now.getTime() - Date.parse(lastInteractionAt)) / 86_400_000;
    if (daysSince <= 7) score += 20;
    else if (daysSince <= 30) score += 12;
    else if (daysSince <= 90) score += 5;
    else score -= 10;
  }

  if (khataBalancePaise > 1_000_000 && totalMonetary > 0 && khataBalancePaise > totalMonetary * 0.6) {
    score -= 10; // High overdue receivable ratio
  }
  if (openDeals > 0) score += 5;

  const healthScore = Math.min(100, Math.max(0, Math.round(score)));

  let tier: Contact360Tier = "PROSPECT";
  if (totalTransactions === 0 && paidBilledPaise === 0 && orderRevenuePaise === 0) {
    tier = "PROSPECT";
  } else if (healthScore >= 80 && totalTransactions >= 2) {
    tier = "CHAMPION";
  } else if (healthScore >= 60) {
    tier = "LOYAL";
  } else if (healthScore >= 40) {
    tier = "ACTIVE";
  } else {
    tier = "AT_RISK";
  }

  return {
    displayName,
    phone,
    email,
    company,
    address: c?.address ?? null,
    gstin: c?.gstin ?? null,
    isLinkedCustomer: Boolean(c),
    customerId: c?.id ?? null,
    tags: Array.from(tagSet),
    tier,
    healthScore,
    metrics: {
      lifetimeBilledPaise,
      paidBilledPaise,
      orderRevenuePaise,
      openPipelinePaise,
      wonDealsPaise,
      khataBalancePaise,
      totalDeals: input.leads.length,
      openDeals,
      wonDeals,
      invoiceCount: input.invoices.length,
      orderCount: input.orders.length,
      messageCount: input.messages.length,
      activityCount: input.leadActivities.length,
    },
    lastInteractionAt,
    timeline: timeline.slice(0, 100),
  };
}

function csvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function formatContact360TimelineCsv(
  contactName: string,
  events: readonly Contact360TimelineEvent[],
): string {
  const header = ["Contact", "Timestamp", "Category", "Type", "Title", "Details", "Amount (INR)", "Status"];
  const lines = [header.map(csvCell).join(",")];
  for (const e of events) {
    const amt = e.amountPaise !== null ? (e.amountPaise / 100).toFixed(2) : "";
    lines.push(
      [contactName, e.timestamp, e.category, e.type, e.title, e.subtitle ?? "", amt, e.status ?? ""]
        .map(csvCell)
        .join(","),
    );
  }
  return lines.join("\n");
}
