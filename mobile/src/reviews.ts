import { api, post, put } from "./api";

export type ReviewReplyTone = "friendly" | "professional" | "concise";
export type QrKitFormat = "A4_POSTER" | "A5_TENT" | "COUNTER_CARD" | "RECEIPT_STICKER";
export type QrKitTheme = "emerald" | "midnight" | "royal" | "saffron" | "minimal";
export type QrKitLanguage = "hinglish" | "hindi" | "english";

export interface QrFormatSpec {
  id: QrKitFormat;
  label: string;
  dimensionsLabel: string;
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

export interface QrCampaignOption {
  id: string;
  name: string;
  slug: string;
  channel: string;
  minHappyStars: number;
  funnelUrl: string;
}

export interface ReviewQrKitResponse {
  business: { name: string; city: string | null; storeSlug: string; aiLanguage: string };
  googleReviewLink: string | null;
  campaigns: QrCampaignOption[];
  formats: QrFormatSpec[];
  themes: QrThemeSpec[];
  languages: QrCopySpec[];
}

export interface ReviewTemplateItem {
  id: string;
  name: string;
  category: string;
  language: string;
  tone: string;
  body: string;
  usageCount: number;
  isDefault: boolean;
}

export interface ReviewTemplatesResponse {
  templates: ReviewTemplateItem[];
  brandVoice: {
    defaultLanguage: string;
    defaultTone: ReviewReplyTone;
    signature: string;
  };
}

export function fetchReviewQrKit() {
  return api<ReviewQrKitResponse>("/ai/reviews/qr-kit");
}

export function fetchReviewTemplates() {
  return api<ReviewTemplatesResponse>("/ai/reviews/templates");
}

export function applyReviewTemplate(templateId: string, reviewId: string) {
  return post<{ rendered: string }>(`/ai/reviews/templates/${templateId}/apply`, { reviewId });
}

export function draftReviewReplies(input: { ids?: string[]; tone?: ReviewReplyTone }) {
  return post<{ drafted: number }>("/ai/reviews/draft", input);
}

export function saveReviewReply(id: string, reply: string, replyStatus: "DRAFTED" | "REPLIED") {
  return put(`/ai/reviews/${id}`, { reply, replyStatus });
}

export function postReviewReplyToGoogle(id: string, reply: string) {
  return post(`/ai/reviews/${id}/post-reply`, { reply });
}

export function syncReviewsFromGoogle() {
  return post<{ added?: number; synced?: number }>("/ai/reviews/sync");
}

export function requestReviewsOnWhatsApp(limit = 5) {
  return post<{ sent?: number }>("/ai/reviews/request", { limit });
}

export function buildStandeeShareMessage(input: {
  businessName: string;
  city?: string | null;
  targetUrl: string;
  headline: string;
  steps?: string | null;
  thanks?: string | null;
  incentiveNote?: string | null;
}): string {
  const title = input.city?.trim()
    ? `*${input.businessName.trim()}* (${input.city.trim()})`
    : `*${input.businessName.trim()}*`;
  const lines: string[] = [title, "⭐⭐⭐⭐⭐", input.headline.trim()];
  if (input.incentiveNote?.trim()) {
    lines.push(`🎁 ${input.incentiveNote.trim()}`);
  }
  lines.push("");
  lines.push(`Review link: ${input.targetUrl.trim()}`);
  if (input.steps?.trim()) lines.push(input.steps.trim());
  if (input.thanks?.trim()) {
    lines.push("");
    lines.push(input.thanks.trim());
  }
  return lines.join("\n").trim();
}

export function buildStandeeWaUrl(message: string): string {
  return ["https:", "//", "wa.me/?text=", encodeURIComponent(message.trim())].join("");
}

/**
 * Generates a deterministic 15x15 QR-inspired visual matrix purely from the target URL string
 * (zero third-party SVG/QR dependencies) with genuine 3-corner finder patterns for crisp standee preview.
 */
export function buildDeterministicQrMatrix(seed: string, size = 15): boolean[][] {
  const grid: boolean[][] = Array.from({ length: size }, () => Array.from({ length: size }, () => false));
  const placeFinder = (rowOffset: number, colOffset: number) => {
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const border = r === 0 || r === 4 || c === 0 || c === 4;
        const center = r === 2 && c === 2;
        grid[rowOffset + r][colOffset + c] = border || center;
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, size - 5);
  placeFinder(size - 5, 0);

  let hash = 2166136261;
  const input = seed || "depioro-review";
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 6 && c < 6;
      const inTopRight = r < 6 && c >= size - 6;
      const inBottomLeft = r >= size - 6 && c < 6;
      if (inTopLeft || inTopRight || inBottomLeft) continue;
      hash ^= (r * 31 + c * 17) & 0xff;
      hash = Math.imul(hash, 16777619);
      grid[r][c] = (Math.abs(hash) % 10) < 5;
    }
  }
  return grid;
}
