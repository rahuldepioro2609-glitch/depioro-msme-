/**
 * Phase 73: AI Visual Poster & Banner Template Studio Engine
 *
 * Zero-dependency, XSS-safe multi-aspect SVG & print-ready HTML poster generator
 * supporting 5 local-business visual templates, 5 aspect ratios, Brand DNA color sync,
 * and 1-click product spotlight cards with MRP/savings badges.
 */

import type { ContentBrandDna } from "./contentBrandDna.js";

export const POSTER_FORMAT_IDS = [
  "SQUARE_POST",
  "PORTRAIT_FEED",
  "STORY_REEL",
  "GBP_LANDSCAPE",
  "WHATSAPP_BANNER",
] as const;

export type PosterFormatId = (typeof POSTER_FORMAT_IDS)[number];

export interface PosterFormatSpec {
  id: PosterFormatId;
  label: string;
  aspectLabel: string;
  width: number;
  height: number;
  bestFor: string;
}

export const POSTER_FORMATS: Record<PosterFormatId, PosterFormatSpec> = {
  SQUARE_POST: {
    id: "SQUARE_POST",
    label: "Square Post",
    aspectLabel: "1:1",
    width: 1080,
    height: 1080,
    bestFor: "Instagram & Facebook Feed",
  },
  PORTRAIT_FEED: {
    id: "PORTRAIT_FEED",
    label: "Portrait Feed",
    aspectLabel: "4:5",
    width: 1080,
    height: 1350,
    bestFor: "High-reach Instagram Posts",
  },
  STORY_REEL: {
    id: "STORY_REEL",
    label: "Story / Status",
    aspectLabel: "9:16",
    width: 1080,
    height: 1920,
    bestFor: "WhatsApp Status & IG Stories",
  },
  GBP_LANDSCAPE: {
    id: "GBP_LANDSCAPE",
    label: "GBP Post",
    aspectLabel: "4:3",
    width: 1200,
    height: 900,
    bestFor: "Google Business Profile Updates",
  },
  WHATSAPP_BANNER: {
    id: "WHATSAPP_BANNER",
    label: "Wide Banner",
    aspectLabel: "16:9",
    width: 1280,
    height: 720,
    bestFor: "WhatsApp Broadcasts & Store Headers",
  },
};

export const POSTER_TEMPLATE_IDS = [
  "FESTIVE_ARCH",
  "PRODUCT_SPOTLIGHT",
  "FLASH_SALE_BOLT",
  "MINIMAL_LUXE",
  "LOCAL_TRUST_CARD",
] as const;

export type PosterTemplateId = (typeof POSTER_TEMPLATE_IDS)[number];

export interface PosterTemplateMeta {
  id: PosterTemplateId;
  name: string;
  tagline: string;
  defaultPrimary: string;
  defaultSecondary: string;
  darkSurface: boolean;
}

export const POSTER_TEMPLATES: Record<PosterTemplateId, PosterTemplateMeta> = {
  FESTIVE_ARCH: {
    id: "FESTIVE_ARCH",
    name: "Festive Arch",
    tagline: "Warm decorative arch & celebration glow for Indian festivals",
    defaultPrimary: "#EA580C",
    defaultSecondary: "#F59E0B",
    darkSurface: true,
  },
  PRODUCT_SPOTLIGHT: {
    id: "PRODUCT_SPOTLIGHT",
    name: "Product Spotlight",
    tagline: "Price card with MRP strikethrough & savings badge for catalog promos",
    defaultPrimary: "#4F46E5",
    defaultSecondary: "#0EA5E9",
    darkSurface: true,
  },
  FLASH_SALE_BOLT: {
    id: "FLASH_SALE_BOLT",
    name: "Flash Sale Bolt",
    tagline: "High-contrast diagonal energy banner for weekend & clearance deals",
    defaultPrimary: "#DC2626",
    defaultSecondary: "#F97316",
    darkSurface: true,
  },
  MINIMAL_LUXE: {
    id: "MINIMAL_LUXE",
    name: "Minimal Luxe",
    tagline: "Clean editorial framed card for salons, boutiques & cafes",
    defaultPrimary: "#0F172A",
    defaultSecondary: "#D97706",
    darkSurface: true,
  },
  LOCAL_TRUST_CARD: {
    id: "LOCAL_TRUST_CARD",
    name: "Local Trust Card",
    tagline: "Crisp light neighborhood layout highlighting city trust & WhatsApp CTA",
    defaultPrimary: "#059669",
    defaultSecondary: "#0284C7",
    darkSurface: false,
  },
};

export interface PosterSpec {
  templateId: PosterTemplateId;
  formatId: PosterFormatId;
  primaryColor: string;
  secondaryColor: string;
  businessName: string;
  city: string;
  headline: string;
  subtext: string;
  badge: string;
  ctaText: string;
  phone: string;
  storeUrl: string;
  pricePaise: number | null;
  mrpPaise: number | null;
}

export interface PosterBusinessDefaults {
  name: string;
  city?: string | null;
  phone: string;
  storeUrl: string;
}

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatInr(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;
}

function wrapLines(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w.slice(0, maxCharsPerLine);
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines.slice(0, maxLines);
}

export function normalizePosterSpec(
  raw: Partial<PosterSpec> | null | undefined,
  business: PosterBusinessDefaults,
  dna?: ContentBrandDna | null,
): PosterSpec {
  const src = raw ?? {};
  const templateId: PosterTemplateId =
    src.templateId && (POSTER_TEMPLATE_IDS as readonly string[]).includes(src.templateId)
      ? src.templateId
      : "FESTIVE_ARCH";
  const formatId: PosterFormatId =
    src.formatId && (POSTER_FORMAT_IDS as readonly string[]).includes(src.formatId)
      ? src.formatId
      : "SQUARE_POST";

  const tpl = POSTER_TEMPLATES[templateId];
  const fallbackPrimary = dna?.primaryColor && HEX_RE.test(dna.primaryColor) ? dna.primaryColor : tpl.defaultPrimary;
  const fallbackSecondary = dna?.secondaryColor && HEX_RE.test(dna.secondaryColor) ? dna.secondaryColor : tpl.defaultSecondary;

  const primaryColor = src.primaryColor && HEX_RE.test(src.primaryColor.trim()) ? src.primaryColor.trim().toUpperCase() : fallbackPrimary;
  const secondaryColor = src.secondaryColor && HEX_RE.test(src.secondaryColor.trim()) ? src.secondaryColor.trim().toUpperCase() : fallbackSecondary;

  const pricePaise =
    typeof src.pricePaise === "number" && Number.isFinite(src.pricePaise) && src.pricePaise > 0
      ? Math.round(src.pricePaise)
      : null;
  const mrpPaise =
    typeof src.mrpPaise === "number" && Number.isFinite(src.mrpPaise) && src.mrpPaise > 0
      ? Math.round(src.mrpPaise)
      : null;

  let badge = (src.badge ?? "").trim().slice(0, 28);
  if (!badge && pricePaise && mrpPaise && mrpPaise > pricePaise) {
    const pct = Math.round(((mrpPaise - pricePaise) / mrpPaise) * 100);
    badge = pct >= 5 ? `SAVE ${pct}%` : `SAVE ${formatInr(mrpPaise - pricePaise)}`;
  }

  return {
    templateId,
    formatId,
    primaryColor,
    secondaryColor,
    businessName: (src.businessName ?? business.name).trim().slice(0, 60) || business.name,
    city: (src.city ?? business.city ?? "").trim().slice(0, 40),
    headline: (src.headline ?? dna?.tagline ?? `Special Offer at ${business.name}`).trim().slice(0, 70),
    subtext: (src.subtext ?? dna?.uspPoints[0] ?? "Trusted local quality & fast WhatsApp ordering").trim().slice(0, 140),
    badge,
    ctaText: (src.ctaText ?? dna?.callToActions[0] ?? `Order on WhatsApp`).trim().slice(0, 48),
    phone: (src.phone ?? business.phone).trim().slice(0, 24),
    storeUrl: (src.storeUrl ?? business.storeUrl).replace(/^https?:\/\//, "").trim().slice(0, 80),
    pricePaise,
    mrpPaise,
  };
}

export function buildProductPosterPreset(
  product: { name: string; price: number; mrp?: number | null },
  business: PosterBusinessDefaults,
  dna?: ContentBrandDna | null,
): PosterSpec {
  const hasSavings = Boolean(product.mrp && product.mrp > product.price);
  const subtext = hasSavings
    ? `Special store price ${formatInr(product.price)} (MRP ${formatInr(product.mrp!)}) · Order on WhatsApp today!`
    : `Available now at ${business.name} for ${formatInr(product.price)} · Fast local delivery`;

  return normalizePosterSpec(
    {
      templateId: "PRODUCT_SPOTLIGHT",
      formatId: "SQUARE_POST",
      headline: product.name,
      subtext,
      pricePaise: product.price,
      mrpPaise: product.mrp ?? null,
    },
    business,
    dna,
  );
}

export function renderPosterSvg(spec: PosterSpec): string {
  const fmt = POSTER_FORMATS[spec.formatId];
  const tpl = POSTER_TEMPLATES[spec.templateId];
  const W = fmt.width;
  const H = fmt.height;
  const cx = Math.round(W / 2);
  const isLight = !tpl.darkSurface;
  const textMain = isLight ? "#0F172A" : "#FFFFFF";
  const textMuted = isLight ? "#475569" : "rgba(255,255,255,0.86)";
  const pad = Math.round(Math.min(W, H) * 0.075);

  const headlineFontSize = Math.round(Math.min(W, H) * (spec.headline.length > 34 ? 0.064 : 0.078));
  const subFontSize = Math.round(Math.min(W, H) * 0.032);
  const headlineLines = wrapLines(spec.headline, spec.headline.length > 34 ? 22 : 17, 3);
  const subLines = wrapLines(spec.subtext, 38, 3);

  const bgMarkup =
    spec.templateId === "LOCAL_TRUST_CARD"
      ? `
    <rect width="${W}" height="${H}" fill="#F8FAFC"/>
    <rect x="0" y="0" width="${W}" height="${Math.round(H * 0.14)}" fill="${spec.primaryColor}"/>
    <circle cx="${W - pad}" cy="${Math.round(H * 0.25)}" r="${Math.round(W * 0.22)}" fill="${spec.secondaryColor}" opacity="0.08"/>
    <rect x="${pad}" y="${pad}" width="${W - pad * 2}" height="${H - pad * 2}" rx="32" fill="#FFFFFF" stroke="${spec.primaryColor}" stroke-opacity="0.22" stroke-width="4"/>`
      : spec.templateId === "FLASH_SALE_BOLT"
        ? `
    <rect width="${W}" height="${H}" fill="url(#bgGrad)"/>
    <polygon points="0,${Math.round(H * 0.62)} ${W},${Math.round(H * 0.42)} ${W},${H} 0,${H}" fill="#0F172A" opacity="0.28"/>
    <circle cx="${Math.round(W * 0.14)}" cy="${Math.round(H * 0.16)}" r="${Math.round(W * 0.18)}" fill="#FFFFFF" opacity="0.08"/>`
        : spec.templateId === "MINIMAL_LUXE"
          ? `
    <rect width="${W}" height="${H}" fill="${spec.primaryColor}"/>
    <rect x="${pad}" y="${pad}" width="${W - pad * 2}" height="${H - pad * 2}" rx="20" fill="none" stroke="${spec.secondaryColor}" stroke-width="4" opacity="0.85"/>
    <rect x="${pad + 16}" y="${pad + 16}" width="${W - (pad + 16) * 2}" height="${H - (pad + 16) * 2}" rx="12" fill="none" stroke="#FFFFFF" stroke-opacity="0.18" stroke-width="2"/>`
          : spec.templateId === "PRODUCT_SPOTLIGHT"
            ? `
    <rect width="${W}" height="${H}" fill="url(#bgGrad)"/>
    <rect x="${pad}" y="${Math.round(H * 0.17)}" width="${W - pad * 2}" height="${Math.round(H * 0.62)}" rx="36" fill="#FFFFFF" fill-opacity="0.12" stroke="#FFFFFF" stroke-opacity="0.25" stroke-width="2"/>`
            : `
    <rect width="${W}" height="${H}" fill="url(#bgGrad)"/>
    <circle cx="${cx}" cy="${Math.round(H * 0.28)}" r="${Math.round(W * 0.42)}" fill="#FFFFFF" opacity="0.08"/>
    <rect x="${pad}" y="${pad}" width="${W - pad * 2}" height="${H - pad * 2}" rx="40" fill="none" stroke="#FFFFFF" stroke-opacity="0.32" stroke-width="3" stroke-dasharray="12 10"/>`;

  const topY = Math.round(H * (isLight ? 0.17 : 0.14));
  const brandLabel = spec.city ? `${spec.businessName.toUpperCase()} · ${spec.city.toUpperCase()}` : spec.businessName.toUpperCase();

  let cursorY = Math.round(H * 0.32);
  const badgeMarkup = spec.badge
    ? (() => {
        const bw = Math.min(W - pad * 3, Math.max(240, spec.badge.length * 18 + 64));
        const bh = 56;
        const bx = Math.round(cx - bw / 2);
        const by = cursorY - 68;
        cursorY += 20;
        return `
    <rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="28" fill="${spec.secondaryColor}"/>
    <text x="${cx}" y="${by + 37}" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="26" font-weight="800" fill="#FFFFFF" letter-spacing="1.5">${escapeXml(spec.badge.toUpperCase())}</text>`;
      })()
    : "";

  const headlineMarkup = headlineLines
    .map((line, i) => {
      const y = cursorY + i * Math.round(headlineFontSize * 1.18);
      return `<text x="${cx}" y="${y}" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="${headlineFontSize}" font-weight="900" fill="${textMain}">${escapeXml(line)}</text>`;
    })
    .join("\n    ");

  const afterHeadlineY = cursorY + headlineLines.length * Math.round(headlineFontSize * 1.18) + 22;

  const subMarkup = subLines
    .map((line, i) => {
      const y = afterHeadlineY + i * Math.round(subFontSize * 1.38);
      return `<text x="${cx}" y="${y}" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="${subFontSize}" font-weight="500" fill="${textMuted}">${escapeXml(line)}</text>`;
    })
    .join("\n    ");

  const priceBlockY = afterHeadlineY + subLines.length * Math.round(subFontSize * 1.38) + 34;
  const priceMarkup = spec.pricePaise
    ? (() => {
        const cardW = Math.min(W - pad * 3, 520);
        const cardH = 104;
        const cardX = Math.round(cx - cardW / 2);
        const mrpPart =
          spec.mrpPaise && spec.mrpPaise > spec.pricePaise
            ? `<text x="${cx + 115}" y="${priceBlockY + 64}" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="30" font-weight="600" fill="${isLight ? "#64748B" : "#CBD5E1"}" text-decoration="line-through">${escapeXml(formatInr(spec.mrpPaise))}</text>`
            : "";
        const priceX = spec.mrpPaise && spec.mrpPaise > spec.pricePaise ? cx - 75 : cx;
        return `
    <rect x="${cardX}" y="${priceBlockY}" width="${cardW}" height="${cardH}" rx="24" fill="${isLight ? "#F1F5F9" : "#0F172A"}" fill-opacity="${isLight ? "1" : "0.42"}"/>
    <text x="${priceX}" y="${priceBlockY + 68}" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="52" font-weight="900" fill="${isLight ? spec.primaryColor : "#FFFFFF"}">${escapeXml(formatInr(spec.pricePaise))}</text>
    ${mrpPart}`;
      })()
    : "";

  const ctaY = Math.round(H * 0.78);
  const ctaW = Math.min(W - pad * 3, Math.max(320, spec.ctaText.length * 16 + 76));
  const ctaX = Math.round(cx - ctaW / 2);
  const footerY = Math.round(H * 0.90);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${escapeXml(spec.headline)}">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${spec.primaryColor}"/>
      <stop offset="100%" stop-color="${spec.secondaryColor}"/>
    </linearGradient>
  </defs>
  ${bgMarkup}
  <text x="${cx}" y="${topY}" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="${Math.round(Math.min(W, H) * 0.026)}" font-weight="800" fill="${isLight ? spec.primaryColor : "#FFFFFF"}" letter-spacing="3">${escapeXml(brandLabel)}</text>
  ${badgeMarkup}
  ${headlineMarkup}
  ${subMarkup}
  ${priceMarkup}
  <rect x="${ctaX}" y="${ctaY - 40}" width="${ctaW}" height="68" rx="34" fill="${isLight ? spec.primaryColor : "#FFFFFF"}"/>
  <text x="${cx}" y="${ctaY + 4}" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="28" font-weight="800" fill="${isLight ? "#FFFFFF" : spec.primaryColor}">${escapeXml(spec.ctaText)}</text>
  <text x="${cx}" y="${footerY}" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="24" font-weight="600" fill="${textMuted}">WhatsApp: ${escapeXml(spec.phone)}${spec.storeUrl ? `  ·  ${escapeXml(spec.storeUrl)}` : ""}</text>
</svg>`;
}

export function renderPosterPrintHtml(spec: PosterSpec): string {
  const fmt = POSTER_FORMATS[spec.formatId];
  const svg = renderPosterSvg(spec);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeXml(spec.headline)} — ${escapeXml(spec.businessName)}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 24px; background: #0f172a; font-family: system-ui, -apple-system, sans-serif; display: flex; flex-direction: column; align-items: center; gap: 16px; color: #f8fafc; }
    .meta { font-size: 13px; color: #cbd5e1; text-align: center; }
    .frame { width: min(92vw, 720px); background: #fff; border-radius: 16px; overflow: hidden; box-shadow: 0 24px 60px rgba(0,0,0,0.45); }
    .frame svg { display: block; width: 100%; height: auto; }
    @media print {
      body { background: #fff; padding: 0; }
      .meta { display: none; }
      .frame { width: 100%; max-width: none; border-radius: 0; box-shadow: none; }
    }
  </style>
</head>
<body>
  <div class="meta">${escapeXml(spec.businessName)} · ${escapeXml(fmt.label)} (${fmt.width}×${fmt.height}) · Use Browser Print → Save as PDF</div>
  <div class="frame">${svg}</div>
</body>
</html>`;
}
