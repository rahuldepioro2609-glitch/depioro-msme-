/**
 * Phase 85: Social Engagement Inbox Engine (Facebook & Instagram Comments)
 * Zero-dependency English & Hinglish sentiment/intent triage, high-intent lead detection,
 * business-grounded reply drafting, deduplicated inbox storage, and OWASP CSV export.
 */

import type { SocialChannel } from "../providers/social.js";

export type CommentSentiment = "POSITIVE" | "NEUTRAL" | "NEGATIVE";
export type CommentIntent =
  | "LEAD_INQUIRY"
  | "PRICE_REQUEST"
  | "COMPLAINT"
  | "PRAISE"
  | "SPAM"
  | "GENERAL";
export type CommentPriority = "URGENT" | "HIGH" | "NORMAL" | "LOW";
export type CommentStatus = "OPEN" | "DRAFTED" | "REPLIED" | "HIDDEN";

export interface SocialInboxComment {
  id: string;
  externalId: string;
  postId: string | null;
  postHeadline: string;
  channel: SocialChannel;
  authorName: string;
  text: string;
  createdAt: string;
  sentiment: CommentSentiment;
  intent: CommentIntent;
  priority: CommentPriority;
  isHighIntentLead: boolean;
  status: CommentStatus;
  replyDraft?: string | null;
  replyText?: string | null;
  repliedAt?: string | null;
  replyRef?: string | null;
}

export interface SocialInboxStore {
  lastSyncedAt: string | null;
  comments: SocialInboxComment[];
}

export const SOCIAL_INBOX_RULE_TYPE = "SOCIAL_ENGAGEMENT_INBOX";
export const MAX_INBOX_COMMENTS = 200;

const PRICE_PATTERNS = [
  /\b(price|rate|cost|mrp|charges?|fees?|kitne\s*ka|kitna|kya\s*rate|how\s*much|pp|dm\s*price)\b/i,
];

const LEAD_PATTERNS = [
  /\b(order|book|booking|delivery|deliver|available|stock|location|address|timing|open|whatsapp|number|contact|shop\s*kaha|kahan|chahiye|lena\s*hai|buy|send\s*details)\b/i,
];

const COMPLAINT_PATTERNS = [
  /\b(worst|bad|poor|rude|late|broken|damaged|fake|fraud|scam|bakwas|ghatiya|kharab|complaint|refund|never\s*again|disappointed|pathetic|cheating)\b/i,
];

const PRAISE_PATTERNS = [
  /\b(awesome|amazing|great|best|superb|love|loved|nice|good|excellent|bahut\s*accha|mast|shandar|zabardast|thank|thanks|helpful|recommended|beautiful)\b/i,
];

const SPAM_PATTERNS = [
  /\b(crypto|forex|binary\s*trading|earn\s*\$|click\s*bio|promo\s*dm|follow\s*for\s*follow|free\s*followers)\b/i,
];

export interface CommentClassification {
  sentiment: CommentSentiment;
  intent: CommentIntent;
  priority: CommentPriority;
  isHighIntentLead: boolean;
}

/** Classifies a Facebook/Instagram comment by sentiment, buyer intent, and triage priority. */
export function classifySocialComment(text: string): CommentClassification {
  const clean = text.trim();
  if (!clean) {
    return { sentiment: "NEUTRAL", intent: "GENERAL", priority: "LOW", isHighIntentLead: false };
  }

  if (SPAM_PATTERNS.some((re) => re.test(clean))) {
    return { sentiment: "NEUTRAL", intent: "SPAM", priority: "LOW", isHighIntentLead: false };
  }

  const hasComplaint = COMPLAINT_PATTERNS.some((re) => re.test(clean));
  const hasPrice = PRICE_PATTERNS.some((re) => re.test(clean));
  const hasLead = LEAD_PATTERNS.some((re) => re.test(clean));
  const hasPraise = PRAISE_PATTERNS.some((re) => re.test(clean));

  if (hasComplaint) {
    return {
      sentiment: "NEGATIVE",
      intent: "COMPLAINT",
      priority: "URGENT",
      isHighIntentLead: false,
    };
  }

  if (hasPrice) {
    return {
      sentiment: hasPraise ? "POSITIVE" : "NEUTRAL",
      intent: "PRICE_REQUEST",
      priority: "HIGH",
      isHighIntentLead: true,
    };
  }

  if (hasLead) {
    return {
      sentiment: hasPraise ? "POSITIVE" : "NEUTRAL",
      intent: "LEAD_INQUIRY",
      priority: "HIGH",
      isHighIntentLead: true,
    };
  }

  if (hasPraise) {
    return {
      sentiment: "POSITIVE",
      intent: "PRAISE",
      priority: "NORMAL",
      isHighIntentLead: false,
    };
  }

  return {
    sentiment: "NEUTRAL",
    intent: "GENERAL",
    priority: "NORMAL",
    isHighIntentLead: false,
  };
}

/** Generates a business-grounded reply draft in Hinglish, Hindi, or English. */
export function draftSocialCommentReply(params: {
  comment: Pick<SocialInboxComment, "authorName" | "intent" | "sentiment">;
  businessName: string;
  city?: string | null;
  phone?: string | null;
  language?: "hinglish" | "hindi" | "english";
}): string {
  const lang = params.language ?? "hinglish";
  const firstName = params.comment.authorName.trim().split(/\s+/)[0] || "ji";
  const biz = params.businessName.trim() || "our store";
  const phoneCue = params.phone?.trim() ? ` (${params.phone.trim()})` : "";
  const cityCue = params.city?.trim() ? `, ${params.city.trim()}` : "";

  if (params.comment.intent === "COMPLAINT") {
    if (lang === "hindi") {
      return `नमस्ते ${firstName} जी, असुविधा के लिए हमें खेद है। कृपया हमें ${biz}${phoneCue} पर कॉल या व्हाट्सएप करें ताकि हम तुरंत आपकी समस्या हल कर सकें।`;
    }
    if (lang === "english") {
      return `Hi ${firstName}, we're truly sorry for the inconvenience. Please call or WhatsApp ${biz}${phoneCue} so our team can resolve this for you right away.`;
    }
    return `Namaste ${firstName} ji, inconvenience ke liye sorry! Please humein ${biz}${phoneCue} par call ya WhatsApp karein — hum turant aapka issue resolve karenge.`;
  }

  if (params.comment.intent === "PRICE_REQUEST" || params.comment.intent === "LEAD_INQUIRY") {
    if (lang === "hindi") {
      return `नमस्ते ${firstName} जी! लेटेस्ट प्राइस और ऑर्डर के लिए कृपया हमें व्हाट्सएप करें${phoneCue} या ${biz}${cityCue} पर विजिट करें। हम आपकी मदद के लिए तैयार हैं!`;
    }
    if (lang === "english") {
      return `Hi ${firstName}! Thanks for reaching out. Please WhatsApp or call ${biz}${phoneCue} for the latest price & quick order — or visit us in ${params.city?.trim() || "store"} today!`;
    }
    return `Namaste ${firstName} ji! Latest price aur quick order ke liye humein WhatsApp karein${phoneCue} ya ${biz}${cityCue} visit karein — hum aapko saari details bhej dete hain!`;
  }

  if (params.comment.intent === "PRAISE") {
    if (lang === "hindi") {
      return `बहुत-बहुत धन्यवाद ${firstName} जी! आपके प्यार और सपोर्ट के लिए ${biz} टीम आभारी है। जल्द फिर मिलते हैं!`;
    }
    if (lang === "english") {
      return `Thank you so much, ${firstName}! We truly appreciate your support for ${biz}. Hope to see you again soon!`;
    }
    return `Thank you so much ${firstName} ji! Aapke pyar aur support ke liye ${biz} team dil se shukriya kehti hai. Jaldi phir milte hain!`;
  }

  if (lang === "hindi") {
    return `नमस्ते ${firstName} जी, कमेंट के लिए धन्यवाद! किसी भी जानकारी के लिए ${biz}${phoneCue} पर संपर्क करें।`;
  }
  if (lang === "english") {
    return `Hi ${firstName}, thanks for commenting! Reach out to ${biz}${phoneCue} anytime if you have any questions.`;
  }
  return `Namaste ${firstName} ji, comment ke liye shukriya! Kisi bhi jaankari ke liye ${biz}${phoneCue} par message ya call karein.`;
}

export function normalizeInboxStore(raw: unknown): SocialInboxStore {
  if (!raw || typeof raw !== "object") {
    return { lastSyncedAt: null, comments: [] };
  }
  const obj = raw as Record<string, unknown>;
  const lastSyncedAt = typeof obj.lastSyncedAt === "string" ? obj.lastSyncedAt : null;
  const comments = Array.isArray(obj.comments)
    ? (obj.comments.filter((c): c is SocialInboxComment => Boolean(c && typeof c === "object" && (c as SocialInboxComment).externalId)))
    : [];
  return { lastSyncedAt, comments: comments.slice(0, MAX_INBOX_COMMENTS) };
}

/** Merges incoming synced comments into existing store without overwriting replies or duplicating externalIds. */
export function mergeSocialComments(
  existing: SocialInboxComment[],
  incoming: Array<{
    externalId: string;
    postId: string | null;
    postHeadline: string;
    channel: SocialChannel;
    authorName: string;
    text: string;
    createdAt: string;
  }>,
): { merged: SocialInboxComment[]; addedCount: number } {
  const byExternal = new Map<string, SocialInboxComment>();
  for (const item of existing) {
    byExternal.set(item.externalId, item);
  }

  let addedCount = 0;
  for (const inc of incoming) {
    if (byExternal.has(inc.externalId)) continue;
    const triage = classifySocialComment(inc.text);
    const id = `sc_${inc.channel.toLowerCase()}_${inc.externalId.replace(/[^a-zA-Z0-9_-]/g, "").slice(-16) || Date.now()}`;
    byExternal.set(inc.externalId, {
      id,
      externalId: inc.externalId,
      postId: inc.postId,
      postHeadline: inc.postHeadline,
      channel: inc.channel,
      authorName: inc.authorName || "Customer",
      text: inc.text.trim(),
      createdAt: inc.createdAt,
      sentiment: triage.sentiment,
      intent: triage.intent,
      priority: triage.priority,
      isHighIntentLead: triage.isHighIntentLead,
      status: triage.intent === "SPAM" ? "HIDDEN" : "OPEN",
      replyDraft: null,
      replyText: null,
      repliedAt: null,
      replyRef: null,
    });
    addedCount++;
  }

  const priorityRank: Record<CommentPriority, number> = {
    URGENT: 0,
    HIGH: 1,
    NORMAL: 2,
    LOW: 3,
  };

  const merged = Array.from(byExternal.values())
    .sort((a, b) => {
      // Unreplied high-priority items float near top; otherwise newest first
      const aOpen = a.status === "OPEN" || a.status === "DRAFTED" ? 0 : 1;
      const bOpen = b.status === "OPEN" || b.status === "DRAFTED" ? 0 : 1;
      if (aOpen !== bOpen) return aOpen - bOpen;
      if (aOpen === 0 && priorityRank[a.priority] !== priorityRank[b.priority]) {
        return priorityRank[a.priority] - priorityRank[b.priority];
      }
      return b.createdAt.localeCompare(a.createdAt);
    })
    .slice(0, MAX_INBOX_COMMENTS);

  return { merged, addedCount };
}

export interface SocialInboxSummary {
  kpis: {
    total: number;
    open: number;
    replied: number;
    hidden: number;
    highIntentLeads: number;
    urgentComplaints: number;
    responseRatePct: number;
    positiveCount: number;
    negativeCount: number;
  };
  comments: SocialInboxComment[];
}

export function summarizeSocialInbox(
  comments: SocialInboxComment[],
  filters?: { channel?: string; status?: string; intent?: string; q?: string },
): SocialInboxSummary {
  let open = 0;
  let replied = 0;
  let hidden = 0;
  let highIntentLeads = 0;
  let urgentComplaints = 0;
  let positiveCount = 0;
  let negativeCount = 0;

  for (const c of comments) {
    if (c.status === "OPEN" || c.status === "DRAFTED") open++;
    else if (c.status === "REPLIED") replied++;
    else if (c.status === "HIDDEN") hidden++;

    if (c.isHighIntentLead && c.status !== "HIDDEN") highIntentLeads++;
    if (c.intent === "COMPLAINT" && c.status !== "REPLIED" && c.status !== "HIDDEN") urgentComplaints++;
    if (c.sentiment === "POSITIVE") positiveCount++;
    if (c.sentiment === "NEGATIVE") negativeCount++;
  }

  const actionable = comments.length - hidden;
  const responseRatePct = actionable > 0 ? Math.round((replied / actionable) * 100) : 100;

  const q = filters?.q?.trim().toLowerCase() ?? "";
  const filtered = comments.filter((c) => {
    if (filters?.channel && filters.channel !== "ALL" && c.channel !== filters.channel) return false;
    if (filters?.status && filters.status !== "ALL") {
      if (filters.status === "UNREPLIED") {
        if (c.status !== "OPEN" && c.status !== "DRAFTED") return false;
      } else if (c.status !== filters.status) {
        return false;
      }
    }
    if (filters?.intent && filters.intent !== "ALL" && c.intent !== filters.intent) return false;
    if (q) {
      const hay = `${c.authorName} ${c.text} ${c.postHeadline} ${c.replyText ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return {
    kpis: {
      total: comments.length,
      open,
      replied,
      hidden,
      highIntentLeads,
      urgentComplaints,
      responseRatePct,
      positiveCount,
      negativeCount,
    },
    comments: filtered,
  };
}

function csvSafeCell(val: unknown): string {
  const s = String(val ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** Exports the Social Engagement Inbox as an OWASP formula-safe RFC-4180 CSV. */
export function formatSocialInboxCsv(comments: SocialInboxComment[]): string {
  const header = [
    "Channel",
    "Author",
    "Comment",
    "Post",
    "Sentiment",
    "Intent",
    "Priority",
    "HighIntentLead",
    "Status",
    "Reply",
    "CreatedAt",
  ];
  const rows = comments.map((c) =>
    [
      c.channel,
      c.authorName,
      c.text,
      c.postHeadline,
      c.sentiment,
      c.intent,
      c.priority,
      c.isHighIntentLead ? "YES" : "NO",
      c.status,
      c.replyText ?? "",
      c.createdAt,
    ]
      .map(csvSafeCell)
      .join(","),
  );
  return [header.join(","), ...rows].join("\n");
}
