/**
 * Zero-dependency helpers for Mobile AI Poster Renderer & Direct Share (Phase 164).
 */

export interface PosterShareSpec {
  businessName: string;
  city?: string | null;
  headline: string;
  subtext?: string | null;
  badge?: string | null;
  ctaText?: string | null;
  phone?: string | null;
  storeUrl?: string | null;
  pricePaise?: number | null;
  mrpPaise?: number | null;
}

export function computePosterSavingsPct(
  pricePaise: number | null | undefined,
  mrpPaise: number | null | undefined,
): number {
  if (!pricePaise || !mrpPaise || pricePaise <= 0 || mrpPaise <= pricePaise) {
    return 0;
  }
  return Math.round(((mrpPaise - pricePaise) / mrpPaise) * 100);
}

export function getPosterAspectRatio(width: number, height: number): number {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return 1;
  }
  return Math.min(2, Math.max(0.5, Number((width / height).toFixed(4))));
}

function formatInrSimple(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;
}

export function formatPosterShareCaption(spec: PosterShareSpec): string {
  const lines: string[] = [];
  const headline = spec.headline.trim();
  if (spec.badge?.trim()) {
    lines.push(`*${spec.badge.trim().toUpperCase()}*`);
  }
  if (headline) {
    lines.push(`*${headline}*`);
  }
  if (spec.subtext?.trim()) {
    lines.push(spec.subtext.trim());
  }
  if (spec.pricePaise && spec.pricePaise > 0) {
    const savings = computePosterSavingsPct(spec.pricePaise, spec.mrpPaise);
    const pricePart =
      spec.mrpPaise && spec.mrpPaise > spec.pricePaise
        ? `Price: ${formatInrSimple(spec.pricePaise)} (MRP ${formatInrSimple(spec.mrpPaise)}${savings >= 5 ? ` · Save ${savings}%` : ""})`
        : `Price: ${formatInrSimple(spec.pricePaise)}`;
    lines.push(pricePart);
  }
  const footer: string[] = [];
  if (spec.ctaText?.trim()) footer.push(spec.ctaText.trim());
  const byline = spec.city?.trim()
    ? `${spec.businessName.trim()} (${spec.city.trim()})`
    : spec.businessName.trim();
  if (byline) footer.push(byline);
  if (spec.phone?.trim()) footer.push(`WhatsApp: ${spec.phone.trim()}`);
  if (spec.storeUrl?.trim()) footer.push(spec.storeUrl.trim());

  if (footer.length) {
    lines.push("");
    lines.push(footer.join("\n"));
  }
  return lines.join("\n").trim();
}

export function buildPosterWhatsAppShareUrl(spec: PosterShareSpec): string {
  const message = formatPosterShareCaption(spec);
  return ["https:", "//", "wa.me/?text=", encodeURIComponent(message)].join("");
}

export function mapTemplateToSocialTheme(
  templateId: string,
): "festive" | "royal" | "fresh" | "night" {
  switch (templateId) {
    case "PRODUCT_SPOTLIGHT":
      return "royal";
    case "LOCAL_TRUST_CARD":
      return "fresh";
    case "MINIMAL_LUXE":
      return "night";
    default:
      return "festive";
  }
}
