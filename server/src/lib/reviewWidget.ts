export const WIDGET_LAYOUTS = ["GRID", "CAROUSEL", "LIST", "BADGE", "FLOATING"] as const;
export type WidgetLayout = (typeof WIDGET_LAYOUTS)[number];

export const WIDGET_THEMES = ["LIGHT", "DARK", "BRAND"] as const;
export type WidgetTheme = (typeof WIDGET_THEMES)[number];

export interface ReviewWidgetConfig {
  enabled: boolean;
  layout: WidgetLayout;
  theme: WidgetTheme;
  accentColor: string;
  minRating: number;
  maxReviews: number;
  showReviewerName: boolean;
  showDate: boolean;
  showReply: boolean;
  showWriteReviewCta: boolean;
  ctaText: string;
  showOnStorefront: boolean;
  hideDepioroBadge: boolean;
  pinnedReviewIds: string[];
}

export const DEFAULT_WIDGET_CONFIG: ReviewWidgetConfig = {
  enabled: true,
  layout: "GRID",
  theme: "LIGHT",
  accentColor: "#4F46E5",
  minRating: 4,
  maxReviews: 6,
  showReviewerName: true,
  showDate: true,
  showReply: false,
  showWriteReviewCta: true,
  ctaText: "Write a Review",
  showOnStorefront: true,
  hideDepioroBadge: false,
  pinnedReviewIds: [],
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function normalizeReviewWidgetConfig(
  raw: unknown,
  fallbackAccent?: string | null,
): ReviewWidgetConfig {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const layout =
    typeof input.layout === "string" && (WIDGET_LAYOUTS as readonly string[]).includes(input.layout)
      ? (input.layout as WidgetLayout)
      : DEFAULT_WIDGET_CONFIG.layout;
  const theme =
    typeof input.theme === "string" && (WIDGET_THEMES as readonly string[]).includes(input.theme)
      ? (input.theme as WidgetTheme)
      : DEFAULT_WIDGET_CONFIG.theme;

  const rawColor = typeof input.accentColor === "string" ? input.accentColor.trim() : "";
  const accentColor = HEX_COLOR_RE.test(rawColor)
    ? rawColor
    : fallbackAccent && HEX_COLOR_RE.test(fallbackAccent.trim())
      ? fallbackAccent.trim()
      : DEFAULT_WIDGET_CONFIG.accentColor;

  const minRatingRaw = Number(input.minRating);
  const minRating = Number.isFinite(minRatingRaw)
    ? Math.max(1, Math.min(5, Math.round(minRatingRaw)))
    : DEFAULT_WIDGET_CONFIG.minRating;

  const maxReviewsRaw = Number(input.maxReviews);
  const maxReviews = Number.isFinite(maxReviewsRaw)
    ? Math.max(1, Math.min(12, Math.round(maxReviewsRaw)))
    : DEFAULT_WIDGET_CONFIG.maxReviews;

  const ctaTextRaw = typeof input.ctaText === "string" ? input.ctaText.trim().slice(0, 48) : "";
  const pinnedRaw = Array.isArray(input.pinnedReviewIds) ? input.pinnedReviewIds : [];
  const pinnedReviewIds = Array.from(
    new Set(
      pinnedRaw
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .map((x) => x.trim()),
    ),
  ).slice(0, 6);

  return {
    enabled: typeof input.enabled === "boolean" ? input.enabled : DEFAULT_WIDGET_CONFIG.enabled,
    layout,
    theme,
    accentColor,
    minRating,
    maxReviews,
    showReviewerName:
      typeof input.showReviewerName === "boolean"
        ? input.showReviewerName
        : DEFAULT_WIDGET_CONFIG.showReviewerName,
    showDate: typeof input.showDate === "boolean" ? input.showDate : DEFAULT_WIDGET_CONFIG.showDate,
    showReply: typeof input.showReply === "boolean" ? input.showReply : DEFAULT_WIDGET_CONFIG.showReply,
    showWriteReviewCta:
      typeof input.showWriteReviewCta === "boolean"
        ? input.showWriteReviewCta
        : DEFAULT_WIDGET_CONFIG.showWriteReviewCta,
    ctaText: ctaTextRaw || DEFAULT_WIDGET_CONFIG.ctaText,
    showOnStorefront:
      typeof input.showOnStorefront === "boolean"
        ? input.showOnStorefront
        : DEFAULT_WIDGET_CONFIG.showOnStorefront,
    hideDepioroBadge:
      typeof input.hideDepioroBadge === "boolean"
        ? input.hideDepioroBadge
        : DEFAULT_WIDGET_CONFIG.hideDepioroBadge,
    pinnedReviewIds,
  };
}

export interface WidgetReviewInput {
  id: string;
  author: string;
  rating: number;
  text: string | null;
  reply: string | null;
  replyStatus: string;
  reviewedAt: Date | string | null;
  createdAt: Date | string;
}

export interface WidgetReviewItem {
  id: string;
  author: string;
  initials: string;
  rating: number;
  text: string;
  reply: string | null;
  dateIso: string;
  pinned: boolean;
}

export interface ReviewWidgetPayload {
  business: {
    name: string;
    city: string | null;
    category: string | null;
    slug: string;
  };
  summary: {
    averageRating: number;
    totalReviews: number;
    fiveStarCount: number;
    trustLabel: string;
  };
  ctaUrl: string | null;
  config: ReviewWidgetConfig;
  reviews: WidgetReviewItem[];
  generatedAt: string;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function sanitizeHttpUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function toTimestamp(d: Date | string | null | undefined): number {
  if (!d) return 0;
  const t = d instanceof Date ? d.getTime() : new Date(d).getTime();
  return Number.isFinite(t) ? t : 0;
}

function toIso(d: Date | string | null | undefined, fallback: Date | string): string {
  const ts = toTimestamp(d) || toTimestamp(fallback) || Date.now();
  return new Date(ts).toISOString();
}

export function deriveTrustLabel(avgRating: number, totalReviews: number): string {
  if (totalReviews === 0) return "Verified Local Business";
  if (avgRating >= 4.7 && totalReviews >= 10) return "Top Rated";
  if (avgRating >= 4.4 && totalReviews >= 5) return "Highly Rated";
  if (avgRating >= 4.0) return "Trusted Business";
  return "Verified Reviews";
}

export function buildReviewWidgetPayload(params: {
  business: { name: string; city: string | null; category: string | null; slug: string };
  reviews: WidgetReviewInput[];
  config: ReviewWidgetConfig;
  ctaUrl?: string | null;
}): ReviewWidgetPayload {
  const { business, reviews, config } = params;
  const totalReviews = reviews.length;
  const sumRating = reviews.reduce((s, r) => s + r.rating, 0);
  const averageRating = totalReviews > 0 ? Math.round((sumRating / totalReviews) * 10) / 10 : 0;
  const fiveStarCount = reviews.filter((r) => r.rating === 5).length;
  const trustLabel = deriveTrustLabel(averageRating, totalReviews);

  const pinnedIndex = new Map(config.pinnedReviewIds.map((id, idx) => [id, idx]));

  const eligible = reviews
    .filter((r) => r.rating >= config.minRating || pinnedIndex.has(r.id))
    .sort((a, b) => {
      const pa = pinnedIndex.has(a.id) ? pinnedIndex.get(a.id)! : 999;
      const pb = pinnedIndex.has(b.id) ? pinnedIndex.get(b.id)! : 999;
      if (pa !== pb) return pa - pb;
      const hasTextA = (a.text ?? "").trim().length > 0 ? 1 : 0;
      const hasTextB = (b.text ?? "").trim().length > 0 ? 1 : 0;
      if (hasTextA !== hasTextB) return hasTextB - hasTextA;
      if (b.rating !== a.rating) return b.rating - a.rating;
      return (
        (toTimestamp(b.reviewedAt) || toTimestamp(b.createdAt)) -
        (toTimestamp(a.reviewedAt) || toTimestamp(a.createdAt))
      );
    })
    .slice(0, config.maxReviews)
    .map<WidgetReviewItem>((r) => {
      const displayAuthor = config.showReviewerName ? r.author.trim() || "Verified Customer" : "Verified Customer";
      const initials = displayAuthor
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() ?? "")
        .join("") || "VC";
      return {
        id: r.id,
        author: displayAuthor,
        initials,
        rating: r.rating,
        text: (r.text ?? "").trim(),
        reply: config.showReply && r.replyStatus === "REPLIED" && r.reply ? r.reply.trim() : null,
        dateIso: toIso(r.reviewedAt, r.createdAt),
        pinned: pinnedIndex.has(r.id),
      };
    });

  return {
    business,
    summary: {
      averageRating,
      totalReviews,
      fiveStarCount,
      trustLabel,
    },
    ctaUrl: sanitizeHttpUrl(params.ctaUrl),
    config,
    reviews: eligible,
    generatedAt: new Date().toISOString(),
  };
}

export function recommendedWidgetHeight(layout: WidgetLayout, reviewCount: number): number {
  switch (layout) {
    case "BADGE":
      return 116;
    case "FLOATING":
      return 92;
    case "CAROUSEL":
      return 310;
    case "LIST":
      return Math.min(680, 160 + Math.max(1, reviewCount) * 125);
    case "GRID":
    default:
      return Math.min(640, 175 + Math.ceil(Math.max(1, reviewCount) / 2) * 165);
  }
}

export function renderTrustBadgeSvg(payload: ReviewWidgetPayload): string {
  const { business, summary, config } = payload;
  const isDark = config.theme === "DARK";
  const isBrand = config.theme === "BRAND";
  const bg = isBrand ? config.accentColor : isDark ? "#0f172a" : "#ffffff";
  const border = isBrand ? "rgba(255,255,255,0.22)" : isDark ? "#334155" : "#e2e8f0";
  const fg = isBrand || isDark ? "#f8fafc" : "#0f172a";
  const muted = isBrand ? "rgba(255,255,255,0.82)" : isDark ? "#94a3b8" : "#64748b";
  const pillBg = isBrand ? "rgba(255,255,255,0.18)" : isDark ? "#1e293b" : "#f1f5f9";
  const pillFg = isBrand ? "#ffffff" : config.accentColor;

  const ratingStr = summary.totalReviews > 0 ? summary.averageRating.toFixed(1) : "New";
  const filledStars = Math.round(summary.averageRating);
  const starsText = "★".repeat(Math.max(0, Math.min(5, filledStars))) + "☆".repeat(Math.max(0, 5 - Math.min(5, filledStars)));
  const countLabel =
    summary.totalReviews === 1 ? "1 Google review" : `${summary.totalReviews} Google reviews`;
  const bizName = escapeHtml(business.name.slice(0, 32));
  const trustLabel = escapeHtml(summary.trustLabel);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="320" height="86" viewBox="0 0 320 86" role="img" aria-label="${bizName} ${ratingStr} stars from ${escapeHtml(countLabel)}">
  <rect x="1" y="1" width="318" height="84" rx="14" fill="${bg}" stroke="${border}" stroke-width="1.5"/>
  <rect x="14" y="14" width="56" height="58" rx="12" fill="${pillBg}"/>
  <text x="42" y="42" text-anchor="middle" font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-size="22" font-weight="800" fill="${pillFg}">${escapeHtml(ratingStr)}</text>
  <text x="42" y="60" text-anchor="middle" font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-size="11" font-weight="700" fill="#f59e0b">${starsText}</text>
  <text x="84" y="31" font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-size="13.5" font-weight="700" fill="${fg}">${bizName}</text>
  <text x="84" y="49" font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-size="11.5" font-weight="500" fill="${muted}">${escapeHtml(countLabel)} · Google</text>
  <rect x="84" y="57" width="112" height="17" rx="8.5" fill="${pillBg}"/>
  <text x="140" y="69" text-anchor="middle" font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-size="10" font-weight="700" fill="${pillFg}">✓ ${trustLabel}</text>
</svg>`;
}

function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return "";
  }
}

export function renderReviewWidgetHtml(payload: ReviewWidgetPayload): string {
  const { business, summary, config, reviews, ctaUrl } = payload;
  const isDark = config.theme === "DARK";
  const isBrand = config.theme === "BRAND";

  const surfaceBg = isBrand ? config.accentColor : isDark ? "#0f172a" : "#ffffff";
  const cardBg = isBrand ? "rgba(255,255,255,0.12)" : isDark ? "#1e293b" : "#f8fafc";
  const border = isBrand ? "rgba(255,255,255,0.2)" : isDark ? "#334155" : "#e2e8f0";
  const textPrimary = isBrand || isDark ? "#f8fafc" : "#0f172a";
  const textMuted = isBrand ? "rgba(255,255,255,0.8)" : isDark ? "#94a3b8" : "#64748b";
  const ctaBg = isBrand ? "#ffffff" : config.accentColor;
  const ctaFg = isBrand ? config.accentColor : "#ffffff";

  const ratingStr = summary.totalReviews > 0 ? summary.averageRating.toFixed(1) : "5.0";
  const starStr = (n: number) =>
    `${"★".repeat(Math.max(0, Math.min(5, n)))}${"☆".repeat(Math.max(0, 5 - Math.min(5, n)))}`;

  const ctaButton =
    config.showWriteReviewCta && ctaUrl
      ? `<a class="cta" href="${escapeHtml(ctaUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(config.ctaText)}</a>`
      : "";

  const footerHtml = config.hideDepioroBadge
    ? ""
    : `<div class="foot">Verified Google Reviews · Powered by <strong>DEPIORO AI</strong></div>`;

  if (config.layout === "BADGE" || config.layout === "FLOATING") {
    const isFloating = config.layout === "FLOATING";
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(business.name)} — Verified Reviews</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:transparent;padding:6px;color:${textPrimary}}
  .pill{display:flex;align-items:center;justify-content:space-between;gap:12px;background:${surfaceBg};border:1px solid ${border};border-radius:${isFloating ? "999px" : "16px"};padding:${isFloating ? "10px 16px" : "14px 16px"};box-shadow:0 4px 14px rgba(15,23,42,0.08)}
  .left{display:flex;align-items:center;gap:12px;min-width:0}
  .score{font-size:24px;font-weight:800;line-height:1;color:${isBrand ? "#fff" : config.accentColor}}
  .stars{color:#f59e0b;font-size:13px;letter-spacing:1px}
  .name{font-size:13px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .meta{font-size:11px;color:${textMuted};margin-top:2px}
  .cta{display:inline-block;text-decoration:none;background:${ctaBg};color:${ctaFg};font-size:12px;font-weight:700;padding:8px 14px;border-radius:999px;white-space:nowrap}
  .foot{font-size:10px;color:${textMuted};text-align:center;margin-top:6px}
</style>
</head>
<body>
  <div class="pill">
    <div class="left">
      <div class="score">${escapeHtml(ratingStr)}</div>
      <div style="min-width:0">
        <div class="stars">${starStr(Math.round(summary.averageRating))}</div>
        <div class="name">${escapeHtml(business.name)}</div>
        <div class="meta">${summary.totalReviews} Google reviews · ${escapeHtml(summary.trustLabel)}</div>
      </div>
    </div>
    ${ctaButton}
  </div>
  ${isFloating ? "" : footerHtml}
</body>
</html>`;
  }

  const cardsHtml =
    reviews.length === 0
      ? `<div class="empty">No matching reviews yet. Be the first to review ${escapeHtml(business.name)}!</div>`
      : reviews
          .map(
            (r) => `<article class="card">
        <div class="card-head">
          <div class="avatar">${escapeHtml(r.initials)}</div>
          <div class="who">
            <div class="author">${escapeHtml(r.author)}</div>
            <div class="sub"><span class="stars">${starStr(r.rating)}</span>${config.showDate ? ` · ${escapeHtml(formatShortDate(r.dateIso))}` : ""}</div>
          </div>
        </div>
        ${r.text ? `<p class="body">${escapeHtml(r.text)}</p>` : `<p class="body muted">Rated ${r.rating} out of 5 stars on Google.</p>`}
        ${r.reply ? `<div class="reply"><strong>Owner reply:</strong> ${escapeHtml(r.reply)}</div>` : ""}
      </article>`,
          )
          .join("");

  const layoutCss =
    config.layout === "CAROUSEL"
      ? `.items{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;padding-bottom:6px}.card{flex:0 0 280px;scroll-snap-align:start}`
      : config.layout === "LIST"
        ? `.items{display:flex;flex-direction:column;gap:10px}`
        : `.items{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(business.name)} — Customer Reviews</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:transparent;color:${textPrimary};padding:8px}
  .wrap{background:${surfaceBg};border:1px solid ${border};border-radius:18px;padding:18px}
  .top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;padding-bottom:14px;border-bottom:1px solid ${border}}
  .summary{display:flex;align-items:center;gap:12px}
  .big{font-size:30px;font-weight:800;line-height:1;color:${isBrand ? "#fff" : config.accentColor}}
  .stars{color:#f59e0b;font-size:13px;letter-spacing:1px}
  .title{font-size:15px;font-weight:700}
  .meta{font-size:12px;color:${textMuted};margin-top:2px}
  .cta{display:inline-block;text-decoration:none;background:${ctaBg};color:${ctaFg};font-size:12px;font-weight:700;padding:9px 15px;border-radius:10px;white-space:nowrap}
  ${layoutCss}
  .card{background:${cardBg};border:1px solid ${border};border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:8px}
  .card-head{display:flex;align-items:center;gap:10px}
  .avatar{width:34px;height:34px;border-radius:999px;background:${isBrand ? "rgba(255,255,255,0.22)" : config.accentColor};color:#fff;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0}
  .who{min-width:0}
  .author{font-size:13px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .sub{font-size:11px;color:${textMuted}}
  .body{font-size:13px;line-height:1.5;color:${textPrimary}}
  .muted{color:${textMuted};font-style:italic}
  .reply{font-size:11.5px;line-height:1.45;color:${textMuted};padding:8px 10px;border-left:2px solid ${isBrand ? "#fff" : config.accentColor};background:${isBrand ? "rgba(255,255,255,0.08)" : isDark ? "rgba(15,23,42,0.5)" : "#ffffff"};border-radius:0 8px 8px 0}
  .empty{text-align:center;padding:24px;font-size:13px;color:${textMuted}}
  .foot{font-size:11px;color:${textMuted};text-align:center;margin-top:14px}
</style>
</head>
<body>
  <section class="wrap">
    <header class="top">
      <div class="summary">
        <div class="big">${escapeHtml(ratingStr)}</div>
        <div>
          <div class="title">${escapeHtml(business.name)}</div>
          <div class="meta"><span class="stars">${starStr(Math.round(summary.averageRating))}</span> · ${summary.totalReviews} Google reviews · ${escapeHtml(summary.trustLabel)}</div>
        </div>
      </div>
      ${ctaButton}
    </header>
    <div class="items">${cardsHtml}</div>
    ${footerHtml}
  </section>
</body>
</html>`;
}

export interface WidgetEmbedSnippets {
  embedUrl: string;
  badgeUrl: string;
  jsonUrl: string;
  recommendedHeight: number;
  iframeHtml: string;
  scriptHtml: string;
  badgeImgHtml: string;
}

export function generateWidgetEmbedSnippets(params: {
  apiOrigin: string;
  slug: string;
  businessName: string;
  layout: WidgetLayout;
  reviewCount: number;
  storeUrl?: string;
}): WidgetEmbedSnippets {
  const origin = params.apiOrigin.replace(/\/$/, "");
  const slugEnc = encodeURIComponent(params.slug);
  const embedUrl = `${origin}/api/public/review-widget/${slugEnc}/embed`;
  const badgeUrl = `${origin}/api/public/review-widget/${slugEnc}/badge.svg`;
  const jsonUrl = `${origin}/api/public/review-widget/${slugEnc}`;
  const height = recommendedWidgetHeight(params.layout, params.reviewCount);
  const titleAttr = escapeHtml(`${params.businessName} Verified Google Reviews`);

  const iframeHtml = `<iframe src="${embedUrl}" title="${titleAttr}" style="width:100%;max-width:960px;height:${height}px;border:0;overflow:hidden;border-radius:16px;" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>`;

  const scriptHtml = `<div id="depioro-reviews-${slugEnc}" data-src="${embedUrl}"></div>
<script>(function(){var el=document.getElementById("depioro-reviews-${slugEnc}");if(!el)return;var f=document.createElement("iframe");f.src=el.getAttribute("data-src");f.title="${titleAttr}";f.style.cssText="width:100%;max-width:960px;height:${height}px;border:0;border-radius:16px;";f.loading="lazy";el.appendChild(f);})();</script>`;

  const linkTarget = sanitizeHttpUrl(params.storeUrl);
  const imgTag = `<img src="${badgeUrl}" alt="${titleAttr}" width="320" height="86" loading="lazy" />`;
  const badgeImgHtml = linkTarget
    ? `<a href="${escapeHtml(linkTarget)}" target="_blank" rel="noopener noreferrer">${imgTag}</a>`
    : imgTag;

  return {
    embedUrl,
    badgeUrl,
    jsonUrl,
    recommendedHeight: height,
    iframeHtml,
    scriptHtml,
    badgeImgHtml,
  };
}
