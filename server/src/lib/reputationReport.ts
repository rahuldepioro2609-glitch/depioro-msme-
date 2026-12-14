/**
 * Phase 69: Executive Reputation Report & White-Label Client Export
 *
 * Synthesizes all 6 Stage 07 Reputation Engines (Sentiment Health, SLA Automation,
 * Smart Funnel Campaigns, Multi-Platform Aggregator, Velocity & Competitor Benchmark,
 * and Templates/Widget Readiness) into an executive scorecard with XSS-safe
 * print/PDF-ready HTML and Markdown white-label exports.
 */

export interface ReputationWhiteLabelInput {
  agencyName?: string | null;
  agencyTagline?: string | null;
  agencyWebsite?: string | null;
  accentColor?: string | null;
  preparedFor?: string | null;
  executiveNote?: string | null;
  hideDepioroBranding?: boolean;
}

export interface SanitizedReputationBranding {
  agencyName: string;
  agencyTagline: string;
  agencyWebsite: string | null;
  accentColor: string;
  preparedFor: string | null;
  executiveNote: string | null;
  hideDepioroBranding: boolean;
}

export interface ReputationExecutiveReportInput {
  business: {
    name: string;
    category: string | null;
    city: string | null;
    googleMapsUrl: string | null;
  };
  generatedAt: string;
  health: {
    healthScore: number;
    grade: string;
    label: string;
    totalReviews: number;
    avgRating: number | null;
    replyRatePct: number;
    positivePct: number;
    urgentUnrepliedCount: number;
    topPraiseTopics: string[];
    topComplaintTopics: string[];
  };
  sla: {
    autoReplyEnabled: boolean;
    slaHours: number;
    compliancePct: number;
    breachedCount: number;
    atRiskCount: number;
  };
  funnel: {
    activeCampaigns: number;
    totalSent: number;
    totalClicks: number;
    positiveRedirects: number;
    privateFeedback: number;
    unresolvedFeedback: number;
  };
  platforms: {
    activePlatformsCount: number;
    connectedPlatformsCount: number;
    weightedAverageRating: number | null;
    topPlatforms: Array<{
      label: string;
      count: number;
      avgRating: number | null;
      responseRatePct: number;
    }>;
  };
  velocity: {
    last30d: number;
    prev30d: number;
    momGrowthPct: number | null;
    momentum: string;
    monthlyTarget: number;
    goalProgressPct: number;
    avgResponseHours: number | null;
    targetRating: number;
    fiveStarNeeded: number | null;
  };
  benchmark: {
    hasSnapshot: boolean;
    yourRatingRank: number;
    yourVolumeRank: number;
    totalEntities: number;
    marketAvgRating: number | null;
    marketAvgReviews: number;
    leaderName: string | null;
    leaderReviews: number;
    reviewsToBeatLeader: number;
    monthsToOvertakeLeader: number | null;
  };
  readiness: {
    templatesCount: number;
    brandVoiceConfigured: boolean;
    widgetEnabled: boolean;
    storefrontProofEnabled: boolean;
  };
  branding?: ReputationWhiteLabelInput;
}

export interface ReputationEngineScore {
  id: string;
  label: string;
  score: number;
  weightPct: number;
  summary: string;
}

export interface ReputationExecutiveReport {
  business: ReputationExecutiveReportInput["business"];
  generatedAt: string;
  overallScore: number;
  grade: "A+" | "A" | "B" | "C" | "D";
  statusLabel: string;
  engines: ReputationEngineScore[];
  highlights: string[];
  risks: string[];
  nextActions: string[];
  health: ReputationExecutiveReportInput["health"];
  sla: ReputationExecutiveReportInput["sla"];
  funnel: ReputationExecutiveReportInput["funnel"];
  platforms: ReputationExecutiveReportInput["platforms"];
  velocity: ReputationExecutiveReportInput["velocity"];
  benchmark: ReputationExecutiveReportInput["benchmark"];
  readiness: ReputationExecutiveReportInput["readiness"];
  branding: SanitizedReputationBranding;
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function sanitizeReputationBranding(raw?: ReputationWhiteLabelInput | null): SanitizedReputationBranding {
  const hideDepioroBranding = Boolean(raw?.hideDepioroBranding);
  const agencyName =
    raw?.agencyName?.trim().slice(0, 80) ||
    (hideDepioroBranding ? "Reputation Intelligence" : "DEPIORO AI");
  const agencyTagline =
    raw?.agencyTagline?.trim().slice(0, 140) ||
    "Executive Reputation & Customer Trust Report";

  let agencyWebsite: string | null = null;
  if (raw?.agencyWebsite?.trim()) {
    try {
      const parsed = new URL(raw.agencyWebsite.trim());
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        agencyWebsite = parsed.toString();
      }
    } catch {
      agencyWebsite = null;
    }
  }

  const rawAccent = raw?.accentColor?.trim() || "";
  const accentColor = HEX_COLOR_RE.test(rawAccent) ? rawAccent : "#4F46E5";
  const preparedFor = raw?.preparedFor?.trim().slice(0, 80) || null;
  const executiveNote = raw?.executiveNote?.trim().slice(0, 500) || null;

  return {
    agencyName,
    agencyTagline,
    agencyWebsite,
    accentColor,
    preparedFor,
    executiveNote,
    hideDepioroBranding,
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function clamp(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function buildReputationExecutiveReport(input: ReputationExecutiveReportInput): ReputationExecutiveReport {
  const branding = sanitizeReputationBranding(input.branding);

  // 1. Sentiment & Rating Health (35%)
  const healthEngineScore = clamp(input.health.healthScore);

  // 2. SLA & Reply Discipline (20%)
  const slaEngineScore = clamp(
    input.health.totalReviews === 0
      ? 50
      : input.sla.compliancePct * 0.6 + input.health.replyRatePct * 0.4 - input.sla.breachedCount * 8,
  );

  // 3. Review Velocity & Goal Pace (20%)
  const velocityEngineScore = clamp(
    input.velocity.goalProgressPct * 0.75 +
      (input.velocity.momentum === "ACCELERATING"
        ? 25
        : input.velocity.momentum === "STEADY"
          ? 18
          : input.velocity.momentum === "SLOWING"
            ? 8
            : 0),
  );

  // 4. Multi-Platform Coverage & Smart Funnel (15%)
  const platformScore = Math.min(60, input.platforms.activePlatformsCount * 20);
  const funnelScore =
    (input.funnel.activeCampaigns > 0 ? 20 : 0) +
    (input.funnel.positiveRedirects > 0 ? 20 : input.funnel.totalSent > 0 ? 10 : 0);
  const coverageEngineScore = clamp(platformScore + funnelScore);

  // 5. Templates, Brand Voice & Social Proof Widget Readiness (10%)
  const readinessEngineScore = clamp(
    (input.readiness.templatesCount > 0 ? 30 : 0) +
      (input.readiness.brandVoiceConfigured ? 20 : 0) +
      (input.readiness.widgetEnabled ? 25 : 0) +
      (input.readiness.storefrontProofEnabled ? 25 : 0),
  );

  const engines: ReputationEngineScore[] = [
    {
      id: "health",
      label: "Sentiment & Rating Health",
      score: healthEngineScore,
      weightPct: 35,
      summary:
        input.health.avgRating != null
          ? `${input.health.avgRating.toFixed(1)}★ avg · ${input.health.positivePct}% positive`
          : "No reviews tracked yet",
    },
    {
      id: "sla",
      label: "SLA & Reply Discipline",
      score: slaEngineScore,
      weightPct: 20,
      summary: `${input.health.replyRatePct}% replied · ${input.sla.compliancePct}% SLA compliant`,
    },
    {
      id: "velocity",
      label: "Review Velocity & Pace",
      score: velocityEngineScore,
      weightPct: 20,
      summary: `${input.velocity.last30d}/${input.velocity.monthlyTarget} monthly goal (${input.velocity.momentum})`,
    },
    {
      id: "coverage",
      label: "Multi-Platform & Funnel",
      score: coverageEngineScore,
      weightPct: 15,
      summary: `${input.platforms.activePlatformsCount} active channels · ${input.funnel.activeCampaigns} campaigns`,
    },
    {
      id: "readiness",
      label: "Templates & Social Proof",
      score: readinessEngineScore,
      weightPct: 10,
      summary: `${input.readiness.templatesCount} templates · widget ${input.readiness.widgetEnabled ? "live" : "off"}`,
    },
  ];

  const overallScore = clamp(
    engines.reduce((sum, e) => sum + (e.score * e.weightPct) / 100, 0),
  );

  const grade: ReputationExecutiveReport["grade"] =
    overallScore >= 90
      ? "A+"
      : overallScore >= 80
        ? "A"
        : overallScore >= 65
          ? "B"
          : overallScore >= 50
            ? "C"
            : "D";

  const statusLabel =
    overallScore >= 85
      ? "Market-Leading Reputation"
      : overallScore >= 70
        ? "Healthy & Growing Trust"
        : overallScore >= 50
          ? "Developing Reputation"
          : "Needs Immediate Attention";

  // Highlights
  const highlights: string[] = [];
  if (input.health.avgRating != null && input.health.avgRating >= 4.4) {
    highlights.push(
      `Strong ${input.health.avgRating.toFixed(1)}★ average across ${input.health.totalReviews} reviews (${input.health.positivePct}% positive sentiment).`,
    );
  }
  if (input.health.replyRatePct >= 80) {
    highlights.push(`High customer responsiveness with a ${input.health.replyRatePct}% review reply rate.`);
  }
  if (input.velocity.momentum === "ACCELERATING") {
    highlights.push(
      `Review velocity is accelerating at ${input.velocity.last30d} reviews/30d (+${input.velocity.momGrowthPct ?? 0}% MoM).`,
    );
  }
  if (input.platforms.activePlatformsCount >= 2) {
    highlights.push(`Diversified social proof across ${input.platforms.activePlatformsCount} active review channels.`);
  }
  if (input.health.topPraiseTopics.length > 0) {
    highlights.push(`Customers most frequently praise: ${input.health.topPraiseTopics.join(", ")}.`);
  }
  if (highlights.length === 0) {
    highlights.push("Foundation is ready — start syncing Google and importing multi-platform reviews to track reputation growth.");
  }

  // Risks
  const risks: string[] = [];
  if (input.sla.breachedCount > 0) {
    risks.push(`${input.sla.breachedCount} negative ${input.sla.breachedCount === 1 ? "review has" : "reviews have"} breached the ${input.sla.slaHours}h escalation SLA.`);
  }
  if (input.health.urgentUnrepliedCount > 0) {
    risks.push(`${input.health.urgentUnrepliedCount} urgent low-star reviews are still awaiting a reply.`);
  }
  if (input.funnel.unresolvedFeedback > 0) {
    risks.push(`${input.funnel.unresolvedFeedback} private recovery feedback items from your Smart Funnel remain unresolved.`);
  }
  if (input.velocity.last30d === 0) {
    risks.push("Review velocity has stalled (0 new reviews in the last 30 days).");
  }
  if (input.benchmark.hasSnapshot && input.benchmark.reviewsToBeatLeader > 0 && input.benchmark.leaderName) {
    risks.push(`${input.benchmark.leaderName} leads the local area by ${input.benchmark.reviewsToBeatLeader} reviews.`);
  }
  if (input.health.topComplaintTopics.length > 0) {
    risks.push(`Recurring customer friction points: ${input.health.topComplaintTopics.join(", ")}.`);
  }

  // Next Actions
  const nextActions: string[] = [];
  if (input.health.urgentUnrepliedCount > 0) {
    nextActions.push(`Respond to all ${input.health.urgentUnrepliedCount} urgent unreplied reviews using your Brand Voice templates.`);
  }
  if (input.funnel.activeCampaigns === 0) {
    nextActions.push("Launch a Smart Review Funnel campaign and place printed QR counter signage to accelerate 5★ reviews.");
  }
  if (input.velocity.last30d < input.velocity.monthlyTarget) {
    nextActions.push(
      `Send WhatsApp review invites to recent customers to hit your ${input.velocity.monthlyTarget}/mo review target.`,
    );
  }
  if (input.platforms.activePlatformsCount < 2) {
    nextActions.push("Connect or bulk-import reviews from Justdial, Facebook, Zomato, or IndiaMART for cross-channel coverage.");
  }
  if (!input.readiness.widgetEnabled) {
    nextActions.push("Enable the Embeddable Review Widget & Storefront Social Proof to boost website conversion.");
  }
  if (nextActions.length === 0) {
    nextActions.push("Maintain your current reply cadence and review velocity to defend #1 local trust ranking.");
  }

  return {
    business: input.business,
    generatedAt: input.generatedAt,
    overallScore,
    grade,
    statusLabel,
    engines,
    highlights: highlights.slice(0, 5),
    risks: risks.slice(0, 5),
    nextActions: nextActions.slice(0, 5),
    health: input.health,
    sla: input.sla,
    funnel: input.funnel,
    platforms: input.platforms,
    velocity: input.velocity,
    benchmark: input.benchmark,
    readiness: input.readiness,
    branding,
  };
}

export function formatReputationReportMarkdown(report: ReputationExecutiveReport): string {
  const lines: string[] = [];
  lines.push(`# ${report.branding.agencyName} — Executive Reputation Report`);
  lines.push(`**Business:** ${report.business.name}${report.business.city ? ` (${report.business.city})` : ""}`);
  if (report.branding.preparedFor) lines.push(`**Prepared For:** ${report.branding.preparedFor}`);
  lines.push(`**Generated:** ${new Date(report.generatedAt).toUTCString()}`);
  lines.push(`**Executive Reputation Score:** ${report.overallScore}/100 (Grade ${report.grade} — ${report.statusLabel})`);
  lines.push("");

  if (report.branding.executiveNote) {
    lines.push(`> ${report.branding.executiveNote}`);
    lines.push("");
  }

  lines.push("## 5-Pillar Reputation Scorecard");
  lines.push("| Engine | Weight | Score | Summary |");
  lines.push("| :--- | :---: | :---: | :--- |");
  for (const e of report.engines) {
    lines.push(`| ${e.label} | ${e.weightPct}% | ${e.score}/100 | ${e.summary} |`);
  }
  lines.push("");

  lines.push("## Key Highlights");
  for (const h of report.highlights) lines.push(`- ${h}`);
  lines.push("");

  if (report.risks.length > 0) {
    lines.push("## Risks & Gaps");
    for (const r of report.risks) lines.push(`- ${r}`);
    lines.push("");
  }

  lines.push("## Recommended 30-Day Action Plan");
  report.nextActions.forEach((a, i) => lines.push(`${i + 1}. ${a}`));
  lines.push("");

  if (report.platforms.topPlatforms.length > 0) {
    lines.push("## Active Platform Breakdown");
    lines.push("| Platform | Reviews | Avg Rating | Reply Rate |");
    lines.push("| :--- | :---: | :---: | :---: |");
    for (const p of report.platforms.topPlatforms) {
      lines.push(`| ${p.label} | ${p.count} | ${p.avgRating != null ? `${p.avgRating.toFixed(1)}★` : "—"} | ${p.responseRatePct}% |`);
    }
    lines.push("");
  }

  if (!report.branding.hideDepioroBranding) {
    lines.push("---");
    lines.push("Generated by DEPIORO AI — Local Business Growth OS");
  }
  return `${lines.join("\n")}\n`;
}

export function renderReputationReportHtml(report: ReputationExecutiveReport): string {
  const accent = escapeHtml(report.branding.accentColor);
  const circumference = 2 * Math.PI * 42;
  const dashOffset = circumference * (1 - report.overallScore / 100);

  const engineRows = report.engines
    .map(
      (e) => `
      <div class="engine-card">
        <div class="engine-top">
          <span class="engine-name">${escapeHtml(e.label)}</span>
          <span class="engine-score">${e.score}/100</span>
        </div>
        <div class="bar-bg"><div class="bar-fill" style="width:${e.score}%;background:${accent};"></div></div>
        <div class="engine-meta">${escapeHtml(e.summary)} · Weight ${e.weightPct}%</div>
      </div>`,
    )
    .join("");

  const platformRows = report.platforms.topPlatforms
    .map(
      (p) => `
      <tr>
        <td><strong>${escapeHtml(p.label)}</strong></td>
        <td>${p.count}</td>
        <td>${p.avgRating != null ? `${p.avgRating.toFixed(1)}★` : "—"}</td>
        <td>${p.responseRatePct}%</td>
      </tr>`,
    )
    .join("");

  const highlightsHtml = report.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join("");
  const risksHtml =
    report.risks.length > 0
      ? report.risks.map((r) => `<li>${escapeHtml(r)}</li>`).join("")
      : "<li>No critical reputation risks detected.</li>";
  const actionsHtml = report.nextActions.map((a) => `<li>${escapeHtml(a)}</li>`).join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(report.business.name)} — ${escapeHtml(report.branding.agencyName)} Reputation Report</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; background: #f8fafc; line-height: 1.5; }
  .sheet { max-width: 920px; margin: 24px auto; background: #fff; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 30px rgba(15,23,42,.08); }
  .hero { background: ${accent}; color: #fff; padding: 28px 32px; display: flex; justify-content: space-between; align-items: center; gap: 20px; flex-wrap: wrap; }
  .brand { font-size: 12px; letter-spacing: .08em; text-transform: uppercase; opacity: .88; font-weight: 700; }
  .title { font-size: 26px; font-weight: 800; margin: 6px 0 4px; }
  .sub { font-size: 13px; opacity: .9; }
  .ring-wrap { display: flex; align-items: center; gap: 14px; background: rgba(255,255,255,.14); padding: 12px 18px; border-radius: 14px; }
  .content { padding: 28px 32px; }
  .note { background: #f8fafc; border-left: 4px solid ${accent}; padding: 12px 16px; border-radius: 8px; font-size: 13px; color: #334155; margin-bottom: 22px; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
  .kpi { border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px 14px; background: #f8fafc; }
  .kpi-label { font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: 700; }
  .kpi-val { font-size: 22px; font-weight: 800; margin-top: 4px; color: #0f172a; }
  .kpi-sub { font-size: 11px; color: #64748b; }
  h2 { font-size: 15px; margin: 22px 0 10px; color: #0f172a; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; }
  .engines { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
  .engine-card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; }
  .engine-top { display: flex; justify-content: space-between; font-size: 13px; font-weight: 700; }
  .bar-bg { height: 7px; background: #e2e8f0; border-radius: 99px; overflow: hidden; margin: 8px 0 6px; }
  .bar-fill { height: 100%; border-radius: 99px; }
  .engine-meta { font-size: 11px; color: #64748b; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 16px; }
  .box { border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px; }
  .box ul, .box ol { margin: 8px 0 0; padding-left: 18px; font-size: 13px; color: #334155; }
  .box li { margin-bottom: 6px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 8px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #e2e8f0; }
  th { font-size: 11px; text-transform: uppercase; color: #64748b; background: #f8fafc; }
  .footer { padding: 16px 32px; background: #f8fafc; border-top: 1px solid #e2e8f0; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; }
  @media print { body { background: #fff; } .sheet { margin: 0; box-shadow: none; border-radius: 0; } }
  @media (max-width: 680px) { .kpis, .engines, .cols { grid-template-columns: 1fr; } }
</style>
</head>
<body>
  <div class="sheet">
    <div class="hero">
      <div>
        <div class="brand">${escapeHtml(report.branding.agencyName)} · ${escapeHtml(report.branding.agencyTagline)}</div>
        <div class="title">${escapeHtml(report.business.name)}</div>
        <div class="sub">
          ${report.business.city ? `${escapeHtml(report.business.city)} · ` : ""}${report.branding.preparedFor ? `Prepared for ${escapeHtml(report.branding.preparedFor)} · ` : ""}${escapeHtml(new Date(report.generatedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }))}
        </div>
      </div>
      <div class="ring-wrap">
        <svg width="96" height="96" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="42" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="8" />
          <circle cx="50" cy="50" r="42" fill="none" stroke="#fff" stroke-width="8" stroke-dasharray="${circumference.toFixed(1)}" stroke-dashoffset="${dashOffset.toFixed(1)}" stroke-linecap="round" transform="rotate(-90 50 50)" />
          <text x="50" y="54" text-anchor="middle" fill="#fff" font-size="22" font-weight="800">${report.overallScore}</text>
        </svg>
        <div>
          <div style="font-size:12px;opacity:.85;">Executive Grade</div>
          <div style="font-size:26px;font-weight:800;line-height:1.1;">${escapeHtml(report.grade)}</div>
          <div style="font-size:12px;opacity:.9;">${escapeHtml(report.statusLabel)}</div>
        </div>
      </div>
    </div>

    <div class="content">
      ${report.branding.executiveNote ? `<div class="note"><strong>Executive Note:</strong> ${escapeHtml(report.branding.executiveNote)}</div>` : ""}

      <div class="kpis">
        <div class="kpi">
          <div class="kpi-label">Avg Rating</div>
          <div class="kpi-val">${report.health.avgRating != null ? `${report.health.avgRating.toFixed(1)}★` : "—"}</div>
          <div class="kpi-sub">${report.health.totalReviews} total reviews</div>
        </div>
        <div class="kpi">
          <div class="kpi-label">30-Day Velocity</div>
          <div class="kpi-val">${report.velocity.last30d}/mo</div>
          <div class="kpi-sub">${escapeHtml(report.velocity.momentum)} · ${report.velocity.goalProgressPct}% of goal</div>
        </div>
        <div class="kpi">
          <div class="kpi-label">Reply Rate</div>
          <div class="kpi-val">${report.health.replyRatePct}%</div>
          <div class="kpi-sub">${report.sla.compliancePct}% SLA compliant</div>
        </div>
        <div class="kpi">
          <div class="kpi-label">Local Rank</div>
          <div class="kpi-val">${report.benchmark.hasSnapshot ? `#${report.benchmark.yourVolumeRank}/${report.benchmark.totalEntities}` : "—"}</div>
          <div class="kpi-sub">${report.platforms.activePlatformsCount} active platforms</div>
        </div>
      </div>

      <h2>5-Pillar Reputation Scorecard</h2>
      <div class="engines">${engineRows}</div>

      <div class="cols">
        <div class="box">
          <strong style="font-size:13px;color:#047857;">Key Highlights</strong>
          <ul>${highlightsHtml}</ul>
        </div>
        <div class="box">
          <strong style="font-size:13px;color:#b91c1c;">Risks &amp; Attention Areas</strong>
          <ul>${risksHtml}</ul>
        </div>
      </div>

      ${
        platformRows
          ? `<h2>Multi-Platform Review Breakdown</h2>
      <table>
        <thead><tr><th>Platform</th><th>Reviews</th><th>Avg Rating</th><th>Reply Rate</th></tr></thead>
        <tbody>${platformRows}</tbody>
      </table>`
          : ""
      }

      <h2>Recommended 30-Day Action Plan</h2>
      <div class="box">
        <ol>${actionsHtml}</ol>
      </div>
    </div>

    <div class="footer">
      <span>${escapeHtml(report.branding.agencyName)}${report.branding.agencyWebsite ? ` · ${escapeHtml(report.branding.agencyWebsite)}` : ""}</span>
      <span>${report.branding.hideDepioroBranding ? "Confidential Client Report" : "Powered by DEPIORO AI — Local Business Growth OS"}</span>
    </div>
  </div>
</body>
</html>`;
}
