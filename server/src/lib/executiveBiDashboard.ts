/**
 * Phase 127 — Executive Business Intelligence Dashboard
 *
 * Zero-dependency BI synthesis engine uniting 6 live workspace domains:
 * 1. Revenue & Cashflow (Paid Invoices, Store Orders, AOV, Khata Receivables)
 * 2. CRM Pipeline & Conversion (Open/Hot Leads, Weighted Forecast, Win Rate)
 * 3. Reputation & Trust (Avg Rating, Reply Rate, New Reviews)
 * 4. Local SEO & Visibility (Top-3 Keywords, Geo-Grid SoLV, GBP Activity)
 * 5. Marketing & Automation (Active Workflows, Delivery Rate, Messages)
 * 6. AI Agents & Autonomy (Orchestrator Approvals, AI Credit Runway)
 *
 * Outputs a weighted 0–100 Executive Business Health Score, period-over-period
 * deltas, daily IST trend buckets, highlights, priority risks, and OWASP
 * formula-safe CSV export.
 */

export const BI_WINDOWS = [7, 30, 90] as const;
export type BiWindowDays = (typeof BI_WINDOWS)[number];

export type BiPillarStatus = "EXCELLENT" | "HEALTHY" | "WATCH" | "AT_RISK";

export interface BiPillarScore {
  key: "REVENUE" | "CRM" | "REPUTATION" | "SEO" | "AUTOMATION" | "AI_AGENTS";
  label: string;
  score: number;
  status: BiPillarStatus;
  headlineMetric: string;
  detail: string;
}

export interface BiDailyPoint {
  date: string; // YYYY-MM-DD (IST)
  revenuePaise: number;
  ordersCount: number;
  leadsCount: number;
}

export interface BiPriorityAlert {
  severity: "CRITICAL" | "HIGH" | "MEDIUM";
  pillar: BiPillarScore["key"];
  title: string;
  detail: string;
  actionRoute: string;
}

export interface ExecutiveBiInput {
  businessName: string;
  city: string;
  windowDays: BiWindowDays;
  now?: Date;
  // Revenue & Cashflow
  revenueCurrentPaise: number;
  revenuePreviousPaise: number;
  paidInvoicesCount: number;
  ordersCurrentCount: number;
  ordersPreviousCount: number;
  khataDuePaise: number;
  customersTotal: number;
  customersWithDueCount: number;
  // CRM
  openLeadsCount: number;
  hotLeadsCount: number;
  weightedPipelinePaise: number;
  wonLeadsCurrent: number;
  wonLeadsPrevious: number;
  lostLeadsCurrent: number;
  // Reputation
  totalReviews: number;
  newReviewsCurrent: number;
  avgRating: number;
  repliedReviewsCount: number;
  // Local SEO
  trackedKeywords: number;
  top3Keywords: number;
  latestGeoGridSolv: number | null;
  gbpPostsCurrent: number;
  // Marketing & Automation
  activeWorkflowsCount: number;
  workflowRunsCurrent: number;
  workflowRunsCompleted: number;
  messagesSentCurrent: number;
  messagesFailedCurrent: number;
  // AI Agents & Credits
  aiCreditsBalance: number;
  aiCreditsBurnedCurrent: number;
  pendingAgentApprovals: number;
  executedAgentActions: number;
  // Daily IST series
  dailySeries: BiDailyPoint[];
}

export interface ExecutiveBiReport {
  businessName: string;
  city: string;
  windowDays: BiWindowDays;
  generatedAt: string;
  overallScore: number;
  grade: string;
  kpis: {
    revenuePaise: number;
    revenueDeltaPct: number | null;
    avgOrderValuePaise: number;
    ordersCount: number;
    ordersDeltaPct: number | null;
    khataDuePaise: number;
    customersTotal: number;
    weightedPipelinePaise: number;
    crmWinRatePct: number;
    avgRating: number;
    replyRatePct: number;
    top3KeywordsPct: number;
    automationSuccessPct: number;
    aiCreditsBalance: number;
    aiCreditsBurned: number;
  };
  pillars: BiPillarScore[];
  dailySeries: BiDailyPoint[];
  highlights: string[];
  alerts: BiPriorityAlert[];
}

export function normalizeBiWindow(raw: unknown): BiWindowDays {
  const n = Number(raw);
  if (n === 7 || n === 30 || n === 90) return n;
  return 30;
}

function pctDelta(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? 100 : null;
  return Math.round(((current - previous) / previous) * 100);
}

function pillarStatus(score: number): BiPillarStatus {
  if (score >= 85) return "EXCELLENT";
  if (score >= 70) return "HEALTHY";
  if (score >= 50) return "WATCH";
  return "AT_RISK";
}

function gradeFromScore(score: number): string {
  if (score >= 90) return "A+";
  if (score >= 80) return "A";
  if (score >= 70) return "B";
  if (score >= 55) return "C";
  return "D";
}

function formatInr(paise: number): string {
  return `₹${Math.round((paise || 0) / 100).toLocaleString("en-IN")}`;
}

export function toIstDateKey(date: Date): string {
  const istMs = date.getTime() + 5.5 * 3_600_000;
  return new Date(istMs).toISOString().slice(0, 10);
}

export function buildExecutiveBiDashboard(input: ExecutiveBiInput): ExecutiveBiReport {
  const now = input.now ?? new Date();
  const revenueDeltaPct = pctDelta(input.revenueCurrentPaise, input.revenuePreviousPaise);
  const ordersDeltaPct = pctDelta(input.ordersCurrentCount, input.ordersPreviousCount);
  const totalTx = input.paidInvoicesCount + input.ordersCurrentCount;
  const avgOrderValuePaise = totalTx > 0 ? Math.round(input.revenueCurrentPaise / totalTx) : 0;

  const closedLeads = input.wonLeadsCurrent + input.lostLeadsCurrent;
  const crmWinRatePct = closedLeads > 0 ? Math.round((input.wonLeadsCurrent / closedLeads) * 100) : 0;
  const replyRatePct =
    input.totalReviews > 0 ? Math.round((input.repliedReviewsCount / input.totalReviews) * 100) : 100;
  const top3KeywordsPct =
    input.trackedKeywords > 0 ? Math.round((input.top3Keywords / input.trackedKeywords) * 100) : 0;
  const automationSuccessPct =
    input.workflowRunsCurrent > 0
      ? Math.round((input.workflowRunsCompleted / input.workflowRunsCurrent) * 100)
      : 100;

  // 1. Revenue & Cashflow Score (weight 25%)
  let revScore = 65;
  if (input.revenueCurrentPaise > 0) revScore += 15;
  if (revenueDeltaPct !== null && revenueDeltaPct >= 10) revScore += 15;
  else if (revenueDeltaPct !== null && revenueDeltaPct < -15) revScore -= 20;
  if (input.khataDuePaise > input.revenueCurrentPaise && input.khataDuePaise > 0) revScore -= 15;
  revScore = Math.max(0, Math.min(100, revScore));

  // 2. CRM Pipeline Score (weight 20%)
  let crmScore = 60;
  if (input.openLeadsCount > 0) crmScore += 15;
  if (crmWinRatePct >= 30) crmScore += 15;
  if (input.wonLeadsCurrent > input.wonLeadsPrevious) crmScore += 10;
  if (input.openLeadsCount === 0 && input.wonLeadsCurrent === 0) crmScore = 50;
  crmScore = Math.max(0, Math.min(100, crmScore));

  // 3. Reputation Score (weight 20%)
  let repScore = 55;
  if (input.avgRating >= 4.5) repScore += 25;
  else if (input.avgRating >= 4.0) repScore += 15;
  else if (input.totalReviews > 0 && input.avgRating < 3.8) repScore -= 20;
  if (replyRatePct >= 85) repScore += 20;
  else if (replyRatePct < 50 && input.totalReviews > 0) repScore -= 15;
  repScore = Math.max(0, Math.min(100, repScore));

  // 4. Local SEO Score (weight 15%)
  let seoScore = 50;
  if (top3KeywordsPct >= 50) seoScore += 25;
  else if (top3KeywordsPct >= 25) seoScore += 15;
  if (input.latestGeoGridSolv !== null && input.latestGeoGridSolv >= 60) seoScore += 15;
  if (input.gbpPostsCurrent >= 2) seoScore += 10;
  seoScore = Math.max(0, Math.min(100, seoScore));

  // 5. Marketing & Automation Score (weight 10%)
  let autoScore = 55;
  if (input.activeWorkflowsCount >= 2) autoScore += 20;
  else if (input.activeWorkflowsCount >= 1) autoScore += 10;
  if (automationSuccessPct >= 90 && input.workflowRunsCurrent > 0) autoScore += 15;
  const totalMsgs = input.messagesSentCurrent + input.messagesFailedCurrent;
  if (totalMsgs > 0 && input.messagesFailedCurrent / totalMsgs <= 0.1) autoScore += 10;
  else if (totalMsgs > 0 && input.messagesFailedCurrent / totalMsgs > 0.25) autoScore -= 15;
  autoScore = Math.max(0, Math.min(100, autoScore));

  // 6. AI Agents & Runway Score (weight 10%)
  let aiScore = 65;
  if (input.executedAgentActions > 0) aiScore += 20;
  if (input.aiCreditsBalance >= 20) aiScore += 15;
  else if (input.aiCreditsBalance < 5) aiScore -= 25;
  if (input.pendingAgentApprovals >= 5) aiScore -= 10;
  aiScore = Math.max(0, Math.min(100, aiScore));

  const overallScore = Math.round(
    revScore * 0.25 +
      crmScore * 0.2 +
      repScore * 0.2 +
      seoScore * 0.15 +
      autoScore * 0.1 +
      aiScore * 0.1,
  );

  const pillars: BiPillarScore[] = [
    {
      key: "REVENUE",
      label: "Revenue & Cashflow",
      score: revScore,
      status: pillarStatus(revScore),
      headlineMetric: formatInr(input.revenueCurrentPaise),
      detail: `${totalTx} paid orders/invoices · Khata dues ${formatInr(input.khataDuePaise)}`,
    },
    {
      key: "CRM",
      label: "CRM Pipeline & Sales",
      score: crmScore,
      status: pillarStatus(crmScore),
      headlineMetric: formatInr(input.weightedPipelinePaise),
      detail: `${input.openLeadsCount} open (${input.hotLeadsCount} hot) · ${crmWinRatePct}% win rate`,
    },
    {
      key: "REPUTATION",
      label: "Reputation & Trust",
      score: repScore,
      status: pillarStatus(repScore),
      headlineMetric: input.totalReviews > 0 ? `${input.avgRating.toFixed(1)}★` : "No reviews",
      detail: `${input.totalReviews} reviews · ${replyRatePct}% reply rate`,
    },
    {
      key: "SEO",
      label: "Local SEO & Maps",
      score: seoScore,
      status: pillarStatus(seoScore),
      headlineMetric: `${input.top3Keywords}/${input.trackedKeywords} Top-3`,
      detail:
        input.latestGeoGridSolv !== null
          ? `${Math.round(input.latestGeoGridSolv)}% Geo-Grid SoLV · ${input.gbpPostsCurrent} GBP post(s)`
          : `${input.gbpPostsCurrent} GBP post(s) in last ${input.windowDays}d`,
    },
    {
      key: "AUTOMATION",
      label: "Marketing Automation",
      score: autoScore,
      status: pillarStatus(autoScore),
      headlineMetric: `${input.activeWorkflowsCount} active`,
      detail: `${input.workflowRunsCurrent} runs (${automationSuccessPct}% ok) · ${input.messagesSentCurrent} msgs sent`,
    },
    {
      key: "AI_AGENTS",
      label: "AI Agents & Credits",
      score: aiScore,
      status: pillarStatus(aiScore),
      headlineMetric: `${input.aiCreditsBalance} credits`,
      detail: `${input.executedAgentActions} actions executed · ${input.pendingAgentApprovals} awaiting approval`,
    },
  ];

  const highlights: string[] = [];
  if (revenueDeltaPct !== null && revenueDeltaPct > 0) {
    highlights.push(
      `Revenue grew +${revenueDeltaPct}% over the prior ${input.windowDays}-day period to ${formatInr(input.revenueCurrentPaise)}.`,
    );
  }
  if (input.avgRating >= 4.5 && input.totalReviews > 0) {
    highlights.push(
      `Strong local trust: ${input.avgRating.toFixed(1)}★ average across ${input.totalReviews} Google reviews (${replyRatePct}% replied).`,
    );
  }
  if (input.weightedPipelinePaise > 0) {
    highlights.push(
      `Active CRM pipeline holds ${formatInr(input.weightedPipelinePaise)} weighted forecast across ${input.openLeadsCount} open leads.`,
    );
  }
  if (highlights.length === 0) {
    highlights.push(
      `Unified BI telemetry active across all 6 workspace pillars for ${input.businessName}.`,
    );
  }

  const alerts: BiPriorityAlert[] = [];
  if (input.khataDuePaise > 0 && input.customersWithDueCount > 0) {
    alerts.push({
      severity: input.khataDuePaise > input.revenueCurrentPaise ? "CRITICAL" : "HIGH",
      pillar: "REVENUE",
      title: `${formatInr(input.khataDuePaise)} pending across ${input.customersWithDueCount} Khata accounts`,
      detail: "Trigger polite WhatsApp UPI payment reminders via Campaign Agent or Auto-Alerts.",
      actionRoute: "/khata",
    });
  }
  if (input.totalReviews > 0 && replyRatePct < 75) {
    alerts.push({
      severity: "HIGH",
      pillar: "REPUTATION",
      title: `Review reply rate is ${replyRatePct}%`,
      detail: "Run Autonomous Reputation Agent to draft multilingual replies and clear unreplied reviews.",
      actionRoute: "/ai?tab=reviews",
    });
  }
  if (input.pendingAgentApprovals > 0) {
    alerts.push({
      severity: "MEDIUM",
      pillar: "AI_AGENTS",
      title: `${input.pendingAgentApprovals} AI agent proposal(s) awaiting approval`,
      detail: "Review gated high/medium-risk actions in Agent Orchestrator.",
      actionRoute: "/ai?tab=assistant",
    });
  }
  if (input.aiCreditsBalance < 10) {
    alerts.push({
      severity: "CRITICAL",
      pillar: "AI_AGENTS",
      title: `Low AI credit balance (${input.aiCreditsBalance} remaining)`,
      detail: "Top up or upgrade your plan to avoid interruptions to AI agents and content generation.",
      actionRoute: "/billing",
    });
  }

  return {
    businessName: input.businessName,
    city: input.city,
    windowDays: input.windowDays,
    generatedAt: now.toISOString(),
    overallScore,
    grade: gradeFromScore(overallScore),
    kpis: {
      revenuePaise: input.revenueCurrentPaise,
      revenueDeltaPct,
      avgOrderValuePaise,
      ordersCount: input.ordersCurrentCount,
      ordersDeltaPct,
      khataDuePaise: input.khataDuePaise,
      customersTotal: input.customersTotal,
      weightedPipelinePaise: input.weightedPipelinePaise,
      crmWinRatePct,
      avgRating: input.avgRating,
      replyRatePct,
      top3KeywordsPct,
      automationSuccessPct,
      aiCreditsBalance: input.aiCreditsBalance,
      aiCreditsBurned: input.aiCreditsBurnedCurrent,
    },
    pillars,
    dailySeries: input.dailySeries,
    highlights,
    alerts,
  };
}

function csvSafeCell(value: unknown): string {
  const s = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function formatExecutiveBiCsv(report: ExecutiveBiReport): string {
  const lines: string[] = [];
  lines.push(["Section", "Metric / Pillar", "Value / Score", "Status / Detail"].map(csvSafeCell).join(","));
  lines.push(
    [
      "SUMMARY",
      `${report.businessName} (${report.windowDays}d Executive Health)`,
      `${report.overallScore}/100 (${report.grade})`,
      report.generatedAt,
    ]
      .map(csvSafeCell)
      .join(","),
  );
  for (const p of report.pillars) {
    lines.push(
      ["PILLAR", p.label, `${p.score}/100 (${p.headlineMetric})`, `${p.status} - ${p.detail}`]
        .map(csvSafeCell)
        .join(","),
    );
  }
  for (const d of report.dailySeries) {
    lines.push(
      [
        "DAILY_TREND",
        d.date,
        `INR ${(d.revenuePaise / 100).toFixed(2)}`,
        `Orders: ${d.ordersCount}, Leads: ${d.leadsCount}`,
      ]
        .map(csvSafeCell)
        .join(","),
    );
  }
  return lines.join("\n");
}
