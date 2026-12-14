/**
 * Phase 89: Social Media Executive Report & White-Label Client Export
 * Synthesizes all Stage 09 Social Publishing engines (Meta Security, Queue, Calendar/Formats,
 * Inbox, Performance Analytics, Evergreen Recycling, and Hashtag/A/B Benchmarks) into a
 * 5-pillar Executive Score (0-100) with XSS-safe print/PDF HTML and Markdown exporters.
 */

export interface SocialReportBranding {
  agencyName: string;
  accentColor: string;
  executiveNote: string;
  hideDepioroBranding: boolean;
}

export interface SocialPillarScore {
  key: string;
  label: string;
  score: number;
  maxScore: number;
  pct: number;
  summary: string;
}

export interface SocialExecutiveReportInput {
  businessName: string;
  city: string | null;
  windowDays: number;
  tokenEncrypted: boolean;
  facebookConnected: boolean;
  instagramConnected: boolean;
  publishedCount: number;
  scheduledCount: number;
  failedCount: number;
  totalReach: number;
  totalEngagements: number;
  avgEngagementRatePct: number;
  reachDeltaPct: number;
  inboxTotal: number;
  inboxReplied: number;
  inboxHighIntentLeads: number;
  evergreenEnabled: boolean;
  evergreenRecycledCount: number;
  topHashtag: string | null;
  abExperimentsCount: number;
  topPosts: Array<{
    headline: string;
    format: string;
    reach: number;
    engagements: number;
    engagementRatePct: number;
  }>;
  branding?: Partial<SocialReportBranding>;
  generatedAt?: Date;
}

export interface SocialExecutiveReport {
  generatedAt: string;
  businessName: string;
  city: string | null;
  windowDays: number;
  overallScore: number;
  grade: "A+" | "A" | "B" | "C" | "D";
  pillars: SocialPillarScore[];
  kpis: {
    publishedCount: number;
    scheduledCount: number;
    failedCount: number;
    totalReach: number;
    totalEngagements: number;
    avgEngagementRatePct: number;
    reachDeltaPct: number;
    inboxResponseRatePct: number;
    inboxHighIntentLeads: number;
    evergreenRecycledCount: number;
  };
  topPosts: SocialExecutiveReportInput["topPosts"];
  highlights: string[];
  risks: string[];
  nextActions: string[];
  branding: SocialReportBranding;
}

export function normalizeSocialReportBranding(raw?: Partial<SocialReportBranding> | null): SocialReportBranding {
  const agencyName =
    typeof raw?.agencyName === "string" && raw.agencyName.trim()
      ? raw.agencyName.trim().slice(0, 64)
      : "DEPIORO AI";
  const rawColor = typeof raw?.accentColor === "string" ? raw.accentColor.trim() : "";
  const accentColor = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor : "#7657F6";
  const executiveNote =
    typeof raw?.executiveNote === "string" ? raw.executiveNote.trim().slice(0, 400) : "";
  const hideDepioroBranding = Boolean(raw?.hideDepioroBranding);
  return { agencyName, accentColor, executiveNote, hideDepioroBranding };
}

function gradeOf(score: number): SocialExecutiveReport["grade"] {
  if (score >= 90) return "A+";
  if (score >= 80) return "A";
  if (score >= 65) return "B";
  if (score >= 50) return "C";
  return "D";
}

export function buildSocialExecutiveReport(input: SocialExecutiveReportInput): SocialExecutiveReport {
  const generatedAt = (input.generatedAt ?? new Date()).toISOString();
  const branding = normalizeSocialReportBranding(input.branding);

  // Pillar 1: Meta Connection & Token Security (20 pts)
  let p1 = 0;
  if (input.tokenEncrypted) p1 += 8;
  if (input.facebookConnected) p1 += 6;
  if (input.instagramConnected) p1 += 6;

  // Pillar 2: Publishing Cadence & Queue Reliability (20 pts)
  const targetPosts = input.windowDays <= 7 ? 3 : input.windowDays <= 30 ? 8 : 20;
  const cadencePts = Math.min(10, Math.round((input.publishedCount / targetPosts) * 10));
  const queueHealthPts = input.failedCount === 0 ? 6 : input.failedCount <= 2 ? 3 : 0;
  const pipelinePts = input.scheduledCount >= 2 ? 4 : input.scheduledCount >= 1 ? 2 : 0;
  const p2 = Math.min(20, cadencePts + queueHealthPts + pipelinePts);

  // Pillar 3: Reach & Engagement Performance (25 pts)
  const erPts = Math.min(15, Math.round((input.avgEngagementRatePct / 5) * 15));
  const reachPts = input.totalReach >= 2000 ? 6 : input.totalReach >= 500 ? 4 : input.totalReach > 0 ? 2 : 0;
  const momentumPts = input.reachDeltaPct >= 10 ? 4 : input.reachDeltaPct >= 0 ? 2 : 0;
  const p3 = Math.min(25, erPts + reachPts + momentumPts);

  // Pillar 4: Inbox Responsiveness & Lead Triage (20 pts)
  const inboxResponseRatePct =
    input.inboxTotal > 0 ? Math.round((input.inboxReplied / input.inboxTotal) * 100) : 100;
  const p4 =
    input.inboxTotal === 0
      ? 14
      : Math.min(20, Math.round((inboxResponseRatePct / 100) * 16) + (input.inboxHighIntentLeads > 0 ? 4 : 2));

  // Pillar 5: Evergreen, Bio & Optimization Maturity (15 pts)
  let p5 = 0;
  if (input.evergreenEnabled) p5 += 5;
  if (input.evergreenRecycledCount > 0) p5 += 4;
  if (input.topHashtag) p5 += 3;
  if (input.abExperimentsCount > 0) p5 += 3;

  const pillars: SocialPillarScore[] = [
    {
      key: "connection",
      label: "Meta Security & Channel Links",
      score: p1,
      maxScore: 20,
      pct: Math.round((p1 / 20) * 100),
      summary: `${input.tokenEncrypted ? "AES-256-GCM encrypted" : "Not encrypted"} · FB ${input.facebookConnected ? "ON" : "OFF"} · IG ${input.instagramConnected ? "ON" : "OFF"}`,
    },
    {
      key: "cadence",
      label: "Publishing Cadence & Queue",
      score: p2,
      maxScore: 20,
      pct: Math.round((p2 / 20) * 100),
      summary: `${input.publishedCount} published · ${input.scheduledCount} queued · ${input.failedCount} failed`,
    },
    {
      key: "performance",
      label: "Reach & Engagement ROI",
      score: p3,
      maxScore: 25,
      pct: Math.round((p3 / 25) * 100),
      summary: `${input.totalReach.toLocaleString("en-IN")} reach · ${input.avgEngagementRatePct}% avg ER (${input.reachDeltaPct >= 0 ? "+" : ""}${input.reachDeltaPct}%)`,
    },
    {
      key: "inbox",
      label: "Social Inbox & Lead Triage",
      score: p4,
      maxScore: 20,
      pct: Math.round((p4 / 20) * 100),
      summary: `${inboxResponseRatePct}% reply rate · ${input.inboxHighIntentLeads} buyer leads`,
    },
    {
      key: "optimization",
      label: "Evergreen & Optimization",
      score: p5,
      maxScore: 15,
      pct: Math.round((p5 / 15) * 100),
      summary: `${input.evergreenRecycledCount} recycled · ${input.abExperimentsCount} A/B tests${input.topHashtag ? ` · Top ${input.topHashtag}` : ""}`,
    },
  ];

  const overallScore = Math.min(100, pillars.reduce((s, p) => s + p.score, 0));

  const highlights: string[] = [];
  const risks: string[] = [];
  const nextActions: string[] = [];

  if (input.tokenEncrypted && input.facebookConnected && input.instagramConnected) {
    highlights.push("Both Facebook Page and Instagram Business accounts are linked with AES-256-GCM token encryption.");
  } else {
    risks.push("Incomplete Meta channel connection — link both Facebook Page and Instagram Business accounts for full cross-posting.");
    nextActions.push("Connect missing Meta channels in AI Settings → Meta Graph OAuth.");
  }

  if (input.avgEngagementRatePct >= 4) {
    highlights.push(`Strong average engagement rate of ${input.avgEngagementRatePct}% across ${input.totalReach.toLocaleString("en-IN")} total reach.`);
  } else {
    nextActions.push("Increase Reels and Carousel mix and run Hook A/B experiments to push engagement rate above 4%.");
  }

  if (input.failedCount > 0) {
    risks.push(`${input.failedCount} failed post${input.failedCount > 1 ? "s" : ""} sitting in the publishing queue.`);
    nextActions.push("Review failed queue items and trigger 1-click Retry after resolving pre-flight warnings.");
  }

  if (input.inboxTotal > 0 && inboxResponseRatePct < 80) {
    risks.push(`Social comment reply rate is ${inboxResponseRatePct}% with ${input.inboxHighIntentLeads} buyer inquiries.`);
    nextActions.push("Use AI Reply Drafts in the Social Engagement Inbox to reply to open price & order comments.");
  } else if (input.inboxTotal > 0) {
    highlights.push(`Healthy ${inboxResponseRatePct}% comment response rate across Facebook & Instagram.`);
  }

  if (input.evergreenRecycledCount === 0) {
    nextActions.push("Recycle top-performing non-seasonal posts via Evergreen Recycling to maintain consistent weekly cadence.");
  } else {
    highlights.push(`${input.evergreenRecycledCount} evergreen post${input.evergreenRecycledCount > 1 ? "s" : ""} recycled to sustain reach automatically.`);
  }

  return {
    generatedAt,
    businessName: input.businessName,
    city: input.city,
    windowDays: input.windowDays,
    overallScore,
    grade: gradeOf(overallScore),
    pillars,
    kpis: {
      publishedCount: input.publishedCount,
      scheduledCount: input.scheduledCount,
      failedCount: input.failedCount,
      totalReach: input.totalReach,
      totalEngagements: input.totalEngagements,
      avgEngagementRatePct: input.avgEngagementRatePct,
      reachDeltaPct: input.reachDeltaPct,
      inboxResponseRatePct,
      inboxHighIntentLeads: input.inboxHighIntentLeads,
      evergreenRecycledCount: input.evergreenRecycledCount,
    },
    topPosts: input.topPosts.slice(0, 5),
    highlights,
    risks,
    nextActions,
    branding,
  };
}

function escapeHtml(raw: string): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** XSS-safe, print/PDF-ready white-label HTML report renderer. */
export function renderSocialExecutiveReportHtml(report: SocialExecutiveReport): string {
  const { branding } = report;
  const accent = escapeHtml(branding.accentColor);
  const title = `${escapeHtml(report.businessName)} — Social Media Executive Report (${report.windowDays}d)`;
  const dashOffset = Math.round(251.2 * (1 - report.overallScore / 100));

  const pillarRows = report.pillars
    .map(
      (p) => `
      <div class="pillar">
        <div class="pillar-head">
          <strong>${escapeHtml(p.label)}</strong>
          <span>${p.score}/${p.maxScore} (${p.pct}%)</span>
        </div>
        <div class="bar"><div class="bar-fill" style="width:${p.pct}%;background:${accent}"></div></div>
        <div class="muted">${escapeHtml(p.summary)}</div>
      </div>`,
    )
    .join("");

  const topPostRows = report.topPosts.length
    ? report.topPosts
        .map(
          (p) => `
      <tr>
        <td>${escapeHtml(p.headline)}</td>
        <td>${escapeHtml(p.format)}</td>
        <td>${p.reach.toLocaleString("en-IN")}</td>
        <td>${p.engagements.toLocaleString("en-IN")}</td>
        <td><strong>${p.engagementRatePct}%</strong></td>
      </tr>`,
        )
        .join("")
    : `<tr><td colspan="5" class="muted">No published posts with synced metrics in this window yet.</td></tr>`;

  const listHtml = (items: string[], empty: string) =>
    items.length
      ? `<ul>${items.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>`
      : `<p class="muted">${escapeHtml(empty)}</p>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${title}</title>
<style>
  body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#0f172a;margin:0;padding:28px;background:#f8fafc}
  .sheet{max-width:860px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:32px}
  .header{display:flex;justify-content:space-between;align-items:center;gap:20px;border-bottom:2px solid #f1f5f9;padding-bottom:20px}
  .brand{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:${accent}}
  h1{margin:6px 0 4px;font-size:22px}
  h2{font-size:15px;margin:24px 0 10px;color:#1e293b;border-left:3px solid ${accent};padding-left:10px}
  .muted{color:#64748b;font-size:12px}
  .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-top:20px}
  .kpi{border:1px solid #e2e8f0;border-radius:12px;padding:12px;background:#f8fafc}
  .kpi .val{font-size:20px;font-weight:700;margin-top:4px}
  .pillar{margin-bottom:12px}
  .pillar-head{display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px}
  .bar{height:8px;background:#e2e8f0;border-radius:999px;overflow:hidden;margin-bottom:4px}
  .bar-fill{height:100%;border-radius:999px}
  table{width:100%;border-collapse:collapse;font-size:12px;margin-top:8px}
  th,td{border-bottom:1px solid #e2e8f0;padding:8px;text-align:left}
  th{background:#f8fafc;color:#475569}
  ul{margin:6px 0;padding-left:18px;font-size:13px;line-height:1.55}
  .note{background:#f8fafc;border-left:3px solid ${accent};padding:12px;border-radius:8px;font-size:13px;margin-top:14px}
  .footer{margin-top:28px;padding-top:12px;border-top:1px solid #e2e8f0;display:flex;justify-content:space-between;font-size:11px;color:#64748b}
  @media print{body{background:#fff;padding:0}.sheet{border:none;border-radius:0;padding:0}}
</style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <div class="brand">${escapeHtml(branding.agencyName)} · Social Executive Report</div>
        <h1>${escapeHtml(report.businessName)}${report.city ? ` (${escapeHtml(report.city)})` : ""}</h1>
        <div class="muted">Window: Last ${report.windowDays} days · Generated ${escapeHtml(report.generatedAt.slice(0, 10))}</div>
      </div>
      <div style="text-align:center">
        <svg width="96" height="96" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="40" fill="none" stroke="#e2e8f0" stroke-width="10"/>
          <circle cx="50" cy="50" r="40" fill="none" stroke="${accent}" stroke-width="10"
            stroke-dasharray="251.2" stroke-dashoffset="${dashOffset}" stroke-linecap="round"
            transform="rotate(-90 50 50)"/>
          <text x="50" y="48" text-anchor="middle" font-size="22" font-weight="700" fill="#0f172a">${report.overallScore}</text>
          <text x="50" y="65" text-anchor="middle" font-size="12" font-weight="600" fill="${accent}">Grade ${escapeHtml(report.grade)}</text>
        </svg>
      </div>
    </div>

    ${branding.executiveNote ? `<div class="note"><strong>Executive Note:</strong> ${escapeHtml(branding.executiveNote)}</div>` : ""}

    <div class="kpis">
      <div class="kpi"><div class="muted">Total Reach</div><div class="val">${report.kpis.totalReach.toLocaleString("en-IN")}</div></div>
      <div class="kpi"><div class="muted">Avg Engagement Rate</div><div class="val">${report.kpis.avgEngagementRatePct}%</div></div>
      <div class="kpi"><div class="muted">Published / Queued</div><div class="val">${report.kpis.publishedCount} / ${report.kpis.scheduledCount}</div></div>
      <div class="kpi"><div class="muted">Inbox Reply Rate</div><div class="val">${report.kpis.inboxResponseRatePct}%</div></div>
    </div>

    <h2>5-Pillar Social Health Scorecard</h2>
    ${pillarRows}

    <h2>Top Performing Posts</h2>
    <table>
      <thead><tr><th>Post</th><th>Format</th><th>Reach</th><th>Engagements</th><th>ER %</th></tr></thead>
      <tbody>${topPostRows}</tbody>
    </table>

    <h2>Key Highlights</h2>
    ${listHtml(report.highlights, "Publish and sync metrics to generate highlights.")}

    <h2>Risks & Priority Next Actions</h2>
    ${listHtml([...report.risks, ...report.nextActions], "All social publishing pillars are healthy.")}

    <div class="footer">
      <span>Prepared by ${escapeHtml(branding.agencyName)}</span>
      <span>${branding.hideDepioroBranding ? "Confidential Client Report" : "Powered by DEPIORO AI Growth OS"}</span>
    </div>
  </div>
</body>
</html>`;
}

/** Structured Markdown export for WhatsApp, Slack, or Notion sharing. */
export function formatSocialExecutiveReportMarkdown(report: SocialExecutiveReport): string {
  const lines: string[] = [
    `# ${report.businessName} — Social Media Executive Report (${report.windowDays}d)`,
    `> Prepared by **${report.branding.agencyName}** · Generated ${report.generatedAt.slice(0, 10)}`,
    "",
    `**Overall Social Health Score:** ${report.overallScore}/100 (Grade **${report.grade}**)`,
    "",
  ];

  if (report.branding.executiveNote) {
    lines.push(`**Executive Note:** ${report.branding.executiveNote}`, "");
  }

  lines.push(
    "## Key Metrics",
    `- Total Reach: ${report.kpis.totalReach.toLocaleString("en-IN")} (${report.kpis.reachDeltaPct >= 0 ? "+" : ""}${report.kpis.reachDeltaPct}%)`,
    `- Total Engagements: ${report.kpis.totalEngagements.toLocaleString("en-IN")} (${report.kpis.avgEngagementRatePct}% avg ER)`,
    `- Posts Published / Queued / Failed: ${report.kpis.publishedCount} / ${report.kpis.scheduledCount} / ${report.kpis.failedCount}`,
    `- Inbox Reply Rate: ${report.kpis.inboxResponseRatePct}% (${report.kpis.inboxHighIntentLeads} buyer leads)`,
    `- Evergreen Recycled Posts: ${report.kpis.evergreenRecycledCount}`,
    "",
    "## 5-Pillar Scorecard",
    ...report.pillars.map((p) => `- **${p.label}**: ${p.score}/${p.maxScore} (${p.pct}%) — ${p.summary}`),
    "",
    "## Highlights",
    ...(report.highlights.length ? report.highlights.map((h) => `- ${h}`) : ["- None recorded yet."]),
    "",
    "## Next Actions",
    ...(report.nextActions.length ? report.nextActions.map((a) => `- ${a}`) : ["- Keep current publishing cadence."]),
  );

  return lines.join("\n");
}
