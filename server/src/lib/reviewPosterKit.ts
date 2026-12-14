export type QrKitFormat = "A4_POSTER" | "A5_TENT" | "COUNTER_CARD" | "RECEIPT_STICKER";
export type QrKitTheme = "emerald" | "midnight" | "royal" | "saffron" | "minimal";
export type QrKitLanguage = "hinglish" | "hindi" | "english";

export interface QrFormatSpec {
  id: QrKitFormat;
  label: string;
  dimensionsLabel: string;
  canvasWidth: number;
  canvasHeight: number;
  printPageSize: string;
  cardsPerSheet: number;
}

export interface QrThemeSpec {
  id: QrKitTheme;
  label: string;
  bgStart: string;
  bgEnd: string;
  textColor: string;
  accentColor: string;
  qrDarkColor: string;
  subtextColor: string;
  borderColor: string;
}

export interface QrCopySpec {
  id: QrKitLanguage;
  label: string;
  title: string;
  sub: string;
  steps: string;
  thanks: string;
}

export const QR_KIT_FORMATS: QrFormatSpec[] = [
  {
    id: "A4_POSTER",
    label: "A4 Counter Poster",
    dimensionsLabel: "210 × 297 mm",
    canvasWidth: 1240,
    canvasHeight: 1754,
    printPageSize: "A4 portrait",
    cardsPerSheet: 1,
  },
  {
    id: "A5_TENT",
    label: "A5 Table Tent",
    dimensionsLabel: "148 × 210 mm",
    canvasWidth: 874,
    canvasHeight: 1240,
    printPageSize: "A5 portrait",
    cardsPerSheet: 1,
  },
  {
    id: "COUNTER_CARD",
    label: "Counter Standee (4×6 in)",
    dimensionsLabel: "102 × 152 mm",
    canvasWidth: 800,
    canvasHeight: 1200,
    printPageSize: "A4 portrait",
    cardsPerSheet: 2,
  },
  {
    id: "RECEIPT_STICKER",
    label: "Bag / Bill Sticker (3×3 in)",
    dimensionsLabel: "76 × 76 mm (4-up sheet)",
    canvasWidth: 800,
    canvasHeight: 800,
    printPageSize: "A4 portrait",
    cardsPerSheet: 4,
  },
];

export const QR_KIT_THEMES: QrThemeSpec[] = [
  {
    id: "emerald",
    label: "Emerald Trust",
    bgStart: "#0b3b2c",
    bgEnd: "#041d15",
    textColor: "#ffffff",
    accentColor: "#2dd4bf",
    qrDarkColor: "#04170f",
    subtextColor: "rgba(255,255,255,0.82)",
    borderColor: "rgba(45,212,191,0.35)",
  },
  {
    id: "midnight",
    label: "Midnight Slate",
    bgStart: "#0f172a",
    bgEnd: "#1e293b",
    textColor: "#ffffff",
    accentColor: "#38bdf8",
    qrDarkColor: "#0f172a",
    subtextColor: "rgba(255,255,255,0.8)",
    borderColor: "rgba(56,189,248,0.35)",
  },
  {
    id: "royal",
    label: "Depioro Royal",
    bgStart: "#4c1d95",
    bgEnd: "#1e1b4b",
    textColor: "#ffffff",
    accentColor: "#c084fc",
    qrDarkColor: "#2e1065",
    subtextColor: "rgba(255,255,255,0.85)",
    borderColor: "rgba(192,132,252,0.35)",
  },
  {
    id: "saffron",
    label: "Festive Saffron",
    bgStart: "#9a3412",
    bgEnd: "#431407",
    textColor: "#ffffff",
    accentColor: "#fbbf24",
    qrDarkColor: "#431407",
    subtextColor: "rgba(255,255,255,0.85)",
    borderColor: "rgba(251,191,36,0.4)",
  },
  {
    id: "minimal",
    label: "Clean White",
    bgStart: "#ffffff",
    bgEnd: "#f8fafc",
    textColor: "#0f172a",
    accentColor: "#7657f6",
    qrDarkColor: "#0f172a",
    subtextColor: "#475569",
    borderColor: "#cbd5e1",
  },
];

export const QR_KIT_COPY: Record<QrKitLanguage, QrCopySpec> = {
  hinglish: {
    id: "hinglish",
    label: "Hinglish",
    title: "Aapka anubhav kaisa raha?",
    sub: "Google par apna review dein",
    steps: "Camera kholein • QR scan karein • Review likhein",
    thanks: "Dhanyavaad!",
  },
  hindi: {
    id: "hindi",
    label: "हिन्दी",
    title: "आपका अनुभव कैसा रहा?",
    sub: "Google पर अपना रिव्यू दें",
    steps: "कैमरा खोलें • QR स्कैन करें • रिव्यू लिखें",
    thanks: "धन्यवाद!",
  },
  english: {
    id: "english",
    label: "English",
    title: "How was your experience?",
    sub: "Review us on Google",
    steps: "Open camera • Scan the QR • Write a review",
    thanks: "Thank you!",
  },
};

export interface QrKitRenderInput {
  businessName: string;
  city?: string | null;
  targetUrl: string;
  targetLabel?: string;
  format?: string;
  theme?: string;
  language?: string;
  customHeadline?: string | null;
  incentiveNote?: string | null;
  hideBranding?: boolean;
}

export interface ResolvedQrKitConfig {
  businessName: string;
  city: string | null;
  targetUrl: string;
  targetLabel: string;
  format: QrFormatSpec;
  theme: QrThemeSpec;
  copy: QrCopySpec;
  headline: string;
  incentiveNote: string | null;
  hideBranding: boolean;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isSafeDataImageUrl(value: string): boolean {
  return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value);
}

export function resolveQrKitConfig(input: QrKitRenderInput): ResolvedQrKitConfig {
  const format = QR_KIT_FORMATS.find((f) => f.id === input.format) ?? QR_KIT_FORMATS[0];
  const theme = QR_KIT_THEMES.find((t) => t.id === input.theme) ?? QR_KIT_THEMES[0];
  const langKey = (["hinglish", "hindi", "english"].includes(input.language ?? "")
    ? input.language
    : "hinglish") as QrKitLanguage;
  const copy = QR_KIT_COPY[langKey];

  const cleanName = input.businessName.trim().slice(0, 80) || "Your Business";
  const cleanHeadline = input.customHeadline?.trim().slice(0, 90) || copy.title;
  const cleanIncentive = input.incentiveNote?.trim().slice(0, 120) || null;
  const cleanTargetUrl = input.targetUrl.trim();
  if (!/^https?:\/\//i.test(cleanTargetUrl)) {
    throw new Error("Target URL must start with http:// or https://");
  }

  return {
    businessName: cleanName,
    city: input.city?.trim().slice(0, 60) || null,
    targetUrl: cleanTargetUrl,
    targetLabel: input.targetLabel?.trim().slice(0, 80) || "Google Review",
    format,
    theme,
    copy,
    headline: cleanHeadline,
    incentiveNote: cleanIncentive,
    hideBranding: Boolean(input.hideBranding),
  };
}

/** Build a print/PDF-ready standalone HTML document with single or multi-up (2-up / 4-up) cards. */
export function buildPrintableKitHtml(config: ResolvedQrKitConfig, qrDataUrl: string): string {
  if (!isSafeDataImageUrl(qrDataUrl)) {
    throw new Error("QR image must be a valid base64 PNG/JPEG/WebP data URL");
  }

  const { format, theme, copy } = config;
  const safeName = escapeHtml(config.businessName);
  const safeCity = config.city ? escapeHtml(config.city) : "";
  const safeHeadline = escapeHtml(config.headline);
  const safeSub = escapeHtml(copy.sub);
  const safeSteps = escapeHtml(copy.steps);
  const safeThanks = escapeHtml(copy.thanks);
  const safeIncentive = config.incentiveNote ? escapeHtml(config.incentiveNote) : "";
  const safeUrl = escapeHtml(config.targetUrl);

  const isMultiUp = format.cardsPerSheet > 1;
  const gridCols = format.cardsPerSheet === 4 ? "1fr 1fr" : format.cardsPerSheet === 2 ? "1fr 1fr" : "1fr";
  const qrSize = format.cardsPerSheet === 4 ? "148px" : format.cardsPerSheet === 2 ? "190px" : "300px";
  const titleSize = format.cardsPerSheet === 4 ? "18px" : format.cardsPerSheet === 2 ? "22px" : "34px";
  const headlineSize = format.cardsPerSheet === 4 ? "13px" : format.cardsPerSheet === 2 ? "16px" : "22px";
  const cardPadding = format.cardsPerSheet === 4 ? "18px" : format.cardsPerSheet === 2 ? "24px" : "44px";

  const cardMarkup = `
    <section class="card">
      <div class="header">
        <h1>${safeName}</h1>
        ${safeCity ? `<p class="city">${safeCity}</p>` : ""}
      </div>
      <p class="headline">${safeHeadline}</p>
      <div class="stars" aria-label="5 stars">★★★★★</div>
      <div class="qr-box">
        <img src="${qrDataUrl}" alt="Scan to review ${safeName}" />
      </div>
      <p class="sub">${safeSub}</p>
      <p class="steps">${safeSteps}</p>
      ${safeIncentive ? `<div class="incentive">${safeIncentive}</div>` : ""}
      <p class="thanks">${safeThanks}</p>
      <p class="url">${safeUrl}</p>
      ${config.hideBranding ? "" : `<p class="brand">Powered by Depioro AI</p>`}
    </section>
  `;

  const cards = Array.from({ length: format.cardsPerSheet }, () => cardMarkup).join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeName} — ${escapeHtml(format.label)}</title>
  <style>
    @page { size: ${format.printPageSize}; margin: ${isMultiUp ? "10mm" : "0"}; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #e2e8f0;
      color: ${theme.textColor};
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet {
      display: grid;
      grid-template-columns: ${gridCols};
      gap: ${isMultiUp ? "14px" : "0"};
      max-width: ${isMultiUp ? "820px" : "794px"};
      min-height: 100vh;
      margin: 0 auto;
      padding: ${isMultiUp ? "16px" : "0"};
      align-items: stretch;
    }
    .card {
      background: linear-gradient(155deg, ${theme.bgStart}, ${theme.bgEnd});
      color: ${theme.textColor};
      border: ${theme.id === "minimal" || isMultiUp ? `2px dashed ${theme.borderColor}` : "none"};
      border-radius: ${isMultiUp ? "20px" : "0"};
      padding: ${cardPadding};
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: ${isMultiUp ? "10px" : "18px"};
      page-break-inside: avoid;
    }
    h1 { font-size: ${titleSize}; font-weight: 800; letter-spacing: -0.02em; line-height: 1.15; }
    .city { font-size: 12px; opacity: 0.78; margin-top: 3px; }
    .headline { font-size: ${headlineSize}; font-weight: 700; color: ${theme.accentColor}; }
    .stars { font-size: ${isMultiUp ? "24px" : "42px"}; color: #fbbf24; letter-spacing: 4px; line-height: 1; }
    .qr-box {
      background: #ffffff;
      padding: ${isMultiUp ? "12px" : "20px"};
      border-radius: ${isMultiUp ? "18px" : "28px"};
      box-shadow: 0 10px 28px rgba(0,0,0,0.16);
      border: 1px solid #e2e8f0;
    }
    .qr-box img { display: block; width: ${qrSize}; height: ${qrSize}; }
    .sub { font-size: ${isMultiUp ? "15px" : "24px"}; font-weight: 800; }
    .steps { font-size: ${isMultiUp ? "11px" : "15px"}; color: ${theme.subtextColor}; font-weight: 600; }
    .incentive {
      background: rgba(251, 191, 36, 0.16);
      border: 1px solid ${theme.accentColor};
      color: ${theme.textColor};
      border-radius: 999px;
      padding: 6px 14px;
      font-size: ${isMultiUp ? "11px" : "14px"};
      font-weight: 700;
    }
    .thanks { font-size: ${isMultiUp ? "13px" : "18px"}; font-weight: 700; color: ${theme.accentColor}; }
    .url { font-size: 10px; opacity: 0.65; word-break: break-all; max-width: 90%; }
    .brand { font-size: 10px; opacity: 0.5; font-weight: 600; }
    @media print {
      body { background: #ffffff; }
      .sheet { max-width: none; padding: 0; }
    }
  </style>
</head>
<body>
  <main class="sheet">
    ${cards}
  </main>
</body>
</html>`;
}
