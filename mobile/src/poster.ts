import { api, post } from "./api";

export type PosterFormatId =
  | "SQUARE_POST"
  | "PORTRAIT_FEED"
  | "STORY_REEL"
  | "GBP_LANDSCAPE"
  | "WHATSAPP_BANNER";

export type PosterTemplateId =
  | "FESTIVE_ARCH"
  | "PRODUCT_SPOTLIGHT"
  | "FLASH_SALE_BOLT"
  | "MINIMAL_LUXE"
  | "LOCAL_TRUST_CARD";

export interface PosterFormatSpec {
  id: PosterFormatId;
  label: string;
  aspectLabel: string;
  width: number;
  height: number;
  bestFor: string;
}

export interface PosterTemplateMeta {
  id: PosterTemplateId;
  name: string;
  tagline: string;
  defaultPrimary: string;
  defaultSecondary: string;
  darkSurface: boolean;
}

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

export interface PosterProductItem {
  id: string;
  name: string;
  price: number;
  mrp: number | null;
}

export interface PosterCatalogResponse {
  formats: PosterFormatSpec[];
  templates: PosterTemplateMeta[];
  brandColors: { primaryColor: string; secondaryColor: string };
  defaultSpec: PosterSpec;
  products: PosterProductItem[];
}

export interface PosterRenderResponse {
  spec: PosterSpec;
  svg: string;
  format: PosterFormatSpec;
  template: PosterTemplateMeta;
}

export function fetchPosterCatalog() {
  return api<PosterCatalogResponse>("/ai/poster-studio/catalog");
}

export function renderPosterSpec(payload: Partial<PosterSpec> & { productId?: string }) {
  return post<PosterRenderResponse>("/ai/poster-studio/render", payload);
}

export function savePosterToLibrary(input: {
  spec: PosterSpec;
  caption: string;
  occasion?: string;
}) {
  const theme =
    input.spec.templateId === "PRODUCT_SPOTLIGHT"
      ? "royal"
      : input.spec.templateId === "LOCAL_TRUST_CARD"
        ? "fresh"
        : input.spec.templateId === "MINIMAL_LUXE"
          ? "night"
          : "festive";
  return post<{ id: string }>("/ai/posts", {
    kind: input.spec.pricePaise ? "PRODUCT" : "OFFER",
    occasion: (input.occasion || input.spec.headline).slice(0, 80),
    language: "hinglish",
    caption: input.caption.slice(0, 2200),
    hashtags: [],
    headline: input.spec.headline.slice(0, 60),
    subtext: input.spec.subtext.slice(0, 140),
    badge: input.spec.badge.slice(0, 24) || null,
    theme,
    aiGenerated: true,
  });
}

export function formatPosterCaption(spec: PosterSpec): string {
  const lines: string[] = [];
  if (spec.badge.trim()) lines.push(`*${spec.badge.trim().toUpperCase()}*`);
  if (spec.headline.trim()) lines.push(`*${spec.headline.trim()}*`);
  if (spec.subtext.trim()) lines.push(spec.subtext.trim());
  if (spec.pricePaise && spec.pricePaise > 0) {
    const price = `₹${Math.round(spec.pricePaise / 100).toLocaleString("en-IN")}`;
    if (spec.mrpPaise && spec.mrpPaise > spec.pricePaise) {
      const mrp = `₹${Math.round(spec.mrpPaise / 100).toLocaleString("en-IN")}`;
      const pct = Math.round(((spec.mrpPaise - spec.pricePaise) / spec.mrpPaise) * 100);
      lines.push(`Price: ${price} (MRP ${mrp}${pct >= 5 ? ` · Save ${pct}%` : ""})`);
    } else {
      lines.push(`Price: ${price}`);
    }
  }
  const byline = spec.city.trim() ? `${spec.businessName} (${spec.city})` : spec.businessName;
  const footer = [
    spec.ctaText.trim(),
    byline,
    spec.phone.trim() ? `WhatsApp: ${spec.phone.trim()}` : "",
    spec.storeUrl.trim(),
  ].filter(Boolean);
  if (footer.length) {
    lines.push("");
    lines.push(footer.join("\n"));
  }
  return lines.join("\n").trim();
}

export function buildPosterWaUrl(spec: PosterSpec): string {
  return ["https:", "//", "wa.me/?text=", encodeURIComponent(formatPosterCaption(spec))].join("");
}

export const POSTER_COLOR_PRESETS: { label: string; primary: string; secondary: string }[] = [
  { label: "Violet", primary: "#7657F6", secondary: "#0EA5E9" },
  { label: "Festive", primary: "#EA580C", secondary: "#F59E0B" },
  { label: "Sale", primary: "#DC2626", secondary: "#F97316" },
  { label: "Emerald", primary: "#059669", secondary: "#0284C7" },
  { label: "Luxe", primary: "#0F172A", secondary: "#D97706" },
];
