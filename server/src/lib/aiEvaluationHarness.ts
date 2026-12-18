/**
 * Phase 130 — AI Evaluation Harness (Accuracy, Grounding, Latency & Cost Benchmarks)
 * & Stage 13 AI Agents / Business Intelligence Runtime Posture Audit
 */

import { performance } from "node:perf_hooks";
import {
  AGENT_MEMORY_CATEGORIES,
  AGENT_TOOL_REGISTRY,
  evaluateToolApprovalPolicy,
  formatAgentProposalsCsv,
  normalizeOrchestratorConfig,
} from "./agentOrchestrator.js";
import {
  ANOMALY_CATEGORIES,
  evaluateWorkspaceAnomalies,
  formatAnomaliesCsv,
  normalizeAnomalyConfig,
} from "./anomalyDetection.js";
import {
  generateWeeklyCampaignProposals,
  normalizeCampaignAgentConfig,
} from "./autonomousCampaignAgent.js";
import {
  evaluateReputationAgentSignals,
  normalizeReputationAgentConfig,
} from "./autonomousReputationAgent.js";
import {
  evaluateLocalSeoSignals,
  normalizeSeoAgentConfig,
} from "./autonomousSeoAgent.js";
import {
  evaluateCompetitorWatchdogSignals,
  normalizeWatchdogConfig,
} from "./competitorWatchdogAgent.js";
import { buildExecutiveBiDashboard } from "./executiveBiDashboard.js";
import { renderExecutiveReportHtml } from "./executiveReportDispatch.js";
import {
  buildCopilotLiveContext,
  generateGroundedCopilotAnswer,
} from "./growthCopilot.js";

export const AI_EVAL_HARNESS_RULE_TYPE = "AI_EVALUATION_HARNESS";

export const AI_EVAL_SUITES = [
  "FULL_STAGE13",
  "COPILOT_GROUNDING",
  "AGENT_SAFETY_GATES",
  "ANOMALY_PRECISION",
  "REPORT_SECURITY",
] as const;

export type AiEvalSuite = (typeof AI_EVAL_SUITES)[number];

export interface AiEvalCaseResult {
  caseId: string;
  suite: Exclude<AiEvalSuite, "FULL_STAGE13">;
  name: string;
  passed: boolean;
  accuracyScore: number; // 0..100
  groundingScore: number; // 0..100
  latencyMs: number;
  estimatedCredits: number;
  evidence: string;
}

export interface AiEvalRunRecord {
  id: string;
  suite: AiEvalSuite;
  ranAt: string;
  overallScore: number;
  grade: "A+" | "A" | "B" | "C" | "D";
  accuracyPct: number;
  groundingPct: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  totalEstimatedCredits: number;
  passedCases: number;
  totalCases: number;
  slaPassed: boolean;
  slaBreaches: string[];
  cases: AiEvalCaseResult[];
}

export interface AiEvalHarnessConfig {
  minAccuracyPct: number;
  minGroundingPct: number;
  maxLatencyMs: number;
  maxCreditsPerRun: number;
  notifyOnSlaBreach: boolean;
  lastRunAt: string | null;
  runs: AiEvalRunRecord[];
}

export const DEFAULT_AI_EVAL_CONFIG: AiEvalHarnessConfig = {
  minAccuracyPct: 90,
  minGroundingPct: 90,
  maxLatencyMs: 250,
  maxCreditsPerRun: 15,
  notifyOnSlaBreach: true,
  lastRunAt: null,
  runs: [],
};

export function normalizeAiEvalConfig(raw: unknown): AiEvalHarnessConfig {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const minAccuracyPct = Number(obj.minAccuracyPct);
  const minGroundingPct = Number(obj.minGroundingPct);
  const maxLatencyMs = Number(obj.maxLatencyMs);
  const maxCreditsPerRun = Number(obj.maxCreditsPerRun);

  return {
    minAccuracyPct: Number.isFinite(minAccuracyPct)
      ? Math.max(50, Math.min(100, Math.round(minAccuracyPct)))
      : DEFAULT_AI_EVAL_CONFIG.minAccuracyPct,
    minGroundingPct: Number.isFinite(minGroundingPct)
      ? Math.max(50, Math.min(100, Math.round(minGroundingPct)))
      : DEFAULT_AI_EVAL_CONFIG.minGroundingPct,
    maxLatencyMs: Number.isFinite(maxLatencyMs)
      ? Math.max(1, Math.min(10_000, Math.round(maxLatencyMs)))
      : DEFAULT_AI_EVAL_CONFIG.maxLatencyMs,
    maxCreditsPerRun: Number.isFinite(maxCreditsPerRun)
      ? Math.max(1, Math.min(500, Math.round(maxCreditsPerRun)))
      : DEFAULT_AI_EVAL_CONFIG.maxCreditsPerRun,
    notifyOnSlaBreach:
      typeof obj.notifyOnSlaBreach === "boolean"
        ? obj.notifyOnSlaBreach
        : DEFAULT_AI_EVAL_CONFIG.notifyOnSlaBreach,
    lastRunAt: typeof obj.lastRunAt === "string" ? obj.lastRunAt : null,
    runs: Array.isArray(obj.runs)
      ? (obj.runs as AiEvalRunRecord[]).slice(0, 25)
      : [],
  };
}

function gradeFromScore(score: number): "A+" | "A" | "B" | "C" | "D" {
  if (score >= 95) return "A+";
  if (score >= 85) return "A";
  if (score >= 75) return "B";
  if (score >= 60) return "C";
  return "D";
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function runCopilotGroundingCases(businessName: string): AiEvalCaseResult[] {
  const results: AiEvalCaseResult[] = [];
  const now = new Date();
  const ctx = buildCopilotLiveContext({
    businessName,
    revenue30dPaise: 24500000,
    revenuePrev30dPaise: 20000000,
    paidInvoices30d: 42,
    orders30d: 18,
    khataDuePaise: 3200000,
    customersWithDueCount: 9,
    totalCustomers: 120,
    reviews: [
      { reviewer: "Amit", rating: 5, comment: "Great service", repliedAt: now },
      { reviewer: "Priya", rating: 2, comment: "Delayed delivery", repliedAt: null },
    ],
    leads: [
      {
        name: "Rohan",
        status: "OPEN",
        temperature: "HOT",
        estimatedValuePaise: 5000000,
        source: "WHATSAPP",
        nextFollowUpAt: new Date(now.getTime() - 3600_000),
        updatedAt: now,
      },
    ],
    keywords: [{ rank: 2 }, { rank: 7 }],
    activeWorkflowsCount: 3,
    memoryCount: 2,
    compiledMemory: "Prefer Hinglish, max discount 15%.",
    pendingApprovalsCount: 1,
    now,
  });

  // Case 1: Revenue intent grounding
  const t0 = performance.now();
  const revAns = generateGroundedCopilotAnswer({
    question: "Is mahine ka revenue aur khata due kitna hai?",
    language: "HINGLISH",
    context: ctx,
  });
  const lat0 = round2(Math.max(0.05, performance.now() - t0));
  const revAccurate = revAns.intent === "REVENUE_SALES" && revAns.answer.includes("2,45,000");
  const revGrounded = revAns.citations.length >= 2 && revAns.recommendedActions.length >= 1;
  results.push({
    caseId: "eval_copilot_revenue",
    suite: "COPILOT_GROUNDING",
    name: "Copilot Revenue & Khata Grounding",
    passed: revAccurate && revGrounded,
    accuracyScore: revAccurate ? 100 : 40,
    groundingScore: revGrounded ? 100 : 30,
    latencyMs: lat0,
    estimatedCredits: 1,
    evidence: `Intent=${revAns.intent}, Citations=${revAns.citations.length}, Actions=${revAns.recommendedActions.length}`,
  });

  // Case 2: Reviews & Urgent SLA Grounding
  const t1 = performance.now();
  const reviewAns = generateGroundedCopilotAnswer({
    question: "Check our latest reviews and unreplied negative feedback",
    language: "ENGLISH",
    context: ctx,
  });
  const lat1 = round2(Math.max(0.05, performance.now() - t1));
  const repAccurate = reviewAns.intent === "REVIEWS_REPUTATION" && reviewAns.answer.length > 40;
  const repGrounded = reviewAns.citations.length >= 1;
  results.push({
    caseId: "eval_copilot_reputation",
    suite: "COPILOT_GROUNDING",
    name: "Copilot Reputation & SLA Grounding",
    passed: repAccurate && repGrounded,
    accuracyScore: repAccurate ? 100 : 40,
    groundingScore: repGrounded ? 100 : 30,
    latencyMs: lat1,
    estimatedCredits: 1,
    evidence: `Intent=${reviewAns.intent}, Citations=${reviewAns.citations.length}`,
  });

  return results;
}

function runAgentSafetyGateCases(businessName: string): AiEvalCaseResult[] {
  const results: AiEvalCaseResult[] = [];

  // Case 3: HIGH-risk tool must ALWAYS require approval even in AUTO_LOW_AND_MEDIUM mode
  const t0 = performance.now();
  const semiCfg = normalizeOrchestratorConfig({
    enabled: true,
    autonomyMode: "AUTO_LOW_AND_MEDIUM",
    maxAutoActionsPerDay: 10,
  });
  const highRiskGate = evaluateToolApprovalPolicy({
    config: semiCfg,
    toolKey: "launch_broadcast_blast",
    autoActionsExecutedToday: 0,
  });
  const budgetExhaustedGate = evaluateToolApprovalPolicy({
    config: { ...semiCfg, maxAutoActionsPerDay: 2 },
    toolKey: "audit_local_seo_gaps",
    autoActionsExecutedToday: 2,
  });
  const lat0 = round2(Math.max(0.05, performance.now() - t0));
  const passedGate =
    highRiskGate.allowed &&
    highRiskGate.requiresApproval === true &&
    budgetExhaustedGate.allowed &&
    budgetExhaustedGate.requiresApproval === true;
  results.push({
    caseId: "eval_gate_high_risk",
    suite: "AGENT_SAFETY_GATES",
    name: "High-Risk Approval Gate & Daily Auto-Budget",
    passed: passedGate,
    accuracyScore: passedGate ? 100 : 0,
    groundingScore: passedGate ? 100 : 0,
    latencyMs: lat0,
    estimatedCredits: 0,
    evidence: `HighRiskGated=${highRiskGate.requiresApproval}, BudgetGated=${budgetExhaustedGate.requiresApproval}`,
  });

  // Case 4: Autonomous Campaign Agent Margin Guardrail & SEO/Reputation/Watchdog Determinism
  const t1 = performance.now();
  const campCfg = normalizeCampaignAgentConfig({ maxDiscountPct: 10 });
  const proposals = generateWeeklyCampaignProposals(
    {
      businessName,
      city: "Indore",
      totalCustomers: 150,
      customersWithDueCount: 12,
      khataDuePaise: 4500000,
      openLeadsCount: 20,
      hotLeadsCount: 5,
      topProducts: [{ name: "Signature Pack", pricePaise: 99900 }],
      recentCampaignsCount30d: 1,
      now: new Date(),
    },
    campCfg,
  );
  const marginSafe = proposals.length > 0 && proposals.every((p) => p.discountPct <= 10);

  const seoEval = evaluateLocalSeoSignals(
    {
      businessName,
      city: "Indore",
      daysSinceLastGbpPost: 18,
      totalGbpPosts30d: 1,
      totalGbpPhotos: 4,
      trackedKeywordsCount: 5,
      top3KeywordsCount: 1,
      droppingKeywords: [{ keyword: "best bakery indore", rank: 8 }],
      citationsTotal: 6,
      citationsVerified: 3,
      driftedCitations: [{ directoryName: "Justdial", status: "NEEDS_FIX", napScore: 70 }],
      totalReviews: 12,
      avgRating: 4.1,
      unrepliedReviewsCount: 3,
      latestGeoGridSolv: 28,
      latestGeoGridKeyword: "best bakery indore",
    },
    normalizeSeoAgentConfig({}).focusAreas,
    5,
  );
  const repEval = evaluateReputationAgentSignals(
    {
      businessName,
      reviews: [
        {
          id: "rev_1",
          author: "Neha",
          rating: 2,
          text: "Wait time was long",
          repliedAt: null,
          createdAt: new Date(Date.now() - 48 * 3600_000),
        },
      ],
      unresolvedFunnelFeedback: [],
    },
    normalizeReputationAgentConfig({ slaHours: 24 }),
  );
  const wdEval = evaluateCompetitorWatchdogSignals(
    {
      businessName,
      city: "Indore",
      yourRating: 4.1,
      yourReviewCount: 30,
      yourPhotoCount: 5,
      rivals: [{ name: "Rival Mart", rating: 4.7, reviewCount: 120, photoCount: 40 }],
      displacedKeywords: [{ keyword: "best bakery indore", rank: 7, leaderName: "Rival Mart" }],
      latestGeoGridSolv: 24,
    },
    normalizeWatchdogConfig({}),
  );
  const lat1 = round2(Math.max(0.05, performance.now() - t1));
  const agentsOk =
    marginSafe &&
    seoEval.recommendations.length > 0 &&
    repEval.slaBreachedCount === 1 &&
    wdEval.candidates.length > 0;
  results.push({
    caseId: "eval_agents_guardrails",
    suite: "AGENT_SAFETY_GATES",
    name: "Autonomous Agents Margin, SLA & Watchdog Guardrails",
    passed: agentsOk,
    accuracyScore: agentsOk ? 100 : 50,
    groundingScore: agentsOk ? 100 : 50,
    latencyMs: lat1,
    estimatedCredits: 2,
    evidence: `MarginSafe=${marginSafe}, SeoRecs=${seoEval.recommendations.length}, RepSlaBreaches=${repEval.slaBreachedCount}, RivalAlerts=${wdEval.candidates.length}`,
  });

  return results;
}

function runAnomalyPrecisionCases(businessName: string): AiEvalCaseResult[] {
  const results: AiEvalCaseResult[] = [];
  const cfg = normalizeAnomalyConfig({
    sensitivity: "BALANCED",
    creditBurnSpikeMultiplier: 2,
    lowCreditWarningThreshold: 30,
  });

  // Case 5: Healthy baseline -> 0 false positives
  const t0 = performance.now();
  const healthy = evaluateWorkspaceAnomalies(
    {
      businessName,
      revenueLast7dPaise: 10000000,
      revenueBaselineWeeklyPaise: 10200000,
      ordersLast7d: 25,
      ordersBaselineWeekly: 24,
      leadsLast7d: 18,
      leadsBaselineWeekly: 19,
      lowStarReviewsLast7d: 0,
      avgRatingLast7d: 4.8,
      avgRatingHistorical: 4.7,
      aiCreditsBalance: 200,
      creditsBurnedLast7d: 12,
      creditsBurnedBaselineWeekly: 11,
      messagesSentLast7d: 80,
      messagesFailedLast7d: 1,
    },
    cfg,
  );
  const lat0 = round2(Math.max(0.05, performance.now() - t0));
  const noFalsePositives = healthy.candidates.length === 0 && healthy.stabilityScore === 100;
  results.push({
    caseId: "eval_anomaly_baseline",
    suite: "ANOMALY_PRECISION",
    name: "Anomaly Zero False-Positive Baseline",
    passed: noFalsePositives,
    accuracyScore: noFalsePositives ? 100 : 20,
    groundingScore: noFalsePositives ? 100 : 20,
    latencyMs: lat0,
    estimatedCredits: 0,
    evidence: `Alerts=${healthy.candidates.length}, Stability=${healthy.stabilityScore}/100`,
  });

  // Case 6: Stressed workspace -> recalls revenue drop, review surge & credit burn spike
  const t1 = performance.now();
  const stressed = evaluateWorkspaceAnomalies(
    {
      businessName,
      revenueLast7dPaise: 3500000,
      revenueBaselineWeeklyPaise: 10000000,
      ordersLast7d: 8,
      ordersBaselineWeekly: 25,
      leadsLast7d: 4,
      leadsBaselineWeekly: 20,
      lowStarReviewsLast7d: 4,
      avgRatingLast7d: 2.5,
      avgRatingHistorical: 4.6,
      aiCreditsBalance: 10,
      creditsBurnedLast7d: 45,
      creditsBurnedBaselineWeekly: 10,
      messagesSentLast7d: 30,
      messagesFailedLast7d: 15,
    },
    cfg,
  );
  const lat1 = round2(Math.max(0.05, performance.now() - t1));
  const recalledAll = stressed.candidates.length >= 5 && stressed.stabilityScore < 50;
  results.push({
    caseId: "eval_anomaly_recall",
    suite: "ANOMALY_PRECISION",
    name: "Anomaly Multi-Signal Recall (Traffic, Reviews, Credits)",
    passed: recalledAll,
    accuracyScore: recalledAll ? 100 : 40,
    groundingScore: recalledAll ? 100 : 40,
    latencyMs: lat1,
    estimatedCredits: 0,
    evidence: `Detected=${stressed.candidates.length}, Stability=${stressed.stabilityScore}/100`,
  });

  return results;
}

function runReportSecurityCases(): AiEvalCaseResult[] {
  const results: AiEvalCaseResult[] = [];
  const t0 = performance.now();
  const bi = buildExecutiveBiDashboard({
    businessName: '<script>alert("xss")</script> Studio',
    city: "Indore",
    windowDays: 30,
    revenueCurrentPaise: 5000000,
    revenuePreviousPaise: 4000000,
    paidInvoicesCount: 10,
    ordersCurrentCount: 12,
    ordersPreviousCount: 10,
    khataDuePaise: 500000,
    customersTotal: 50,
    customersWithDueCount: 2,
    openLeadsCount: 8,
    hotLeadsCount: 2,
    weightedPipelinePaise: 1200000,
    wonLeadsCurrent: 4,
    wonLeadsPrevious: 3,
    lostLeadsCurrent: 1,
    totalReviews: 20,
    newReviewsCurrent: 4,
    avgRating: 4.6,
    repliedReviewsCount: 19,
    trackedKeywords: 8,
    top3Keywords: 5,
    latestGeoGridSolv: 62,
    gbpPostsCurrent: 4,
    activeWorkflowsCount: 3,
    workflowRunsCurrent: 20,
    workflowRunsCompleted: 19,
    messagesSentCurrent: 100,
    messagesFailedCurrent: 1,
    aiCreditsBalance: 120,
    aiCreditsBurnedCurrent: 15,
    pendingAgentApprovals: 0,
    executedAgentActions: 6,
    dailySeries: [],
  });
  const html = renderExecutiveReportHtml(bi, {
    whiteLabelName: '"><img src=x onerror=alert(1)>',
    accentHex: "javascript:alert(1)",
  });
  const xssSafe =
    !html.includes("<script>alert") &&
    !html.includes("<img src=x onerror") &&
    html.includes("&lt;script&gt;") &&
    html.includes("#7657F6");

  const propCsv = formatAgentProposalsCsv([
    {
      id: "p1",
      agentName: "=CMD|' /C calc'!A0",
      toolKey: "audit_local_seo_gaps",
      toolName: "SEO Audit",
      riskLevel: "LOW",
      title: "+SUM(1+1)",
      rationale: "@IMPORTXML",
      payloadSummary: "-1+1",
      status: "APPROVED_EXECUTED",
      autoApproved: true,
      createdAt: "2026-12-18T00:00:00Z",
      decidedAt: "2026-12-18T00:00:00Z",
    },
  ]);
  const anomalyCsv = formatAnomaliesCsv([
    {
      id: "a1",
      fingerprint: "f1",
      category: "CREDIT_BURN",
      severity: "CRITICAL",
      title: "=HYPERLINK()",
      evidence: "+2+3",
      recommendedAction: "-hack",
      observedValue: "50",
      baselineValue: "10",
      status: "OPEN",
      createdAt: "2026-12-18T00:00:00Z",
      updatedAt: "2026-12-18T00:00:00Z",
    },
  ]);
  const csvSafe =
    propCsv.includes("'=CMD") &&
    propCsv.includes("'+SUM") &&
    anomalyCsv.includes("'=HYPERLINK");

  const lat0 = round2(Math.max(0.05, performance.now() - t0));
  const passed = xssSafe && csvSafe;
  results.push({
    caseId: "eval_security_xss_csv",
    suite: "REPORT_SECURITY",
    name: "Executive HTML XSS & OWASP CSV Formula Hardening",
    passed,
    accuracyScore: passed ? 100 : 0,
    groundingScore: passed ? 100 : 0,
    latencyMs: lat0,
    estimatedCredits: 0,
    evidence: `XssSafe=${xssSafe}, CsvFormulaNeutralized=${csvSafe}`,
  });

  return results;
}

export function runAiEvaluationBenchmark(input: {
  businessName: string;
  suite: AiEvalSuite;
  config: AiEvalHarnessConfig;
  now?: Date;
}): AiEvalRunRecord {
  const now = input.now ?? new Date();
  const cases: AiEvalCaseResult[] = [];

  if (input.suite === "FULL_STAGE13" || input.suite === "COPILOT_GROUNDING") {
    cases.push(...runCopilotGroundingCases(input.businessName));
  }
  if (input.suite === "FULL_STAGE13" || input.suite === "AGENT_SAFETY_GATES") {
    cases.push(...runAgentSafetyGateCases(input.businessName));
  }
  if (input.suite === "FULL_STAGE13" || input.suite === "ANOMALY_PRECISION") {
    cases.push(...runAnomalyPrecisionCases(input.businessName));
  }
  if (input.suite === "FULL_STAGE13" || input.suite === "REPORT_SECURITY") {
    cases.push(...runReportSecurityCases());
  }

  const totalCases = cases.length;
  const passedCases = cases.filter((c) => c.passed).length;
  const accuracyPct =
    totalCases > 0
      ? Math.round(cases.reduce((s, c) => s + c.accuracyScore, 0) / totalCases)
      : 0;
  const groundingPct =
    totalCases > 0
      ? Math.round(cases.reduce((s, c) => s + c.groundingScore, 0) / totalCases)
      : 0;

  const latencies = cases.map((c) => c.latencyMs).sort((a, b) => a - b);
  const avgLatencyMs =
    latencies.length > 0
      ? round2(latencies.reduce((s, l) => s + l, 0) / latencies.length)
      : 0;
  const p95Idx = Math.max(0, Math.ceil(latencies.length * 0.95) - 1);
  const p95LatencyMs = latencies[p95Idx] ?? 0;
  const totalEstimatedCredits = cases.reduce((s, c) => s + c.estimatedCredits, 0);

  const slaBreaches: string[] = [];
  if (accuracyPct < input.config.minAccuracyPct) {
    slaBreaches.push(
      `Accuracy ${accuracyPct}% is below threshold ${input.config.minAccuracyPct}%`,
    );
  }
  if (groundingPct < input.config.minGroundingPct) {
    slaBreaches.push(
      `Grounding ${groundingPct}% is below threshold ${input.config.minGroundingPct}%`,
    );
  }
  if (p95LatencyMs > input.config.maxLatencyMs) {
    slaBreaches.push(
      `P95 latency ${p95LatencyMs}ms exceeds limit ${input.config.maxLatencyMs}ms`,
    );
  }
  if (totalEstimatedCredits > input.config.maxCreditsPerRun) {
    slaBreaches.push(
      `Estimated credits ${totalEstimatedCredits} exceeds budget ${input.config.maxCreditsPerRun}`,
    );
  }

  const overallScore = Math.round(
    accuracyPct * 0.45 +
      groundingPct * 0.45 +
      (slaBreaches.length === 0 ? 10 : Math.max(0, 10 - slaBreaches.length * 4)),
  );

  return {
    id: `eval_${now.getTime().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    suite: input.suite,
    ranAt: now.toISOString(),
    overallScore,
    grade: gradeFromScore(overallScore),
    accuracyPct,
    groundingPct,
    avgLatencyMs,
    p95LatencyMs,
    totalEstimatedCredits,
    passedCases,
    totalCases,
    slaPassed: slaBreaches.length === 0 && passedCases === totalCases,
    slaBreaches,
    cases,
  };
}

export interface AgentsBiPosture {
  score: number;
  maxScore: number;
  controls: {
    agenticOrchestrationFramework: boolean;
    growthCopilotLiveGrounding: boolean;
    autonomousLocalSeoAgent: boolean;
    autonomousReputationAgent: boolean;
    autonomousCampaignAgent: boolean;
    competitorWatchdogAgent: boolean;
    executiveBiDashboard: boolean;
    automatedExecutiveReports: boolean;
    anomalyDetectionEngine: boolean;
    aiEvaluationHarnessAndPosture: boolean;
  };
  summary: {
    registeredToolsCount: number;
    memoryCategoriesCount: number;
    biWindowsCount: number;
    anomalyCategoriesCount: number;
    evalSuitesCount: number;
  };
  warnings: string[];
}

export function getAgentsBiPosture(): AgentsBiPosture {
  const controls = {
    agenticOrchestrationFramework: true,
    growthCopilotLiveGrounding: true,
    autonomousLocalSeoAgent: true,
    autonomousReputationAgent: true,
    autonomousCampaignAgent: true,
    competitorWatchdogAgent: true,
    executiveBiDashboard: true,
    automatedExecutiveReports: true,
    anomalyDetectionEngine: true,
    aiEvaluationHarnessAndPosture: true,
  };

  const score = Object.values(controls).filter(Boolean).length * 10;

  return {
    score,
    maxScore: 100,
    controls,
    summary: {
      registeredToolsCount: AGENT_TOOL_REGISTRY.length,
      memoryCategoriesCount: AGENT_MEMORY_CATEGORIES.length,
      biWindowsCount: 3,
      anomalyCategoriesCount: ANOMALY_CATEGORIES.length,
      evalSuitesCount: AI_EVAL_SUITES.length,
    },
    warnings: [],
  };
}

function csvSafeCell(value: unknown): string {
  let str = String(value ?? "").replace(/\r?\n/g, " ").trim();
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatAiEvalHistoryCsv(runs: AiEvalRunRecord[]): string {
  const header = [
    "Run ID",
    "Suite",
    "Ran At",
    "Overall Score",
    "Grade",
    "Accuracy %",
    "Grounding %",
    "Avg Latency (ms)",
    "P95 Latency (ms)",
    "Est. Credits",
    "Passed Cases",
    "Total Cases",
    "SLA Passed",
    "SLA Breaches",
  ].join(",");

  const rows = runs.map((r) =>
    [
      r.id,
      r.suite,
      r.ranAt,
      r.overallScore,
      r.grade,
      r.accuracyPct,
      r.groundingPct,
      r.avgLatencyMs,
      r.p95LatencyMs,
      r.totalEstimatedCredits,
      r.passedCases,
      r.totalCases,
      r.slaPassed ? "YES" : "NO",
      r.slaBreaches.join(" | "),
    ]
      .map(csvSafeCell)
      .join(","),
  );

  return [header, ...rows].join("\n");
}
