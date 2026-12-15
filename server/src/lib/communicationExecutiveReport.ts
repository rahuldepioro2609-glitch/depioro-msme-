/**
 * Phase 99: Executive Communication Report & White-Label Client Export
 * Synthesizes all Stage 10 WhatsApp & Communication Engine modules (Cloud API & Templates,
 * 2-Way Inbox, Broadcast Compliance & Quiet Hours, Chatbot Flows, Transactional Triggers,
 * Multi-Channel Failover, WhatsApp Commerce, and Delivery/ROI Analytics) into a 5-pillar
 * Executive Communication Health Score (0-100) with XSS-safe print/PDF HTML and Markdown exports.
 */

import type { CommAnalyticsReport } from "./communicationAnalytics.js";

export interface CommReportBranding {
  agencyName: string;
  accentColor: string;
  executiveNote: string;
  hideDepioroBranding: boolean;
}

export interface CommPillarScore {
  key: string;
  label: string;
  score: number;
  maxScore: number;
  pct: number;
  summary: string;
}

export interface CommExecutiveReportInput {
  businessName: string;
  city: string | null;
  windowDays: number;
  connectionState: string;
  tokenEncrypted: boolean;
  webhookScore: number;
  approvedTemplatesCount: number;
  totalTemplatesCount: number;
  inboxTotalThreads: number;
  inboxOpenThreads: number;
  inboxRepliedThreads: number;
  inboxActive24hWindows: number;
  complianceScore: number;
  optOutCount: number;
  chatbotEnabled: boolean;
  activeChatbotFlows: number;
  activeTransactionalTriggers: number;
  fallbackEnabled: boolean;
  fallbackMode: string;
  commerceReadinessScore: number;
  commerceUpiConfigured: boolean;
  analytics: CommAnalyticsReport;
  branding?: Partial<CommReportBranding>;
  generatedAt?: Date;
}

export interface CommExecutiveReport {
  generatedAt: string;
  businessName: string;
  city: string | null;
  windowDays: number;
  overallScore: number;
  grade: "A+" | "A" | "B" | "C" | "D";
  pillars: CommPillarScore[];
  kpis: {
    totalOutbound: number;
    deliveryRatePct: number;
    replyRatePct: number;
    attributedRevenuePaise: number;
    estimatedSpendPaise: number;
    roiMultiple: number;
    complianceScore: number;
    optOutCount: number;
    activeChatbotFlows: number;
    activeTransactionalTriggers: number;
    commerceReadinessScore: number;
    inboxActive24hWindows: number;
  };
  channels: CommAnalyticsReport["byChannel"];
  topCampaigns: CommAnalyticsReport["campaignRoi"];
  highlights: string[];
  risks: string[];
  nextActions: string[];
  branding: CommReportBranding;
}

export function normalizeCommReportBranding(
  raw?: Partial<CommReportBranding> | null,
): CommReportBranding {
  const agencyName =
    typeof raw?.agencyName === "string" && raw.agencyName.trim()
      ? raw.agencyName.trim().slice(0, 64)
      : "DEPIORO AI";
  const rawColor = typeof raw?.accentColor === "string" ? raw.accentColor.trim() : "";
  const accentColor = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor : "#128C7E";
  const executiveNote =
    typeof raw?.executiveNote === "string" ? raw.executiveNote.trim().slice(0, 400) : "";
  const hideDepioroBranding = Boolean(raw?.hideDepioroBranding);
  return { agencyName, accentColor, executiveNote, hideDepioroBranding };
}

function gradeOf(score: number): CommExecutiveReport["grade"] {
  if (score >= 90) return "A+";
  if (score >= 80) return "A";
  if (score >= 65) return "B";
  if (score >= 50) return "C";
  return "D";
}

function formatInr(paise: number): string {
  const rupees = Math.round(paise) / 100;
  return `₹${rupees.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export function buildCommExecutiveReport(
  input: CommExecutiveReportInput,
): CommExecutiveReport {
  const generatedAt = (input.generatedAt ?? new Date()).toISOString();
  const branding = normalizeCommReportBranding(input.branding);
  const { analytics } = input;
  const k = analytics.summary;

  // Pillar 1: Cloud API, Webhook Security & Templates (20 pts)
  let p1 = 0;
  if (input.connectionState === "CONNECTED" || input.connectionState === "MOCK_READY") p1 += 7;
  else if (input.connectionState === "DEGRADED") p1 += 3;
  if (input.tokenEncrypted) p1 += 4;
  p1 += Math.min(5, Math.round((Math.max(0, Math.min(100, input.webhookScore)) / 100) * 5));
  p1 += input.approvedTemplatesCount >= 2 ? 4 : input.totalTemplatesCount >= 1 ? 2 : 0;
  p1 = Math.min(20, p1);

  // Pillar 2: Delivery & Multi-Channel Failover Reliability (20 pts)
  const delivPts =
    k.totalOutbound === 0
      ? 10
      : Math.min(12, Math.round((Math.max(0, Math.min(100, k.deliveryRatePct)) / 100) * 12));
  const failoverPts = input.fallbackEnabled ? 6 : 2;
  const failureRatePct = k.totalOutbound > 0 ? (k.failedCount / k.totalOutbound) * 100 : 0;
  const stabilityPts = failureRatePct <= 5 ? 2 : failureRatePct <= 15 ? 1 : 0;
  const p2 = Math.min(20, delivPts + failoverPts + stabilityPts);

  // Pillar 3: 2-Way Inbox, Chatbot & Transactional Automation (20 pts)
  const inboxReplyRate =
    input.inboxTotalThreads > 0
      ? Math.round((input.inboxRepliedThreads / input.inboxTotalThreads) * 100)
      : 100;
  const inboxPts =
    input.inboxTotalThreads === 0 ? 5 : Math.min(8, Math.round((inboxReplyRate / 100) * 8));
  const botPts =
    input.chatbotEnabled && input.activeChatbotFlows >= 2
      ? 6
      : input.chatbotEnabled && input.activeChatbotFlows >= 1
        ? 4
        : 0;
  const trigPts =
    input.activeTransactionalTriggers >= 3
      ? 6
      : input.activeTransactionalTriggers >= 1
        ? 3
        : 0;
  const p3 = Math.min(20, inboxPts + botPts + trigPts);

  // Pillar 4: Opt-Out Compliance & Quiet-Hours Hygiene (20 pts)
  const p4 = Math.min(
    20,
    Math.round((Math.max(0, Math.min(100, input.complianceScore)) / 100) * 20),
  );

  // Pillar 5: WhatsApp Commerce & Broadcast ROI (20 pts)
  const commercePts = Math.min(
    10,
    Math.round((Math.max(0, Math.min(100, input.commerceReadinessScore)) / 100) * 10),
  );
  const replyEngagePts =
    k.replyRatePct >= 15 ? 5 : k.replyRatePct >= 5 ? 3 : k.replyRatePct > 0 ? 1 : 0;
  const roiPts =
    k.attributedRevenuePaise > 0 && k.roiMultiple >= 5
      ? 5
      : k.attributedRevenuePaise > 0
        ? 3
        : 0;
  const p5 = Math.min(20, commercePts + replyEngagePts + roiPts);

  const pillars: CommPillarScore[] = [
    {
      key: "cloud",
      label: "Cloud API, Security & Templates",
      score: p1,
      maxScore: 20,
      pct: Math.round((p1 / 20) * 100),
      summary: `${input.connectionState} · ${input.tokenEncrypted ? "AES-256-GCM token" : "Platform mode"} · ${input.approvedTemplatesCount}/${input.totalTemplatesCount} approved templates`,
    },
    {
      key: "delivery",
      label: "Delivery & Failover Reliability",
      score: p2,
      maxScore: 20,
      pct: Math.round((p2 / 20) * 100),
      summary: `${k.deliveryRatePct}% delivery across ${k.totalOutbound.toLocaleString("en-IN")} msgs · Failover ${input.fallbackEnabled ? input.fallbackMode : "OFF"}`,
    },
    {
      key: "automation",
      label: "Inbox, Chatbot & Auto-Alerts",
      score: p3,
      maxScore: 20,
      pct: Math.round((p3 / 20) * 100),
      summary: `${inboxReplyRate}% inbox reply · ${input.activeChatbotFlows} bot flows · ${input.activeTransactionalTriggers} auto-alerts`,
    },
    {
      key: "compliance",
      label: "Consent & Quiet-Hours Compliance",
      score: p4,
      maxScore: 20,
      pct: Math.round((p4 / 20) * 100),
      summary: `${input.complianceScore}/100 compliance score · ${input.optOutCount} STOP opt-outs suppressed`,
    },
    {
      key: "commerce_roi",
      label: "WhatsApp Commerce & Broadcast ROI",
      score: p5,
      maxScore: 20,
      pct: Math.round((p5 / 20) * 100),
      summary: `${input.commerceReadinessScore}/100 catalog readiness · ${formatInr(k.attributedRevenuePaise)} attributed (${k.roiMultiple}x ROAS)`,
    },
  ];

  const overallScore = Math.min(100, pillars.reduce((s, p) => s + p.score, 0));

  const highlights: string[] = [];
  const risks: string[] = [];
  const nextActions: string[] = [];

  if (k.totalOutbound > 0 && k.deliveryRatePct >= 90) {
    highlights.push(
      `Strong ${k.deliveryRatePct}% delivery rate across ${k.totalOutbound.toLocaleString("en-IN")} outbound messages in the last ${input.windowDays} days.`,
    );
  } else if (k.totalOutbound > 0 && k.deliveryRatePct < 85) {
    risks.push(
      `Delivery rate dropped to ${k.deliveryRatePct}% (${k.failedCount} failed messages in ${input.windowDays}d).`,
    );
    nextActions.push(
      "Enable Multi-Channel Failover (WhatsApp → SMS → Voice) and audit invalid customer phone numbers.",
    );
  }

  if (k.attributedRevenuePaise > 0) {
    highlights.push(
      `${formatInr(k.attributedRevenuePaise)} in attributed order revenue from WhatsApp broadcasts (${k.roiMultiple}x ROAS).`,
    );
  } else {
    nextActions.push(
      "Launch a segmented WhatsApp broadcast with Click-to-WhatsApp product cards and UPI cart links to drive attributable orders.",
    );
  }

  if (input.complianceScore >= 85) {
    highlights.push(
      `High compliance hygiene (${input.complianceScore}/100) with STOP opt-out suppression and IST quiet hours active.`,
    );
  } else {
    risks.push(
      `Compliance posture is ${input.complianceScore}/100 — unguarded broadcasts risk Meta template quality blocks.`,
    );
    nextActions.push(
      "Enable STOP/START opt-out enforcement, 21:00–09:00 IST quiet hours, and weekly frequency caps in Segments & Compliance.",
    );
  }

  if (input.activeChatbotFlows >= 2 && input.activeTransactionalTriggers >= 2) {
    highlights.push(
      `Automation active: ${input.activeChatbotFlows} chatbot flows and ${input.activeTransactionalTriggers} transactional alerts handling customer updates 24/7.`,
    );
  } else {
    nextActions.push(
      "Seed starter Indian MSME chatbot flows and enable Order/Invoice/Khata transactional auto-alerts.",
    );
  }

  if (!input.commerceUpiConfigured) {
    nextActions.push(
      "Add your business UPI ID (VPA) in Catalog & Carts so quick-order WhatsApp carts include instant UPI payment links.",
    );
  }

  if (!input.fallbackEnabled) {
    risks.push("Multi-channel failover is disabled — failed WhatsApp alerts are not cascading to SMS/Voice.");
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
      totalOutbound: k.totalOutbound,
      deliveryRatePct: k.deliveryRatePct,
      replyRatePct: k.replyRatePct,
      attributedRevenuePaise: k.attributedRevenuePaise,
      estimatedSpendPaise: k.estimatedSpendPaise,
      roiMultiple: k.roiMultiple,
      complianceScore: input.complianceScore,
      optOutCount: input.optOutCount,
      activeChatbotFlows: input.activeChatbotFlows,
      activeTransactionalTriggers: input.activeTransactionalTriggers,
      commerceReadinessScore: input.commerceReadinessScore,
      inboxActive24hWindows: input.inboxActive24hWindows,
    },
    channels: analytics.byChannel,
    topCampaigns: analytics.campaignRoi.slice(0, 6),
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
export function renderCommExecutiveReportHtml(report: CommExecutiveReport): string {
  const { branding } = report;
  const accent = escapeHtml(branding.accentColor);
  const title = `${escapeHtml(report.businessName)} — Executive Communication Report (${report.windowDays}d)`;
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

  const channelRows = report.channels.length
    ? report.channels
        .map(
          (c) => `
      <tr>
        <td><strong>${escapeHtml(c.channel)}</strong></td>
        <td>${c.sent.toLocaleString("en-IN")}</td>
        <td>${c.failed.toLocaleString("en-IN")}</td>
        <td>${c.deliveryRatePct}%</td>
        <td>${formatInr(c.estimatedSpendPaise)}</td>
      </tr>`,
        )
        .join("")
    : `<tr><td colspan="5" class="muted">No multi-channel outbound messages recorded in this window yet.</td></tr>`;

  const campaignRows = report.topCampaigns.length
    ? report.topCampaigns
        .map(
          (c) => `
      <tr>
        <td>${escapeHtml(c.name)}</td>
        <td>${escapeHtml(c.channel)}</td>
        <td>${c.sentCount.toLocaleString("en-IN")}</td>
        <td>${c.attributedOrders}</td>
        <td><strong>${formatInr(c.attributedRevenuePaise)}</strong></td>
        <td>${c.roiMultiple}x</td>
      </tr>`,
        )
        .join("")
    : `<tr><td colspan="6" class="muted">No broadcast campaigns recorded in this window yet.</td></tr>`;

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
        <div class="brand">${escapeHtml(branding.agencyName)} · Communication Executive Report</div>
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
      <div class="kpi"><div class="muted">Delivery Rate</div><div class="val">${report.kpis.deliveryRatePct}%</div></div>
      <div class="kpi"><div class="muted">Reply Rate</div><div class="val">${report.kpis.replyRatePct}%</div></div>
      <div class="kpi"><div class="muted">Attributed Revenue</div><div class="val">${formatInr(report.kpis.attributedRevenuePaise)}</div></div>
      <div class="kpi"><div class="muted">Compliance Score</div><div class="val">${report.kpis.complianceScore}/100</div></div>
    </div>

    <h2>5-Pillar Communication Health Scorecard</h2>
    ${pillarRows}

    <h2>Channel Delivery & Cost Breakdown</h2>
    <table>
      <thead><tr><th>Channel</th><th>Sent</th><th>Failed</th><th>Delivery %</th><th>Est. Spend</th></tr></thead>
      <tbody>${channelRows}</tbody>
    </table>

    <h2>Broadcast Campaign ROI Attribution</h2>
    <table>
      <thead><tr><th>Campaign</th><th>Channel</th><th>Sent</th><th>Orders</th><th>Attributed Revenue</th><th>ROAS</th></tr></thead>
      <tbody>${campaignRows}</tbody>
    </table>

    <h2>Key Highlights</h2>
    ${listHtml(report.highlights, "Send messages and run automations to generate highlights.")}

    <h2>Risks & Priority Next Actions</h2>
    ${listHtml([...report.risks, ...report.nextActions], "All communication pillars are healthy.")}

    <div class="footer">
      <span>Prepared by ${escapeHtml(branding.agencyName)}</span>
      <span>${branding.hideDepioroBranding ? "Confidential Client Report" : "Powered by DEPIORO AI Growth OS"}</span>
    </div>
  </div>
</body>
</html>`;
}

/** Structured Markdown export for WhatsApp, Slack, or Notion sharing. */
export function formatCommExecutiveReportMarkdown(report: CommExecutiveReport): string {
  const lines: string[] = [
    `# ${report.businessName} — Executive Communication Report (${report.windowDays}d)`,
    `> Prepared by **${report.branding.agencyName}** · Generated ${report.generatedAt.slice(0, 10)}`,
    "",
    `**Overall Communication Health Score:** ${report.overallScore}/100 (Grade **${report.grade}**)`,
    "",
  ];

  if (report.branding.executiveNote) {
    lines.push(`**Executive Note:** ${report.branding.executiveNote}`, "");
  }

  lines.push(
    "## Key Metrics",
    `- Outbound Messages: ${report.kpis.totalOutbound.toLocaleString("en-IN")} (${report.kpis.deliveryRatePct}% delivered)`,
    `- Customer Reply Rate: ${report.kpis.replyRatePct}% (${report.kpis.inboxActive24hWindows} open 24h windows)`,
    `- Attributed Broadcast Revenue: ${formatInr(report.kpis.attributedRevenuePaise)} (${report.kpis.roiMultiple}x ROAS vs ${formatInr(report.kpis.estimatedSpendPaise)} spend)`,
    `- Compliance Score: ${report.kpis.complianceScore}/100 (${report.kpis.optOutCount} STOP opt-outs suppressed)`,
    `- Automation Active: ${report.kpis.activeChatbotFlows} chatbot flows · ${report.kpis.activeTransactionalTriggers} transactional triggers`,
    `- WhatsApp Commerce Readiness: ${report.kpis.commerceReadinessScore}/100`,
    "",
    "## 5-Pillar Scorecard",
    ...report.pillars.map((p) => `- **${p.label}**: ${p.score}/${p.maxScore} (${p.pct}%) — ${p.summary}`),
    "",
    "## Highlights",
    ...(report.highlights.length ? report.highlights.map((h) => `- ${h}`) : ["- None recorded yet."]),
    "",
    "## Risks & Next Actions",
    ...(report.risks.length || report.nextActions.length
      ? [...report.risks, ...report.nextActions].map((a) => `- ${a}`)
      : ["- All communication pillars are healthy."]),
  );

  return lines.join("\n");
}
