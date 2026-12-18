/**
 * Phase 142 — Agency Master Command Dashboard (Cross-Workspace Health, Revenue & Attention Queue)
 */

import type { AgencyMode, ClientAccountStatus, ClientAccountTier } from "./agencyArchitecture.js";

export const AGENCY_DASHBOARD_WINDOWS = [7, 30, 90] as const;
export type AgencyDashboardWindow = (typeof AGENCY_DASHBOARD_WINDOWS)[number];

export type ClientRiskLevel = "HEALTHY" | "WATCH" | "CRITICAL";

export interface AgencyWorkspaceMetricInput {
  businessId: string;
  name: string;
  city: string | null;
  clientCode: string;
  groupName: string;
  tier: ClientAccountTier;
  status: ClientAccountStatus;
  planCode: string;
  aiCredits: number;
  gbpConnected: boolean;
  monthlyRetainerPaise: number;
  accountManagerName: string;
  isActiveWorkspace: boolean;
  revenuePaise: number;
  ordersCount: number;
  openLeadsCount: number;
  wonLeadsCount: number;
  unrepliedReviewsCount: number;
  avgRating: number | null;
  reviewsCount: number;
  activeWorkflowsCount: number;
  messagesSentCount: number;
}

export interface AgencyClientCommandRow extends AgencyWorkspaceMetricInput {
  healthScore: number;
  grade: "A+" | "A" | "B" | "C" | "D";
  riskLevel: ClientRiskLevel;
  alerts: string[];
}

export interface AgencyCommandDashboardReport {
  agencyName: string;
  mode: AgencyMode;
  windowDays: AgencyDashboardWindow;
  generatedAt: string;
  kpis: {
    totalClients: number;
    healthyCount: number;
    watchCount: number;
    criticalCount: number;
    avgHealthScore: number;
    totalRevenuePaise: number;
    totalRetainerPaise: number;
    totalOrders: number;
    totalOpenLeads: number;
    totalWonLeads: number;
    totalUnrepliedReviews: number;
    portfolioAvgRating: number | null;
    totalAiCredits: number;
    totalMessagesSent: number;
  };
  groupScorecards: Array<{
    groupName: string;
    clientsCount: number;
    avgHealthScore: number;
    revenuePaise: number;
    retainerPaise: number;
    openLeads: number;
    unrepliedReviews: number;
  }>;
  attentionQueue: AgencyClientCommandRow[];
  topPerformers: AgencyClientCommandRow[];
  clients: AgencyClientCommandRow[];
}

export function normalizeAgencyDashboardWindow(raw: unknown): AgencyDashboardWindow {
  const n = Number(raw);
  if (n === 7) return 7;
  if (n === 90) return 90;
  return 30;
}

function scoreToGrade(score: number): "A+" | "A" | "B" | "C" | "D" {
  if (score >= 90) return "A+";
  if (score >= 80) return "A";
  if (score >= 65) return "B";
  if (score >= 50) return "C";
  return "D";
}

export function evaluateClientCommandRow(w: AgencyWorkspaceMetricInput): AgencyClientCommandRow {
  const alerts: string[] = [];
  let score = 45; // baseline active workspace

  // 1. GBP & Presence (20 pts)
  if (w.gbpConnected) {
    score += 20;
  } else {
    alerts.push("GBP disconnected");
  }

  // 2. AI Credits & Automation Readiness (15 pts)
  if (w.aiCredits >= 50) {
    score += 10;
  } else if (w.aiCredits >= 25) {
    score += 5;
  } else {
    alerts.push(`Low AI credits (${w.aiCredits})`);
  }
  if (w.activeWorkflowsCount > 0 || w.messagesSentCount > 0) {
    score += 5;
  }

  // 3. Reputation & Reviews (15 pts)
  if (w.unrepliedReviewsCount === 0) {
    score += 10;
  } else if (w.unrepliedReviewsCount <= 2) {
    score += 4;
    alerts.push(`${w.unrepliedReviewsCount} unreplied review(s)`);
  } else {
    score -= 10;
    alerts.push(`${w.unrepliedReviewsCount} unreplied reviews`);
  }

  if (w.avgRating !== null) {
    if (w.avgRating >= 4.3) {
      score += 5;
    } else if (w.avgRating < 3.8) {
      score -= 10;
      alerts.push(`Low rating (${w.avgRating.toFixed(1)}★)`);
    }
  }

  // 4. Commercial Momentum (5 pts)
  if (w.revenuePaise > 0 || w.wonLeadsCount > 0 || w.ordersCount > 0) {
    score += 5;
  }

  // Status override penalty
  if (w.status === "AT_RISK") {
    score -= 15;
    alerts.push("Marked AT_RISK");
  } else if (w.status === "PAUSED") {
    alerts.push("Account paused");
  }

  const healthScore = Math.max(0, Math.min(100, Math.round(score)));
  const riskLevel: ClientRiskLevel =
    w.status === "AT_RISK" || healthScore < 55 || w.unrepliedReviewsCount >= 5
      ? "CRITICAL"
      : healthScore < 75 || alerts.length >= 2
        ? "WATCH"
        : "HEALTHY";

  return {
    ...w,
    healthScore,
    grade: scoreToGrade(healthScore),
    riskLevel,
    alerts,
  };
}

export function buildAgencyCommandDashboard(input: {
  agencyName: string;
  mode: AgencyMode;
  windowDays: AgencyDashboardWindow;
  workspaces: AgencyWorkspaceMetricInput[];
  now?: Date;
}): AgencyCommandDashboardReport {
  const clients = input.workspaces.map(evaluateClientCommandRow);
  const totalClients = clients.length;
  const healthyCount = clients.filter((c) => c.riskLevel === "HEALTHY").length;
  const watchCount = clients.filter((c) => c.riskLevel === "WATCH").length;
  const criticalCount = clients.filter((c) => c.riskLevel === "CRITICAL").length;

  const avgHealthScore =
    totalClients > 0 ? Math.round(clients.reduce((acc, c) => acc + c.healthScore, 0) / totalClients) : 0;

  let weightedRatingSum = 0;
  let totalReviewsWithRating = 0;
  for (const c of clients) {
    if (c.avgRating !== null && c.reviewsCount > 0) {
      weightedRatingSum += c.avgRating * c.reviewsCount;
      totalReviewsWithRating += c.reviewsCount;
    }
  }
  const portfolioAvgRating =
    totalReviewsWithRating > 0 ? Math.round((weightedRatingSum / totalReviewsWithRating) * 100) / 100 : null;

  // Group scorecards
  const groupMap = new Map<
    string,
    {
      groupName: string;
      clientsCount: number;
      healthSum: number;
      revenuePaise: number;
      retainerPaise: number;
      openLeads: number;
      unrepliedReviews: number;
    }
  >();
  for (const c of clients) {
    const cur = groupMap.get(c.groupName) ?? {
      groupName: c.groupName,
      clientsCount: 0,
      healthSum: 0,
      revenuePaise: 0,
      retainerPaise: 0,
      openLeads: 0,
      unrepliedReviews: 0,
    };
    cur.clientsCount += 1;
    cur.healthSum += c.healthScore;
    cur.revenuePaise += c.revenuePaise;
    cur.retainerPaise += c.monthlyRetainerPaise;
    cur.openLeads += c.openLeadsCount;
    cur.unrepliedReviews += c.unrepliedReviewsCount;
    groupMap.set(c.groupName, cur);
  }

  const groupScorecards = Array.from(groupMap.values())
    .map((g) => ({
      groupName: g.groupName,
      clientsCount: g.clientsCount,
      avgHealthScore: g.clientsCount > 0 ? Math.round(g.healthSum / g.clientsCount) : 0,
      revenuePaise: g.revenuePaise,
      retainerPaise: g.retainerPaise,
      openLeads: g.openLeads,
      unrepliedReviews: g.unrepliedReviews,
    }))
    .sort((a, b) => b.revenuePaise - a.revenuePaise || b.clientsCount - a.clientsCount);

  const riskRank: Record<ClientRiskLevel, number> = { CRITICAL: 0, WATCH: 1, HEALTHY: 2 };
  const attentionQueue = clients
    .filter((c) => c.riskLevel !== "HEALTHY")
    .sort((a, b) => riskRank[a.riskLevel] - riskRank[b.riskLevel] || a.healthScore - b.healthScore)
    .slice(0, 10);

  const topPerformers = [...clients]
    .sort((a, b) => b.revenuePaise - a.revenuePaise || b.healthScore - a.healthScore)
    .slice(0, 5);

  return {
    agencyName: input.agencyName,
    mode: input.mode,
    windowDays: input.windowDays,
    generatedAt: (input.now ?? new Date()).toISOString(),
    kpis: {
      totalClients,
      healthyCount,
      watchCount,
      criticalCount,
      avgHealthScore,
      totalRevenuePaise: clients.reduce((acc, c) => acc + c.revenuePaise, 0),
      totalRetainerPaise: clients.reduce((acc, c) => acc + c.monthlyRetainerPaise, 0),
      totalOrders: clients.reduce((acc, c) => acc + c.ordersCount, 0),
      totalOpenLeads: clients.reduce((acc, c) => acc + c.openLeadsCount, 0),
      totalWonLeads: clients.reduce((acc, c) => acc + c.wonLeadsCount, 0),
      totalUnrepliedReviews: clients.reduce((acc, c) => acc + c.unrepliedReviewsCount, 0),
      portfolioAvgRating,
      totalAiCredits: clients.reduce((acc, c) => acc + c.aiCredits, 0),
      totalMessagesSent: clients.reduce((acc, c) => acc + c.messagesSentCount, 0),
    },
    groupScorecards,
    attentionQueue,
    topPerformers,
    clients: [...clients].sort((a, b) => riskRank[a.riskLevel] - riskRank[b.riskLevel] || b.revenuePaise - a.revenuePaise),
  };
}

function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatAgencyCommandCsv(rows: AgencyClientCommandRow[]): string {
  const header = [
    "client_code",
    "workspace_name",
    "group",
    "risk_level",
    "health_score",
    "grade",
    "revenue_inr",
    "retainer_inr",
    "open_leads",
    "won_leads",
    "unreplied_reviews",
    "avg_rating",
    "ai_credits",
    "alerts",
  ];
  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.clientCode,
        r.name,
        r.groupName,
        r.riskLevel,
        r.healthScore,
        r.grade,
        (r.revenuePaise / 100).toFixed(2),
        (r.monthlyRetainerPaise / 100).toFixed(2),
        r.openLeadsCount,
        r.wonLeadsCount,
        r.unrepliedReviewsCount,
        r.avgRating !== null ? r.avgRating.toFixed(2) : "",
        r.aiCredits,
        r.alerts.join("; "),
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  return lines.join("\n");
}
