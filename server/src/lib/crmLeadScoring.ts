/**
 * Phase 105 — AI Lead Scoring & Next-Best-Action Engine
 *
 * Zero-dependency domain engine for:
 * - Configurable weighted 0–100 lead scoring across 6 explainable factors
 * - HOT / WARM / COLD temperature classification
 * - Rule-based + profile-grounded Next-Best-Action (NBA) recommendations
 * - Multilingual (English / Hinglish / Hindi) WhatsApp & call outreach scripts
 * - Portfolio scoring KPIs & OWASP formula-safe CSV export
 */

import type { CrmLeadTemperature } from "./crmFoundation.js";

export const CRM_SCORING_RULE_TYPE = "CRM_LEAD_SCORING_CONFIG";

export const CRM_NBA_LANGUAGES = ["ENGLISH", "HINGLISH", "HINDI"] as const;
export type CrmNbaLanguage = (typeof CRM_NBA_LANGUAGES)[number];

export const CRM_NBA_ACTION_TYPES = [
  "CALL_NOW",
  "SEND_WHATSAPP_QUOTE",
  "FOLLOW_UP_OVERDUE",
  "BOOK_DEMO",
  "NURTURE_OFFER",
  "QUALIFY_CONTACT",
  "REQUEST_REFERRAL",
  "CLOSE_LOOP",
] as const;
export type CrmNbaActionType = (typeof CRM_NBA_ACTION_TYPES)[number];

export const CRM_NBA_PRIORITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;
export type CrmNbaPriority = (typeof CRM_NBA_PRIORITIES)[number];

export interface CrmLeadScoringWeights {
  profile: number;
  dealValue: number;
  sourceIntent: number;
  engagement: number;
  recency: number;
  customerHistory: number;
}

export interface CrmLeadScoringConfig {
  enabled: boolean;
  hotThreshold: number;
  warmThreshold: number;
  highValuePaise: number;
  staleDaysThreshold: number;
  defaultLanguage: CrmNbaLanguage;
  weights: CrmLeadScoringWeights;
}

export interface CrmScoringLeadInput {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  company: string | null;
  source: string;
  status: string;
  estimatedValuePaise: number;
  score: number;
  temperature: string;
  tags: string[];
  notes: string | null;
  stageName: string;
  winProbability: number;
  customerId: string | null;
  customerBalancePaise?: number | null;
  activityCount: number;
  nextFollowUpAt: Date | string | null;
  lastContactedAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface ScoreFactorBreakdown {
  key: keyof CrmLeadScoringWeights;
  label: string;
  points: number;
  maxPoints: number;
  detail: string;
}

export interface NextBestAction {
  actionType: CrmNbaActionType;
  priority: CrmNbaPriority;
  channel: "WHATSAPP" | "CALL" | "EMAIL" | "INTERNAL";
  title: string;
  reason: string;
  dueLabel: string;
  suggestedScript: string;
  waLink: string | null;
}

export interface EvaluatedLeadScore {
  leadId: string;
  name: string;
  phone: string | null;
  company: string | null;
  source: string;
  status: string;
  stageName: string;
  estimatedValuePaise: number;
  previousScore: number;
  score: number;
  scoreDelta: number;
  previousTemperature: string;
  temperature: CrmLeadTemperature;
  isStale: boolean;
  isOverdue: boolean;
  daysSinceContact: number;
  factors: ScoreFactorBreakdown[];
  nextBestAction: NextBestAction;
}

export interface LeadScoringPortfolioSummary {
  totalEvaluated: number;
  openCount: number;
  hotCount: number;
  warmCount: number;
  coldCount: number;
  avgScore: number;
  criticalActions: number;
  highActions: number;
  staleDeals: number;
  overdueDeals: number;
  driftedScores: number;
  actionBreakdown: Array<{ actionType: CrmNbaActionType; count: number }>;
}

const DEFAULT_WEIGHTS: CrmLeadScoringWeights = {
  profile: 15,
  dealValue: 25,
  sourceIntent: 15,
  engagement: 20,
  recency: 15,
  customerHistory: 10,
};

export function getDefaultScoringConfig(): CrmLeadScoringConfig {
  return {
    enabled: true,
    hotThreshold: 70,
    warmThreshold: 40,
    highValuePaise: 2_500_000, // ₹25,000
    staleDaysThreshold: 3,
    defaultLanguage: "HINGLISH",
    weights: { ...DEFAULT_WEIGHTS },
  };
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function normalizeScoringConfig(raw: unknown): CrmLeadScoringConfig {
  const base = getDefaultScoringConfig();
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;
  const rawWeights = (obj.weights && typeof obj.weights === "object" ? obj.weights : {}) as Record<string, unknown>;

  const warmThreshold = clampInt(obj.warmThreshold, 15, 75, base.warmThreshold);
  const hotThreshold = clampInt(obj.hotThreshold, Math.max(warmThreshold + 5, 45), 95, base.hotThreshold);
  const lang = CRM_NBA_LANGUAGES.includes(obj.defaultLanguage as CrmNbaLanguage)
    ? (obj.defaultLanguage as CrmNbaLanguage)
    : base.defaultLanguage;

  const weights: CrmLeadScoringWeights = {
    profile: clampInt(rawWeights.profile, 5, 40, DEFAULT_WEIGHTS.profile),
    dealValue: clampInt(rawWeights.dealValue, 5, 45, DEFAULT_WEIGHTS.dealValue),
    sourceIntent: clampInt(rawWeights.sourceIntent, 5, 35, DEFAULT_WEIGHTS.sourceIntent),
    engagement: clampInt(rawWeights.engagement, 5, 40, DEFAULT_WEIGHTS.engagement),
    recency: clampInt(rawWeights.recency, 5, 35, DEFAULT_WEIGHTS.recency),
    customerHistory: clampInt(rawWeights.customerHistory, 0, 30, DEFAULT_WEIGHTS.customerHistory),
  };

  return {
    enabled: typeof obj.enabled === "boolean" ? obj.enabled : base.enabled,
    hotThreshold,
    warmThreshold,
    highValuePaise: clampInt(obj.highValuePaise, 100_000, 100_000_000, base.highValuePaise),
    staleDaysThreshold: clampInt(obj.staleDaysThreshold, 1, 30, base.staleDaysThreshold),
    defaultLanguage: lang,
    weights,
  };
}

function toMs(d: Date | string | null | undefined): number | null {
  if (!d) return null;
  const ms = d instanceof Date ? d.getTime() : Date.parse(d);
  return Number.isFinite(ms) ? ms : null;
}

function buildWaLink(phone: string | null, message: string): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 10) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

function formatInrShort(paise: number): string {
  return `₹${Math.round((paise || 0) / 100).toLocaleString("en-IN")}`;
}

function buildScript(
  actionType: CrmNbaActionType,
  lang: CrmNbaLanguage,
  leadName: string,
  businessName: string,
  valuePaise: number,
  stageName: string,
): string {
  const first = leadName.trim().split(/\s+/)[0] || leadName;
  const amt = valuePaise > 0 ? formatInrShort(valuePaise) : "your requirement";

  if (lang === "HINDI") {
    switch (actionType) {
      case "CALL_NOW":
      case "SEND_WHATSAPP_QUOTE":
        return `नमस्ते ${first} जी, ${businessName} से बात कर रहे हैं। ${amt} के आपके enquiry पर आज best price और delivery details share कर रहे हैं। क्या अभी 2 मिनट बात हो सकती है?`;
      case "FOLLOW_UP_OVERDUE":
        return `नमस्ते ${first} जी, ${businessName} की तरफ़ से follow-up कर रहे हैं (${stageName})। क्या आपके कोई सवाल हैं या हम quote finalize करें?`;
      case "BOOK_DEMO":
        return `नमस्ते ${first} जी, ${businessName} के product/service का quick demo या sample share कर सकते हैं। कल कौन-सा समय आपके लिए ठीक रहेगा?`;
      case "REQUEST_REFERRAL":
        return `धन्यवाद ${first} जी ${businessName} को चुनने के लिए! अगर आपको हमारी service पसंद आई हो तो कृपया अपने friends/contacts को भी recommend करें।`;
      default:
        return `नमस्ते ${first} जी, ${businessName} से। आपके requirement (${stageName}) के बारे में update लेने के लिए message किया है। कृपया reply करें।`;
    }
  }

  if (lang === "ENGLISH") {
    switch (actionType) {
      case "CALL_NOW":
        return `Hi ${first}, this is ${businessName}. Following up on your priority enquiry (${amt}). When is a good time for a quick 2-minute call today?`;
      case "SEND_WHATSAPP_QUOTE":
        return `Hi ${first}, thank you for contacting ${businessName}. Here's the best quote for ${amt}. Reply YES to confirm or share any changes you'd like.`;
      case "FOLLOW_UP_OVERDUE":
        return `Hi ${first}, checking in from ${businessName} on your ${stageName} enquiry. Happy to answer any questions or share updated pricing.`;
      case "BOOK_DEMO":
        return `Hi ${first}, would you like a quick product walkthrough or sample pricing from ${businessName}? Let us know a convenient slot this week.`;
      case "NURTURE_OFFER":
        return `Hi ${first}, ${businessName} has a limited-time offer available this week. Reply to get the catalog and exclusive pricing.`;
      case "REQUEST_REFERRAL":
        return `Thank you for choosing ${businessName}, ${first}! If you had a great experience, we'd love a quick referral or Google review.`;
      default:
        return `Hi ${first}, thanks for reaching out to ${businessName}. Could you share your exact requirement so we can send the best pricing?`;
    }
  }

  // Default: HINGLISH
  switch (actionType) {
    case "CALL_NOW":
      return `Namaste ${first} ji, ${businessName} se! Aapki priority enquiry (${amt}) ke liye call/WhatsApp kar rahe hain — kya aaj best offer finalize karein?`;
    case "SEND_WHATSAPP_QUOTE":
      return `Namaste ${first} ji, ${businessName} se best quote (${amt}) ready hai. Agar koi custom change ya bulk discount chahiye toh zaroor batayein!`;
    case "FOLLOW_UP_OVERDUE":
      return `Hi ${first} ji, ${businessName} se chhota sa follow-up (${stageName}). Kya hum aage badhein ya aapko koi extra info chahiye?`;
    case "BOOK_DEMO":
      return `Hi ${first} ji, ${businessName} ke product/service ka quick walkthrough ya sample pricing share karein? Aaj ya kal kab convenient rahega?`;
    case "NURTURE_OFFER":
      return `Namaste ${first} ji! ${businessName} par is week special offer chal raha hai. Latest catalog aur best rate ke liye reply karein.`;
    case "REQUEST_REFERRAL":
      return `Thank you ${first} ji ${businessName} ke saath deal confirm karne ke liye! Agar service pasand aayi toh apne network mein zaroor recommend karein.`;
    default:
      return `Namaste ${first} ji, ${businessName} se. Aapki enquiry ke baare mein exact requirement share kar denge toh hum best quote bhej denge!`;
  }
}

export function evaluateLeadScoreAndNba(
  lead: CrmScoringLeadInput,
  config: CrmLeadScoringConfig,
  businessName = "Our Business",
  now = new Date(),
): EvaluatedLeadScore {
  const nowMs = now.getTime();
  const w = config.weights;
  const maxRawSum = w.profile + w.dealValue + w.sourceIntent + w.engagement + w.recency + w.customerHistory || 100;

  let profileRatio = 0;
  const profileParts: string[] = [];
  if (lead.phone) {
    profileRatio += 0.45;
    profileParts.push("phone");
  }
  if (lead.email) {
    profileRatio += 0.2;
    profileParts.push("email");
  }
  if (lead.company) {
    profileRatio += 0.15;
    profileParts.push("company");
  }
  if (lead.notes && lead.notes.trim().length >= 10) {
    profileRatio += 0.2;
    profileParts.push("notes");
  }
  const profilePts = Math.round(w.profile * Math.min(1, profileRatio));

  const val = Math.max(0, lead.estimatedValuePaise || 0);
  const valueRatio = val <= 0 ? 0.1 : Math.min(1, val / config.highValuePaise);
  const dealValuePts = Math.round(w.dealValue * valueRatio);

  const sourceMap: Record<string, number> = {
    REFERRAL: 1.0,
    WHATSAPP: 0.95,
    WALK_IN: 0.9,
    GBP: 0.85,
    WEB_STORE: 0.8,
    SOCIAL: 0.72,
    MANUAL: 0.55,
    IMPORT: 0.45,
  };
  const srcRatio = sourceMap[lead.source] ?? 0.55;
  const sourceIntentPts = Math.round(w.sourceIntent * srcRatio);

  const tagsLower = new Set(lead.tags.map((t) => t.toLowerCase()));
  let engageRatio = Math.min(0.65, lead.activityCount * 0.18);
  const tagHits: string[] = [];
  for (const hotTag of ["urgent", "vip", "wholesale", "quote", "hot"]) {
    if (tagsLower.has(hotTag)) {
      engageRatio += 0.2;
      tagHits.push(`#${hotTag}`);
    }
  }
  engageRatio = Math.min(1, engageRatio + Math.min(0.25, lead.winProbability / 400));
  const engagementPts = Math.round(w.engagement * engageRatio);

  const lastTouchMs = toMs(lead.lastContactedAt) ?? toMs(lead.updatedAt) ?? toMs(lead.createdAt) ?? nowMs;
  const daysSinceContact = Math.max(0, Math.floor((nowMs - lastTouchMs) / 86_400_000));
  const followUpMs = toMs(lead.nextFollowUpAt);
  const isOverdue = lead.status === "OPEN" && followUpMs !== null && followUpMs < nowMs;
  const isStale = lead.status === "OPEN" && daysSinceContact >= config.staleDaysThreshold;

  let recencyRatio = 1;
  if (daysSinceContact >= 14) recencyRatio = 0.1;
  else if (daysSinceContact >= 7) recencyRatio = 0.3;
  else if (daysSinceContact >= config.staleDaysThreshold) recencyRatio = 0.5;
  else if (daysSinceContact >= 1) recencyRatio = 0.8;
  if (isOverdue) recencyRatio = Math.max(0.1, recencyRatio - 0.25);
  const recencyPts = Math.round(w.recency * recencyRatio);

  let custRatio = 0;
  if (lead.customerId) custRatio += 0.7;
  if ((lead.customerBalancePaise ?? 0) > 0) custRatio += 0.3;
  const customerHistoryPts = Math.round(w.customerHistory * Math.min(1, custRatio));

  const rawTotal = profilePts + dealValuePts + sourceIntentPts + engagementPts + recencyPts + customerHistoryPts;
  const normalizedScore = Math.min(100, Math.max(0, Math.round((rawTotal / maxRawSum) * 100)));

  const temperature: CrmLeadTemperature =
    normalizedScore >= config.hotThreshold ? "HOT" : normalizedScore >= config.warmThreshold ? "WARM" : "COLD";

  let actionType: CrmNbaActionType;
  let priority: CrmNbaPriority;
  let channel: NextBestAction["channel"];
  let title: string;
  let reason: string;
  let dueLabel: string;

  if (lead.status === "WON") {
    actionType = "REQUEST_REFERRAL";
    priority = "LOW";
    channel = "WHATSAPP";
    title = "Request Google review & referral";
    reason = "Deal closed won — convert momentum into social proof and repeat orders.";
    dueLabel = "Within 48h";
  } else if (lead.status === "LOST") {
    actionType = "CLOSE_LOOP";
    priority = "LOW";
    channel = "INTERNAL";
    title = "Log loss reason & schedule 60-day re-engage";
    reason = "Closed-lost deal can be re-opened during festive or discount campaigns.";
    dueLabel = "Re-engage later";
  } else if (isOverdue) {
    actionType = "FOLLOW_UP_OVERDUE";
    priority = "CRITICAL";
    channel = lead.phone ? "WHATSAPP" : "EMAIL";
    title = "Follow up immediately (overdue task)";
    reason = `Scheduled follow-up passed. Last touch was ${daysSinceContact}d ago.`;
    dueLabel = "Overdue — Today";
  } else if (temperature === "HOT" && lead.winProbability >= 50) {
    actionType = "CALL_NOW";
    priority = "CRITICAL";
    channel = lead.phone ? "CALL" : "EMAIL";
    title = "Call now to close deal";
    reason = `Hot score (${normalizedScore}/100) in "${lead.stageName}" (${lead.winProbability}% win probability).`;
    dueLabel = "Today (next 2h)";
  } else if (temperature === "HOT") {
    actionType = "SEND_WHATSAPP_QUOTE";
    priority = "HIGH";
    channel = lead.phone ? "WHATSAPP" : "EMAIL";
    title = "Send personalized WhatsApp quote";
    reason = `High-intent lead (${formatInrShort(val)}) ready for clear pricing & offer.`;
    dueLabel = "Today";
  } else if (!lead.phone && !lead.email) {
    actionType = "QUALIFY_CONTACT";
    priority = "MEDIUM";
    channel = "INTERNAL";
    title = "Enrich missing phone or email";
    reason = "Cannot run WhatsApp or call follow-up without a verified contact channel.";
    dueLabel = "Within 24h";
  } else if (isStale) {
    actionType = "BOOK_DEMO";
    priority = "HIGH";
    channel = lead.phone ? "WHATSAPP" : "EMAIL";
    title = "Re-engage stale deal with walkthrough";
    reason = `No contact for ${daysSinceContact} days (threshold: ${config.staleDaysThreshold}d).`;
    dueLabel = "Today";
  } else if (temperature === "WARM") {
    actionType = "BOOK_DEMO";
    priority = "MEDIUM";
    channel = lead.phone ? "WHATSAPP" : "EMAIL";
    title = "Share catalog / book quick demo";
    reason = `Warm lead (${normalizedScore}/100) needs proof points to move to proposal.`;
    dueLabel = "Within 48h";
  } else {
    actionType = "NURTURE_OFFER";
    priority = "LOW";
    channel = lead.phone ? "WHATSAPP" : "EMAIL";
    title = "Add to festive / offer nurture sequence";
    reason = `Cold score (${normalizedScore}/100) — keep warm with periodic value broadcasts.`;
    dueLabel = "This week";
  }

  const suggestedScript = buildScript(
    actionType,
    config.defaultLanguage,
    lead.name,
    businessName,
    val,
    lead.stageName,
  );

  const factors: ScoreFactorBreakdown[] = [
    { key: "profile", label: "Profile Completeness", points: profilePts, maxPoints: w.profile, detail: profileParts.length > 0 ? profileParts.join(", ") : "Minimal details" },
    { key: "dealValue", label: "Deal Value", points: dealValuePts, maxPoints: w.dealValue, detail: val > 0 ? formatInrShort(val) : "Value not set" },
    { key: "sourceIntent", label: "Source Intent", points: sourceIntentPts, maxPoints: w.sourceIntent, detail: lead.source },
    { key: "engagement", label: "Engagement & Tags", points: engagementPts, maxPoints: w.engagement, detail: `${lead.activityCount} activities${tagHits.length ? ` · ${tagHits.join(" ")}` : ""}` },
    { key: "recency", label: "Recency & SLA", points: recencyPts, maxPoints: w.recency, detail: isOverdue ? `Overdue · ${daysSinceContact}d ago` : `${daysSinceContact}d since touch` },
    { key: "customerHistory", label: "Customer History", points: customerHistoryPts, maxPoints: w.customerHistory, detail: lead.customerId ? "Linked existing customer" : "New prospect" },
  ];

  return {
    leadId: lead.id,
    name: lead.name,
    phone: lead.phone,
    company: lead.company,
    source: lead.source,
    status: lead.status,
    stageName: lead.stageName,
    estimatedValuePaise: val,
    previousScore: lead.score,
    score: normalizedScore,
    scoreDelta: normalizedScore - lead.score,
    previousTemperature: lead.temperature,
    temperature,
    isStale,
    isOverdue,
    daysSinceContact,
    factors,
    nextBestAction: {
      actionType,
      priority,
      channel,
      title,
      reason,
      dueLabel,
      suggestedScript,
      waLink: buildWaLink(lead.phone, suggestedScript),
    },
  };
}

export function summarizeLeadScoringPortfolio(evaluated: EvaluatedLeadScore[]): LeadScoringPortfolioSummary {
  const open = evaluated.filter((e) => e.status === "OPEN");
  const actionMap = new Map<CrmNbaActionType, number>();
  for (const e of evaluated) {
    actionMap.set(e.nextBestAction.actionType, (actionMap.get(e.nextBestAction.actionType) ?? 0) + 1);
  }

  return {
    totalEvaluated: evaluated.length,
    openCount: open.length,
    hotCount: open.filter((e) => e.temperature === "HOT").length,
    warmCount: open.filter((e) => e.temperature === "WARM").length,
    coldCount: open.filter((e) => e.temperature === "COLD").length,
    avgScore: evaluated.length > 0 ? Math.round(evaluated.reduce((s, e) => s + e.score, 0) / evaluated.length) : 0,
    criticalActions: open.filter((e) => e.nextBestAction.priority === "CRITICAL").length,
    highActions: open.filter((e) => e.nextBestAction.priority === "HIGH").length,
    staleDeals: open.filter((e) => e.isStale).length,
    overdueDeals: open.filter((e) => e.isOverdue).length,
    driftedScores: open.filter((e) => e.scoreDelta !== 0 || e.previousTemperature !== e.temperature).length,
    actionBreakdown: Array.from(actionMap.entries())
      .map(([actionType, count]) => ({ actionType, count }))
      .sort((a, b) => b.count - a.count),
  };
}

function csvSafeCell(value: unknown): string {
  const str = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function formatLeadScoringCsv(evaluated: EvaluatedLeadScore[]): string {
  const header = ["Lead", "Phone", "Stage", "Status", "Value INR", "Previous Score", "AI Score", "Temperature", "Priority", "Next Best Action", "Channel", "Due", "Days Since Contact"];
  const rows = evaluated.map((e) => [
    e.name, e.phone ?? "", e.stageName, e.status, (e.estimatedValuePaise / 100).toFixed(2),
    e.previousScore, e.score, e.temperature, e.nextBestAction.priority, e.nextBestAction.title,
    e.nextBestAction.channel, e.nextBestAction.dueLabel, e.daysSinceContact,
  ]);
  return [header, ...rows].map((r) => r.map(csvSafeCell).join(",")).join("\n");
}
