/**
 * Phase 114 — Birthday, Anniversary & Festival Auto-Offer Journeys Engine
 *
 * Zero-dependency domain engine for:
 * - IST-aware annual occasion matching (birthdays, anniversaries, Indian festivals)
 * - Deterministic per-customer coupon generation & safe {{variable}} interpolation
 * - Yearly per-customer deduplication (zero double-sends)
 * - Upcoming 30-day occasion calendar projection & OWASP formula-safe CSV export
 */

export const OCCASION_JOURNEYS_RULE_TYPE = "OCCASION_AUTO_OFFERS";

export const OCCASION_TYPES = ["BIRTHDAY", "ANNIVERSARY", "FESTIVAL"] as const;
export type OccasionType = (typeof OCCASION_TYPES)[number];

export const OCCASION_LANGUAGES = ["HINGLISH", "ENGLISH", "HINDI"] as const;
export type OccasionLanguage = (typeof OCCASION_LANGUAGES)[number];

export interface IndianFestivalDate {
  key: string;
  name: string;
  month: number; // 1-12
  day: number; // 1-31
  defaultDiscountPct: number;
  emoji: string;
}

export const INDIAN_FESTIVAL_CALENDAR: IndianFestivalDate[] = [
  { key: "new_year", name: "New Year", month: 1, day: 1, defaultDiscountPct: 10, emoji: "🎉" },
  { key: "makar_sankranti", name: "Makar Sankranti / Pongal", month: 1, day: 14, defaultDiscountPct: 10, emoji: "🪁" },
  { key: "republic_day", name: "Republic Day", month: 1, day: 26, defaultDiscountPct: 15, emoji: "🇮🇳" },
  { key: "holi", name: "Holi", month: 3, day: 14, defaultDiscountPct: 15, emoji: "🎨" },
  { key: "gudi_padwa", name: "Gudi Padwa / Ugadi", month: 3, day: 30, defaultDiscountPct: 10, emoji: "🌸" },
  { key: "eid", name: "Eid Mubarak", month: 3, day: 31, defaultDiscountPct: 15, emoji: "🌙" },
  { key: "raksha_bandhan", name: "Raksha Bandhan", month: 8, day: 9, defaultDiscountPct: 15, emoji: "🎁" },
  { key: "independence_day", name: "Independence Day", month: 8, day: 15, defaultDiscountPct: 15, emoji: "🇮🇳" },
  { key: "ganesh_chaturthi", name: "Ganesh Chaturthi", month: 8, day: 27, defaultDiscountPct: 10, emoji: "🙏" },
  { key: "dussehra", name: "Navratri & Dussehra", month: 10, day: 2, defaultDiscountPct: 15, emoji: "✨" },
  { key: "diwali", name: "Diwali", month: 10, day: 20, defaultDiscountPct: 20, emoji: "🪔" },
  { key: "christmas", name: "Christmas", month: 12, day: 25, defaultDiscountPct: 15, emoji: "🎄" },
];

export interface OccasionJourneySetting {
  enabled: boolean;
  leadDays: number; // 0 = on the day, 1..7 = days before
  discountPct: number; // 0..80
  couponPrefix: string;
  validDays: number; // 1..30
  language: OccasionLanguage;
  template: string;
}

export interface CustomerSpecialDateEntry {
  customerId: string;
  birthday?: string | null; // "MM-DD" or "YYYY-MM-DD"
  anniversary?: string | null; // "MM-DD" or "YYYY-MM-DD"
}

export interface OccasionDispatchLogEntry {
  id: string;
  occasionKey: string;
  type: OccasionType;
  occasionName: string;
  customerId: string;
  customerName: string;
  phone: string;
  couponCode: string;
  message: string;
  status: "SENT" | "FAILED" | "DRY_RUN";
  sentAt: string;
}

export interface OccasionJourneysConfig {
  respectQuietHours: boolean;
  enabledFestivalKeys: string[];
  journeys: Record<OccasionType, OccasionJourneySetting>;
  customerDates: CustomerSpecialDateEntry[];
  sentKeys: string[];
  recentLogs: OccasionDispatchLogEntry[];
}

export const DEFAULT_OCCASION_TEMPLATES: Record<OccasionType, Record<OccasionLanguage, string>> = {
  BIRTHDAY: {
    HINGLISH:
      "Happy Birthday {{contactName}}! 🎂 {{businessName}} ki taraf se aapke special din par {{discountLabel}} OFF! Code {{couponCode}} use karein (valid till {{validUntil}}).",
    ENGLISH:
      "Happy Birthday {{contactName}}! 🎂 Celebrate your special day with {{discountLabel}} OFF at {{businessName}}. Use code {{couponCode}} before {{validUntil}}.",
    HINDI:
      "जन्मदिन की हार्दिक शुभकामनाएं {{contactName}}! 🎂 {{businessName}} की तरफ से आपको {{discountLabel}} की विशेष छूट। कोड {{couponCode}} का उपयोग {{validUntil}} तक करें।",
  },
  ANNIVERSARY: {
    HINGLISH:
      "Happy Anniversary {{contactName}}! 💐 {{businessName}} ki taraf se aapko {{discountLabel}} special gift! Code {{couponCode}} valid till {{validUntil}}.",
    ENGLISH:
      "Happy Anniversary {{contactName}}! 💐 Enjoy {{discountLabel}} OFF as our gift from {{businessName}}. Use code {{couponCode}} before {{validUntil}}.",
    HINDI:
      "सालगिरह की हार्दिक बधाई {{contactName}}! 💐 {{businessName}} की ओर से {{discountLabel}} की विशेष छूट। कोड {{couponCode}} ({{validUntil}} तक मान्य)।",
  },
  FESTIVAL: {
    HINGLISH:
      "{{occasionName}} ki hardik shubhkamnayein {{contactName}}! ✨ {{businessName}} par paayein {{discountLabel}} Festive Offer — code {{couponCode}} (valid till {{validUntil}}).",
    ENGLISH:
      "Warm wishes for {{occasionName}}, {{contactName}}! ✨ Enjoy {{discountLabel}} OFF at {{businessName}} with code {{couponCode}} (valid till {{validUntil}}).",
    HINDI:
      "{{occasionName}} की हार्दिक शुभकामनाएं {{contactName}}! ✨ {{businessName}} पर पाएं {{discountLabel}} फेस्टिव ऑफर — कोड {{couponCode}} ({{validUntil}} तक मान्य)।",
  },
};

export function parseMonthDay(input?: string | null): { month: number; day: number } | null {
  if (!input || typeof input !== "string") return null;
  const trimmed = input.trim();
  let mStr = "";
  let dStr = "";

  const fullMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  const shortMatch = /^(\d{2})-(\d{2})$/.exec(trimmed);
  if (fullMatch) {
    mStr = fullMatch[2];
    dStr = fullMatch[3];
  } else if (shortMatch) {
    mStr = shortMatch[1];
    dStr = shortMatch[2];
  } else {
    return null;
  }

  const month = Number(mStr);
  const day = Number(dStr);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  // Validate real calendar day using leap year 2024 so Feb 29 is allowed
  const probe = new Date(Date.UTC(2024, month - 1, day));
  if (probe.getUTCMonth() + 1 !== month || probe.getUTCDate() !== day) {
    return null;
  }
  return { month, day };
}

function getIstYmd(now: Date): { year: number; month: number; day: number } {
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return {
    year: ist.getUTCFullYear(),
    month: ist.getUTCMonth() + 1,
    day: ist.getUTCDate(),
  };
}

export function daysUntilAnnualOccasion(
  month: number,
  day: number,
  now: Date = new Date(),
): { daysAway: number; targetYear: number; isoDate: string } {
  const { year, month: curMonth, day: curDay } = getIstYmd(now);
  const todayUtc = Date.UTC(year, curMonth - 1, curDay);

  let targetYear = year;
  let targetUtc = Date.UTC(targetYear, month - 1, day);
  if (targetUtc < todayUtc) {
    targetYear += 1;
    targetUtc = Date.UTC(targetYear, month - 1, day);
  }

  const daysAway = Math.round((targetUtc - todayUtc) / (24 * 60 * 60 * 1000));
  const isoDate = `${targetYear}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { daysAway, targetYear, isoDate };
}

function normalizeJourneySetting(
  type: OccasionType,
  raw: unknown,
): OccasionJourneySetting {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const langRaw = String(r.language ?? "HINGLISH").toUpperCase();
  const language: OccasionLanguage = (OCCASION_LANGUAGES as readonly string[]).includes(langRaw)
    ? (langRaw as OccasionLanguage)
    : "HINGLISH";
  const defaultPrefix = type === "BIRTHDAY" ? "BDAY" : type === "ANNIVERSARY" ? "ANNIV" : "FEST";
  const defaultLead = type === "FESTIVAL" ? 2 : 0;
  const defaultDiscount = type === "FESTIVAL" ? 15 : 10;

  return {
    enabled: typeof r.enabled === "boolean" ? r.enabled : type !== "ANNIVERSARY",
    leadDays: Math.min(7, Math.max(0, Math.round(Number(r.leadDays ?? defaultLead) || 0))),
    discountPct: Math.min(80, Math.max(0, Math.round(Number(r.discountPct ?? defaultDiscount) || 0))),
    couponPrefix:
      String(r.couponPrefix ?? defaultPrefix)
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 8) || defaultPrefix,
    validDays: Math.min(30, Math.max(1, Math.round(Number(r.validDays ?? 7) || 7))),
    language,
    template:
      typeof r.template === "string" && r.template.trim().length > 0
        ? r.template.trim().slice(0, 1000)
        : DEFAULT_OCCASION_TEMPLATES[type][language],
  };
}

export function normalizeOccasionConfig(raw: unknown): OccasionJourneysConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const journeysRaw = (r.journeys && typeof r.journeys === "object" ? r.journeys : {}) as Record<
    string,
    unknown
  >;

  const validFestivalKeys = new Set(INDIAN_FESTIVAL_CALENDAR.map((f) => f.key));
  const enabledFestivalKeys = Array.isArray(r.enabledFestivalKeys)
    ? Array.from(
        new Set(
          r.enabledFestivalKeys
            .map((k) => String(k).trim())
            .filter((k) => validFestivalKeys.has(k)),
        ),
      )
    : INDIAN_FESTIVAL_CALENDAR.map((f) => f.key);

  const customerDates: CustomerSpecialDateEntry[] = Array.isArray(r.customerDates)
    ? r.customerDates
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
        .map((item) => ({
          customerId: String(item.customerId ?? "").trim(),
          birthday: typeof item.birthday === "string" && parseMonthDay(item.birthday) ? item.birthday.trim() : null,
          anniversary:
            typeof item.anniversary === "string" && parseMonthDay(item.anniversary)
              ? item.anniversary.trim()
              : null,
        }))
        .filter((e) => e.customerId.length > 0 && (e.birthday || e.anniversary))
    : [];

  const sentKeys = Array.isArray(r.sentKeys)
    ? Array.from(new Set(r.sentKeys.map((k) => String(k).trim()).filter(Boolean))).slice(-2000)
    : [];

  const recentLogs = Array.isArray(r.recentLogs)
    ? (r.recentLogs as OccasionDispatchLogEntry[]).slice(0, 100)
    : [];

  return {
    respectQuietHours: typeof r.respectQuietHours === "boolean" ? r.respectQuietHours : true,
    enabledFestivalKeys,
    journeys: {
      BIRTHDAY: normalizeJourneySetting("BIRTHDAY", journeysRaw.BIRTHDAY),
      ANNIVERSARY: normalizeJourneySetting("ANNIVERSARY", journeysRaw.ANNIVERSARY),
      FESTIVAL: normalizeJourneySetting("FESTIVAL", journeysRaw.FESTIVAL),
    },
    customerDates,
    sentKeys,
    recentLogs,
  };
}

export function generateOccasionCouponCode(
  prefix: string,
  contactName: string,
  year: number,
): string {
  const cleanPrefix = prefix.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6) || "OFFER";
  const cleanName = contactName
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, 5) || "VIP";
  const yy = String(year).slice(-2);
  return `${cleanPrefix}-${cleanName}-${yy}`;
}

export function renderOccasionMessage(
  template: string,
  vars: {
    contactName: string;
    businessName: string;
    occasionName: string;
    discountPct: number;
    couponCode: string;
    validUntil: string;
  },
): string {
  const discountLabel = vars.discountPct > 0 ? `${vars.discountPct}%` : "Special Gift";
  const map: Record<string, string> = {
    contactName: vars.contactName,
    businessName: vars.businessName,
    occasionName: vars.occasionName,
    discountLabel,
    couponCode: vars.couponCode,
    validUntil: vars.validUntil,
  };
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, k: string) => map[k] ?? "");
}

function formatValidUntilIst(now: Date, validDays: number): string {
  const d = new Date(now.getTime() + (validDays * 24 + 5.5) * 60 * 60 * 1000);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export interface UpcomingOccasionItem {
  id: string;
  type: OccasionType;
  occasionName: string;
  isoDate: string;
  daysAway: number;
  isDueForDispatch: boolean;
  eligibleRecipients: number;
  discountPct: number;
  enabled: boolean;
  customerId?: string;
  customerName?: string;
}

export function computeUpcomingOccasions(input: {
  config: OccasionJourneysConfig;
  customers: Array<{ id: string; name: string; phone: string | null }>;
  now?: Date;
  windowDays?: number;
}): UpcomingOccasionItem[] {
  const now = input.now ?? new Date();
  const windowDays = input.windowDays ?? 30;
  const customerMap = new Map(input.customers.map((c) => [c.id, c]));
  const reachableCount = input.customers.filter((c) => Boolean(c.phone && c.phone.trim())).length;
  const items: UpcomingOccasionItem[] = [];

  for (const entry of input.config.customerDates) {
    const cust = customerMap.get(entry.customerId);
    if (!cust) continue;
    const hasPhone = Boolean(cust.phone && cust.phone.trim());

    if (entry.birthday) {
      const md = parseMonthDay(entry.birthday);
      if (md) {
        const { daysAway, isoDate } = daysUntilAnnualOccasion(md.month, md.day, now);
        if (daysAway <= windowDays) {
          const j = input.config.journeys.BIRTHDAY;
          items.push({
            id: `bday_${cust.id}_${isoDate}`,
            type: "BIRTHDAY",
            occasionName: `${cust.name}'s Birthday`,
            isoDate,
            daysAway,
            isDueForDispatch: j.enabled && hasPhone && daysAway <= j.leadDays,
            eligibleRecipients: hasPhone ? 1 : 0,
            discountPct: j.discountPct,
            enabled: j.enabled,
            customerId: cust.id,
            customerName: cust.name,
          });
        }
      }
    }

    if (entry.anniversary) {
      const md = parseMonthDay(entry.anniversary);
      if (md) {
        const { daysAway, isoDate } = daysUntilAnnualOccasion(md.month, md.day, now);
        if (daysAway <= windowDays) {
          const j = input.config.journeys.ANNIVERSARY;
          items.push({
            id: `anniv_${cust.id}_${isoDate}`,
            type: "ANNIVERSARY",
            occasionName: `${cust.name}'s Anniversary`,
            isoDate,
            daysAway,
            isDueForDispatch: j.enabled && hasPhone && daysAway <= j.leadDays,
            eligibleRecipients: hasPhone ? 1 : 0,
            discountPct: j.discountPct,
            enabled: j.enabled,
            customerId: cust.id,
            customerName: cust.name,
          });
        }
      }
    }
  }

  const enabledFestSet = new Set(input.config.enabledFestivalKeys);
  const festJourney = input.config.journeys.FESTIVAL;
  for (const fest of INDIAN_FESTIVAL_CALENDAR) {
    if (!enabledFestSet.has(fest.key)) continue;
    const { daysAway, isoDate } = daysUntilAnnualOccasion(fest.month, fest.day, now);
    if (daysAway <= windowDays) {
      items.push({
        id: `fest_${fest.key}_${isoDate}`,
        type: "FESTIVAL",
        occasionName: `${fest.emoji} ${fest.name}`,
        isoDate,
        daysAway,
        isDueForDispatch: festJourney.enabled && reachableCount > 0 && daysAway <= festJourney.leadDays,
        eligibleRecipients: reachableCount,
        discountPct: festJourney.discountPct,
        enabled: festJourney.enabled,
      });
    }
  }

  return items.sort((a, b) => a.daysAway - b.daysAway);
}

export interface PlannedOccasionDispatch {
  occasionKey: string;
  type: OccasionType;
  occasionName: string;
  customerId: string;
  customerName: string;
  phone: string;
  couponCode: string;
  message: string;
}

export function buildOccasionDispatchPlan(input: {
  config: OccasionJourneysConfig;
  businessName: string;
  customers: Array<{ id: string; name: string; phone: string | null }>;
  now?: Date;
  maxDispatches?: number;
}): {
  planned: PlannedOccasionDispatch[];
  skippedAlreadySent: number;
  skippedNoPhone: number;
} {
  const now = input.now ?? new Date();
  const maxDispatches = input.maxDispatches ?? 50;
  const sentSet = new Set(input.config.sentKeys);
  const customerMap = new Map(input.customers.map((c) => [c.id, c]));
  const planned: PlannedOccasionDispatch[] = [];
  let skippedAlreadySent = 0;
  let skippedNoPhone = 0;

  // 1. Personal dates (Birthday & Anniversary)
  for (const entry of input.config.customerDates) {
    if (planned.length >= maxDispatches) break;
    const cust = customerMap.get(entry.customerId);
    if (!cust) continue;

    const checks: Array<{ type: "BIRTHDAY" | "ANNIVERSARY"; dateStr?: string | null; label: string }> = [
      { type: "BIRTHDAY", dateStr: entry.birthday, label: "Birthday" },
      { type: "ANNIVERSARY", dateStr: entry.anniversary, label: "Anniversary" },
    ];

    for (const chk of checks) {
      if (planned.length >= maxDispatches) break;
      const setting = input.config.journeys[chk.type];
      if (!setting.enabled || !chk.dateStr) continue;
      const md = parseMonthDay(chk.dateStr);
      if (!md) continue;
      const { daysAway, targetYear } = daysUntilAnnualOccasion(md.month, md.day, now);
      if (daysAway > setting.leadDays) continue;

      if (!cust.phone || !cust.phone.trim()) {
        skippedNoPhone += 1;
        continue;
      }

      const occasionKey = `${chk.type}:${cust.id}:${targetYear}`;
      if (sentSet.has(occasionKey)) {
        skippedAlreadySent += 1;
        continue;
      }

      const couponCode = generateOccasionCouponCode(setting.couponPrefix, cust.name, targetYear);
      const validUntil = formatValidUntilIst(now, setting.validDays);
      const message = renderOccasionMessage(setting.template, {
        contactName: cust.name,
        businessName: input.businessName,
        occasionName: chk.label,
        discountPct: setting.discountPct,
        couponCode,
        validUntil,
      });

      planned.push({
        occasionKey,
        type: chk.type,
        occasionName: `${cust.name}'s ${chk.label}`,
        customerId: cust.id,
        customerName: cust.name,
        phone: cust.phone.trim(),
        couponCode,
        message,
      });
    }
  }

  // 2. Festivals
  const festSetting = input.config.journeys.FESTIVAL;
  if (festSetting.enabled && planned.length < maxDispatches) {
    const enabledFestSet = new Set(input.config.enabledFestivalKeys);
    for (const fest of INDIAN_FESTIVAL_CALENDAR) {
      if (!enabledFestSet.has(fest.key)) continue;
      const { daysAway, targetYear } = daysUntilAnnualOccasion(fest.month, fest.day, now);
      if (daysAway > festSetting.leadDays) continue;

      for (const cust of input.customers) {
        if (planned.length >= maxDispatches) break;
        if (!cust.phone || !cust.phone.trim()) {
          skippedNoPhone += 1;
          continue;
        }
        const occasionKey = `FESTIVAL:${fest.key}:${cust.id}:${targetYear}`;
        if (sentSet.has(occasionKey)) {
          skippedAlreadySent += 1;
          continue;
        }
        const couponCode = generateOccasionCouponCode(festSetting.couponPrefix, fest.name, targetYear);
        const validUntil = formatValidUntilIst(now, festSetting.validDays);
        const message = renderOccasionMessage(festSetting.template, {
          contactName: cust.name,
          businessName: input.businessName,
          occasionName: fest.name,
          discountPct: festSetting.discountPct,
          couponCode,
          validUntil,
        });
        planned.push({
          occasionKey,
          type: "FESTIVAL",
          occasionName: fest.name,
          customerId: cust.id,
          customerName: cust.name,
          phone: cust.phone.trim(),
          couponCode,
          message,
        });
      }
    }
  }

  return { planned, skippedAlreadySent, skippedNoPhone };
}

function csvSafeCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function formatOccasionLogCsv(logs: OccasionDispatchLogEntry[]): string {
  const header = [
    "Log ID",
    "Type",
    "Occasion",
    "Customer Name",
    "Phone",
    "Coupon Code",
    "Status",
    "Message",
    "Sent At",
  ];
  const lines = [header.map(csvSafeCell).join(",")];
  for (const log of logs) {
    lines.push(
      [
        log.id,
        log.type,
        log.occasionName,
        log.customerName,
        log.phone,
        log.couponCode,
        log.status,
        log.message,
        log.sentAt,
      ]
        .map(csvSafeCell)
        .join(","),
    );
  }
  return lines.join("\n");
}
