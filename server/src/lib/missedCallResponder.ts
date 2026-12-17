/**
 * Phase 115 — Abandoned Inquiry & Missed-Call Auto-Responder Engine
 *
 * Zero-dependency domain engine for:
 * - Instant Missed-Call WhatsApp/SMS text-back with IST business-hours vs after-hours routing
 * - Per-caller cooldown deduplication so repeat missed calls never spam contacts
 * - Abandoned CRM inquiry scanner (stale uncontacted open leads) with one-time recovery tracking
 * - Portfolio KPIs & OWASP formula-safe CSV export
 */

export const MISSED_CALL_RESPONDER_RULE_TYPE = "MISSED_CALL_AND_ABANDONED_INQUIRY";

export const RESPONDER_LANGUAGES = ["HINGLISH", "ENGLISH", "HINDI"] as const;
export type ResponderLanguage = (typeof RESPONDER_LANGUAGES)[number];

export interface MissedCallSettings {
  enabled: boolean;
  cooldownMinutes: number; // 5..1440
  autoCreateCrmLead: boolean;
  notifyOwner: boolean;
  language: ResponderLanguage;
  inHoursTemplate: string;
  afterHoursTemplate: string;
}

export interface AbandonedInquirySettings {
  enabled: boolean;
  staleMinutes: number; // 15..10080 (7d)
  lookbackDays: number; // 1..30
  respectQuietHours: boolean;
  language: ResponderLanguage;
  template: string;
}

export interface ResponderEventLog {
  id: string;
  kind: "MISSED_CALL" | "ABANDONED_INQUIRY";
  contactName: string;
  contactPhone: string;
  leadId?: string | null;
  status: "SENT" | "SUPPRESSED_COOLDOWN" | "DISABLED" | "DRY_RUN";
  isAfterHours?: boolean;
  message: string;
  reason?: string;
  createdAt: string;
}

export interface ResponderConfig {
  businessHoursStartIst: number; // 0..23
  businessHoursEndIst: number; // 1..24
  missedCall: MissedCallSettings;
  abandonedInquiry: AbandonedInquirySettings;
  recoveredLeadIds: string[];
  recentEvents: ResponderEventLog[];
}

export const DEFAULT_RESPONDER_TEMPLATES: {
  missedCallInHours: Record<ResponderLanguage, string>;
  missedCallAfterHours: Record<ResponderLanguage, string>;
  abandonedInquiry: Record<ResponderLanguage, string>;
} = {
  missedCallInHours: {
    HINGLISH:
      "Namaste {{contactName}}! {{businessName}} par aapka call miss ho gaya. Hum abhi busy hain par 10 min mein callback karenge. Tab tak aap yahan message ya catalog dekh sakte hain: {{storeUrl}}",
    ENGLISH:
      "Hello {{contactName}}, sorry we missed your call at {{businessName}}! We're with a customer right now and will call you back shortly. You can also reply here or view our catalog: {{storeUrl}}",
    HINDI:
      "नमस्ते {{contactName}}! {{businessName}} पर आपकी कॉल मिस हो गई। हम जल्द ही आपको वापस कॉल करेंगे। आप यहाँ व्हाट्सऐप पर भी मैसेज कर सकते हैं: {{storeUrl}}",
  },
  missedCallAfterHours: {
    HINGLISH:
      "Namaste {{contactName}}! {{businessName}} abhi closed hai. Kal subah open hote hi humari team aapko callback karegi. Aap apni requirement yahan WhatsApp par bhej sakte hain: {{storeUrl}}",
    ENGLISH:
      "Hi {{contactName}}, thanks for calling {{businessName}}! We're currently closed for the day and will call you back first thing tomorrow. Feel free to leave your inquiry here: {{storeUrl}}",
    HINDI:
      "नमस्ते {{contactName}}! {{businessName}} अभी बंद है। कल सुबह खुलते ही हमारी टीम आपको कॉल करेगी। कृपया अपनी जानकारी यहाँ भेजें: {{storeUrl}}",
  },
  abandonedInquiry: {
    HINGLISH:
      "Hi {{contactName}}, aapne {{businessName}} par inquiry ki thi — kya hum aapki koi help kar sakte hain? Price ya availability ke liye bas reply karein!",
    ENGLISH:
      "Hi {{contactName}}, following up on your recent inquiry with {{businessName}}! Let us know if you need pricing, details, or a quick callback.",
    HINDI:
      "नमस्ते {{contactName}}, {{businessName}} पर आपकी हाल की पूछताछ के संबंध में — क्या हम आपकी कोई सहायता कर सकते हैं? कृपया यहाँ रिप्लाई करें!",
  },
};

function pickLang(raw: unknown): ResponderLanguage {
  const s = String(raw ?? "HINGLISH").toUpperCase();
  return (RESPONDER_LANGUAGES as readonly string[]).includes(s)
    ? (s as ResponderLanguage)
    : "HINGLISH";
}

export function normalizeResponderConfig(raw: unknown): ResponderConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const mc = (r.missedCall && typeof r.missedCall === "object" ? r.missedCall : {}) as Record<
    string,
    unknown
  >;
  const ab = (r.abandonedInquiry && typeof r.abandonedInquiry === "object"
    ? r.abandonedInquiry
    : {}) as Record<string, unknown>;

  const mcLang = pickLang(mc.language);
  const abLang = pickLang(ab.language);

  const startHour = Math.min(22, Math.max(0, Math.round(Number(r.businessHoursStartIst ?? 9) || 9)));
  const endHour = Math.min(
    24,
    Math.max(startHour + 1, Math.round(Number(r.businessHoursEndIst ?? 21) || 21)),
  );

  return {
    businessHoursStartIst: startHour,
    businessHoursEndIst: endHour,
    missedCall: {
      enabled: typeof mc.enabled === "boolean" ? mc.enabled : true,
      cooldownMinutes: Math.min(1440, Math.max(5, Math.round(Number(mc.cooldownMinutes ?? 30) || 30))),
      autoCreateCrmLead: typeof mc.autoCreateCrmLead === "boolean" ? mc.autoCreateCrmLead : true,
      notifyOwner: typeof mc.notifyOwner === "boolean" ? mc.notifyOwner : true,
      language: mcLang,
      inHoursTemplate:
        typeof mc.inHoursTemplate === "string" && mc.inHoursTemplate.trim()
          ? mc.inHoursTemplate.trim().slice(0, 1000)
          : DEFAULT_RESPONDER_TEMPLATES.missedCallInHours[mcLang],
      afterHoursTemplate:
        typeof mc.afterHoursTemplate === "string" && mc.afterHoursTemplate.trim()
          ? mc.afterHoursTemplate.trim().slice(0, 1000)
          : DEFAULT_RESPONDER_TEMPLATES.missedCallAfterHours[mcLang],
    },
    abandonedInquiry: {
      enabled: typeof ab.enabled === "boolean" ? ab.enabled : true,
      staleMinutes: Math.min(10_080, Math.max(15, Math.round(Number(ab.staleMinutes ?? 120) || 120))),
      lookbackDays: Math.min(30, Math.max(1, Math.round(Number(ab.lookbackDays ?? 7) || 7))),
      respectQuietHours: typeof ab.respectQuietHours === "boolean" ? ab.respectQuietHours : true,
      language: abLang,
      template:
        typeof ab.template === "string" && ab.template.trim()
          ? ab.template.trim().slice(0, 1000)
          : DEFAULT_RESPONDER_TEMPLATES.abandonedInquiry[abLang],
    },
    recoveredLeadIds: Array.isArray(r.recoveredLeadIds)
      ? Array.from(new Set(r.recoveredLeadIds.map((id) => String(id).trim()).filter(Boolean))).slice(-1000)
      : [],
    recentEvents: Array.isArray(r.recentEvents)
      ? (r.recentEvents as ResponderEventLog[]).slice(0, 100)
      : [],
  };
}

export function normalizeIndianPhoneLoose(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `+91${digits.slice(1)}`;
  return phone.trim();
}

export function isWithinBusinessHoursIst(
  now: Date,
  startHourIst: number,
  endHourIst: number,
): { withinHours: boolean; istHour: number } {
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  const istHour = ist.getUTCHours();
  return {
    withinHours: istHour >= startHourIst && istHour < endHourIst,
    istHour,
  };
}

function interpolateResponderTemplate(
  template: string,
  vars: Record<string, string>,
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, k: string) => vars[k] ?? "");
}

export function evaluateMissedCallEvent(input: {
  config: ResponderConfig;
  businessName: string;
  businessPhone?: string | null;
  storeUrl?: string | null;
  callerPhone: string;
  callerName?: string | null;
  now?: Date;
}): {
  shouldRespond: boolean;
  status: ResponderEventLog["status"];
  reason?: string;
  isAfterHours: boolean;
  normalizedPhone: string;
  contactName: string;
  renderedMessage: string;
} {
  const now = input.now ?? new Date();
  const normalizedPhone = normalizeIndianPhoneLoose(input.callerPhone);
  const contactName = input.callerName?.trim() || "Customer";
  const { withinHours } = isWithinBusinessHoursIst(
    now,
    input.config.businessHoursStartIst,
    input.config.businessHoursEndIst,
  );
  const isAfterHours = !withinHours;
  const tpl = isAfterHours
    ? input.config.missedCall.afterHoursTemplate
    : input.config.missedCall.inHoursTemplate;

  const renderedMessage = interpolateResponderTemplate(tpl, {
    contactName,
    businessName: input.businessName,
    businessPhone: input.businessPhone ?? "",
    storeUrl: input.storeUrl ?? "",
  });

  if (!input.config.missedCall.enabled) {
    return {
      shouldRespond: false,
      status: "DISABLED",
      reason: "Missed-call auto-responder is currently paused.",
      isAfterHours,
      normalizedPhone,
      contactName,
      renderedMessage,
    };
  }

  const cooldownMs = input.config.missedCall.cooldownMinutes * 60 * 1000;
  const recentSameCaller = input.config.recentEvents.find(
    (ev) =>
      ev.kind === "MISSED_CALL" &&
      ev.status === "SENT" &&
      normalizeIndianPhoneLoose(ev.contactPhone) === normalizedPhone &&
      now.getTime() - new Date(ev.createdAt).getTime() < cooldownMs,
  );

  if (recentSameCaller) {
    return {
      shouldRespond: false,
      status: "SUPPRESSED_COOLDOWN",
      reason: `Suppressed: already texted back within the last ${input.config.missedCall.cooldownMinutes} minutes.`,
      isAfterHours,
      normalizedPhone,
      contactName,
      renderedMessage,
    };
  }

  return {
    shouldRespond: true,
    status: "SENT",
    isAfterHours,
    normalizedPhone,
    contactName,
    renderedMessage,
  };
}

export interface AbandonedInquiryCandidate {
  leadId: string;
  contactName: string;
  contactPhone: string;
  source: string;
  createdAt: string;
  staleMinutesElapsed: number;
  renderedMessage: string;
}

export function findAbandonedInquiries(input: {
  config: ResponderConfig;
  businessName: string;
  businessPhone?: string | null;
  storeUrl?: string | null;
  leads: Array<{
    id: string;
    name: string;
    phone: string | null;
    source: string;
    status: string;
    lastContactedAt: Date | string | null;
    createdAt: Date | string;
  }>;
  now?: Date;
  maxBatch?: number;
}): {
  candidates: AbandonedInquiryCandidate[];
  skippedAlreadyRecovered: number;
  skippedNoPhone: number;
} {
  const now = input.now ?? new Date();
  const maxBatch = input.maxBatch ?? 30;
  const recoveredSet = new Set(input.config.recoveredLeadIds);
  const staleMs = input.config.abandonedInquiry.staleMinutes * 60 * 1000;
  const lookbackMs = input.config.abandonedInquiry.lookbackDays * 24 * 60 * 60 * 1000;

  const candidates: AbandonedInquiryCandidate[] = [];
  let skippedAlreadyRecovered = 0;
  let skippedNoPhone = 0;

  for (const lead of input.leads) {
    if (candidates.length >= maxBatch) break;
    if (lead.status !== "OPEN") continue;
    if (lead.lastContactedAt) continue; // already contacted

    const createdMs = new Date(lead.createdAt).getTime();
    const ageMs = now.getTime() - createdMs;
    if (ageMs < staleMs || ageMs > lookbackMs) continue;

    if (recoveredSet.has(lead.id)) {
      skippedAlreadyRecovered += 1;
      continue;
    }

    if (!lead.phone || !lead.phone.trim()) {
      skippedNoPhone += 1;
      continue;
    }

    const renderedMessage = interpolateResponderTemplate(
      input.config.abandonedInquiry.template,
      {
        contactName: lead.name || "Customer",
        businessName: input.businessName,
        businessPhone: input.businessPhone ?? "",
        storeUrl: input.storeUrl ?? "",
      },
    );

    candidates.push({
      leadId: lead.id,
      contactName: lead.name,
      contactPhone: normalizeIndianPhoneLoose(lead.phone),
      source: lead.source,
      createdAt: lead.createdAt instanceof Date ? lead.createdAt.toISOString() : lead.createdAt,
      staleMinutesElapsed: Math.round(ageMs / 60_000),
      renderedMessage,
    });
  }

  return { candidates, skippedAlreadyRecovered, skippedNoPhone };
}

export function computeResponderSummary(
  config: ResponderConfig,
  pendingAbandonedCount: number,
) {
  let missedCallSent = 0;
  let missedCallSuppressed = 0;
  let abandonedRecovered = 0;

  for (const ev of config.recentEvents) {
    if (ev.kind === "MISSED_CALL") {
      if (ev.status === "SENT") missedCallSent += 1;
      else if (ev.status === "SUPPRESSED_COOLDOWN") missedCallSuppressed += 1;
    } else if (ev.kind === "ABANDONED_INQUIRY" && ev.status === "SENT") {
      abandonedRecovered += 1;
    }
  }

  return {
    missedCallEnabled: config.missedCall.enabled,
    abandonedEnabled: config.abandonedInquiry.enabled,
    missedCallSent,
    missedCallSuppressed,
    abandonedRecovered: Math.max(abandonedRecovered, config.recoveredLeadIds.length),
    pendingAbandonedCount,
  };
}

function csvSafeCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function formatResponderEventsCsv(events: ResponderEventLog[]): string {
  const header = [
    "Event ID",
    "Kind",
    "Contact Name",
    "Phone",
    "Status",
    "After Hours",
    "Message",
    "Reason",
    "Created At",
  ];
  const lines = [header.map(csvSafeCell).join(",")];
  for (const ev of events) {
    lines.push(
      [
        ev.id,
        ev.kind,
        ev.contactName,
        ev.contactPhone,
        ev.status,
        ev.isAfterHours ? "Yes" : "No",
        ev.message,
        ev.reason ?? "",
        ev.createdAt,
      ]
        .map(csvSafeCell)
        .join(","),
    );
  }
  return lines.join("\n");
}
