export const WHATSAPP_COMPLIANCE_RULE_TYPE = "WHATSAPP_BROADCAST_COMPLIANCE";

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export type OptOutReason = "CUSTOMER_STOP" | "MANUAL_SUPPRESSION" | "BOUNCED";
export type OptOutSource = "WEBHOOK" | "INBOX" | "ADMIN";
export type SegmentBase = "ALL" | "DUE" | "TAG" | "HIGH_VALUE" | "NEW_30D" | "INACTIVE_60D";

export interface WhatsAppOptOutEntry {
  phone: string;
  reason: OptOutReason;
  source: OptOutSource;
  optedOutAt: string;
}

export interface WhatsAppCompliancePolicy {
  enforceOptOut: boolean;
  enforceQuietHoursIst: boolean;
  quietStartHourIst: number; // 0-23, default 21 (9 PM IST)
  quietEndHourIst: number; // 0-23, default 9 (9 AM IST)
  maxMessagesPerCustomerPerWeek: number; // 1-20, default 3
  batchSize: number; // 10-500, default 50
  batchDelaySeconds: number; // 0-300, default 15
}

export interface WhatsAppComplianceStore {
  policy: WhatsAppCompliancePolicy;
  optOuts: WhatsAppOptOutEntry[];
}

export interface QuietHoursStatus {
  inQuietHours: boolean;
  currentIstHour: number;
  currentIstLabel: string;
  windowLabel: string;
  nextAllowedIso: string | null;
}

export interface SegmentCustomerInput {
  id: string;
  name: string;
  phone: string | null;
  tags: string[];
  balance: number; // paise (>0 means due)
  totalSpent: number; // paise
  lastOrderAt: Date | string | null;
  createdAt: Date | string;
}

export interface SegmentFilterInput {
  base: SegmentBase;
  tag?: string | null;
  minSpendPaise?: number;
}

export const DEFAULT_COMPLIANCE_POLICY: WhatsAppCompliancePolicy = {
  enforceOptOut: true,
  enforceQuietHoursIst: true,
  quietStartHourIst: 21,
  quietEndHourIst: 9,
  maxMessagesPerCustomerPerWeek: 3,
  batchSize: 50,
  batchDelaySeconds: 15,
};

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function normalizeComplianceStore(raw: unknown): WhatsAppComplianceStore {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const p = obj.policy && typeof obj.policy === "object" ? (obj.policy as Record<string, unknown>) : {};

  const policy: WhatsAppCompliancePolicy = {
    enforceOptOut: typeof p.enforceOptOut === "boolean" ? p.enforceOptOut : DEFAULT_COMPLIANCE_POLICY.enforceOptOut,
    enforceQuietHoursIst:
      typeof p.enforceQuietHoursIst === "boolean"
        ? p.enforceQuietHoursIst
        : DEFAULT_COMPLIANCE_POLICY.enforceQuietHoursIst,
    quietStartHourIst: clampInt(p.quietStartHourIst, DEFAULT_COMPLIANCE_POLICY.quietStartHourIst, 0, 23),
    quietEndHourIst: clampInt(p.quietEndHourIst, DEFAULT_COMPLIANCE_POLICY.quietEndHourIst, 0, 23),
    maxMessagesPerCustomerPerWeek: clampInt(
      p.maxMessagesPerCustomerPerWeek,
      DEFAULT_COMPLIANCE_POLICY.maxMessagesPerCustomerPerWeek,
      1,
      20,
    ),
    batchSize: clampInt(p.batchSize, DEFAULT_COMPLIANCE_POLICY.batchSize, 10, 500),
    batchDelaySeconds: clampInt(p.batchDelaySeconds, DEFAULT_COMPLIANCE_POLICY.batchDelaySeconds, 0, 300),
  };

  const list = Array.isArray(obj.optOuts) ? obj.optOuts : [];
  const seen = new Set<string>();
  const optOuts: WhatsAppOptOutEntry[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const e = item as Record<string, unknown>;
    const phone = typeof e.phone === "string" ? e.phone.trim() : "";
    if (!phone || seen.has(phone)) continue;
    seen.add(phone);
    optOuts.push({
      phone,
      reason:
        e.reason === "MANUAL_SUPPRESSION" || e.reason === "BOUNCED" ? e.reason : "CUSTOMER_STOP",
      source: e.source === "WEBHOOK" || e.source === "INBOX" ? e.source : "ADMIN",
      optedOutAt: typeof e.optedOutAt === "string" ? e.optedOutAt : new Date().toISOString(),
    });
  }

  return { policy, optOuts: optOuts.slice(0, 1000) };
}

function formatHourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:00 ${suffix} IST`;
}

export function isInIstQuietHours(
  policy: Pick<WhatsAppCompliancePolicy, "enforceQuietHoursIst" | "quietStartHourIst" | "quietEndHourIst">,
  now = new Date(),
): QuietHoursStatus {
  const istMs = now.getTime() + IST_OFFSET_MS;
  const istDate = new Date(istMs);
  const hour = istDate.getUTCHours();
  const min = istDate.getUTCMinutes();
  const start = policy.quietStartHourIst;
  const end = policy.quietEndHourIst;

  const currentIstLabel = `${String(hour).padStart(2, "0")}:${String(min).padStart(2, "0")} IST`;
  const windowLabel = `${formatHourLabel(start)} – ${formatHourLabel(end)}`;

  if (!policy.enforceQuietHoursIst || start === end) {
    return {
      inQuietHours: false,
      currentIstHour: hour,
      currentIstLabel,
      windowLabel,
      nextAllowedIso: null,
    };
  }

  const inQuietHours = start > end ? hour >= start || hour < end : hour >= start && hour < end;
  if (!inQuietHours) {
    return {
      inQuietHours: false,
      currentIstHour: hour,
      currentIstLabel,
      windowLabel,
      nextAllowedIso: null,
    };
  }

  // Compute next allowed UTC timestamp at end:00 IST
  const targetIst = new Date(istMs);
  if (start > end && hour >= start) {
    targetIst.setUTCDate(targetIst.getUTCDate() + 1);
  }
  targetIst.setUTCHours(end, 0, 0, 0);
  const nextAllowedUtc = new Date(targetIst.getTime() - IST_OFFSET_MS);

  return {
    inQuietHours: true,
    currentIstHour: hour,
    currentIstLabel,
    windowLabel,
    nextAllowedIso: nextAllowedUtc.toISOString(),
  };
}

export function detectConsentCommand(text: string): "STOP" | "START" | null {
  const clean = text.trim().toLowerCase();
  if (!clean) return null;
  if (/^(stop|unsubscribe|opt[\s-]?out|cancel messages|band karo|mat bhejo)\b/.test(clean)) {
    return "STOP";
  }
  if (/^(start|subscribe|opt[\s-]?in|resume|unstop|chalu karo)\b/.test(clean)) {
    return "START";
  }
  return null;
}

export function applyConsentCommand(
  store: WhatsAppComplianceStore,
  phone: string,
  command: "STOP" | "START",
  source: OptOutSource,
  now = new Date(),
): { store: WhatsAppComplianceStore; changed: boolean } {
  const cleanPhone = phone.trim();
  const exists = store.optOuts.some((e) => e.phone === cleanPhone);

  if (command === "STOP") {
    if (exists) return { store, changed: false };
    const nextEntry: WhatsAppOptOutEntry = {
      phone: cleanPhone,
      reason: source === "ADMIN" ? "MANUAL_SUPPRESSION" : "CUSTOMER_STOP",
      source,
      optedOutAt: now.toISOString(),
    };
    return {
      store: {
        ...store,
        optOuts: [nextEntry, ...store.optOuts].slice(0, 1000),
      },
      changed: true,
    };
  }

  // START -> remove from suppression list
  if (!exists) return { store, changed: false };
  return {
    store: {
      ...store,
      optOuts: store.optOuts.filter((e) => e.phone !== cleanPhone),
    },
    changed: true,
  };
}

export function computeComplianceScore(policy: WhatsAppCompliancePolicy): number {
  let score = 20;
  if (policy.enforceOptOut) score += 35;
  if (policy.enforceQuietHoursIst) score += 25;
  if (policy.maxMessagesPerCustomerPerWeek <= 5) score += 10;
  if (policy.batchDelaySeconds >= 5) score += 10;
  return Math.min(100, score);
}

export function evaluateBroadcastAudience(input: {
  customers: SegmentCustomerInput[];
  recentMessageCountsByPhone: Record<string, number>;
  store: WhatsAppComplianceStore;
  filter: SegmentFilterInput;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const nowMs = now.getTime();
  const days30Ms = 30 * 86_400_000;
  const days60Ms = 60 * 86_400_000;
  const minSpend = input.filter.minSpendPaise ?? 200_000; // default ₹2,000
  const optOutSet = new Set(input.store.optOuts.map((o) => o.phone));

  let matchedSegment = 0;
  let suppressedOptOut = 0;
  let suppressedFreqCap = 0;
  let missingPhone = 0;

  const eligible: Array<{
    id: string;
    name: string;
    phone: string;
    balance: number;
    totalSpent: number;
    recentMessages7d: number;
  }> = [];

  for (const c of input.customers) {
    const createdMs = typeof c.createdAt === "string" ? Date.parse(c.createdAt) : c.createdAt.getTime();
    const lastOrderMs = c.lastOrderAt
      ? typeof c.lastOrderAt === "string"
        ? Date.parse(c.lastOrderAt)
        : c.lastOrderAt.getTime()
      : null;

    let inSegment = true;
    switch (input.filter.base) {
      case "DUE":
        inSegment = c.balance > 0;
        break;
      case "TAG":
        inSegment = Boolean(input.filter.tag && c.tags.includes(input.filter.tag));
        break;
      case "HIGH_VALUE":
        inSegment = c.totalSpent >= minSpend;
        break;
      case "NEW_30D":
        inSegment = Number.isFinite(createdMs) && nowMs - createdMs <= days30Ms;
        break;
      case "INACTIVE_60D":
        inSegment = lastOrderMs !== null ? nowMs - lastOrderMs >= days60Ms : nowMs - createdMs >= days60Ms;
        break;
      default:
        inSegment = true;
    }

    if (!inSegment) continue;
    matchedSegment++;

    const phone = c.phone?.trim() || "";
    if (!phone) {
      missingPhone++;
      continue;
    }
    if (input.store.policy.enforceOptOut && optOutSet.has(phone)) {
      suppressedOptOut++;
      continue;
    }
    const recentCount = input.recentMessageCountsByPhone[phone] ?? 0;
    if (recentCount >= input.store.policy.maxMessagesPerCustomerPerWeek) {
      suppressedFreqCap++;
      continue;
    }

    eligible.push({
      id: c.id,
      name: c.name,
      phone,
      balance: c.balance,
      totalSpent: c.totalSpent,
      recentMessages7d: recentCount,
    });
  }

  const totalBatches = eligible.length === 0 ? 0 : Math.ceil(eligible.length / input.store.policy.batchSize);
  const estimatedDurationSeconds =
    totalBatches <= 1 ? 0 : (totalBatches - 1) * input.store.policy.batchDelaySeconds;
  const quietHours = isInIstQuietHours(input.store.policy, now);

  return {
    filter: input.filter,
    counts: {
      totalCustomers: input.customers.length,
      matchedSegment,
      eligible: eligible.length,
      suppressedOptOut,
      suppressedFreqCap,
      missingPhone,
    },
    pacing: {
      batchSize: input.store.policy.batchSize,
      batchDelaySeconds: input.store.policy.batchDelaySeconds,
      totalBatches,
      estimatedDurationSeconds,
      quietHours,
    },
    complianceScore: computeComplianceScore(input.store.policy),
    sampleRecipients: eligible.slice(0, 20),
  };
}

function escapeCsvCell(raw: unknown): string {
  const s = String(raw ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function formatOptOutRegistryCsv(optOuts: WhatsAppOptOutEntry[]): string {
  const header = ["Phone", "Reason", "Source", "Opted Out At"].join(",");
  const rows = optOuts.map((o) =>
    [o.phone, o.reason, o.source, o.optedOutAt].map(escapeCsvCell).join(","),
  );
  return [header, ...rows].join("\n");
}
