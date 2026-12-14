/**
 * Phase 59: Local SEO Executive Report & White-Label Client Export
 *
 * Synthesizes all 6 Stage 06 Local SEO intelligence engines into a single
 * client-ready executive report with sanitized white-label agency branding,
 * print/PDF-ready HTML rendering, and Markdown export (zero external deps).
 */

export interface WhiteLabelBrandingInput {
  agencyName?: string | null;
  agencyTagline?: string | null;
  agencyWebsite?: string | null;
  accentColor?: string | null;
  preparedFor?: string | null;
  executiveNote?: string | null;
  hideDepioroBranding?: boolean;
}

export interface SanitizedWhiteLabelBranding {
  agencyName: string;
  agencyTagline: string;
  agencyWebsite: string | null;
  accentColor: string;
  preparedFor: string | null;
  executiveNote: string | null;
  hideDepioroBranding: boolean;
}

export interface LocalSeoExecutiveReportInput {
  business: {
    name: string;
    category: string | null;
    city: string | null;
    address: string | null;
    phone: string | null;
    websiteUrl: string | null;
    storeUrl: string;
    googleMapsUrl: string | null;
  };
  generatedAt: string;
  audit: {
    score: number;
    grade: string;
    label: string;
    passedChecks: number;
    totalChecks: number;
    pillars: Array<{
      id: string;
      title: string;
      score: number;
      maxScore: number;
      passedCount: number;
      totalCount: number;
    }>;
    quickWins: Array<{ label: string; tip: string; maxPoints: number }>;
  };
  citations: {
    healthScore: number;
    verifiedCount: number;
    listedCount: number;
    needsFixCount: number;
    missingCount: number;
    totalDirectories: number;
  };
  schema: {
    score: number;
    schemaType: string;
    passedChecks: number;
    totalChecks: number;
  };
  geoGrid: {
    scansCount: number;
    latestKeyword: string;
    latestGridSize: number;
    latestSolv: number;
    latestArp: number | null;
    top3Count: number;
    totalPoints: number;
  } | null;
  keywords: {
    total: number;
    top3: number;
    avgRank: number | null;
    top3Exits: number;
    droppedCount: number;
    improvedCount: number;
    topKeywords: Array<{ keyword: string; rank: number | null; popularity: string }>;
  };
  competitors: {
    hasSnapshot: boolean;
    yourAuthority: number;
    marketRank: number | null;
    totalEntities: number;
    yourSovPct: number;
    reviewsNeededToBeatAvg: number;
    photosGapToAvg: number;
    topRivals: Array<{
      name: string;
      authorityScore: number;
      rating: number | null;
      reviewCount: number;
      threatLevel: string;
    }>;
  };
  actionPlan: {
    totalTasks: number;
    completedTasks: number;
    completionPct: number;
    quickWinCount: number;
    topPendingTasks: Array<{
      title: string;
      quadrant: string;
      week: number;
      impact: string;
      effort: string;
      category: string;
    }>;
  };
  branding?: WhiteLabelBrandingInput;
}

export interface ExecutiveScoreDimension {
  key: string;
  label: string;
  score: number;
  weightPct: number;
  summary: string;
}

export interface LocalSeoExecutiveReport {
  generatedAt: string;
  branding: SanitizedWhiteLabelBranding;
  business: LocalSeoExecutiveReportInput["business"];
  executiveScore: number;
  executiveGrade: "A+" | "A" | "B" | "C" | "D";
  executiveLabel: string;
  scoreBreakdown: ExecutiveScoreDimension[];
  highlights: string[];
  risks: string[];
  audit: LocalSeoExecutiveReportInput["audit"];
  citations: LocalSeoExecutiveReportInput["citations"];
  schema: LocalSeoExecutiveReportInput["schema"];
  geoGrid: LocalSeoExecutiveReportInput["geoGrid"];
  keywords: LocalSeoExecutiveReportInput["keywords"];
  competitors: LocalSeoExecutiveReportInput["competitors"];
  actionPlan: LocalSeoExecutiveReportInput["actionPlan"];
}

const DEFAULT_ACCENT = "#4F46E5";
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function clamp(n: number, min = 0, max = 100): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function cleanText(value: string | null | undefined, maxLen: number): string | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function sanitizeHttpUrl(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed || trimmed.length > 300) return null;
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function sanitizeWhiteLabelBranding(input?: WhiteLabelBrandingInput): SanitizedWhiteLabelBranding {
  const hideDepioroBranding = Boolean(input?.hideDepioroBranding);
  const customAgency = cleanText(input?.agencyName, 80);
  const agencyName = customAgency ?? (hideDepioroBranding ? "Local SEO Partner" : "DEPIORO AI");
  const customTagline = cleanText(input?.agencyTagline, 140);
  const agencyTagline =
    customTagline ?? (hideDepioroBranding ? "Local SEO Performance & Growth Report" : "AI Local Business Growth Operating System");
  const rawColor = (input?.accentColor ?? "").trim();
  const accentColor = HEX_COLOR_RE.test(rawColor) ? rawColor.toUpperCase() : DEFAULT_ACCENT;

  return {
    agencyName,
    agencyTagline,
    agencyWebsite: sanitizeHttpUrl(input?.agencyWebsite),
    accentColor,
    preparedFor: cleanText(input?.preparedFor, 80),
    executiveNote: cleanText(input?.executiveNote, 500),
    hideDepioroBranding,
  };
}

export function buildLocalSeoExecutiveReport(input: LocalSeoExecutiveReportInput): LocalSeoExecutiveReport {
  const branding = sanitizeWhiteLabelBranding(input.branding);

  const auditScore = clamp(input.audit.score);
  const citationScore = clamp(input.citations.healthScore);
  const schemaScore = clamp(input.schema.score);
  const geoGridScore = input.geoGrid ? clamp(input.geoGrid.latestSolv) : 0;
  const keywordScore =
    input.keywords.total === 0
      ? 0
      : clamp((input.keywords.top3 / Math.max(1, input.keywords.total)) * 70 + Math.min(input.keywords.total, 10) * 3);
  const competitorScore = input.competitors.hasSnapshot ? clamp(input.competitors.yourAuthority) : 0;

  const scoreBreakdown: ExecutiveScoreDimension[] = [
    {
      key: "audit",
      label: "40-Point Local SEO Audit",
      score: auditScore,
      weightPct: 30,
      summary: `${input.audit.passedChecks}/${input.audit.totalChecks} checks passed (Grade ${input.audit.grade})`,
    },
    {
      key: "citations",
      label: "Citations & NAP Consistency",
      score: citationScore,
      weightPct: 15,
      summary: `${input.citations.verifiedCount + input.citations.listedCount}/${input.citations.totalDirectories} directories active`,
    },
    {
      key: "schema",
      label: "JSON-LD Schema & On-Page",
      score: schemaScore,
      weightPct: 15,
      summary: `${input.schema.schemaType} (${input.schema.passedChecks}/${input.schema.totalChecks} checks)`,
    },
    {
      key: "geogrid",
      label: "Geo-Grid Map Coverage",
      score: geoGridScore,
      weightPct: 15,
      summary: input.geoGrid
        ? `${input.geoGrid.latestSolv}% SoLV (${input.geoGrid.top3Count}/${input.geoGrid.totalPoints} pins in Top 3)`
        : "No Geo-Grid scan run yet",
    },
    {
      key: "keywords",
      label: "Local Keyword Footprint",
      score: keywordScore,
      weightPct: 15,
      summary:
        input.keywords.total > 0
          ? `${input.keywords.top3}/${input.keywords.total} tracked keywords in Top 3`
          : "No keywords tracked yet",
    },
    {
      key: "competitors",
      label: "Competitive Authority",
      score: competitorScore,
      weightPct: 10,
      summary:
        input.competitors.hasSnapshot && input.competitors.marketRank
          ? `Rank #${input.competitors.marketRank} of ${input.competitors.totalEntities} (${input.competitors.yourSovPct}% SoV)`
          : "No competitor benchmark yet",
    },
  ];

  const executiveScore = clamp(
    scoreBreakdown.reduce((sum, d) => sum + (d.score * d.weightPct) / 100, 0),
  );

  const executiveGrade: LocalSeoExecutiveReport["executiveGrade"] =
    executiveScore >= 90
      ? "A+"
      : executiveScore >= 80
        ? "A"
        : executiveScore >= 65
          ? "B"
          : executiveScore >= 50
            ? "C"
            : "D";

  const executiveLabel =
    executiveScore >= 80
      ? "Market Leader Trajectory"
      : executiveScore >= 65
        ? "Competitive Local Presence"
        : executiveScore >= 50
          ? "Growth Opportunity"
          : "Foundation Recovery Needed";

  const highlights: string[] = [];
  const risks: string[] = [];

  if (auditScore >= 75) {
    highlights.push(`Strong 40-point Local SEO foundation at ${auditScore}/100 (${input.audit.passedChecks}/${input.audit.totalChecks} checks passed).`);
  } else {
    risks.push(`Local SEO Audit is at ${auditScore}/100 with ${input.audit.totalChecks - input.audit.passedChecks} open optimization gaps.`);
  }

  if (input.keywords.top3 > 0) {
    highlights.push(`Ranking in Google Maps Top 3 for ${input.keywords.top3} of ${input.keywords.total} tracked local keywords.`);
  } else {
    risks.push("Zero tracked local keywords currently rank in the Google Maps Top 3 pack.");
  }

  if (input.keywords.top3Exits > 0 || input.keywords.droppedCount > 0) {
    risks.push(
      `Recent rank volatility detected: ${input.keywords.top3Exits} Top-3 exit(s) and ${input.keywords.droppedCount} keyword rank drop(s).`,
    );
  } else if (input.keywords.improvedCount > 0) {
    highlights.push(`Positive ranking momentum with ${input.keywords.improvedCount} keyword rank improvement(s) in recent checks.`);
  }

  if (input.citations.needsFixCount > 0) {
    risks.push(`${input.citations.needsFixCount} directory listing(s) have NAP drift and need immediate consistency fixes.`);
  } else if (citationScore >= 70) {
    highlights.push(`Clean NAP citation consistency (${citationScore}/100) across ${input.citations.verifiedCount + input.citations.listedCount} directories.`);
  }

  if (input.geoGrid && input.geoGrid.latestSolv >= 40) {
    highlights.push(`Healthy ${input.geoGrid.latestSolv}% Geo-Grid Share of Local Voice for "${input.geoGrid.latestKeyword}".`);
  } else if (!input.geoGrid) {
    risks.push("No multi-point Geo-Grid scan recorded yet to measure neighborhood-level Map Pack visibility.");
  } else if (input.geoGrid.latestSolv < 25) {
    risks.push(`Low neighborhood visibility (${input.geoGrid.latestSolv}% SoLV) on latest ${input.geoGrid.latestGridSize}×${input.geoGrid.latestGridSize} Geo-Grid scan.`);
  }

  if (input.competitors.reviewsNeededToBeatAvg > 0) {
    risks.push(`Need +${input.competitors.reviewsNeededToBeatAvg} Google reviews to surpass the local competitor average.`);
  }

  if (input.actionPlan.completedTasks > 0) {
    highlights.push(`30-day sprint execution is ${input.actionPlan.completionPct}% complete (${input.actionPlan.completedTasks}/${input.actionPlan.totalTasks} tasks).`);
  }

  return {
    generatedAt: input.generatedAt,
    branding,
    business: input.business,
    executiveScore,
    executiveGrade,
    executiveLabel,
    scoreBreakdown,
    highlights: highlights.slice(0, 4),
    risks: risks.slice(0, 4),
    audit: input.audit,
    citations: input.citations,
    schema: input.schema,
    geoGrid: input.geoGrid,
    keywords: input.keywords,
    competitors: input.competitors,
    actionPlan: input.actionPlan,
  };
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderLocalSeoExecutiveReportHtml(report: LocalSeoExecutiveReport): string {
  const accent = report.branding.accentColor;
  const dateLabel = new Date(report.generatedAt).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  const circumference = 2 * Math.PI * 44;
  const dashOffset = circumference * (1 - report.executiveScore / 100);

  const breakdownRows = report.scoreBreakdown
    .map(
      (d) => `
      <div class="bar-row">
        <div class="bar-head">
          <span><strong>${escapeHtml(d.label)}</strong> <small>(${d.weightPct}% weight)</small></span>
          <span><strong>${d.score}/100</strong></span>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:${d.score}%;background:${accent};"></div></div>
        <div class="bar-sub">${escapeHtml(d.summary)}</div>
      </div>`,
    )
    .join("");

  const highlightsHtml =
    report.highlights.length > 0
      ? report.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join("")
      : "<li>Initial baseline captured; complete Week 1 quick wins to unlock visibility gains.</li>";

  const risksHtml =
    report.risks.length > 0
      ? report.risks.map((r) => `<li>${escapeHtml(r)}</li>`).join("")
      : "<li>No critical local SEO risks detected across active signals.</li>";

  const keywordRows =
    report.keywords.topKeywords.length > 0
      ? report.keywords.topKeywords
          .slice(0, 8)
          .map(
            (k) => `
            <tr>
              <td>${escapeHtml(k.keyword)}</td>
              <td>${k.rank != null ? `#${k.rank}` : "Not in Top 20"}</td>
              <td>${escapeHtml(k.popularity)}</td>
            </tr>`,
          )
          .join("")
      : `<tr><td colspan="3" class="muted">No keywords tracked yet.</td></tr>`;

  const rivalRows =
    report.competitors.topRivals.length > 0
      ? report.competitors.topRivals
          .slice(0, 5)
          .map(
            (r) => `
            <tr>
              <td>${escapeHtml(r.name)}</td>
              <td>${r.authorityScore}/100</td>
              <td>${r.rating != null ? `${r.rating.toFixed(1)} ★` : "—"}</td>
              <td>${r.reviewCount}</td>
              <td><span class="pill">${escapeHtml(r.threatLevel)}</span></td>
            </tr>`,
          )
          .join("")
      : `<tr><td colspan="5" class="muted">Run Competitor Analysis to populate local rival benchmarks.</td></tr>`;

  const sprintRows =
    report.actionPlan.topPendingTasks.length > 0
      ? report.actionPlan.topPendingTasks
          .slice(0, 8)
          .map(
            (t) => `
            <tr>
              <td>Week ${t.week}</td>
              <td>${escapeHtml(t.title)}</td>
              <td>${escapeHtml(t.quadrant.replace(/_/g, " "))}</td>
              <td>${escapeHtml(t.impact)} / ${escapeHtml(t.effort)}</td>
            </tr>`,
          )
          .join("")
      : `<tr><td colspan="4" class="muted">All prioritized sprint tasks completed.</td></tr>`;

  const agencySiteHtml = report.branding.agencyWebsite
    ? `<div class="muted">${escapeHtml(report.branding.agencyWebsite)}</div>`
    : "";

  const preparedForHtml = report.branding.preparedFor
    ? `<div class="meta-chip">Prepared for: <strong>${escapeHtml(report.branding.preparedFor)}</strong></div>`
    : "";

  const execNoteHtml = report.branding.executiveNote
    ? `<section class="card note-box"><h2>Executive Note</h2><p>${escapeHtml(report.branding.executiveNote)}</p></section>`
    : "";

  const footerAttribution = report.branding.hideDepioroBranding
    ? `${escapeHtml(report.branding.agencyName)} · Confidential Client Report`
    : `${escapeHtml(report.branding.agencyName)} · Powered by DEPIORO AI`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(report.business.name)} — Local SEO Executive Report</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 32px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: #0f172a;
      background: #f8fafc;
      line-height: 1.5;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .page { max-width: 960px; margin: 0 auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden; }
    .header {
      padding: 28px 32px;
      background: linear-gradient(135deg, ${accent}, #0f172a);
      color: #fff;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 20px;
    }
    .header h1 { margin: 4px 0 0; font-size: 24px; }
    .header .eyebrow { font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.85; font-weight: 700; }
    .header .sub { font-size: 13px; opacity: 0.88; margin-top: 4px; }
    .meta-chip { margin-top: 10px; display: inline-block; background: rgba(255,255,255,0.16); padding: 4px 10px; border-radius: 999px; font-size: 12px; }
    .content { padding: 28px 32px; display: grid; gap: 20px; }
    .hero { display: grid; grid-template-columns: 160px 1fr; gap: 24px; align-items: center; padding: 20px; border: 1px solid #e2e8f0; border-radius: 14px; background: #f8fafc; }
    .ring-wrap { text-align: center; }
    .grade-pill { display: inline-block; margin-top: 6px; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; color: #fff; background: ${accent}; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
    .kpi { border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; background: #fff; }
    .kpi .k-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #64748b; font-weight: 600; }
    .kpi .k-val { font-size: 20px; font-weight: 700; margin-top: 4px; color: #0f172a; }
    .kpi .k-sub { font-size: 11px; color: #64748b; margin-top: 2px; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
    .card { border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px; background: #fff; break-inside: avoid; }
    .card h2 { margin: 0 0 12px; font-size: 15px; color: #0f172a; }
    .note-box { border-left: 4px solid ${accent}; background: #f8fafc; }
    .note-box p { margin: 0; font-size: 14px; color: #334155; white-space: pre-wrap; }
    .bar-row { margin-bottom: 12px; }
    .bar-row:last-child { margin-bottom: 0; }
    .bar-head { display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 4px; }
    .bar-head small { color: #64748b; font-weight: 400; }
    .bar-track { height: 8px; background: #e2e8f0; border-radius: 999px; overflow: hidden; }
    .bar-fill { height: 100%; border-radius: 999px; }
    .bar-sub { font-size: 11px; color: #64748b; margin-top: 3px; }
    ul { margin: 0; padding-left: 18px; font-size: 13px; color: #334155; }
    li { margin-bottom: 6px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #e2e8f0; }
    th { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #64748b; background: #f8fafc; }
    .pill { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; background: #f1f5f9; color: #334155; }
    .muted { color: #64748b; font-size: 12px; }
    .footer { padding: 16px 32px; background: #f8fafc; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; font-size: 12px; color: #64748b; }
    @media print {
      body { padding: 0; background: #fff; }
      .page { border: none; border-radius: 0; max-width: none; }
    }
    @media (max-width: 720px) {
      .hero, .kpis, .grid-2 { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <div class="page">
    <header class="header">
      <div>
        <div class="eyebrow">${escapeHtml(report.branding.agencyName)}</div>
        <h1>${escapeHtml(report.business.name)} — Local SEO Executive Report</h1>
        <div class="sub">${escapeHtml(report.branding.agencyTagline)}</div>
        ${preparedForHtml}
      </div>
      <div style="text-align:right;font-size:12px;">
        <div><strong>Generated:</strong> ${escapeHtml(dateLabel)}</div>
        ${report.business.city ? `<div>${escapeHtml(report.business.city)}</div>` : ""}
        ${report.business.category ? `<div>${escapeHtml(report.business.category)}</div>` : ""}
        ${agencySiteHtml}
      </div>
    </header>

    <main class="content">
      <section class="hero">
        <div class="ring-wrap">
          <svg width="112" height="112" viewBox="0 0 112 112" aria-label="Executive Score ${report.executiveScore} out of 100">
            <circle cx="56" cy="56" r="44" fill="none" stroke="#e2e8f0" stroke-width="10" />
            <circle cx="56" cy="56" r="44" fill="none" stroke="${accent}" stroke-width="10"
              stroke-dasharray="${circumference.toFixed(1)}"
              stroke-dashoffset="${dashOffset.toFixed(1)}"
              stroke-linecap="round"
              transform="rotate(-90 56 56)" />
            <text x="56" y="54" text-anchor="middle" font-size="24" font-weight="800" fill="#0f172a">${report.executiveScore}</text>
            <text x="56" y="70" text-anchor="middle" font-size="11" fill="#64748b">/ 100</text>
          </svg>
          <div><span class="grade-pill">Grade ${escapeHtml(report.executiveGrade)}</span></div>
        </div>
        <div>
          <div style="font-size:18px;font-weight:700;color:#0f172a;">${escapeHtml(report.executiveLabel)}</div>
          <p style="margin:6px 0 12px;font-size:13px;color:#475569;">
            Unified Local SEO performance across Google Business Profile audit, citations &amp; NAP health, JSON-LD schema readiness, neighborhood Geo-Grid SoLV, keyword rankings, and local competitive authority.
          </p>
          <div class="kpis">
            <div class="kpi">
              <div class="k-label">40-Pt Audit</div>
              <div class="k-val">${report.audit.score}/100</div>
              <div class="k-sub">${report.audit.passedChecks}/${report.audit.totalChecks} passed</div>
            </div>
            <div class="kpi">
              <div class="k-label">Geo-Grid SoLV</div>
              <div class="k-val">${report.geoGrid ? `${report.geoGrid.latestSolv}%` : "—"}</div>
              <div class="k-sub">${report.geoGrid ? `${report.geoGrid.latestGridSize}×${report.geoGrid.latestGridSize} grid` : "Not scanned"}</div>
            </div>
            <div class="kpi">
              <div class="k-label">Top-3 Keywords</div>
              <div class="k-val">${report.keywords.top3}/${report.keywords.total}</div>
              <div class="k-sub">${report.keywords.avgRank != null ? `Avg #${report.keywords.avgRank}` : "No rank data"}</div>
            </div>
            <div class="kpi">
              <div class="k-label">Sprint Progress</div>
              <div class="k-val">${report.actionPlan.completionPct}%</div>
              <div class="k-sub">${report.actionPlan.completedTasks}/${report.actionPlan.totalTasks} tasks</div>
            </div>
          </div>
        </div>
      </section>

      ${execNoteHtml}

      <section class="grid-2">
        <div class="card">
          <h2>Key Wins &amp; Highlights</h2>
          <ul>${highlightsHtml}</ul>
        </div>
        <div class="card">
          <h2>Priority Risks &amp; Gaps</h2>
          <ul>${risksHtml}</ul>
        </div>
      </section>

      <section class="card">
        <h2>6-Engine Local SEO Score Breakdown</h2>
        ${breakdownRows}
      </section>

      <section class="grid-2">
        <div class="card">
          <h2>Tracked Local Keywords</h2>
          <table>
            <thead><tr><th>Keyword</th><th>Rank</th><th>Demand</th></tr></thead>
            <tbody>${keywordRows}</tbody>
          </table>
        </div>
        <div class="card">
          <h2>Local Competitor Benchmark</h2>
          <table>
            <thead><tr><th>Business</th><th>Authority</th><th>Rating</th><th>Reviews</th><th>Threat</th></tr></thead>
            <tbody>${rivalRows}</tbody>
          </table>
        </div>
      </section>

      <section class="card">
        <h2>30-Day Priority Sprint Roadmap</h2>
        <table>
          <thead><tr><th>Week</th><th>Action Item</th><th>Quadrant</th><th>Impact / Effort</th></tr></thead>
          <tbody>${sprintRows}</tbody>
        </table>
      </section>
    </main>

    <footer class="footer">
      <span>${footerAttribution}</span>
      <span>${escapeHtml(report.business.name)} · ${escapeHtml(dateLabel)}</span>
    </footer>
  </div>
</body>
</html>`;
}

export function formatLocalSeoExecutiveReportMarkdown(report: LocalSeoExecutiveReport): string {
  const lines: string[] = [
    `# ${report.business.name} — Local SEO Executive Report`,
    `Prepared by: **${report.branding.agencyName}**${report.branding.preparedFor ? ` for **${report.branding.preparedFor}**` : ""}`,
    `Generated: ${report.generatedAt}`,
    ``,
    `## Executive Health Score: ${report.executiveScore}/100 (Grade ${report.executiveGrade} — ${report.executiveLabel})`,
    ``,
  ];

  if (report.branding.executiveNote) {
    lines.push(`> ${report.branding.executiveNote}`, ``);
  }

  lines.push(
    `## 6-Engine Score Breakdown`,
    ...report.scoreBreakdown.map((d) => `- **${d.label}** (${d.weightPct}%): **${d.score}/100** — ${d.summary}`),
    ``,
    `## Key Highlights`,
    ...(report.highlights.length > 0 ? report.highlights.map((h) => `- ${h}`) : ["- Baseline captured."]),
    ``,
    `## Priority Risks`,
    ...(report.risks.length > 0 ? report.risks.map((r) => `- ${r}`) : ["- No critical risks detected."]),
    ``,
    `## Top Pending 30-Day Sprint Actions (${report.actionPlan.completionPct}% complete)`,
    ...(report.actionPlan.topPendingTasks.length > 0
      ? report.actionPlan.topPendingTasks
          .slice(0, 8)
          .map((t) => `- [ ] **Week ${t.week}** [${t.quadrant}] ${t.title} (${t.impact} impact / ${t.effort} effort)`)
      : ["- All sprint actions completed."]),
    ``,
    report.branding.hideDepioroBranding
      ? `---`
      : `_Generated by ${report.branding.agencyName} · Powered by DEPIORO AI_`,
  );

  return lines.join("\n");
}
