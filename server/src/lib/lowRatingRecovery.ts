/**
 * Phase 117 — Automated Low-Rating Recovery Workflow Engine
 *
 * Zero-dependency domain engine for:
 * - Detecting low-rating signals (1..starThreshold stars) from GoogleReview & ReviewFunnelResponse
 * - Tracking SLA response breaches (default 4h) and owner escalation alerts
 * - Generating deterministic apology/make-good voucher codes & Hinglish/English/Hindi messages
 * - Managing recovery case lifecycle (OPEN -> CONTACTED -> RESOLVED)
 * - Portfolio KPIs & OWASP formula-safe CSV export
 */

export const LOW_RATING_RECOVERY_RULE_TYPE = "LOW_RATING_RECOVERY_WORKFLOW";

export const RECOVERY_LANGUAGES = ["HINGLISH", "ENGLISH", "HINDI"] as const;
export type RecoveryLanguage = (typeof RECOVERY_LANGUAGES)[number];

export type RecoveryCaseStatus = "OPEN" | "CONTACTED" | "RESOLVED";

export interface RecoveryCase {
  id: string;
  signalKey: string; // "review:<id>" | "funnel:<id>"
  source: "GOOGLE_REVIEW" | "REVIEW_FUNNEL";
  sourceId: string;
  customerName: string;
  customerPhone: string | null;
  rating: number;
  feedbackText: string;
  couponCode: string | null;
  messageSent: string | null;
  status: RecoveryCaseStatus;
  slaBreached: boolean;
  resolutionNote?: string;
  createdAt: string;
  resolvedAt: string | null;
}

export interface LowRatingRecoveryConfig {
  enabled: boolean;
  starThreshold: number; // 1..3
  slaHours: number; // 1..72
  includeCoupon: boolean;
  couponPrefix: string;
  discountPct: number; // 0..80
  autoNotifyOwner: boolean;
  language: RecoveryLanguage;
  template: string;
  recoveredKeys: string[];
  cases: RecoveryCase[];
}

export const DEFAULT_RECOVERY_TEMPLATES: Record<RecoveryLanguage, string> = {
  HINGLISH:
    "Namaste {{customerName}}, {{businessName}} mein aapko {{rating}}-star experience milne par humein bahut khed hai. Hum ise turant sudharna chahte hain — aapki agli visit ke liye {{couponCode}} ({{discountPct}}% OFF) humari taraf se. Seedhe call karein: {{businessPhone}}",
  ENGLISH:
    "Hi {{customerName}}, we're truly sorry about your recent {{rating}}-star experience at {{businessName}}. We'd love to make it right — please use code {{couponCode}} for {{discountPct}}% OFF on your next visit. Reach us directly at {{businessPhone}}.",
  HINDI:
    "नमस्ते {{customerName}}, {{businessName}} में आपके {{rating}}-स्टार अनुभव के लिए हमें अत्यंत खेद है। हम इसे तुरंत सुधारना चाहते हैं — आपकी अगली विज़िट के लिए {{couponCode}} ({{discountPct}}% छूट) हमारी ओर से। संपर्क करें: {{businessPhone}}",
};

function pickLang(raw: unknown): RecoveryLanguage {
  const s = String(raw ?? "HINGLISH").toUpperCase();
  return (RECOVERY_LANGUAGES as readonly string[]).includes(s) ? (s as RecoveryLanguage) : "HINGLISH";
}

export function normalizeRecoveryConfig(raw: unknown): LowRatingRecoveryConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const language = pickLang(r.language);
  const couponPrefix =
    typeof r.couponPrefix === "string" && r.couponPrefix.trim()
      ? r.couponPrefix
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, "")
          .slice(0, 10) || "SORRY"
      : "SORRY";

  return {
    enabled: typeof r.enabled === "boolean" ? r.enabled : true,
    starThreshold: Math.min(3, Math.max(1, Math.round(Number(r.starThreshold ?? 3) || 3))),
    slaHours: Math.min(72, Math.max(1, Math.round(Number(r.slaHours ?? 4) || 4))),
    includeCoupon: typeof r.includeCoupon === "boolean" ? r.includeCoupon : true,
    couponPrefix,
    discountPct: Math.min(80, Math.max(0, Math.round(Number(r.discountPct ?? 15) || 0))),
    autoNotifyOwner: typeof r.autoNotifyOwner === "boolean" ? r.autoNotifyOwner : true,
    language,
    template:
      typeof r.template === "string" && r.template.trim()
        ? r.template.trim().slice(0, 1000)
        : DEFAULT_RECOVERY_TEMPLATES[language],
    recoveredKeys: Array.isArray(r.recoveredKeys)
      ? Array.from(new Set(r.recoveredKeys.map((k) => String(k).trim()).filter(Boolean))).slice(-1000)
      : [],
    cases: Array.isArray(r.cases) ? (r.cases as RecoveryCase[]).slice(0, 200) : [],
  };
}

export function generateRecoveryCouponCode(prefix: string, signalKey: string): string {
  const cleanPrefix =
    prefix
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 10) || "SORRY";
  let hash = 2166136261;
  for (let i = 0; i < signalKey.length; i += 1) {
    hash ^= signalKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const code = (hash >>> 0).toString(36).toUpperCase().padStart(5, "0").slice(0, 5);
  return `${cleanPrefix}-${code}`;
}

export function renderRecoveryMessage(
  template: string,
  vars: {
    customerName: string;
    businessName: string;
    rating: number;
    couponCode: string;
    discountPct: number;
    businessPhone: string;
  },
): string {
  const map: Record<string, string> = {
    customerName: vars.customerName || "Customer",
    businessName: vars.businessName,
    rating: String(vars.rating),
    couponCode: vars.couponCode,
    discountPct: String(vars.discountPct),
    businessPhone: vars.businessPhone || "",
  };
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, k: string) => map[k] ?? "");
}

export interface LowRatingSignal {
  signalKey: string;
  source: "GOOGLE_REVIEW" | "REVIEW_FUNNEL";
  sourceId: string;
  customerName: string;
  customerPhone: string | null;
  rating: number;
  feedbackText: string;
  occurredAt: string;
  hoursElapsed: number;
  slaBreached: boolean;
  couponCode: string | null;
  renderedMessage: string;
}

export function detectLowRatingSignals(input: {
  config: LowRatingRecoveryConfig;
  businessName: string;
  businessPhone?: string | null;
  googleReviews: Array<{
    id: string;
    author: string;
    rating: number;
    text: string;
    reviewedAt: Date | string | null;
    createdAt: Date | string;
  }>;
  funnelResponses: Array<{
    id: string;
    customerName: string | null;
    customerPhone: string | null;
    rating: number;
    feedbackText: string | null;
    resolved: boolean;
    createdAt: Date | string;
  }>;
  now?: Date;
}): LowRatingSignal[] {
  const now = input.now ?? new Date();
  const seenKeys = new Set(input.config.recoveredKeys);
  const signals: LowRatingSignal[] = [];

  const pushSignal = (
    source: "GOOGLE_REVIEW" | "REVIEW_FUNNEL",
    sourceId: string,
    customerName: string,
    customerPhone: string | null,
    rating: number,
    feedbackText: string,
    rawDate: Date | string,
  ) => {
    if (rating > input.config.starThreshold) return;
    const signalKey = source === "GOOGLE_REVIEW" ? `review:${sourceId}` : `funnel:${sourceId}`;
    if (seenKeys.has(signalKey)) return;

    const dt = rawDate instanceof Date ? rawDate : new Date(rawDate);
    const hoursElapsed = Math.max(0, Math.round(((now.getTime() - dt.getTime()) / 3_600_000) * 10) / 10);
    const slaBreached = hoursElapsed >= input.config.slaHours;
    const couponCode = input.config.includeCoupon
      ? generateRecoveryCouponCode(input.config.couponPrefix, signalKey)
      : null;

    const renderedMessage = renderRecoveryMessage(input.config.template, {
      customerName,
      businessName: input.businessName,
      rating,
      couponCode: couponCode ?? "",
      discountPct: input.config.discountPct,
      businessPhone: input.businessPhone ?? "",
    });

    signals.push({
      signalKey,
      source,
      sourceId,
      customerName: customerName || "Customer",
      customerPhone: customerPhone?.trim() || null,
      rating,
      feedbackText: feedbackText.trim(),
      occurredAt: dt.toISOString(),
      hoursElapsed,
      slaBreached,
      couponCode,
      renderedMessage,
    });
  };

  for (const rev of input.googleReviews) {
    pushSignal(
      "GOOGLE_REVIEW",
      rev.id,
      rev.author || "Google Reviewer",
      null,
      rev.rating,
      rev.text || "",
      rev.reviewedAt ?? rev.createdAt,
    );
  }

  for (const fn of input.funnelResponses) {
    if (fn.resolved) continue;
    pushSignal(
      "REVIEW_FUNNEL",
      fn.id,
      fn.customerName || "Customer",
      fn.customerPhone,
      fn.rating,
      fn.feedbackText || "",
      fn.createdAt,
    );
  }

  return signals.sort((a, b) => Number(b.slaBreached) - Number(a.slaBreached) || b.hoursElapsed - a.hoursElapsed);
}

export function computeRecoverySummary(
  config: LowRatingRecoveryConfig,
  pendingSignals: LowRatingSignal[],
) {
  const openCases = config.cases.filter((c) => c.status !== "RESOLVED").length;
  const resolvedCases = config.cases.filter((c) => c.status === "RESOLVED").length;
  const totalCases = config.cases.length;
  const slaBreachedPending = pendingSignals.filter((s) => s.slaBreached).length;
  const couponsIssued = config.cases.filter((c) => Boolean(c.couponCode)).length;
  const recoveryRatePct = totalCases > 0 ? Math.round((resolvedCases / totalCases) * 100) : 0;

  return {
    enabled: config.enabled,
    pendingSignalsCount: pendingSignals.length,
    slaBreachedCount: slaBreachedPending,
    openCases,
    resolvedCases,
    couponsIssued,
    recoveryRatePct,
  };
}

function csvSafeCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function formatRecoveryCsv(cases: RecoveryCase[]): string {
  const header = [
    "Case ID",
    "Source",
    "Customer Name",
    "Phone",
    "Rating",
    "Status",
    "SLA Breached",
    "Coupon Code",
    "Feedback",
    "Resolution Note",
    "Created At",
    "Resolved At",
  ];
  const lines = [header.map(csvSafeCell).join(",")];
  for (const c of cases) {
    lines.push(
      [
        c.id,
        c.source,
        c.customerName,
        c.customerPhone ?? "",
        c.rating,
        c.status,
        c.slaBreached ? "Yes" : "No",
        c.couponCode ?? "",
        c.feedbackText,
        c.resolutionNote ?? "",
        c.createdAt,
        c.resolvedAt ?? "",
      ]
        .map(csvSafeCell)
        .join(","),
    );
  }
  return lines.join("\n");
}
