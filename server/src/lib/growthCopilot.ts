/**
 * Phase 122 — DEPIORO Growth Copilot (Chat Over Live Metrics, Reviews & Leads)
 *
 * Zero-dependency domain engine for:
 * 1. English & Hinglish intent classification over live business data
 * 2. Live workspace context aggregation (30d revenue & delta, Khata dues,
 *    reviews & unreplied low ratings, CRM pipeline & hot/overdue leads,
 *    Local SEO rankings, active workflows, and persistent Agent Memory)
 * 3. Grounded analytical response synthesis with live evidence citations,
 *    1-tap Agent Orchestrator action proposals, and contextual follow-ups
 * 4. Persisted Copilot Q&A history normalization & OWASP formula-safe CSV export
 */

export const AGENT_COPILOT_HISTORY_RULE_TYPE = "AGENT_COPILOT_HISTORY";

export const COPILOT_INTENTS = [
  "METRICS_OVERVIEW",
  "REVENUE_SALES",
  "REVIEWS_REPUTATION",
  "LEADS_PIPELINE",
  "SEO_VISIBILITY",
  "CAMPAIGN_GROWTH",
] as const;

export type CopilotIntent = (typeof COPILOT_INTENTS)[number];
export type CopilotLanguage = "HINGLISH" | "ENGLISH";

export interface CopilotCitation {
  source: "METRICS" | "REVIEWS" | "LEADS" | "SEO" | "MEMORY";
  label: string;
  value: string;
  detail: string;
}

export interface CopilotRecommendedAction {
  toolKey: string;
  title: string;
  rationale: string;
  payloadSummary: string;
  route: string;
}

export interface CopilotLiveContext {
  businessName: string;
  revenue30dPaise: number;
  revenuePrev30dPaise: number;
  revenueDeltaPct: number;
  paidInvoices30d: number;
  orders30d: number;
  khataDuePaise: number;
  customersWithDueCount: number;
  totalCustomers: number;
  totalReviews: number;
  avgRating: number;
  unrepliedReviewsCount: number;
  urgentLowRatingCount: number;
  recentReviews: Array<{
    reviewer: string;
    rating: number;
    comment: string;
    replied: boolean;
  }>;
  openLeadsCount: number;
  hotLeadsCount: number;
  overdueFollowUpsCount: number;
  openPipelinePaise: number;
  wonLeads30d: number;
  topOpenLeads: Array<{
    name: string;
    temperature: string;
    valuePaise: number;
    source: string;
  }>;
  trackedKeywordsCount: number;
  top3KeywordsCount: number;
  activeWorkflowsCount: number;
  memoryCount: number;
  compiledMemory: string;
  pendingApprovalsCount: number;
}

export interface CopilotTurn {
  id: string;
  question: string;
  language: CopilotLanguage;
  intent: CopilotIntent;
  answer: string;
  citations: CopilotCitation[];
  recommendedActions: CopilotRecommendedAction[];
  followUps: string[];
  createdAt: string;
}

export const COPILOT_BRIEFING_PROMPTS: Array<{
  label: string;
  question: string;
  intent: CopilotIntent;
}> = [
  {
    label: "Daily Growth Briefing",
    question: "Give me today's full business briefing across revenue, reviews, and leads.",
    intent: "METRICS_OVERVIEW",
  },
  {
    label: "Revenue & Khata Dues",
    question: "Is mahine ki sales, revenue growth aur pending khata udhar kitna hai?",
    intent: "REVENUE_SALES",
  },
  {
    label: "Urgent Reviews",
    question: "Kaunse Google reviews unreplied ya low-rating hain jinpe turant reply karna chahiye?",
    intent: "REVIEWS_REPUTATION",
  },
  {
    label: "Hot Leads & Pipeline",
    question: "Mere hot leads, overdue follow-ups aur open CRM pipeline ka status batao.",
    intent: "LEADS_PIPELINE",
  },
  {
    label: "Local SEO & Keywords",
    question: "Google Maps par meri keyword rankings aur SEO visibility kaisi chal rahi hai?",
    intent: "SEO_VISIBILITY",
  },
  {
    label: "Next Best Campaign",
    question: "Is hafte sales badhane ke liye kaunsa WhatsApp campaign ya automation chalana chahiye?",
    intent: "CAMPAIGN_GROWTH",
  },
];

export function formatInrFromPaise(paise: number): string {
  const rupees = Math.round((Number.isFinite(paise) ? paise : 0) / 100);
  return `₹${rupees.toLocaleString("en-IN")}`;
}

export function detectCopilotIntent(question: string): CopilotIntent {
  const q = String(question || "").toLowerCase();

  const scores: Record<CopilotIntent, number> = {
    METRICS_OVERVIEW: 0,
    REVENUE_SALES: 0,
    REVIEWS_REPUTATION: 0,
    LEADS_PIPELINE: 0,
    SEO_VISIBILITY: 0,
    CAMPAIGN_GROWTH: 0,
  };

  const matchAny = (words: string[], intent: CopilotIntent, weight = 2) => {
    for (const w of words) {
      if (q.includes(w)) scores[intent] += weight;
    }
  };

  matchAny(
    ["revenue", "sales", "invoice", "order", "khata", "udhar", "due", "payment", "kamai", "billing", "paisa"],
    "REVENUE_SALES",
  );
  matchAny(
    ["review", "rating", "star", "reputation", "feedback", "complaint", "unreplied", "1-star", "negative"],
    "REVIEWS_REPUTATION",
  );
  matchAny(
    ["lead", "pipeline", "crm", "deal", "follow-up", "followup", "hot lead", "inquiry", "prospect", "won"],
    "LEADS_PIPELINE",
  );
  matchAny(
    ["seo", "rank", "ranking", "keyword", "google maps", "gbp", "visibility", "search", "geo-grid"],
    "SEO_VISIBILITY",
  );
  matchAny(
    ["campaign", "whatsapp", "offer", "festival", "marketing", "broadcast", "post", "automation", "promote"],
    "CAMPAIGN_GROWTH",
  );
  matchAny(
    ["briefing", "summary", "overview", "today", "aaj", "overall", "health", "report", "status"],
    "METRICS_OVERVIEW",
    1,
  );

  let best: CopilotIntent = "METRICS_OVERVIEW";
  let bestScore = 0;
  for (const intent of COPILOT_INTENTS) {
    if (scores[intent] > bestScore) {
      bestScore = scores[intent];
      best = intent;
    }
  }
  return best;
}

export function buildCopilotLiveContext(input: {
  businessName: string;
  revenue30dPaise: number;
  revenuePrev30dPaise: number;
  paidInvoices30d: number;
  orders30d: number;
  khataDuePaise: number;
  customersWithDueCount: number;
  totalCustomers: number;
  reviews: Array<{ reviewer: string; rating: number; comment: string | null; repliedAt: Date | null }>;
  leads: Array<{
    name: string;
    status: string;
    temperature: string;
    estimatedValuePaise: number;
    source: string;
    nextFollowUpAt: Date | null;
    updatedAt: Date;
  }>;
  keywords: Array<{ rank: number | null }>;
  activeWorkflowsCount: number;
  memoryCount: number;
  compiledMemory: string;
  pendingApprovalsCount: number;
  now?: Date;
}): CopilotLiveContext {
  const now = input.now ?? new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const revenueDeltaPct =
    input.revenuePrev30dPaise > 0
      ? Math.round(((input.revenue30dPaise - input.revenuePrev30dPaise) / input.revenuePrev30dPaise) * 100)
      : input.revenue30dPaise > 0
        ? 100
        : 0;

  const totalReviews = input.reviews.length;
  const avgRating =
    totalReviews > 0
      ? Number((input.reviews.reduce((sum, r) => sum + r.rating, 0) / totalReviews).toFixed(2))
      : 0;
  const unrepliedReviewsCount = input.reviews.filter((r) => !r.repliedAt).length;
  const urgentLowRatingCount = input.reviews.filter((r) => !r.repliedAt && r.rating <= 3).length;

  const openLeads = input.leads.filter((l) => l.status === "OPEN");
  const hotLeadsCount = openLeads.filter((l) => l.temperature === "HOT").length;
  const overdueFollowUpsCount = openLeads.filter(
    (l) => l.nextFollowUpAt && l.nextFollowUpAt.getTime() < now.getTime(),
  ).length;
  const openPipelinePaise = openLeads.reduce((sum, l) => sum + (l.estimatedValuePaise || 0), 0);
  const wonLeads30d = input.leads.filter(
    (l) => l.status === "WON" && l.updatedAt.getTime() >= thirtyDaysAgo.getTime(),
  ).length;

  const topOpenLeads = [...openLeads]
    .sort((a, b) => (b.estimatedValuePaise || 0) - (a.estimatedValuePaise || 0))
    .slice(0, 3)
    .map((l) => ({
      name: l.name,
      temperature: l.temperature,
      valuePaise: l.estimatedValuePaise || 0,
      source: l.source,
    }));

  const top3KeywordsCount = input.keywords.filter((k) => k.rank !== null && k.rank >= 1 && k.rank <= 3).length;

  return {
    businessName: input.businessName,
    revenue30dPaise: input.revenue30dPaise,
    revenuePrev30dPaise: input.revenuePrev30dPaise,
    revenueDeltaPct,
    paidInvoices30d: input.paidInvoices30d,
    orders30d: input.orders30d,
    khataDuePaise: input.khataDuePaise,
    customersWithDueCount: input.customersWithDueCount,
    totalCustomers: input.totalCustomers,
    totalReviews,
    avgRating,
    unrepliedReviewsCount,
    urgentLowRatingCount,
    recentReviews: input.reviews.slice(0, 3).map((r) => ({
      reviewer: r.reviewer,
      rating: r.rating,
      comment: (r.comment || "").slice(0, 120),
      replied: Boolean(r.repliedAt),
    })),
    openLeadsCount: openLeads.length,
    hotLeadsCount,
    overdueFollowUpsCount,
    openPipelinePaise,
    wonLeads30d,
    topOpenLeads,
    trackedKeywordsCount: input.keywords.length,
    top3KeywordsCount,
    activeWorkflowsCount: input.activeWorkflowsCount,
    memoryCount: input.memoryCount,
    compiledMemory: input.compiledMemory,
    pendingApprovalsCount: input.pendingApprovalsCount,
  };
}

export function generateGroundedCopilotAnswer(input: {
  question: string;
  language?: CopilotLanguage;
  context: CopilotLiveContext;
}): {
  intent: CopilotIntent;
  answer: string;
  citations: CopilotCitation[];
  recommendedActions: CopilotRecommendedAction[];
  followUps: string[];
} {
  const language: CopilotLanguage = input.language === "ENGLISH" ? "ENGLISH" : "HINGLISH";
  const intent = detectCopilotIntent(input.question);
  const c = input.context;
  const revStr = formatInrFromPaise(c.revenue30dPaise);
  const dueStr = formatInrFromPaise(c.khataDuePaise);
  const pipeStr = formatInrFromPaise(c.openPipelinePaise);
  const deltaPrefix = c.revenueDeltaPct >= 0 ? `+${c.revenueDeltaPct}%` : `${c.revenueDeltaPct}%`;

  const citations: CopilotCitation[] = [
    {
      source: "METRICS",
      label: "30d Revenue",
      value: revStr,
      detail: `${deltaPrefix} vs prior 30d · ${c.paidInvoices30d} paid invoices, ${c.orders30d} orders`,
    },
    {
      source: "REVIEWS",
      label: "Google Rating",
      value: c.totalReviews > 0 ? `${c.avgRating}★ (${c.totalReviews})` : "No reviews yet",
      detail: `${c.unrepliedReviewsCount} unreplied · ${c.urgentLowRatingCount} urgent (≤3★)`,
    },
    {
      source: "LEADS",
      label: "Open CRM Pipeline",
      value: `${c.openLeadsCount} leads · ${pipeStr}`,
      detail: `${c.hotLeadsCount} hot · ${c.overdueFollowUpsCount} overdue follow-ups`,
    },
    {
      source: "SEO",
      label: "Local SEO & Automation",
      value: `${c.top3KeywordsCount}/${c.trackedKeywordsCount} Top-3`,
      detail: `${c.activeWorkflowsCount} active workflows · ${c.pendingApprovalsCount} pending approvals`,
    },
  ];

  if (c.memoryCount > 0) {
    citations.push({
      source: "MEMORY",
      label: "Agent Memory",
      value: `${c.memoryCount} facts`,
      detail: "Workspace goals & guardrails applied to this answer",
    });
  }

  const recommendedActions: CopilotRecommendedAction[] = [];
  let answer = "";
  let followUps: string[] = [];

  if (intent === "REVENUE_SALES") {
    answer =
      language === "ENGLISH"
        ? `${c.businessName} generated ${revStr} over the last 30 days (${deltaPrefix} vs the previous 30 days) across ${c.paidInvoices30d} paid invoices and ${c.orders30d} orders. You currently have ${dueStr} in pending Khata receivables across ${c.customersWithDueCount} customers (${c.totalCustomers} total customers).`
        : `${c.businessName} ki pichle 30 din ki total revenue ${revStr} hai (${deltaPrefix} pichle 30 din ke muqable) — ${c.paidInvoices30d} paid invoices aur ${c.orders30d} orders se. Abhi ${c.customersWithDueCount} customers par ${dueStr} Khata udhar pending hai (total ${c.totalCustomers} customers).`;

    if (c.khataDuePaise > 0) {
      recommendedActions.push({
        toolKey: "send_whatsapp_broadcast",
        title: `Recover ${dueStr} in pending Khata dues`,
        rationale: `${c.customersWithDueCount} customers have outstanding balances totaling ${dueStr}.`,
        payloadSummary: `Audience: DUE (${c.customersWithDueCount} customers), Channel: WhatsApp`,
        route: "/marketing",
      });
    }
    recommendedActions.push({
      toolKey: "read_workspace_metrics",
      title: "Generate 30-day revenue breakdown snapshot",
      rationale: "Audit invoice vs storefront order mix and top repeat buyers.",
      payloadSummary: `Window: 30d, Current Revenue: ${revStr}`,
      route: "/reports",
    });
    followUps = [
      "Mere hot leads aur open CRM pipeline ka status batao.",
      "Is hafte kaunsa WhatsApp offer campaign chalana chahiye?",
      "Kaunse Google reviews par turant reply karna chahiye?",
    ];
  } else if (intent === "REVIEWS_REPUTATION") {
    const ratingSummary = c.totalReviews > 0 ? `${c.avgRating}★ average across ${c.totalReviews} reviews` : "0 synced reviews yet";
    answer =
      language === "ENGLISH"
        ? `${c.businessName} currently holds ${ratingSummary}. There are ${c.unrepliedReviewsCount} unreplied reviews, including ${c.urgentLowRatingCount} urgent low-rating (≤3★) reviews that need immediate recovery.`
        : `${c.businessName} ka Google rating abhi ${ratingSummary} hai. Total ${c.unrepliedReviewsCount} reviews unreplied hain, jinmein ${c.urgentLowRatingCount} urgent low-rating (≤3★) reviews hain jin par turant reply zaroori hai.`;

    if (c.unrepliedReviewsCount > 0) {
      recommendedActions.push({
        toolKey: "draft_review_reply",
        title: `Draft replies for ${c.unrepliedReviewsCount} unreplied reviews`,
        rationale: `${c.urgentLowRatingCount} low-rating and ${c.unrepliedReviewsCount} total unreplied reviews impact local trust.`,
        payloadSummary: `Unreplied: ${c.unrepliedReviewsCount}, Urgent ≤3★: ${c.urgentLowRatingCount}`,
        route: "/ai?tab=reviews",
      });
    }
    recommendedActions.push({
      toolKey: "trigger_automation_workflow",
      title: "Run Low-Rating Recovery & Review Request flow",
      rationale: "Protect star rating and request fresh 5★ reviews from recent happy buyers.",
      payloadSummary: `Avg Rating: ${c.avgRating}★, Active Workflows: ${c.activeWorkflowsCount}`,
      route: "/automation",
    });
    followUps = [
      "Mere local SEO rankings par reviews ka kya asar hai?",
      "Is mahine ki sales aur pending khata kitna hai?",
      "Is hafte kaunsa WhatsApp campaign chalana chahiye?",
    ];
  } else if (intent === "LEADS_PIPELINE") {
    const topLeadNote =
      c.topOpenLeads.length > 0
        ? ` Top open leads: ${c.topOpenLeads.map((l) => `${l.name} (${l.temperature}, ${formatInrFromPaise(l.valuePaise)})`).join(", ")}.`
        : "";
    answer =
      language === "ENGLISH"
        ? `Your CRM has ${c.openLeadsCount} open leads worth ${pipeStr}, with ${c.hotLeadsCount} HOT leads and ${c.overdueFollowUpsCount} overdue follow-ups. You closed ${c.wonLeads30d} deals in the last 30 days.${topLeadNote}`
        : `Aapke CRM mein abhi ${c.openLeadsCount} open leads hain jinki total value ${pipeStr} hai — inmein ${c.hotLeadsCount} HOT leads aur ${c.overdueFollowUpsCount} overdue follow-ups hain. Pichle 30 din mein ${c.wonLeads30d} deals WON hui hain.${topLeadNote}`;

    if (c.overdueFollowUpsCount > 0 || c.hotLeadsCount > 0) {
      recommendedActions.push({
        toolKey: "create_crm_followup",
        title: `Schedule priority follow-ups for ${Math.max(c.overdueFollowUpsCount, c.hotLeadsCount)} hot/overdue leads`,
        rationale: "Fast WhatsApp/call follow-ups dramatically improve MSME lead conversion.",
        payloadSummary: `Hot: ${c.hotLeadsCount}, Overdue: ${c.overdueFollowUpsCount}, Pipeline: ${pipeStr}`,
        route: "/customers",
      });
    }
    recommendedActions.push({
      toolKey: "trigger_automation_workflow",
      title: "Enroll open leads into Lead Nurture Drip",
      rationale: `${c.openLeadsCount} open leads can receive automated Hinglish follow-up touches.`,
      payloadSummary: `Open Leads: ${c.openLeadsCount}`,
      route: "/automation",
    });
    followUps = [
      "Is mahine ki sales aur pending khata kitna hai?",
      "Kaunse Google reviews par reply pending hai?",
      "Give me today's full business briefing.",
    ];
  } else if (intent === "SEO_VISIBILITY") {
    answer =
      language === "ENGLISH"
        ? `You are tracking ${c.trackedKeywordsCount} local keywords, with ${c.top3KeywordsCount} currently ranking in the Google Maps Top 3. Maintaining fresh GBP updates and fast review replies is the fastest lever to lift the remaining ${Math.max(0, c.trackedKeywordsCount - c.top3KeywordsCount)} keywords.`
        : `Aap abhi ${c.trackedKeywordsCount} local keywords track kar rahe hain, jinmein se ${c.top3KeywordsCount} Google Maps Top-3 mein rank kar rahe hain. Baaki ${Math.max(0, c.trackedKeywordsCount - c.top3KeywordsCount)} keywords ko upar laane ke liye regular GBP posts aur fast review replies sabse zyada effective hain.`;

    recommendedActions.push({
      toolKey: "run_local_seo_audit",
      title: "Run 40-point Local SEO & Geo-Grid audit",
      rationale: "Identify exact citation, schema, and GBP completeness quick wins.",
      payloadSummary: `Tracked Keywords: ${c.trackedKeywordsCount}, Top-3: ${c.top3KeywordsCount}`,
      route: "/ai?tab=score",
    });
    recommendedActions.push({
      toolKey: "publish_gbp_update",
      title: "Publish a keyword-rich Google Business Profile update",
      rationale: "Fresh weekly GBP posts strengthen local pack relevance signals.",
      payloadSummary: `Business: ${c.businessName}`,
      route: "/ai?tab=google",
    });
    followUps = [
      "Kaunse Google reviews unreplied hain?",
      "Is hafte kaunsa WhatsApp offer campaign chalana chahiye?",
      "Mere hot leads aur pipeline ka status batao.",
    ];
  } else if (intent === "CAMPAIGN_GROWTH") {
    answer =
      language === "ENGLISH"
        ? `Based on ${c.businessName}'s live data (${c.totalCustomers} customers, ${c.openLeadsCount} open leads, ${dueStr} pending Khata, ${c.activeWorkflowsCount} active workflows), your highest-ROI move this week is a targeted WhatsApp offer to repeat customers paired with a GBP post and automated follow-up for your ${c.hotLeadsCount} hot leads.`
        : `${c.businessName} ke live data (${c.totalCustomers} customers, ${c.openLeadsCount} open leads, ${dueStr} Khata due, ${c.activeWorkflowsCount} active workflows) ke hisab se is hafte sabse high-ROI growth move hoga: repeat customers ko WhatsApp weekend/festive offer bhejna, ek fresh GBP post dalna, aur ${c.hotLeadsCount} hot leads ka follow-up complete karna.`;

    recommendedActions.push({
      toolKey: "send_whatsapp_broadcast",
      title: "Propose targeted WhatsApp repeat-buyer campaign",
      rationale: `Reach ${c.totalCustomers} customers with a gated, compliance-checked offer.`,
      payloadSummary: `Audience: ALL (${c.totalCustomers}), High-Risk Gate Required`,
      route: "/marketing",
    });
    recommendedActions.push({
      toolKey: "publish_gbp_update",
      title: "Publish weekly offer update on Google Maps",
      rationale: "Boost local discovery alongside your WhatsApp campaign.",
      payloadSummary: `Business: ${c.businessName}`,
      route: "/ai?tab=google",
    });
    followUps = [
      "Is mahine ki total sales aur khata due kitna hai?",
      "Mere hot leads aur overdue follow-ups batao.",
      "Google Maps par meri keyword rankings kaisi hain?",
    ];
  } else {
    // METRICS_OVERVIEW
    answer =
      language === "ENGLISH"
        ? `Growth Briefing for ${c.businessName}: 30-day revenue is ${revStr} (${deltaPrefix} vs prior 30d) with ${dueStr} in pending Khata dues. Reputation stands at ${c.avgRating}★ across ${c.totalReviews} reviews (${c.unrepliedReviewsCount} unreplied, ${c.urgentLowRatingCount} urgent). CRM has ${c.openLeadsCount} open leads (${pipeStr}, ${c.hotLeadsCount} hot, ${c.overdueFollowUpsCount} overdue), and Local SEO has ${c.top3KeywordsCount}/${c.trackedKeywordsCount} keywords in Top 3.`
        : `${c.businessName} ka Daily Growth Briefing: Pichle 30 din ki revenue ${revStr} (${deltaPrefix}) hai aur ${dueStr} Khata due pending hai. Google Rating ${c.avgRating}★ (${c.totalReviews} reviews, ${c.unrepliedReviewsCount} unreplied, ${c.urgentLowRatingCount} urgent ≤3★). CRM mein ${c.openLeadsCount} open leads (${pipeStr}, ${c.hotLeadsCount} hot, ${c.overdueFollowUpsCount} overdue) aur Local SEO mein ${c.top3KeywordsCount}/${c.trackedKeywordsCount} keywords Top-3 mein hain.`;

    if (c.urgentLowRatingCount > 0 || c.unrepliedReviewsCount > 0) {
      recommendedActions.push({
        toolKey: "draft_review_reply",
        title: `Reply to ${c.unrepliedReviewsCount} pending Google reviews`,
        rationale: `${c.urgentLowRatingCount} urgent low-rating reviews require priority handling.`,
        payloadSummary: `Unreplied: ${c.unrepliedReviewsCount}`,
        route: "/ai?tab=reviews",
      });
    }
    if (c.overdueFollowUpsCount > 0 || c.hotLeadsCount > 0) {
      recommendedActions.push({
        toolKey: "create_crm_followup",
        title: `Follow up with ${c.hotLeadsCount} hot & ${c.overdueFollowUpsCount} overdue leads`,
        rationale: `Unlock ${pipeStr} in open CRM pipeline.`,
        payloadSummary: `Pipeline: ${pipeStr}`,
        route: "/customers",
      });
    }
    if (recommendedActions.length === 0) {
      recommendedActions.push({
        toolKey: "run_local_seo_audit",
        title: "Run weekly Local SEO health audit",
        rationale: "Keep Google Business Profile and local rankings growing.",
        payloadSummary: `Tracked Keywords: ${c.trackedKeywordsCount}`,
        route: "/ai?tab=score",
      });
    }
    followUps = [
      "Is mahine ki sales aur pending khata details batao.",
      "Kaunse reviews par turant reply karna chahiye?",
      "Mere hot leads aur overdue follow-ups ka plan do.",
    ];
  }

  return {
    intent,
    answer,
    citations,
    recommendedActions: recommendedActions.slice(0, 3),
    followUps,
  };
}

export function normalizeCopilotHistory(raw: unknown): CopilotTurn[] {
  const rec = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const list = Array.isArray(rec.turns) ? rec.turns : [];
  return list
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === "object"))
    .slice(0, 50)
    .map((t) => ({
      id: typeof t.id === "string" && t.id ? t.id : `cop_${Date.now().toString(36)}`,
      question: typeof t.question === "string" ? t.question.slice(0, 500) : "",
      language: t.language === "ENGLISH" ? "ENGLISH" : "HINGLISH",
      intent: COPILOT_INTENTS.includes(t.intent as CopilotIntent)
        ? (t.intent as CopilotIntent)
        : "METRICS_OVERVIEW",
      answer: typeof t.answer === "string" ? t.answer.slice(0, 2000) : "",
      citations: Array.isArray(t.citations) ? (t.citations as CopilotCitation[]).slice(0, 6) : [],
      recommendedActions: Array.isArray(t.recommendedActions)
        ? (t.recommendedActions as CopilotRecommendedAction[]).slice(0, 3)
        : [],
      followUps: Array.isArray(t.followUps) ? (t.followUps as string[]).slice(0, 4) : [],
      createdAt: typeof t.createdAt === "string" ? t.createdAt : new Date().toISOString(),
    }));
}

function csvSafeCell(value: unknown): string {
  const s = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function formatCopilotTranscriptCsv(turns: CopilotTurn[]): string {
  const header = ["Turn ID", "Timestamp", "Language", "Intent", "Question", "Answer", "Recommended Actions"].join(",");
  const rows = turns.map((t) =>
    [
      t.id,
      t.createdAt,
      t.language,
      t.intent,
      t.question,
      t.answer,
      t.recommendedActions.map((a) => `${a.toolKey}: ${a.title}`).join(" | "),
    ]
      .map(csvSafeCell)
      .join(","),
  );
  return [header, ...rows].join("\n");
}
