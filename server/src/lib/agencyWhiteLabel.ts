/**
 * Phase 143 — White-Label Branding Engine (Logo, Colors, Email Sender, Branded PDFs)
 */

export const AGENCY_WHITE_LABEL_RULE_TYPE = "AGENCY_WHITE_LABEL_BRANDING";

export const WHITE_LABEL_SURFACE_THEMES = ["LIGHT", "SLATE", "WARM"] as const;
export type WhiteLabelSurfaceTheme = (typeof WHITE_LABEL_SURFACE_THEMES)[number];

export const WHITE_LABEL_PDF_STYLES = ["EXECUTIVE_BANNER", "MINIMAL_CLEAN", "DARK_HEADER"] as const;
export type WhiteLabelPdfStyle = (typeof WHITE_LABEL_PDF_STYLES)[number];

export interface WhiteLabelBrandingConfig {
  enabled: boolean;
  brandName: string;
  tagline: string;
  logoUrl: string;
  faviconUrl: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  surfaceTheme: WhiteLabelSurfaceTheme;
  hideDepioroBranding: boolean;
  emailSenderName: string;
  emailSenderAddress: string;
  emailReplyTo: string;
  emailFooterText: string;
  supportUrl: string;
  pdfHeaderStyle: WhiteLabelPdfStyle;
  pdfFooterNote: string;
  updatedAt: string;
}

export interface WhiteLabelReadinessCheck {
  key: string;
  label: string;
  passed: boolean;
  detail: string;
  weight: number;
}

export interface WhiteLabelReadinessReport {
  score: number;
  grade: "A+" | "A" | "B" | "C" | "D";
  contrastRatio: number;
  contrastPass: boolean;
  readyForClientDelivery: boolean;
  checks: WhiteLabelReadinessCheck[];
}

export interface WhiteLabelCssTokens {
  "--wl-primary": string;
  "--wl-secondary": string;
  "--wl-accent": string;
  "--wl-primary-fg": string;
  "--wl-surface": string;
}

export function sanitizeHexColor(raw: unknown, fallback: string): string {
  const s = String(raw ?? "").trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toUpperCase();
  return fallback.toUpperCase();
}

export function sanitizeSafeUrl(raw: unknown): string {
  const s = String(raw ?? "").trim().replace(/[\r\n\t]/g, "");
  if (!s) return "";
  if (/^https?:\/\/[^\s"'<>]+$/i.test(s)) return s.slice(0, 300);
  return "";
}

export function sanitizeSafeImageUrl(raw: unknown): string {
  const s = String(raw ?? "").trim().replace(/[\r\n\t]/g, "");
  if (!s) return "";
  if (/^https?:\/\/[^\s"'<>]+$/i.test(s)) return s.slice(0, 400);
  if (/^\/api\/images\/[a-zA-Z0-9_-]+$/i.test(s)) return s;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(s) && s.length <= 250_000) {
    return s;
  }
  return "";
}

export function sanitizeEmailAddress(raw: unknown): string {
  const s = String(raw ?? "").trim().toLowerCase().slice(0, 120);
  if (!s) return "";
  if (/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(s)) return s;
  return "";
}

export function normalizeWhiteLabelConfig(
  raw: unknown,
  fallback: { agencyName: string; email?: string | null },
): WhiteLabelBrandingConfig {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const themeRaw = String(obj.surfaceTheme ?? "LIGHT").toUpperCase();
  const surfaceTheme: WhiteLabelSurfaceTheme = (WHITE_LABEL_SURFACE_THEMES as readonly string[]).includes(themeRaw)
    ? (themeRaw as WhiteLabelSurfaceTheme)
    : "LIGHT";

  const pdfStyleRaw = String(obj.pdfHeaderStyle ?? "EXECUTIVE_BANNER").toUpperCase();
  const pdfHeaderStyle: WhiteLabelPdfStyle = (WHITE_LABEL_PDF_STYLES as readonly string[]).includes(pdfStyleRaw)
    ? (pdfStyleRaw as WhiteLabelPdfStyle)
    : "EXECUTIVE_BANNER";

  const defaultBrand = String(fallback.agencyName || "Agency Brand").trim().slice(0, 100);
  const defaultEmail = sanitizeEmailAddress(fallback.email ?? "");

  return {
    enabled: obj.enabled !== false,
    brandName: String(obj.brandName ?? defaultBrand).trim().slice(0, 100) || defaultBrand,
    tagline: String(obj.tagline ?? "Local Business Growth Partner").trim().slice(0, 160),
    logoUrl: sanitizeSafeImageUrl(obj.logoUrl),
    faviconUrl: sanitizeSafeImageUrl(obj.faviconUrl),
    primaryColor: sanitizeHexColor(obj.primaryColor, "#4F46E5"),
    secondaryColor: sanitizeHexColor(obj.secondaryColor, "#0F172A"),
    accentColor: sanitizeHexColor(obj.accentColor, "#10B981"),
    surfaceTheme,
    hideDepioroBranding: Boolean(obj.hideDepioroBranding),
    emailSenderName: String(obj.emailSenderName ?? defaultBrand).trim().slice(0, 80) || defaultBrand,
    emailSenderAddress: sanitizeEmailAddress(obj.emailSenderAddress) || defaultEmail,
    emailReplyTo: sanitizeEmailAddress(obj.emailReplyTo) || defaultEmail,
    emailFooterText: String(obj.emailFooterText ?? `Sent by ${defaultBrand} Client Growth Desk`).trim().slice(0, 240),
    supportUrl: sanitizeSafeUrl(obj.supportUrl),
    pdfHeaderStyle,
    pdfFooterNote: String(obj.pdfFooterNote ?? `Confidential client growth report prepared by ${defaultBrand}.`).trim().slice(0, 240),
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : new Date().toISOString(),
  };
}

function hexToRelativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

export function computeContrastRatio(hexA: string, hexB: string): number {
  const lumA = hexToRelativeLuminance(sanitizeHexColor(hexA, "#4F46E5"));
  const lumB = hexToRelativeLuminance(sanitizeHexColor(hexB, "#FFFFFF"));
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

export function buildWhiteLabelCssTokens(config: WhiteLabelBrandingConfig): WhiteLabelCssTokens {
  const whiteContrast = computeContrastRatio(config.primaryColor, "#FFFFFF");
  const primaryFg = whiteContrast >= 3.0 ? "#FFFFFF" : "#0F172A";
  const surface =
    config.surfaceTheme === "SLATE" ? "#F8FAFC" : config.surfaceTheme === "WARM" ? "#FFFDF7" : "#FFFFFF";
  return {
    "--wl-primary": config.primaryColor,
    "--wl-secondary": config.secondaryColor,
    "--wl-accent": config.accentColor,
    "--wl-primary-fg": primaryFg,
    "--wl-surface": surface,
  };
}

export function evaluateWhiteLabelReadiness(config: WhiteLabelBrandingConfig): WhiteLabelReadinessReport {
  const contrastRatio = computeContrastRatio(config.primaryColor, "#FFFFFF");
  const contrastPass = contrastRatio >= 3.0;

  const checks: WhiteLabelReadinessCheck[] = [
    {
      key: "brand_identity",
      label: "Brand Name & Tagline",
      passed: config.brandName.trim().length >= 2 && config.tagline.trim().length >= 4,
      detail: config.brandName.trim().length >= 2 ? config.brandName : "Set agency brand name & tagline",
      weight: 20,
    },
    {
      key: "logo_asset",
      label: "Verified Brand Logo",
      passed: config.logoUrl.length > 0,
      detail: config.logoUrl ? "Safe logo URL configured" : "Add a PNG/JPEG/WebP logo URL",
      weight: 20,
    },
    {
      key: "color_contrast",
      label: "Primary Color WCAG Contrast",
      passed: contrastPass,
      detail: `${config.primaryColor} on white = ${contrastRatio.toFixed(2)}:1 (${contrastPass ? "Pass" : "Needs >= 3.0:1"})`,
      weight: 15,
    },
    {
      key: "email_sender",
      label: "Custom Email Sender & Reply-To",
      passed: config.emailSenderName.length >= 2 && config.emailSenderAddress.length > 0,
      detail: config.emailSenderAddress
        ? `${config.emailSenderName} <${config.emailSenderAddress}>`
        : "Configure a verified sender email address",
      weight: 20,
    },
    {
      key: "pdf_branding",
      label: "Branded PDF Header & Footer",
      passed: config.pdfFooterNote.trim().length >= 8,
      detail: `Style: ${config.pdfHeaderStyle}`,
      weight: 15,
    },
    {
      key: "support_footer",
      label: "Support Link & Email Footer",
      passed: config.supportUrl.length > 0 || config.emailFooterText.trim().length >= 10,
      detail: config.supportUrl || config.emailFooterText || "Add support URL or email footer",
      weight: 10,
    },
  ];

  const score = checks.reduce((acc, c) => acc + (c.passed ? c.weight : 0), 0);
  const grade: "A+" | "A" | "B" | "C" | "D" =
    score >= 95 ? "A+" : score >= 80 ? "A" : score >= 65 ? "B" : score >= 50 ? "C" : "D";

  return {
    score,
    grade,
    contrastRatio,
    contrastPass,
    readyForClientDelivery: score >= 80 && config.enabled,
    checks,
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

export function renderWhiteLabelEmailPreviewHtml(
  config: WhiteLabelBrandingConfig,
  sample: {
    clientName: string;
    monthLabel: string;
    healthScore: number;
    revenueFormatted: string;
    openLeads: number;
  },
): { fromHeader: string; replyTo: string; subject: string; html: string } {
  const tokens = buildWhiteLabelCssTokens(config);
  const fromHeader = config.emailSenderAddress
    ? `${config.emailSenderName} <${config.emailSenderAddress}>`
    : config.emailSenderName;
  const replyTo = config.emailReplyTo || config.emailSenderAddress || "";
  const subject = `${sample.clientName} — ${sample.monthLabel} Growth Report | ${config.brandName}`;

  const logoBlock = config.logoUrl
    ? `<img src="${escapeHtml(config.logoUrl)}" alt="${escapeHtml(config.brandName)}" style="height:36px;max-width:160px;object-fit:contain;margin-bottom:8px;" />`
    : `<div style="font-size:18px;font-weight:800;color:${tokens["--wl-primary-fg"]};">${escapeHtml(config.brandName)}</div>`;

  const poweredBy = config.hideDepioroBranding
    ? ""
    : `<p style="margin:6px 0 0;font-size:11px;color:#94a3b8;">Powered by DEPIORO AI</p>`;

  const supportLink = config.supportUrl
    ? `<a href="${escapeHtml(config.supportUrl)}" style="color:${config.primaryColor};text-decoration:none;font-weight:600;">Client Support Desk</a>`
    : "";

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:24px;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <div style="max-width:600px;margin:0 auto;background:${tokens["--wl-surface"]};border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
    <div style="background:${config.primaryColor};color:${tokens["--wl-primary-fg"]};padding:24px 28px;">
      ${logoBlock}
      <div style="font-size:13px;opacity:0.9;">${escapeHtml(config.tagline)}</div>
    </div>
    <div style="padding:24px 28px;">
      <p style="margin:0 0 12px;font-size:15px;">Hello <strong>${escapeHtml(sample.clientName)}</strong>,</p>
      <p style="margin:0 0 18px;font-size:14px;color:#475569;line-height:1.5;">
        Here is your <strong>${escapeHtml(sample.monthLabel)}</strong> local growth snapshot prepared by ${escapeHtml(config.brandName)}.
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin-bottom:18px;">
        <tr>
          <td style="padding:12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;">
            <div style="font-size:11px;text-transform:uppercase;color:#64748b;">Health Score</div>
            <div style="font-size:20px;font-weight:800;color:${config.primaryColor};">${escapeHtml(sample.healthScore)}/100</div>
          </td>
          <td style="width:10px;"></td>
          <td style="padding:12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;">
            <div style="font-size:11px;text-transform:uppercase;color:#64748b;">Tracked Revenue</div>
            <div style="font-size:20px;font-weight:800;color:#0f172a;">${escapeHtml(sample.revenueFormatted)}</div>
          </td>
          <td style="width:10px;"></td>
          <td style="padding:12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;">
            <div style="font-size:11px;text-transform:uppercase;color:#64748b;">Open Leads</div>
            <div style="font-size:20px;font-weight:800;color:${config.accentColor};">${escapeHtml(sample.openLeads)}</div>
          </td>
        </tr>
      </table>
      <div style="font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:14px;">
        <p style="margin:0;">${escapeHtml(config.emailFooterText)} ${supportLink}</p>
        ${poweredBy}
      </div>
    </div>
  </div>
</body>
</html>`;

  return { fromHeader, replyTo, subject, html };
}

export function renderWhiteLabelPdfHtml(
  config: WhiteLabelBrandingConfig,
  sample: {
    clientName: string;
    city: string;
    periodLabel: string;
    avgHealthScore: number;
    totalClients: number;
    revenueFormatted: string;
    retainerFormatted: string;
    rows: Array<{ name: string; group: string; healthScore: number; revenueFormatted: string; rating: string }>;
  },
): string {
  const tokens = buildWhiteLabelCssTokens(config);
  const headerBg =
    config.pdfHeaderStyle === "DARK_HEADER"
      ? config.secondaryColor
      : config.pdfHeaderStyle === "MINIMAL_CLEAN"
        ? "#FFFFFF"
        : config.primaryColor;
  const headerFg =
    config.pdfHeaderStyle === "MINIMAL_CLEAN"
      ? config.secondaryColor
      : config.pdfHeaderStyle === "DARK_HEADER"
        ? "#FFFFFF"
        : tokens["--wl-primary-fg"];
  const headerBorder =
    config.pdfHeaderStyle === "MINIMAL_CLEAN" ? `border-bottom:3px solid ${config.primaryColor};` : "";

  const logoMarkup = config.logoUrl
    ? `<img src="${escapeHtml(config.logoUrl)}" alt="${escapeHtml(config.brandName)}" style="height:40px;max-width:180px;object-fit:contain;" />`
    : `<div style="font-size:22px;font-weight:800;letter-spacing:-0.02em;">${escapeHtml(config.brandName)}</div>`;

  const poweredBy = config.hideDepioroBranding
    ? ""
    : `<span style="margin-left:12px;color:#94a3b8;">Powered by DEPIORO AI</span>`;

  const tableRows = sample.rows
    .map(
      (r) => `<tr>
        <td><strong>${escapeHtml(r.name)}</strong></td>
        <td>${escapeHtml(r.group)}</td>
        <td style="font-weight:700;color:${config.primaryColor};">${escapeHtml(r.healthScore)}/100</td>
        <td>${escapeHtml(r.revenueFormatted)}</td>
        <td>${escapeHtml(r.rating)}</td>
      </tr>`,
    )
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(config.brandName)} — White-Label Executive Report</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; background: #ffffff; }
    .header { padding: 24px 28px; border-radius: 14px; background: ${headerBg}; color: ${headerFg}; ${headerBorder} display: flex; justify-content: space-between; align-items: center; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 20px 0; }
    .kpi { border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px; background: ${tokens["--wl-surface"]}; }
    .kpi-label { font-size: 11px; text-transform: uppercase; color: #64748b; letter-spacing: 0.04em; }
    .kpi-value { font-size: 20px; font-weight: 800; margin-top: 4px; color: ${config.secondaryColor}; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 12px; }
    th { text-align: left; padding: 10px 8px; border-bottom: 2px solid ${config.primaryColor}; text-transform: uppercase; font-size: 11px; color: #475569; }
    td { padding: 10px 8px; border-bottom: 1px solid #e2e8f0; }
    .footer { margin-top: 28px; padding-top: 12px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; }
    @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      ${logoMarkup}
      <div style="font-size:12px;opacity:0.9;margin-top:4px;">${escapeHtml(config.tagline)}</div>
    </div>
    <div style="text-align:right;">
      <div style="font-size:14px;font-weight:700;">${escapeHtml(sample.clientName)}</div>
      <div style="font-size:12px;opacity:0.85;">${escapeHtml(sample.city)} · ${escapeHtml(sample.periodLabel)}</div>
    </div>
  </div>

  <div class="grid">
    <div class="kpi"><div class="kpi-label">Portfolio Health</div><div class="kpi-value" style="color:${config.primaryColor};">${escapeHtml(sample.avgHealthScore)}/100</div></div>
    <div class="kpi"><div class="kpi-label">Workspaces</div><div class="kpi-value">${escapeHtml(sample.totalClients)}</div></div>
    <div class="kpi"><div class="kpi-label">Tracked Revenue</div><div class="kpi-value">${escapeHtml(sample.revenueFormatted)}</div></div>
    <div class="kpi"><div class="kpi-label">Monthly Retainers</div><div class="kpi-value" style="color:${config.accentColor};">${escapeHtml(sample.retainerFormatted)}</div></div>
  </div>

  <h2 style="font-size:15px;margin:20px 0 6px;color:${config.secondaryColor};">Client Workspace Performance Summary</h2>
  <table>
    <thead>
      <tr>
        <th>Workspace</th>
        <th>Group</th>
        <th>Health</th>
        <th>Revenue</th>
        <th>Rating</th>
      </tr>
    </thead>
    <tbody>
      ${tableRows}
    </tbody>
  </table>

  <div class="footer">
    <div>${escapeHtml(config.pdfFooterNote)}${poweredBy}</div>
    <div>${escapeHtml(config.emailSenderAddress || config.brandName)}</div>
  </div>
</body>
</html>`;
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

export function formatWhiteLabelAuditCsv(
  config: WhiteLabelBrandingConfig,
  readiness: WhiteLabelReadinessReport,
): string {
  const header = ["section", "key", "value", "status"];
  const lines = [header.join(",")];
  const metaRows: Array<[string, string, string, string]> = [
    ["CONFIG", "brand_name", config.brandName, config.enabled ? "ENABLED" : "DISABLED"],
    ["CONFIG", "tagline", config.tagline, "OK"],
    ["CONFIG", "primary_color", config.primaryColor, readiness.contrastPass ? "WCAG_PASS" : "LOW_CONTRAST"],
    ["CONFIG", "secondary_color", config.secondaryColor, "OK"],
    ["CONFIG", "accent_color", config.accentColor, "OK"],
    ["CONFIG", "email_sender", `${config.emailSenderName} <${config.emailSenderAddress}>`, config.emailSenderAddress ? "CONFIGURED" : "MISSING"],
    ["CONFIG", "hide_depioro_branding", config.hideDepioroBranding ? "YES" : "NO", "OK"],
    ["CONFIG", "pdf_header_style", config.pdfHeaderStyle, "OK"],
    ["READINESS", "overall_score", `${readiness.score}/100 (${readiness.grade})`, readiness.readyForClientDelivery ? "READY" : "INCOMPLETE"],
  ];
  for (const row of metaRows) {
    lines.push(row.map(escapeCsvCell).join(","));
  }
  for (const check of readiness.checks) {
    lines.push(["CHECK", check.key, check.detail, check.passed ? "PASS" : "FAIL"].map(escapeCsvCell).join(","));
  }
  return lines.join("\n");
}
