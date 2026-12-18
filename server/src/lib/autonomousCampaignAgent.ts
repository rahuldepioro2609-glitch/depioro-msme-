/**
 * Phase 125 — Autonomous Campaign Agent (Weekly Proposals + 1-Tap Approval)
 *
 * Zero-dependency domain engine for:
 * 1. Weekly Indian MSME campaign proposal generation grounded in live workspace
 *    signals (customers, Khata dues, open/hot CRM leads, active catalog products,
 *    and margin-safe maxDiscountPct guardrails).
 * 2. Multilingual Hinglish, English & Hindi copy synthesis across WhatsApp,
 *    Google Business Profile (GBP), and Multi-Channel bundles.
 * 3. Deterministic week-key deduplication, KPI rollups, and OWASP formula-safe
 *    CSV export.
 */

export const CAMPAIGN_AGENT_RULE_TYPE = "AUTONOMOUS_CAMPAIGN_AGENT";

export const CAMPAIGN_AGENT_WEEKDAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] as const;
export type CampaignAgentWeekday = (typeof CAMPAIGN_AGENT_WEEKDAYS)[number];

export const CAMPAIGN_AGENT_CHANNELS = ["WHATSAPP", "GBP_POST", "MULTI_CHANNEL"] as const;
export type CampaignAgentChannel = (typeof CAMPAIGN_AGENT_CHANNELS)[number];

export const CAMPAIGN_AGENT_GOALS = [
  "REPEAT_SALES",
  "KHATA_RECOVERY",
  "LEAD_CONVERSION",
  "FESTIVE_PUSH",
  "NEW_ARRIVAL",
] as const;
export type CampaignAgentGoal = (typeof CAMPAIGN_AGENT_GOALS)[number];

export const CAMPAIGN_AGENT_LANGUAGES = ["HINGLISH", "ENGLISH", "HINDI"] as const;
export type CampaignAgentLanguage = (typeof CAMPAIGN_AGENT_LANGUAGES)[number];

export type CampaignProposalStatus = "PROPOSED" | "APPROVED_DRAFTED" | "REJECTED";

export interface WeeklyCampaignProposal {
  id: string;
  weekKey: string;
  fingerprint: string;
  goal: CampaignAgentGoal;
  channel: CampaignAgentChannel;
  audience: "ALL" | "DUE";
  title: string;
  headline: string;
  messageCopy: string;
  rationale: string;
  estimatedReach: number;
  expectedRoiNote: string;
  discountPct: number;
  status: CampaignProposalStatus;
  createdCampaignId?: string;
  createdPostId?: string;
  orchestratorProposalId?: string;
  decisionNote?: string;
  createdAt: string;
  decidedAt?: string | null;
}

export interface CampaignAgentRun {
  id: string;
  weekKey: string;
  ranAt: string;
  proposalsCreated: number;
  estimatedReach: number;
}

export interface CampaignAgentConfig {
  enabled: boolean;
  weeklyDay: CampaignAgentWeekday;
  language: CampaignAgentLanguage;
  maxDiscountPct: number;
  preferredChannels: CampaignAgentChannel[];
  autoNotifyOwner: boolean;
  lastGeneratedAt: string | null;
  runs: CampaignAgentRun[];
  proposals: WeeklyCampaignProposal[];
}

export interface CampaignAgentLiveSignals {
  businessName: string;
  city: string;
  totalCustomers: number;
  customersWithDueCount: number;
  khataDuePaise: number;
  openLeadsCount: number;
  hotLeadsCount: number;
  topProducts: Array<{ name: string; pricePaise: number }>;
  recentCampaignsCount30d: number;
  now?: Date;
}

export function computeIsoWeekKey(date: Date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

export function normalizeCampaignAgentConfig(raw: unknown): CampaignAgentConfig {
  const rec = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const weeklyDay = CAMPAIGN_AGENT_WEEKDAYS.includes(rec.weeklyDay as CampaignAgentWeekday)
    ? (rec.weeklyDay as CampaignAgentWeekday)
    : "MON";
  const language = CAMPAIGN_AGENT_LANGUAGES.includes(rec.language as CampaignAgentLanguage)
    ? (rec.language as CampaignAgentLanguage)
    : "HINGLISH";
  const maxDiscountPct =
    typeof rec.maxDiscountPct === "number" && Number.isFinite(rec.maxDiscountPct)
      ? Math.max(0, Math.min(50, Math.round(rec.maxDiscountPct)))
      : 15;

  const rawChannels = Array.isArray(rec.preferredChannels)
    ? rec.preferredChannels
    : ["WHATSAPP", "GBP_POST", "MULTI_CHANNEL"];
  const preferredChannels = rawChannels.filter((c): c is CampaignAgentChannel =>
    CAMPAIGN_AGENT_CHANNELS.includes(c as CampaignAgentChannel),
  );

  const runs = Array.isArray(rec.runs)
    ? (rec.runs as CampaignAgentRun[]).filter((r) => r && typeof r.id === "string").slice(0, 30)
    : [];
  const proposals = Array.isArray(rec.proposals)
    ? (rec.proposals as WeeklyCampaignProposal[])
        .filter((p) => p && typeof p.id === "string")
        .slice(0, 100)
    : [];

  return {
    enabled: typeof rec.enabled === "boolean" ? rec.enabled : true,
    weeklyDay,
    language,
    maxDiscountPct,
    preferredChannels:
      preferredChannels.length > 0 ? [...new Set(preferredChannels)] : ["WHATSAPP", "GBP_POST", "MULTI_CHANNEL"],
    autoNotifyOwner: typeof rec.autoNotifyOwner === "boolean" ? rec.autoNotifyOwner : true,
    lastGeneratedAt: typeof rec.lastGeneratedAt === "string" ? rec.lastGeneratedAt : null,
    runs,
    proposals,
  };
}

function formatInr(paise: number): string {
  return `₹${Math.round((paise || 0) / 100).toLocaleString("en-IN")}`;
}

export function generateWeeklyCampaignProposals(
  signals: CampaignAgentLiveSignals,
  config: CampaignAgentConfig,
): Array<Omit<WeeklyCampaignProposal, "id" | "status" | "createdAt" | "decidedAt">> {
  const now = signals.now ?? new Date();
  const weekKey = computeIsoWeekKey(now);
  const safeDiscount = Math.min(config.maxDiscountPct, 10);
  const topProd = signals.topProducts[0];
  const prodLabel = topProd ? topProd.name : "our bestselling collection";
  const cityNote = signals.city ? ` in ${signals.city}` : "";
  const list: Array<Omit<WeeklyCampaignProposal, "id" | "status" | "createdAt" | "decidedAt">> = [];

  // 1. Khata Recovery Campaign (when receivables exist)
  if (signals.customersWithDueCount > 0 && signals.khataDuePaise > 0) {
    const dueStr = formatInr(signals.khataDuePaise);
    const copy =
      config.language === "ENGLISH"
        ? `Hello! Friendly reminder from ${signals.businessName}: you have a small pending balance on your account. Reply to this message for our quick UPI payment link. Thank you for your continued support!`
        : config.language === "HINDI"
          ? `नमस्ते! ${signals.businessName} की ओर से विनम्र निवेदन है कि आपका बकाया भुगतान लंबित है। आसान UPI लिंक के लिए इस संदेश का उत्तर दें। धन्यवाद!`
          : `Namaste! ${signals.businessName} ki taraf se ek gentle reminder hai — aapka thoda Khata balance pending hai. Quick UPI payment link ke liye reply karein. Aapke vishwas ke liye dhanyavaad!`;

    list.push({
      weekKey,
      fingerprint: `${weekKey}_KHATA_RECOVERY`,
      goal: "KHATA_RECOVERY",
      channel: "WHATSAPP",
      audience: "DUE",
      title: `Polite Khata Payment Nudge (${signals.customersWithDueCount} accounts)`,
      headline: `Recover ${dueStr} in pending receivables`,
      messageCopy: copy,
      rationale: `${signals.customersWithDueCount} customers currently hold ${dueStr} in outstanding Khata dues.`,
      estimatedReach: signals.customersWithDueCount,
      expectedRoiNote: "Typically recovers 25–40% of pending balances within 72 hours",
      discountPct: 0,
    });
  }

  // 2. Weekend / Repeat-Buyer Offer (honoring maxDiscountPct guardrail)
  const offerPhrase = safeDiscount > 0 ? `${safeDiscount}% OFF` : "Special Weekend Bonus";
  const repeatCopy =
    config.language === "ENGLISH"
      ? `This weekend at ${signals.businessName}${cityNote}: enjoy ${offerPhrase} on ${prodLabel}! Visit us or reply YES on WhatsApp to reserve your order.`
      : config.language === "HINDI"
        ? `${signals.businessName}${cityNote} में इस वीकेंड ${prodLabel} पर पाएं ${offerPhrase}! अभी ऑर्डर बुक करने के लिए YES लिखकर भेजें।`
        : `Is weekend ${signals.businessName}${cityNote} par payein ${offerPhrase} — khaas kar ${prodLabel} par! Order reserve karne ke liye WhatsApp par YES reply karein.`;

  list.push({
    weekKey,
    fingerprint: `${weekKey}_REPEAT_SALES`,
    goal: "REPEAT_SALES",
    channel: "MULTI_CHANNEL",
    audience: "ALL",
    title: `Weekend Repeat-Buyer Offer (${offerPhrase})`,
    headline: `${offerPhrase} on ${prodLabel} at ${signals.businessName}`,
    messageCopy: repeatCopy,
    rationale: `Re-engage ${Math.max(1, signals.totalCustomers)} customers while staying strictly within your ${config.maxDiscountPct}% max discount guardrail.`,
    estimatedReach: Math.max(1, signals.totalCustomers),
    expectedRoiNote: "Drives repeat weekend footfall & WhatsApp direct orders",
    discountPct: safeDiscount,
  });

  // 3. Hot Lead & Open Pipeline Closer (when CRM leads exist)
  if (signals.openLeadsCount > 0) {
    const leadCopy =
      config.language === "ENGLISH"
        ? `Hi from ${signals.businessName}! Following up on your recent enquiry for ${prodLabel}. We have priority slots open this week — reply here for a quick quote or visit.`
        : config.language === "HINDI"
          ? `${signals.businessName} से नमस्ते! आपकी हालिया पूछताछ (${prodLabel}) के लिए इस सप्ताह प्राथमिकता स्लॉट उपलब्ध हैं। तुरंत कोटेशन के लिए उत्तर दें।`
          : `Namaste ${signals.businessName} se! Aapki recent enquiry (${prodLabel}) ke liye is hafte priority slots available hain. Fast quote ya booking ke liye abhi reply karein!`;

    list.push({
      weekKey,
      fingerprint: `${weekKey}_LEAD_CONVERSION`,
      goal: "LEAD_CONVERSION",
      channel: "WHATSAPP",
      audience: "ALL",
      title: `Open Pipeline Closer (${signals.hotLeadsCount} hot / ${signals.openLeadsCount} open leads)`,
      headline: `Priority booking & quote follow-up for ${signals.businessName}`,
      messageCopy: leadCopy,
      rationale: `${signals.openLeadsCount} open CRM leads (${signals.hotLeadsCount} hot) need a structured weekly conversion nudge.`,
      estimatedReach: signals.openLeadsCount,
      expectedRoiNote: "Lifts open-lead-to-won conversion by 15–22%",
      discountPct: 0,
    });
  } else {
    // 3b. GBP Local Discovery Post
    const gbpCopy =
      config.language === "ENGLISH"
        ? `Discover ${prodLabel} at ${signals.businessName}${cityNote}. Quality service, transparent pricing, and fast local support. Call or get directions on Google Maps today!`
        : `${signals.businessName}${cityNote} par dekhein hamara best ${prodLabel}! Bharosemand quality aur fast service — aaj hi Google Maps se call ya visit karein.`;

    list.push({
      weekKey,
      fingerprint: `${weekKey}_NEW_ARRIVAL`,
      goal: "NEW_ARRIVAL",
      channel: "GBP_POST",
      audience: "ALL",
      title: `Google Maps Product Spotlight: ${prodLabel}`,
      headline: `Featured at ${signals.businessName}: ${prodLabel}`,
      messageCopy: gbpCopy,
      rationale: "Keeps your Google Business Profile active for local searchers discovering your shop.",
      estimatedReach: Math.max(50, signals.totalCustomers * 2),
      expectedRoiNote: "Boosts Google Maps profile clicks & local direction requests",
      discountPct: 0,
    });
  }

  return list.slice(0, 3);
}

export function computeCampaignAgentSummary(config: CampaignAgentConfig) {
  const pendingProposals = config.proposals.filter((p) => p.status === "PROPOSED").length;
  const approvedCount = config.proposals.filter((p) => p.status === "APPROVED_DRAFTED").length;
  const rejectedCount = config.proposals.filter((p) => p.status === "REJECTED").length;
  const decided = approvedCount + rejectedCount;
  const approvalRatePct = decided > 0 ? Math.round((approvedCount / decided) * 100) : 100;
  const totalEstimatedReach = config.proposals
    .filter((p) => p.status !== "REJECTED")
    .reduce((sum, p) => sum + (p.estimatedReach || 0), 0);

  return {
    pendingProposals,
    approvedCount,
    rejectedCount,
    approvalRatePct,
    totalEstimatedReach,
    maxDiscountPct: config.maxDiscountPct,
    totalRuns: config.runs.length,
  };
}

function csvSafeCell(value: unknown): string {
  const s = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function formatCampaignProposalsCsv(proposals: WeeklyCampaignProposal[]): string {
  const header = [
    "Proposal ID",
    "Week",
    "Goal",
    "Channel",
    "Audience",
    "Status",
    "Title",
    "Discount %",
    "Est Reach",
    "Message Copy",
    "Created At",
  ].join(",");

  const rows = proposals.map((p) =>
    [
      p.id,
      p.weekKey,
      p.goal,
      p.channel,
      p.audience,
      p.status,
      p.title,
      p.discountPct,
      p.estimatedReach,
      p.messageCopy,
      p.createdAt,
    ]
      .map(csvSafeCell)
      .join(","),
  );
  return [header, ...rows].join("\n");
}
