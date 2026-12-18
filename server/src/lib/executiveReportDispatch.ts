/**
 * Phase 128 — Automated Weekly/Monthly Executive PDF, Email & WhatsApp Reports
 *
 * Zero-dependency report rendering & dispatch engine:
 * 1. Schedule & recipient policy normalizer (WEEKLY/MONTHLY, email & Indian E.164 WhatsApp lists,
 *    white-label agency branding & hex accent validation).
 * 2. Print/PDF-ready XSS-escaped HTML Executive Report renderer with @media print & SVG score ring.
 * 3. Email ({ subject, html, text }) & Hinglish/English WhatsApp Executive Digest renderers.
 * 4. OWASP formula-safe CSV export of report delivery history.
 */

import type { ExecutiveBiReport } from "./executiveBiDashboard.js";

export const EXEC_REPORT_RULE_TYPE = "AUTOMATED_EXECUTIVE_REPORTS";

export const EXEC_REPORT_CADENCES = ["WEEKLY", "MONTHLY"] as const;
export type ExecReportCadence = (typeof EXEC_REPORT_CADENCES)[number];

export const EXEC_REPORT_WEEKDAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] as const;
export type ExecReportWeekday = (typeof EXEC_REPORT_WEEKDAYS)[number];

export const EXEC_REPORT_LANGUAGES = ["ENGLISH", "HINGLISH"] as const;
export type ExecReportLanguage = (typeof EXEC_REPORT_LANGUAGES)[number];

export interface ExecReportDeliveryRecord {
  id: string;
  sentAt: string;
  cadence: ExecReportCadence;
  windowDays: 7 | 30 | 90;
  overallScore: number;
  grade: string;
  channels: Array<"EMAIL" | "WHATSAPP" | "PDF_HTML">;
  emailsSent: number;
  whatsappsSent: number;
  triggeredBy: "MANUAL" | "SCHEDULED";
}

export interface ExecReportConfig {
  enabled: boolean;
  cadence: ExecReportCadence;
  weeklyDay: ExecReportWeekday;
  monthlyDay: number; // 1..28
  language: ExecReportLanguage;
  emailRecipients: string[];
  whatsappRecipients: string[];
  whiteLabelName: string;
  accentHex: string;
  hideDepioroBranding: boolean;
  lastSentAt: string | null;
  history: ExecReportDeliveryRecord[];
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

function normalizePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  if (digits.length >= 10 && digits.length <= 15) return `+${digits}`;
  return null;
}

export function normalizeExecReportConfig(raw: unknown): ExecReportConfig {
  const rec = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const cadence = EXEC_REPORT_CADENCES.includes(rec.cadence as ExecReportCadence)
    ? (rec.cadence as ExecReportCadence)
    : "WEEKLY";
  const weeklyDay = EXEC_REPORT_WEEKDAYS.includes(rec.weeklyDay as ExecReportWeekday)
    ? (rec.weeklyDay as ExecReportWeekday)
    : "MON";
  const monthlyDay =
    typeof rec.monthlyDay === "number" && Number.isFinite(rec.monthlyDay)
      ? Math.max(1, Math.min(28, Math.round(rec.monthlyDay)))
      : 1;
  const language = EXEC_REPORT_LANGUAGES.includes(rec.language as ExecReportLanguage)
    ? (rec.language as ExecReportLanguage)
    : "HINGLISH";

  const emailRecipients = Array.isArray(rec.emailRecipients)
    ? Array.from(
        new Set(
          rec.emailRecipients
            .map((e) => String(e ?? "").trim().toLowerCase())
            .filter((e) => EMAIL_RE.test(e)),
        ),
      ).slice(0, 5)
    : [];

  const whatsappRecipients = Array.isArray(rec.whatsappRecipients)
    ? Array.from(
        new Set(
          rec.whatsappRecipients
            .map((p) => normalizePhone(String(p ?? "")))
            .filter((p): p is string => Boolean(p)),
        ),
      ).slice(0, 5)
    : [];

  const accentRaw = typeof rec.accentHex === "string" ? rec.accentHex.trim() : "";
  const accentHex = HEX_RE.test(accentRaw) ? accentRaw : "#7657F6";
  const whiteLabelName =
    typeof rec.whiteLabelName === "string" ? rec.whiteLabelName.trim().slice(0, 80) : "";

  const history = Array.isArray(rec.history)
    ? (rec.history as ExecReportDeliveryRecord[])
        .filter((h) => h && typeof h.id === "string")
        .slice(0, 30)
    : [];

  return {
    enabled: typeof rec.enabled === "boolean" ? rec.enabled : true,
    cadence,
    weeklyDay,
    monthlyDay,
    language,
    emailRecipients,
    whatsappRecipients,
    whiteLabelName,
    accentHex,
    hideDepioroBranding: Boolean(rec.hideDepioroBranding),
    lastSentAt: typeof rec.lastSentAt === "string" ? rec.lastSentAt : null,
    history,
  };
}

function escapeHtml(input: unknown): string {
  return String(input ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatInr(paise: number): string {
  return `₹${Math.round((paise || 0) / 100).toLocaleString("en-IN")}`;
}

export function renderExecutiveReportHtml(
  report: ExecutiveBiReport,
  opts?: { whiteLabelName?: string; accentHex?: string; hideDepioroBranding?: boolean },
): string {
  const accent = opts?.accentHex && HEX_RE.test(opts.accentHex) ? opts.accentHex : "#7657F6";
  const brandTitle = opts?.whiteLabelName?.trim()
    ? opts.whiteLabelName.trim()
    : "DEPIORO AI Executive Brief";
  const footerNote = opts?.hideDepioroBranding
    ? `Prepared for ${report.businessName}`
    : `Generated by DEPIORO AI Growth OS for ${report.businessName}`;

  const circumference = 2 * Math.PI * 36;
  const dashOffset = Math.round(circumference * (1 - report.overallScore / 100));

  const pillarRows = report.pillars
    .map(
      (p) => `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#0f172a;">${escapeHtml(p.label)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-weight:700;color:${accent};">${p.score}/100</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;">${escapeHtml(p.headlineMetric)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:12px;">${escapeHtml(p.detail)}</td>
      </tr>`,
    )
    .join("");

  const highlightsHtml = report.highlights
    .map((h) => `<li style="margin:6px 0;color:#0f172a;">${escapeHtml(h)}</li>`)
    .join("");

  const alertsHtml =
    report.alerts.length > 0
      ? report.alerts
          .map(
            (a) => `
        <li style="margin:6px 0;">
          <strong style="color:#b91c1c;">[${escapeHtml(a.severity)}] ${escapeHtml(a.title)}</strong>
          <div style="color:#475569;font-size:12px;">${escapeHtml(a.detail)}</div>
        </li>`,
          )
          .join("")
      : `<li style="color:#047857;">No critical operational bottlenecks detected in this window.</li>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(brandTitle)} — ${escapeHtml(report.businessName)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 0; padding: 24px; color: #0f172a; background: #f8fafc; }
    .sheet { max-width: 820px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden; }
    .hero { background: ${accent}; color: #ffffff; padding: 24px 28px; display: flex; justify-content: space-between; align-items: center; }
    .body { padding: 24px 28px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 20px; }
    .kpi { border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; background: #f8fafc; }
    .kpi-label { font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: 600; }
    .kpi-val { font-size: 18px; font-weight: 700; margin-top: 4px; color: #0f172a; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 13px; }
    th { text-align: left; padding: 8px 12px; background: #f1f5f9; color: #334155; font-size: 11px; text-transform: uppercase; }
    @media print { body { background: #ffffff; padding: 0; } .sheet { border: none; border-radius: 0; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="hero">
      <div>
        <div style="font-size:12px;opacity:0.9;text-transform:uppercase;letter-spacing:0.06em;">${escapeHtml(brandTitle)}</div>
        <h1 style="margin:6px 0 4px;font-size:22px;">${escapeHtml(report.businessName)}</h1>
        <div style="font-size:12px;opacity:0.9;">${report.windowDays}-Day Executive Performance Brief${report.city ? ` · ${escapeHtml(report.city)}` : ""} · ${escapeHtml(report.generatedAt.slice(0, 10))}</div>
      </div>
      <div style="text-align:center;">
        <svg width="88" height="88" viewBox="0 0 88 88" aria-label="Health Score">
          <circle cx="44" cy="44" r="36" fill="none" stroke="rgba(255,255,255,0.25)" stroke-width="8" />
          <circle cx="44" cy="44" r="36" fill="none" stroke="#ffffff" stroke-width="8" stroke-dasharray="${Math.round(circumference)}" stroke-dashoffset="${dashOffset}" transform="rotate(-90 44 44)" stroke-linecap="round" />
          <text x="44" y="42" text-anchor="middle" fill="#ffffff" font-size="18" font-weight="700">${report.overallScore}</text>
          <text x="44" y="57" text-anchor="middle" fill="#ffffff" font-size="11" font-weight="600">Grade ${escapeHtml(report.grade)}</text>
        </svg>
      </div>
    </div>
    <div class="body">
      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-label">Revenue (${report.windowDays}d)</div><div class="kpi-val">${escapeHtml(formatInr(report.kpis.revenuePaise))}</div></div>
        <div class="kpi"><div class="kpi-label">Weighted Pipeline</div><div class="kpi-val">${escapeHtml(formatInr(report.kpis.weightedPipelinePaise))}</div></div>
        <div class="kpi"><div class="kpi-label">Khata Pending</div><div class="kpi-val">${escapeHtml(formatInr(report.kpis.khataDuePaise))}</div></div>
        <div class="kpi"><div class="kpi-label">Avg Rating / Reply</div><div class="kpi-val">${report.kpis.avgRating > 0 ? `${report.kpis.avgRating.toFixed(1)}★` : "—"} · ${report.kpis.replyRatePct}%</div></div>
      </div>
      <h2 style="font-size:15px;margin:16px 0 8px;">6-Pillar Executive Scorecard</h2>
      <table>
        <thead><tr><th>Pillar</th><th>Score</th><th>Headline</th><th>Details</th></tr></thead>
        <tbody>${pillarRows}</tbody>
      </table>
      <h2 style="font-size:15px;margin:20px 0 8px;">Key Highlights</h2>
      <ul style="padding-left:18px;font-size:13px;">${highlightsHtml}</ul>
      <h2 style="font-size:15px;margin:20px 0 8px;">Priority Focus Areas</h2>
      <ul style="padding-left:18px;font-size:13px;">${alertsHtml}</ul>
      <div style="margin-top:24px;padding-top:12px;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">${escapeHtml(footerNote)}</div>
    </div>
  </div>
</body>
</html>`;
}

export function renderExecutiveReportWhatsApp(
  report: ExecutiveBiReport,
  language: ExecReportLanguage = "HINGLISH",
): string {
  const rev = formatInr(report.kpis.revenuePaise);
  const due = formatInr(report.kpis.khataDuePaise);
  const pipe = formatInr(report.kpis.weightedPipelinePaise);
  const topAlert = report.alerts[0];

  if (language === "ENGLISH") {
    return [
      `*${report.businessName} — ${report.windowDays}-Day Executive Brief*`,
      `Health Score: *${report.overallScore}/100 (Grade ${report.grade})*`,
      `• Revenue: ${rev}${report.kpis.revenueDeltaPct !== null ? ` (${report.kpis.revenueDeltaPct >= 0 ? "+" : ""}${report.kpis.revenueDeltaPct}%)` : ""}`,
      `• CRM Pipeline: ${pipe} (Win rate ${report.kpis.crmWinRatePct}%)`,
      `• Khata Dues: ${due}`,
      `• Reviews: ${report.kpis.avgRating > 0 ? `${report.kpis.avgRating.toFixed(1)}★` : "N/A"} (${report.kpis.replyRatePct}% replied)`,
      topAlert ? `Priority Action: ${topAlert.title}` : "Status: All core pillars on track.",
    ].join("\n");
  }

  return [
    `*${report.businessName} — ${report.windowDays}-Din Executive Report*`,
    `Business Health Score: *${report.overallScore}/100 (Grade ${report.grade})*`,
    `• Kul Revenue: ${rev}${report.kpis.revenueDeltaPct !== null ? ` (${report.kpis.revenueDeltaPct >= 0 ? "+" : ""}${report.kpis.revenueDeltaPct}%)` : ""}`,
    `• CRM Pipeline: ${pipe} (Win rate ${report.kpis.crmWinRatePct}%)`,
    `• Pending Khata: ${due}`,
    `• Reviews: ${report.kpis.avgRating > 0 ? `${report.kpis.avgRating.toFixed(1)}★` : "N/A"} (${report.kpis.replyRatePct}% replied)`,
    topAlert ? `Sabse Zaroori Action: ${topAlert.title}` : "Sabhi pillars healthy chal rahe hain!",
  ].join("\n");
}

export function renderExecutiveReportEmail(
  report: ExecutiveBiReport,
  opts?: { whiteLabelName?: string; accentHex?: string; hideDepioroBranding?: boolean; language?: ExecReportLanguage },
) {
  const subject = `${report.businessName} — ${report.windowDays}-Day Executive Report (${report.overallScore}/100 · Grade ${report.grade})`;
  const html = renderExecutiveReportHtml(report, opts);
  const text = renderExecutiveReportWhatsApp(report, opts?.language ?? "ENGLISH").replace(/\*/g, "");
  return { subject, html, text };
}

function csvSafeCell(value: unknown): string {
  const s = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function formatExecReportHistoryCsv(history: ExecReportDeliveryRecord[]): string {
  const header = [
    "Delivery ID",
    "Sent At",
    "Cadence",
    "Window Days",
    "Health Score",
    "Grade",
    "Channels",
    "Emails Sent",
    "WhatsApps Sent",
    "Trigger",
  ].join(",");

  const rows = history.map((h) =>
    [
      h.id,
      h.sentAt,
      h.cadence,
      h.windowDays,
      h.overallScore,
      h.grade,
      h.channels.join(" + "),
      h.emailsSent,
      h.whatsappsSent,
      h.triggeredBy,
    ]
      .map(csvSafeCell)
      .join(","),
  );
  return [header, ...rows].join("\n");
}
