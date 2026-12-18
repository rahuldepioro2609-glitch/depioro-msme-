/**
 * Phase 148 — Agency Prospecting Audit Tool (Instant Shareable Audit Report)
 *
 * Zero-dependency domain engine for agency sales prospecting:
 * - 5-pillar deterministic Local Growth Audit (0-100 score + Grade A+..D)
 * - Competitive gap analysis, critical issues, 30-day quick-win roadmap & retainer sizing
 * - SHA-256 hashed opaque share tokens (dp_aud_*) with constant-time verification & expiry
 * - XSS-escaped white-label A4 print/PDF HTML renderer
 * - OWASP formula-safe CSV audit export
 */

import crypto from "node:crypto";

export const AGENCY_PROSPECT_AUDITS_RULE_TYPE = "AGENCY_PROSPECTING_AUDITS";

export const PROSPECT_AUDIT_STATUSES = [
  "DRAFT",
  "SHARED",
  "PROPOSAL_SENT",
  "CONVERTED",
  "ARCHIVED",
] as const;
export type ProspectAuditStatus = (typeof PROSPECT_AUDIT_STATUSES)[number];

export interface ProspectAuditInput {
  businessName: string;
  category: string;
  city: string;
  phone?: string;
  websiteUrl?: string;
  gbpClaimed: boolean;
  googleRating: number;
  reviewCount: number;
  repliedReviewPct: number;
  photoCount: number;
  postsLast30Days: number;
  hasWebsite: boolean;
  hasWhatsappBooking: boolean;
  hasSocialPresence: boolean;
  topCompetitorRating?: number;
  topCompetitorReviews?: number;
  notes?: string;
}

export interface ProspectAuditPillar {
  key: string;
  label: string;
  score: number;
  maxScore: number;
  status: "STRONG" | "AVERAGE" | "WEAK";
  finding: string;
}

export interface ProspectAuditEvaluation {
  overallScore: number;
  grade: "A+" | "A" | "B+" | "B" | "C" | "D";
  opportunityLevel: "HIGH" | "MEDIUM" | "LOW";
  pillars: ProspectAuditPillar[];
  criticalGaps: string[];
  quickWins: string[];
  estimatedMonthlyRevenueLiftPaise: number;
  recommendedRetainerPaise: number;
}

export interface ProspectAuditRecord {
  id: string;
  slug: string;
  businessName: string;
  category: string;
  city: string;
  phone: string;
  websiteUrl: string;
  status: ProspectAuditStatus;
  input: ProspectAuditInput;
  evaluation: ProspectAuditEvaluation;
  tokenHash: string;
  tokenPrefix: string;
  expiresAt: string;
  viewCount: number;
  lastViewedAt: string | null;
  convertedLeadId: string | null;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProspectAuditStore {
  audits: ProspectAuditRecord[];
  updatedAt: string;
}

export interface ProspectAuditSummary {
  totalAudits: number;
  avgScore: number;
  highOpportunityCount: number;
  sharedCount: number;
  totalViews: number;
  convertedCount: number;
  pipelineRetainerPaise: number;
}

export interface ProspectAuditWhiteLabelBrand {
  brandName: string;
  tagline: string;
  primaryColor: string;
  logoUrl: string;
  supportEmail: string;
  supportPhone: string;
  hideDepioroBranding: boolean;
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

function pillarStatus(score: number, maxScore: number): "STRONG" | "AVERAGE" | "WEAK" {
  const ratio = maxScore > 0 ? score / maxScore : 0;
  if (ratio >= 0.78) return "STRONG";
  if (ratio >= 0.48) return "AVERAGE";
  return "WEAK";
}

export function gradeFromScore(score: number): ProspectAuditEvaluation["grade"] {
  if (score >= 90) return "A+";
  if (score >= 80) return "A";
  if (score >= 70) return "B+";
  if (score >= 60) return "B";
  if (score >= 45) return "C";
  return "D";
}

export function generateProspectAuditToken(): {
  rawToken: string;
  tokenHash: string;
  tokenPrefix: string;
} {
  const rawToken = `dp_aud_${crypto.randomBytes(18).toString("base64url")}`;
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const tokenPrefix = rawToken.slice(0, 14);
  return { rawToken, tokenHash, tokenPrefix };
}

export function verifyProspectAuditToken(rawToken: string, expectedHash: string): boolean {
  const trimmed = String(rawToken ?? "").trim();
  if (!trimmed || !expectedHash || expectedHash.length !== 64) return false;
  const actualHash = crypto.createHash("sha256").update(trimmed).digest("hex");
  const a = Buffer.from(actualHash, "hex");
  const b = Buffer.from(expectedHash, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function evaluateProspectAudit(raw: ProspectAuditInput): ProspectAuditEvaluation {
  const rating = clamp(Number(raw.googleRating) || 0, 0, 5);
  const reviews = Math.max(0, Math.round(Number(raw.reviewCount) || 0));
  const replyPct = clamp(Math.round(Number(raw.repliedReviewPct) || 0), 0, 100);
  const photos = Math.max(0, Math.round(Number(raw.photoCount) || 0));
  const posts = Math.max(0, Math.round(Number(raw.postsLast30Days) || 0));
  const rivalRating = clamp(Number(raw.topCompetitorRating ?? 4.6), 0, 5);
  const rivalReviews = Math.max(10, Math.round(Number(raw.topCompetitorReviews ?? 120)));

  const criticalGaps: string[] = [];
  const quickWins: string[] = [];

  // 1. GBP Foundation (25 pts)
  let gbpScore = 0;
  if (raw.gbpClaimed) {
    gbpScore += 10;
  } else {
    criticalGaps.push("Google Business Profile is unclaimed or unverified — losing high-intent map calls.");
    quickWins.push("Claim & verify Google Business Profile with primary/secondary categories and IST hours.");
  }
  gbpScore += Math.min(8, Math.round((Math.min(photos, 20) / 20) * 8));
  if (photos < 10) {
    criticalGaps.push(`Only ${photos} GBP photos detected (top local rankers average 20+ geo-tagged photos).`);
    quickWins.push("Upload 15+ storefront, team, and product photos with weekly visual updates.");
  }
  gbpScore += Math.min(7, Math.round((Math.min(posts, 4) / 4) * 7));
  if (posts < 2) {
    quickWins.push("Launch automated weekly GBP Offer & Event posts to boost Maps discovery impressions.");
  }

  // 2. Reputation & Review Velocity (25 pts)
  let repScore = 0;
  if (rating >= 4.5) repScore += 10;
  else if (rating >= 4.0) repScore += 7;
  else if (rating >= 3.5) repScore += 4;
  else if (rating > 0) repScore += 2;
  if (rating < 4.2) {
    criticalGaps.push(`Google rating (${rating.toFixed(1)}★) sits below the 4.2★ local trust threshold.`);
    quickWins.push("Deploy a Smart Review Funnel QR standee to route 4–5★ customers to Google and recover low ratings privately.");
  }
  repScore += Math.min(9, Math.round((Math.min(reviews, 80) / 80) * 9));
  if (reviews < 30) {
    criticalGaps.push(`Low review volume (${reviews} reviews) weakens Local Pack authority against nearby rivals.`);
  }
  repScore += Math.min(6, Math.round((replyPct / 100) * 6));
  if (replyPct < 60) {
    quickWins.push(`Enable AI Hinglish/English auto-replies to raise review response rate from ${replyPct}% to 95%+.`);
  }

  // 3. Website, Schema & Instant Conversion (20 pts)
  let webScore = 0;
  if (raw.hasWebsite || Boolean(raw.websiteUrl?.trim())) {
    webScore += 11;
  } else {
    criticalGaps.push("No active website or local microsite linked for high-intent searchers.");
    quickWins.push("Launch a mobile-first SEO microsite with Schema.org LocalBusiness JSON-LD markup.");
  }
  if (raw.hasWhatsappBooking) {
    webScore += 9;
  } else {
    criticalGaps.push("Missing instant WhatsApp inquiry / booking flow — prospects drop off after hours.");
    quickWins.push("Activate WhatsApp Click-to-Chat + Missed-Call Text-Back automation to capture 24/7 leads.");
  }

  // 4. Social & Local Visibility (15 pts)
  let socialScore = 0;
  if (raw.hasSocialPresence) socialScore += 9;
  else {
    criticalGaps.push("Inconsistent Instagram/Facebook presence reduces repeat local recall.");
    quickWins.push("Schedule 12 branded festival & product posts/month via AI Content Studio.");
  }
  socialScore += posts >= 4 ? 6 : posts >= 1 ? 3 : 0;

  // 5. Competitive Gap vs Local Leader (15 pts)
  let compScore = 0;
  const ratingDiff = rating - rivalRating;
  if (ratingDiff >= 0) compScore += 7;
  else if (ratingDiff >= -0.3) compScore += 5;
  else if (ratingDiff >= -0.6) compScore += 3;
  else compScore += 1;

  const reviewRatio = rivalReviews > 0 ? reviews / rivalReviews : 1;
  if (reviewRatio >= 0.9) compScore += 8;
  else if (reviewRatio >= 0.5) compScore += 5;
  else if (reviewRatio >= 0.25) compScore += 3;
  else compScore += 1;

  if (reviews < rivalReviews) {
    criticalGaps.push(
      `Trailing top local competitor by ${rivalReviews - reviews} reviews (${reviews} vs ${rivalReviews}).`,
    );
  }

  const pillars: ProspectAuditPillar[] = [
    {
      key: "gbp",
      label: "Google Business Profile",
      score: gbpScore,
      maxScore: 25,
      status: pillarStatus(gbpScore, 25),
      finding: `${raw.gbpClaimed ? "Claimed" : "Unclaimed"} · ${photos} photos · ${posts} posts/30d`,
    },
    {
      key: "reputation",
      label: "Reputation & Reviews",
      score: repScore,
      maxScore: 25,
      status: pillarStatus(repScore, 25),
      finding: `${rating.toFixed(1)}★ (${reviews} reviews) · ${replyPct}% replied`,
    },
    {
      key: "conversion",
      label: "Web & WhatsApp Conversion",
      score: webScore,
      maxScore: 20,
      status: pillarStatus(webScore, 20),
      finding: `${raw.hasWebsite ? "Website live" : "No website"} · ${raw.hasWhatsappBooking ? "WhatsApp active" : "No WhatsApp CTA"}`,
    },
    {
      key: "social",
      label: "Social & Local Activity",
      score: socialScore,
      maxScore: 15,
      status: pillarStatus(socialScore, 15),
      finding: raw.hasSocialPresence ? "Active social channels" : "Inactive social footprint",
    },
    {
      key: "competition",
      label: "Local Competitor Defense",
      score: compScore,
      maxScore: 15,
      status: pillarStatus(compScore, 15),
      finding: `vs Leader: ${rivalRating.toFixed(1)}★ / ${rivalReviews} reviews`,
    },
  ];

  const overallScore = clamp(
    pillars.reduce((acc, p) => acc + p.score, 0),
    0,
    100,
  );
  const grade = gradeFromScore(overallScore);
  const opportunityLevel: ProspectAuditEvaluation["opportunityLevel"] =
    overallScore < 65 ? "HIGH" : overallScore < 82 ? "MEDIUM" : "LOW";

  const gapPoints = Math.max(5, 100 - overallScore);
  // Grounded INR monthly local discovery lift estimate (₹15,000 – ₹1,80,000/mo in paise)
  const estimatedMonthlyRevenueLiftPaise = Math.round((15_000 + gapPoints * 1_650) * 100);
  // Recommended agency monthly retainer (₹7,500 – ₹25,000/mo in paise)
  const recommendedRetainerPaise =
    opportunityLevel === "HIGH" ? 1_999_900 : opportunityLevel === "MEDIUM" ? 1_299_900 : 799_900;

  if (quickWins.length === 0) {
    quickWins.push("Maintain Top-3 Local Pack dominance with Geo-Grid rank monitoring and seasonal WhatsApp VIP offers.");
  }

  return {
    overallScore,
    grade,
    opportunityLevel,
    pillars,
    criticalGaps: criticalGaps.slice(0, 6),
    quickWins: quickWins.slice(0, 6),
    estimatedMonthlyRevenueLiftPaise,
    recommendedRetainerPaise,
  };
}

export function normalizeProspectAuditStore(raw: unknown): ProspectAuditStore {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const list = Array.isArray(obj.audits) ? obj.audits : [];
  const audits: ProspectAuditRecord[] = list
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .slice(0, 100)
    .map((item, idx) => {
      const statusRaw = String(item.status ?? "DRAFT").toUpperCase();
      const status: ProspectAuditStatus = (PROSPECT_AUDIT_STATUSES as readonly string[]).includes(statusRaw)
        ? (statusRaw as ProspectAuditStatus)
        : "DRAFT";
      const rawInput =
        item.input && typeof item.input === "object"
          ? (item.input as ProspectAuditInput)
          : {
              businessName: String(item.businessName ?? "Local Business"),
              category: String(item.category ?? "Local Service"),
              city: String(item.city ?? "India"),
              gbpClaimed: false,
              googleRating: 0,
              reviewCount: 0,
              repliedReviewPct: 0,
              photoCount: 0,
              postsLast30Days: 0,
              hasWebsite: false,
              hasWhatsappBooking: false,
              hasSocialPresence: false,
            };
      const evaluation =
        item.evaluation && typeof item.evaluation === "object"
          ? (item.evaluation as ProspectAuditEvaluation)
          : evaluateProspectAudit(rawInput);

      return {
        id: String(item.id ?? `aud_${idx}`).slice(0, 48),
        slug: String(item.slug ?? `audit-${idx}`).slice(0, 80),
        businessName: String(item.businessName ?? rawInput.businessName ?? "Local Business").slice(0, 120),
        category: String(item.category ?? rawInput.category ?? "Local Service").slice(0, 80),
        city: String(item.city ?? rawInput.city ?? "India").slice(0, 80),
        phone: String(item.phone ?? rawInput.phone ?? "").slice(0, 24),
        websiteUrl: String(item.websiteUrl ?? rawInput.websiteUrl ?? "").slice(0, 200),
        status,
        input: rawInput,
        evaluation,
        tokenHash: String(item.tokenHash ?? ""),
        tokenPrefix: String(item.tokenPrefix ?? "dp_aud_").slice(0, 20),
        expiresAt: typeof item.expiresAt === "string" ? item.expiresAt : new Date(Date.now() + 30 * 86400_000).toISOString(),
        viewCount: Math.max(0, Math.round(Number(item.viewCount) || 0)),
        lastViewedAt: typeof item.lastViewedAt === "string" ? item.lastViewedAt : null,
        convertedLeadId: typeof item.convertedLeadId === "string" ? item.convertedLeadId : null,
        createdByName: String(item.createdByName ?? "Agency Admin").slice(0, 80),
        createdAt: typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString(),
        updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : new Date().toISOString(),
      };
    });

  return {
    audits,
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : new Date().toISOString(),
  };
}

export function buildProspectAuditSummary(store: ProspectAuditStore): ProspectAuditSummary {
  const active = store.audits.filter((a) => a.status !== "ARCHIVED");
  const totalAudits = active.length;
  const avgScore =
    totalAudits > 0
      ? Math.round(active.reduce((sum, a) => sum + a.evaluation.overallScore, 0) / totalAudits)
      : 0;
  const highOpportunityCount = active.filter((a) => a.evaluation.opportunityLevel === "HIGH").length;
  const sharedCount = active.filter((a) => a.status === "SHARED" || a.status === "PROPOSAL_SENT" || a.viewCount > 0).length;
  const totalViews = active.reduce((sum, a) => sum + a.viewCount, 0);
  const convertedCount = active.filter((a) => a.status === "CONVERTED").length;
  const pipelineRetainerPaise = active
    .filter((a) => a.status !== "CONVERTED")
    .reduce((sum, a) => sum + a.evaluation.recommendedRetainerPaise, 0);

  return {
    totalAudits,
    avgScore,
    highOpportunityCount,
    sharedCount,
    totalViews,
    convertedCount,
    pipelineRetainerPaise,
  };
}

function escapeHtml(val: unknown): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtInr(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;
}

export function renderProspectAuditPdfHtml(
  audit: ProspectAuditRecord,
  brand: ProspectAuditWhiteLabelBrand,
): string {
  const primary = /^#[0-9a-fA-F]{6}$/.test(brand.primaryColor) ? brand.primaryColor : "#4f46e5";
  const score = audit.evaluation.overallScore;
  const radius = 44;
  const circ = 2 * Math.PI * radius;
  const offset = circ - (score / 100) * circ;

  const pillarsHtml = audit.evaluation.pillars
    .map((p) => {
      const pct = Math.round((p.score / p.maxScore) * 100);
      const barColor = p.status === "STRONG" ? "#059669" : p.status === "AVERAGE" ? "#d97706" : "#e11d48";
      return `
      <div style="margin-bottom:12px;">
        <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:600;color:#0f172a;">
          <span>${escapeHtml(p.label)}</span>
          <span>${p.score} / ${p.maxScore} (${pct}%)</span>
        </div>
        <div style="height:8px;background:#e2e8f0;border-radius:999px;overflow:hidden;margin:4px 0;">
          <div style="height:100%;width:${pct}%;background:${barColor};border-radius:999px;"></div>
        </div>
        <div style="font-size:11px;color:#64748b;">${escapeHtml(p.finding)}</div>
      </div>`;
    })
    .join("");

  const gapsHtml = audit.evaluation.criticalGaps
    .map((g) => `<li style="margin-bottom:6px;color:#9f1239;">${escapeHtml(g)}</li>`)
    .join("");

  const winsHtml = audit.evaluation.quickWins
    .map((w) => `<li style="margin-bottom:6px;color:#065f46;">${escapeHtml(w)}</li>`)
    .join("");

  const footerAttribution = brand.hideDepioroBranding
    ? `Prepared exclusively by ${escapeHtml(brand.brandName)}`
    : `Prepared by ${escapeHtml(brand.brandName)} · Powered by DEPIORO AI`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Local Growth Audit — ${escapeHtml(audit.businessName)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; background: #f8fafc; margin: 0; padding: 24px; }
  .sheet { max-width: 820px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden; }
  .header { background: ${primary}; color: #ffffff; padding: 24px 28px; display: flex; justify-content: space-between; align-items: center; }
  .body { padding: 28px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-top: 20px; }
  .box { border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px; }
  @media print { body { background: #ffffff; padding: 0; } .sheet { border: none; border-radius: 0; } }
</style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <div style="font-size:12px;text-transform:uppercase;letter-spacing:0.08em;opacity:0.85;">${escapeHtml(brand.brandName)} · Local Growth Audit</div>
        <h1 style="margin:6px 0 4px;font-size:24px;">${escapeHtml(audit.businessName)}</h1>
        <div style="font-size:13px;opacity:0.9;">${escapeHtml(audit.category)} · ${escapeHtml(audit.city)}</div>
      </div>
      <div style="text-align:center;">
        <svg width="108" height="108" viewBox="0 0 108 108">
          <circle cx="54" cy="54" r="${radius}" fill="none" stroke="rgba(255,255,255,0.25)" stroke-width="8" />
          <circle cx="54" cy="54" r="${radius}" fill="none" stroke="#ffffff" stroke-width="8" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}" stroke-linecap="round" transform="rotate(-90 54 54)" />
          <text x="54" y="51" text-anchor="middle" fill="#ffffff" font-size="22" font-weight="700">${score}</text>
          <text x="54" y="68" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="600">Grade ${escapeHtml(audit.evaluation.grade)}</text>
        </svg>
      </div>
    </div>
    <div class="body">
      <div style="display:flex;gap:16px;margin-bottom:20px;">
        <div class="box" style="flex:1;">
          <div style="font-size:11px;color:#64748b;text-transform:uppercase;">Opportunity Level</div>
          <div style="font-size:18px;font-weight:700;margin-top:4px;">${escapeHtml(audit.evaluation.opportunityLevel)} IMPACT</div>
        </div>
        <div class="box" style="flex:1;">
          <div style="font-size:11px;color:#64748b;text-transform:uppercase;">Est. Monthly Revenue Lift</div>
          <div style="font-size:18px;font-weight:700;color:#059669;margin-top:4px;">+${fmtInr(audit.evaluation.estimatedMonthlyRevenueLiftPaise)}/mo</div>
        </div>
        <div class="box" style="flex:1;">
          <div style="font-size:11px;color:#64748b;text-transform:uppercase;">Suggested Growth Plan</div>
          <div style="font-size:18px;font-weight:700;margin-top:4px;">${fmtInr(audit.evaluation.recommendedRetainerPaise)}/mo</div>
        </div>
      </div>

      <h2 style="font-size:16px;margin:0 0 12px;">5-Pillar Local Growth Scorecard</h2>
      ${pillarsHtml}

      <div class="grid">
        <div class="box" style="background:#fff1f2;border-color:#fecdd3;">
          <h3 style="margin:0 0 10px;font-size:14px;color:#881337;">Critical Growth Gaps</h3>
          <ul style="margin:0;padding-left:18px;font-size:12px;">${gapsHtml || "<li>No critical gaps detected.</li>"}</ul>
        </div>
        <div class="box" style="background:#ecfdf5;border-color:#a7f3d0;">
          <h3 style="margin:0 0 10px;font-size:14px;color:#064e3b;">30-Day Quick-Win Roadmap</h3>
          <ul style="margin:0;padding-left:18px;font-size:12px;">${winsHtml}</ul>
        </div>
      </div>

      <div style="margin-top:24px;padding-top:16px;border-top:1px solid #e2e8f0;display:flex;justify-content:space-between;font-size:11px;color:#64748b;">
        <span>${footerAttribution}</span>
        <span>${escapeHtml(brand.supportEmail || brand.supportPhone || "")}</span>
      </div>
    </div>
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

export function formatProspectAuditsCsv(audits: ProspectAuditRecord[]): string {
  const header = [
    "audit_id",
    "business_name",
    "category",
    "city",
    "status",
    "score",
    "grade",
    "opportunity",
    "est_monthly_lift_inr",
    "recommended_retainer_inr",
    "views",
    "created_at",
  ];
  const lines = [header.join(",")];
  for (const a of audits) {
    lines.push(
      [
        a.id,
        a.businessName,
        a.category,
        a.city,
        a.status,
        a.evaluation.overallScore,
        a.evaluation.grade,
        a.evaluation.opportunityLevel,
        Math.round(a.evaluation.estimatedMonthlyRevenueLiftPaise / 100),
        Math.round(a.evaluation.recommendedRetainerPaise / 100),
        a.viewCount,
        a.createdAt,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  return lines.join("\n");
}
