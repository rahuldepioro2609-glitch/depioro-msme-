import { auditCaptionAgainstBrandDna, type ContentBrandDna } from "./contentBrandDna.js";
import type { ApprovalQueueSummary } from "./contentApproval.js";

export const REPORT_WINDOWS = [7, 30, 90] as const;
export type ReportWindowDays = (typeof REPORT_WINDOWS)[number];

export interface AnalyticsSocialPost {
  id: string;
  kind: string;
  language: string;
  caption: string;
  hashtags: string[];
  status: string;
  channels: string[];
  aiGenerated: boolean;
  createdAt: Date | string;
  publishedAt?: Date | string | null;
}

export interface AnalyticsGooglePost {
  id: string;
  status: string;
  topicType: string;
  createdAt: Date | string;
  postedAt?: Date | string | null;
}

export interface AnalyticsWhatsappCampaign {
  id: string;
  status: string;
  sentCount: number;
  failedCount: number;
  createdAt: Date | string;
  sentAt?: Date | string | null;
}

export interface AnalyticsAuditEvent {
  action: string;
  createdAt: Date | string;
}

export interface StudioHealthPillar {
  key: "CADENCE" | "CHANNEL_DIVERSITY" | "BRAND_DNA_ALIGNMENT" | "CONTENT_MIX_BALANCE" | "WORKFLOW_HYGIENE";
  label: string;
  points: number;
  maxPoints: number;
  detail: string;
}

export interface WeeklyVelocityBucket {
  weekLabel: string;
  startDate: string;
  totalCreated: number;
  published: number;
}

export interface DistributionRow {
  key: string;
  label: string;
  count: number;
  sharePct: number;
}

export interface StudioExecutiveReport {
  businessName: string;
  city: string | null;
  category: string | null;
  windowDays: ReportWindowDays;
  generatedAt: string;
  health: {
    score: number;
    grade: "A" | "B" | "C" | "D";
    pillars: StudioHealthPillar[];
  };
  totals: {
    totalAssetsCreated: number;
    totalPublished: number;
    totalScheduled: number;
    totalDrafts: number;
    totalFailed: number;
    publishSuccessRatePct: number;
    weeklyPublishedAvg: number;
    aiAssistedPct: number;
  };
  channels: {
    social: { total: number; published: number; scheduled: number; drafts: number; failed: number };
    gbp: { total: number; posted: number; scheduled: number; failed: number };
    whatsapp: { total: number; sent: number; drafts: number; messagesDelivered: number; messagesFailed: number };
  };
  brandAlignment: {
    dnaCompletenessScore: number;
    dnaGrade: string;
    avgCaptionBrandScore: number | null;
    auditedPosts: number;
  };
  approvalHealth: {
    inReview: number;
    overdueInReview: number;
    approved: number;
    changesRequested: number;
    slaHours: number;
  };
  studioActivity: {
    totalEvents: number;
    byAction: Record<string, number>;
  };
  pillarMix: DistributionRow[];
  languageMix: DistributionRow[];
  weeklyVelocity: WeeklyVelocityBucket[];
  recommendations: string[];
}

export interface WhiteLabelExportOptions {
  agencyName?: string | null;
  preparedFor?: string | null;
  accentColor?: string | null;
  notes?: string | null;
}

function toDate(v: Date | string | null | undefined): Date | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function gradeFromScore(score: number): "A" | "B" | "C" | "D" {
  if (score >= 85) return "A";
  if (score >= 70) return "B";
  if (score >= 50) return "C";
  return "D";
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function csvSafeCell(value: unknown): string {
  const raw = String(value ?? "");
  const trimmed = raw.trimStart();
  const guarded = /^[=+\-@\t\r]/.test(trimmed) ? `'${raw}` : raw;
  return `"${guarded.replace(/"/g, '""')}"`;
}

function safeHexColor(color: string | null | undefined, fallback = "#7657F6"): string {
  if (!color) return fallback;
  return /^#[0-9a-fA-F]{6}$/.test(color.trim()) ? color.trim() : fallback;
}

const PILLAR_LABELS: Record<string, string> = {
  FESTIVAL: "Festival & Seasonal",
  OFFER: "Offers & Promotions",
  PRODUCT: "Product Showcase",
  TIP: "Tips & Education",
  GREETING: "Greetings & Community",
  OTHER: "General Updates",
};

const LANGUAGE_LABELS: Record<string, string> = {
  hinglish: "Hinglish",
  hindi: "Hindi",
  english: "English",
};

export function buildStudioExecutiveReport(input: {
  business: { name: string; city?: string | null; category?: string | null };
  windowDays: ReportWindowDays;
  now?: Date;
  socialPosts: AnalyticsSocialPost[];
  googlePosts: AnalyticsGooglePost[];
  whatsappCampaigns: AnalyticsWhatsappCampaign[];
  auditEvents: AnalyticsAuditEvent[];
  brandDna: ContentBrandDna;
  brandCompleteness: { score: number; grade: string };
  approvalSummary: ApprovalQueueSummary;
  approvalSlaHours?: number;
}): StudioExecutiveReport {
  const now = input.now ?? new Date();
  const windowDays = input.windowDays;
  const windowStart = new Date(now.getTime() - windowDays * 86_400_000);

  const socialInWindow = input.socialPosts.filter((p) => {
    const d = toDate(p.createdAt);
    return d ? d >= windowStart : false;
  });
  const gbpInWindow = input.googlePosts.filter((p) => {
    const d = toDate(p.createdAt);
    return d ? d >= windowStart : false;
  });
  const waInWindow = input.whatsappCampaigns.filter((c) => {
    const d = toDate(c.createdAt);
    return d ? d >= windowStart : false;
  });
  const eventsInWindow = input.auditEvents.filter((e) => {
    const d = toDate(e.createdAt);
    return d ? d >= windowStart : false;
  });

  // Channel breakdowns
  const social = {
    total: socialInWindow.length,
    published: socialInWindow.filter((p) => p.status === "PUBLISHED").length,
    scheduled: socialInWindow.filter((p) => p.status === "SCHEDULED").length,
    drafts: socialInWindow.filter((p) => p.status === "DRAFT").length,
    failed: socialInWindow.filter((p) => p.status === "FAILED").length,
  };
  const gbp = {
    total: gbpInWindow.length,
    posted: gbpInWindow.filter((p) => p.status === "POSTED").length,
    scheduled: gbpInWindow.filter((p) => p.status === "SCHEDULED").length,
    failed: gbpInWindow.filter((p) => p.status === "FAILED").length,
  };
  const whatsapp = {
    total: waInWindow.length,
    sent: waInWindow.filter((c) => c.status === "SENT").length,
    drafts: waInWindow.filter((c) => c.status === "DRAFT").length,
    messagesDelivered: waInWindow.reduce((sum, c) => sum + (c.sentCount || 0), 0),
    messagesFailed: waInWindow.reduce((sum, c) => sum + (c.failedCount || 0), 0),
  };

  const totalAssetsCreated = social.total + gbp.total + whatsapp.total;
  const totalPublished = social.published + gbp.posted + whatsapp.sent;
  const totalScheduled = social.scheduled + gbp.scheduled + waInWindow.filter((c) => c.status === "SCHEDULED").length;
  const totalDrafts = social.drafts + whatsapp.drafts;
  const totalFailed = social.failed + gbp.failed + waInWindow.filter((c) => c.status === "FAILED").length;

  const publishAttempts = totalPublished + totalFailed;
  const publishSuccessRatePct = publishAttempts > 0 ? Math.round((totalPublished / publishAttempts) * 100) : 100;
  const weeks = Math.max(1, windowDays / 7);
  const weeklyPublishedAvg = Number((totalPublished / weeks).toFixed(1));
  const aiCount = socialInWindow.filter((p) => p.aiGenerated).length;
  const aiAssistedPct = social.total > 0 ? Math.round((aiCount / social.total) * 100) : 0;

  // Brand DNA alignment across social posts in window
  const auditedPosts = socialInWindow.slice(0, 30);
  const brandScores = auditedPosts.map((p) => auditCaptionAgainstBrandDna(p.caption, p.hashtags, input.brandDna).score);
  const avgCaptionBrandScore = brandScores.length
    ? Math.round(brandScores.reduce((a, b) => a + b, 0) / brandScores.length)
    : null;

  // Content Pillar & Language Mix
  const pillarCounts = new Map<string, number>();
  const langCounts = new Map<string, number>();
  for (const p of socialInWindow) {
    const k = p.kind || "OTHER";
    pillarCounts.set(k, (pillarCounts.get(k) ?? 0) + 1);
    const l = (p.language || "hinglish").toLowerCase();
    langCounts.set(l, (langCounts.get(l) ?? 0) + 1);
  }

  const pillarMix: DistributionRow[] = Array.from(pillarCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([key, count]) => ({
      key,
      label: PILLAR_LABELS[key] ?? key,
      count,
      sharePct: social.total > 0 ? Math.round((count / social.total) * 100) : 0,
    }));

  const languageMix: DistributionRow[] = Array.from(langCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([key, count]) => ({
      key,
      label: LANGUAGE_LABELS[key] ?? key,
      count,
      sharePct: social.total > 0 ? Math.round((count / social.total) * 100) : 0,
    }));

  // Weekly velocity buckets (up to 6 buckets for readability)
  const bucketCount = windowDays === 7 ? 1 : windowDays === 30 ? 4 : 6;
  const bucketSpanMs = (windowDays * 86_400_000) / bucketCount;
  const weeklyVelocity: WeeklyVelocityBucket[] = [];
  for (let i = 0; i < bucketCount; i++) {
    const bStart = new Date(windowStart.getTime() + i * bucketSpanMs);
    const bEnd = new Date(windowStart.getTime() + (i + 1) * bucketSpanMs);
    const inBucket = (d: Date | null) => Boolean(d && d >= bStart && (i === bucketCount - 1 ? d <= now : d < bEnd));

    const createdCount =
      socialInWindow.filter((p) => inBucket(toDate(p.createdAt))).length +
      gbpInWindow.filter((p) => inBucket(toDate(p.createdAt))).length +
      waInWindow.filter((c) => inBucket(toDate(c.createdAt))).length;

    const pubCount =
      socialInWindow.filter((p) => p.status === "PUBLISHED" && inBucket(toDate(p.publishedAt ?? p.createdAt))).length +
      gbpInWindow.filter((p) => p.status === "POSTED" && inBucket(toDate(p.postedAt ?? p.createdAt))).length +
      waInWindow.filter((c) => c.status === "SENT" && inBucket(toDate(c.sentAt ?? c.createdAt))).length;

    const startIso = bStart.toISOString().slice(0, 10);
    weeklyVelocity.push({
      weekLabel: bucketCount === 1 ? "Last 7d" : `W${i + 1} (${startIso.slice(5)})`,
      startDate: startIso,
      totalCreated: createdCount,
      published: pubCount,
    });
  }

  // Studio activity by action
  const byAction: Record<string, number> = {};
  for (const e of eventsInWindow) {
    byAction[e.action] = (byAction[e.action] ?? 0) + 1;
  }

  // 5-Pillar Health Scoring (max 100)
  // 1. Cadence (25 pts): target >= 3 published/week
  const cadencePts = clamp(Math.round((weeklyPublishedAvg / 3) * 25), 0, 25);

  // 2. Channel Diversity (20 pts): Social, GBP, WhatsApp active
  const activeChannels = [social.total > 0, gbp.total > 0, whatsapp.total > 0].filter(Boolean).length;
  const diversityPts = activeChannels === 3 ? 20 : activeChannels === 2 ? 13 : activeChannels === 1 ? 7 : 0;

  // 3. Brand DNA Alignment (20 pts): 50% DNA completeness + 50% avg caption score
  const dnaHalf = (input.brandCompleteness.score / 100) * 10;
  const captionHalf = avgCaptionBrandScore !== null ? (avgCaptionBrandScore / 100) * 10 : (input.brandCompleteness.score / 100) * 10;
  const brandPts = clamp(Math.round(dnaHalf + captionHalf), 0, 20);

  // 4. Content Mix Balance (20 pts): distinct pillars + no single pillar > 75% when >= 4 posts
  const distinctPillars = pillarMix.length;
  const topPillarShare = pillarMix[0]?.sharePct ?? 0;
  let mixPts = 0;
  if (social.total === 0) {
    mixPts = 0;
  } else {
    mixPts = clamp(distinctPillars * 5, 0, 15);
    if (social.total >= 4 && topPillarShare <= 65) mixPts += 5;
    else if (social.total < 4 && distinctPillars >= 2) mixPts += 3;
  }
  mixPts = clamp(mixPts, 0, 20);

  // 5. Workflow Hygiene (15 pts): publish reliability + zero overdue approvals
  const overdue = input.approvalSummary.overdueReviewCount;
  let hygienePts = Math.round((publishSuccessRatePct / 100) * 10);
  if (overdue === 0) hygienePts += 5;
  else if (overdue <= 2) hygienePts += 2;
  hygienePts = clamp(hygienePts, 0, 15);

  const pillars: StudioHealthPillar[] = [
    {
      key: "CADENCE",
      label: "Publishing Cadence",
      points: cadencePts,
      maxPoints: 25,
      detail: `${weeklyPublishedAvg}/week published (target: 3+/week)`,
    },
    {
      key: "CHANNEL_DIVERSITY",
      label: "Channel Diversity",
      points: diversityPts,
      maxPoints: 20,
      detail: `${activeChannels}/3 channels active (Social, GBP, WhatsApp)`,
    },
    {
      key: "BRAND_DNA_ALIGNMENT",
      label: "Brand DNA Alignment",
      points: brandPts,
      maxPoints: 20,
      detail: `DNA ${input.brandCompleteness.score}%${avgCaptionBrandScore !== null ? ` · Avg caption ${avgCaptionBrandScore}%` : ""}`,
    },
    {
      key: "CONTENT_MIX_BALANCE",
      label: "Content Mix Balance",
      points: mixPts,
      maxPoints: 20,
      detail: `${distinctPillars} content pillar${distinctPillars === 1 ? "" : "s"} active${topPillarShare ? ` (top: ${topPillarShare}%)` : ""}`,
    },
    {
      key: "WORKFLOW_HYGIENE",
      label: "Workflow & SLA Hygiene",
      points: hygienePts,
      maxPoints: 15,
      detail: `${publishSuccessRatePct}% publish success · ${overdue} overdue review${overdue === 1 ? "" : "s"}`,
    },
  ];

  const healthScore = pillars.reduce((s, p) => s + p.points, 0);

  // Prioritized recommendations
  const recommendations: string[] = [];
  if (cadencePts < 18) {
    recommendations.push("Increase publishing cadence to at least 3 posts/week using the 30-Day Festival Campaign Calendar batch queue.");
  }
  if (activeChannels < 3) {
    const missing: string[] = [];
    if (social.total === 0) missing.push("Instagram/Facebook");
    if (gbp.total === 0) missing.push("Google Business Profile");
    if (whatsapp.total === 0) missing.push("WhatsApp Broadcast");
    recommendations.push(`Activate ${missing.join(" & ")} using the 1-to-Many Content Repurposer to multiply local reach.`);
  }
  if (input.brandCompleteness.score < 80 || (avgCaptionBrandScore !== null && avgCaptionBrandScore < 75)) {
    recommendations.push("Complete missing Brand DNA fields (USPs, signature offers, brand hashtags) so AI captions stay consistently on-brand.");
  }
  if (distinctPillars < 3 && social.total > 0) {
    recommendations.push("Diversify beyond a single post type—rotate Festival, Product Spotlight, Offer, and Local Tip posts each week.");
  }
  if (overdue > 0) {
    recommendations.push(`Clear ${overdue} overdue item${overdue === 1 ? "" : "s"} in the Content Approval Queue to keep scheduled campaigns on time.`);
  }
  if (totalFailed > 0) {
    recommendations.push(`Inspect ${totalFailed} failed publish attempt${totalFailed === 1 ? "" : "s"} and verify Meta/GBP channel tokens in AI Settings.`);
  }
  if (!recommendations.length) {
    recommendations.push("Studio performance is healthy across cadence, channels, and Brand DNA—keep scaling seasonal reels and local offers.");
  }

  return {
    businessName: input.business.name,
    city: input.business.city ?? null,
    category: input.business.category ?? null,
    windowDays,
    generatedAt: now.toISOString(),
    health: {
      score: healthScore,
      grade: gradeFromScore(healthScore),
      pillars,
    },
    totals: {
      totalAssetsCreated,
      totalPublished,
      totalScheduled,
      totalDrafts,
      totalFailed,
      publishSuccessRatePct,
      weeklyPublishedAvg,
      aiAssistedPct,
    },
    channels: { social, gbp, whatsapp },
    brandAlignment: {
      dnaCompletenessScore: input.brandCompleteness.score,
      dnaGrade: input.brandCompleteness.grade,
      avgCaptionBrandScore,
      auditedPosts: auditedPosts.length,
    },
    approvalHealth: {
      inReview: input.approvalSummary.counts.IN_REVIEW,
      overdueInReview: input.approvalSummary.overdueReviewCount,
      approved: input.approvalSummary.counts.APPROVED,
      changesRequested: input.approvalSummary.counts.CHANGES_REQUESTED,
      slaHours: input.approvalSlaHours ?? 24,
    },
    studioActivity: {
      totalEvents: eventsInWindow.length,
      byAction,
    },
    pillarMix,
    languageMix,
    weeklyVelocity,
    recommendations: recommendations.slice(0, 5),
  };
}

export function formatStudioReportCsv(report: StudioExecutiveReport): string {
  const rows: string[][] = [
    ["Section", "Metric", "Value", "Detail"],
    ["Overview", "Business", report.businessName, report.city ?? ""],
    ["Overview", "Window Days", String(report.windowDays), report.generatedAt],
    ["Overview", "Studio Health Score", `${report.health.score}/100`, `Grade ${report.health.grade}`],
    ["Overview", "Total Assets Created", String(report.totals.totalAssetsCreated), `Published: ${report.totals.totalPublished}, Scheduled: ${report.totals.totalScheduled}, Drafts: ${report.totals.totalDrafts}`],
    ["Overview", "Publish Success Rate", `${report.totals.publishSuccessRatePct}%`, `Weekly Avg Published: ${report.totals.weeklyPublishedAvg}`],
    ["Channel", "Social Posts (IG/FB)", String(report.channels.social.total), `Published: ${report.channels.social.published}, Scheduled: ${report.channels.social.scheduled}, Failed: ${report.channels.social.failed}`],
    ["Channel", "Google Business Profile", String(report.channels.gbp.total), `Posted: ${report.channels.gbp.posted}, Scheduled: ${report.channels.gbp.scheduled}, Failed: ${report.channels.gbp.failed}`],
    ["Channel", "WhatsApp Broadcasts", String(report.channels.whatsapp.total), `Sent: ${report.channels.whatsapp.sent}, Delivered Msgs: ${report.channels.whatsapp.messagesDelivered}`],
    ...report.health.pillars.map((p) => ["Health Pillar", p.label, `${p.points}/${p.maxPoints}`, p.detail]),
    ...report.pillarMix.map((m) => ["Content Mix", m.label, String(m.count), `${m.sharePct}% share`]),
    ...report.weeklyVelocity.map((w) => ["Velocity", w.weekLabel, String(w.published), `Created: ${w.totalCreated}`]),
  ];
  return rows.map((r) => r.map(csvSafeCell).join(",")).join("\n");
}

export function formatStudioReportMarkdown(report: StudioExecutiveReport, opts: WhiteLabelExportOptions = {}): string {
  const agency = opts.agencyName?.trim() || "Depioro AI Studio";
  const lines: string[] = [
    `# ${report.businessName} — Content Studio Executive Report`,
    `_Prepared by ${agency}${opts.preparedFor ? ` for ${opts.preparedFor.trim()}` : ""} · Last ${report.windowDays} days · Generated ${report.generatedAt.slice(0, 10)}_`,
    "",
    `## Studio Health: **${report.health.score}/100 (Grade ${report.health.grade})**`,
    ...report.health.pillars.map((p) => `- **${p.label}**: ${p.points}/${p.maxPoints} — ${p.detail}`),
    "",
    "## Cross-Channel Output",
    `- **Total Assets Created**: ${report.totals.totalAssetsCreated} (${report.totals.totalPublished} published, ${report.totals.totalScheduled} scheduled, ${report.totals.totalDrafts} drafts)`,
    `- **Social (Instagram/Facebook)**: ${report.channels.social.total} total (${report.channels.social.published} published)`,
    `- **Google Business Profile**: ${report.channels.gbp.total} total (${report.channels.gbp.posted} posted)`,
    `- **WhatsApp Broadcasts**: ${report.channels.whatsapp.total} campaigns (${report.channels.whatsapp.messagesDelivered} messages delivered)`,
    `- **Brand DNA Completeness**: ${report.brandAlignment.dnaCompletenessScore}% (Grade ${report.brandAlignment.dnaGrade})${report.brandAlignment.avgCaptionBrandScore !== null ? ` · Avg Caption Brand Score: ${report.brandAlignment.avgCaptionBrandScore}%` : ""}`,
    "",
    "## Priority Recommendations",
    ...report.recommendations.map((r, i) => `${i + 1}. ${r}`),
  ];
  if (opts.notes?.trim()) {
    lines.push("", "## Executive Notes", opts.notes.trim());
  }
  return lines.join("\n");
}

export function renderStudioReportPrintHtml(report: StudioExecutiveReport, opts: WhiteLabelExportOptions = {}): string {
  const accent = safeHexColor(opts.accentColor, "#7657F6");
  const agency = escapeHtml(opts.agencyName?.trim() || "Depioro AI Content Studio");
  const preparedFor = opts.preparedFor?.trim() ? ` · Prepared for ${escapeHtml(opts.preparedFor.trim())}` : "";
  const bizTitle = escapeHtml(report.businessName);
  const locationMeta = [report.category, report.city].filter(Boolean).map((x) => escapeHtml(String(x))).join(" · ");

  const pillarRows = report.health.pillars
    .map((p) => {
      const pct = Math.round((p.points / p.maxPoints) * 100);
      return `<tr>
        <td><strong>${escapeHtml(p.label)}</strong><div class="muted">${escapeHtml(p.detail)}</div></td>
        <td style="width:140px"><div class="bar"><div class="fill" style="width:${pct}%"></div></div></td>
        <td style="text-align:right;font-weight:700">${p.points}/${p.maxPoints}</td>
      </tr>`;
    })
    .join("");

  const mixRows = report.pillarMix.length
    ? report.pillarMix
        .map((m) => `<tr><td>${escapeHtml(m.label)}</td><td style="text-align:right">${m.count}</td><td style="text-align:right">${m.sharePct}%</td></tr>`)
        .join("")
    : `<tr><td colspan="3" class="muted">No social posts created in this window yet.</td></tr>`;

  const recItems = report.recommendations.map((r) => `<li>${escapeHtml(r)}</li>`).join("");
  const notesBlock = opts.notes?.trim()
    ? `<section class="card"><h2>Executive Notes</h2><p>${escapeHtml(opts.notes.trim())}</p></section>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${bizTitle} — Studio Executive Report</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; padding: 32px; background: #f8fafc; }
  .sheet { max-width: 880px; margin: 0 auto; background: #fff; border-radius: 16px; border: 1px solid #e2e8f0; overflow: hidden; }
  .hero { background: ${accent}; color: #fff; padding: 28px 32px; display: flex; justify-content: space-between; align-items: center; gap: 16px; }
  .hero h1 { margin: 0 0 6px; font-size: 22px; }
  .hero .sub { font-size: 13px; opacity: .9; }
  .grade { background: rgba(255,255,255,.16); border: 1px solid rgba(255,255,255,.3); border-radius: 14px; padding: 12px 18px; text-align: center; min-width: 110px; }
  .grade .score { font-size: 28px; font-weight: 800; line-height: 1.1; }
  .grade .lbl { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; opacity: .9; }
  .body { padding: 24px 32px; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 20px; }
  .kpi { border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px 14px; background: #f8fafc; }
  .kpi .v { font-size: 20px; font-weight: 800; color: #0f172a; }
  .kpi .k { font-size: 11px; color: #64748b; text-transform: uppercase; letter-spacing: .04em; }
  .card { border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px 18px; margin-bottom: 16px; }
  .card h2 { margin: 0 0 12px; font-size: 15px; color: #0f172a; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { padding: 8px 6px; border-bottom: 1px solid #f1f5f9; text-align: left; }
  th { font-size: 11px; text-transform: uppercase; color: #64748b; }
  .bar { height: 8px; background: #e2e8f0; border-radius: 999px; overflow: hidden; }
  .fill { height: 100%; background: ${accent}; border-radius: 999px; }
  .muted { font-size: 12px; color: #64748b; }
  ol { margin: 0; padding-left: 18px; font-size: 13px; line-height: 1.6; }
  .foot { padding: 14px 32px; background: #f8fafc; border-top: 1px solid #e2e8f0; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; }
  @media print { body { background: #fff; padding: 0; } .sheet { border: none; } }
</style>
</head>
<body>
  <div class="sheet">
    <div class="hero">
      <div>
        <div class="sub">${agency}${preparedFor}</div>
        <h1>${bizTitle} — Content Studio Report</h1>
        <div class="sub">${locationMeta ? `${locationMeta} · ` : ""}Last ${report.windowDays} days · Generated ${escapeHtml(report.generatedAt.slice(0, 10))}</div>
      </div>
      <div class="grade">
        <div class="score">${report.health.score}/100</div>
        <div class="lbl">Grade ${report.health.grade}</div>
      </div>
    </div>
    <div class="body">
      <div class="kpis">
        <div class="kpi"><div class="k">Assets Created</div><div class="v">${report.totals.totalAssetsCreated}</div><div class="muted">${report.totals.totalPublished} published</div></div>
        <div class="kpi"><div class="k">Weekly Velocity</div><div class="v">${report.totals.weeklyPublishedAvg}/wk</div><div class="muted">${report.totals.publishSuccessRatePct}% success</div></div>
        <div class="kpi"><div class="k">Brand DNA</div><div class="v">${report.brandAlignment.dnaCompletenessScore}%</div><div class="muted">Grade ${escapeHtml(report.brandAlignment.dnaGrade)}</div></div>
        <div class="kpi"><div class="k">Approval SLA</div><div class="v">${report.approvalHealth.overdueInReview} overdue</div><div class="muted">${report.approvalHealth.inReview} in review</div></div>
      </div>

      <section class="card">
        <h2>Studio Health Breakdown</h2>
        <table><tbody>${pillarRows}</tbody></table>
      </section>

      <section class="card">
        <h2>Cross-Channel Output Summary</h2>
        <table>
          <thead><tr><th>Channel</th><th style="text-align:right">Total</th><th style="text-align:right">Published / Sent</th><th style="text-align:right">Scheduled / Draft</th></tr></thead>
          <tbody>
            <tr><td>Social (Instagram &amp; Facebook)</td><td style="text-align:right">${report.channels.social.total}</td><td style="text-align:right">${report.channels.social.published}</td><td style="text-align:right">${report.channels.social.scheduled} sched · ${report.channels.social.drafts} draft</td></tr>
            <tr><td>Google Business Profile</td><td style="text-align:right">${report.channels.gbp.total}</td><td style="text-align:right">${report.channels.gbp.posted}</td><td style="text-align:right">${report.channels.gbp.scheduled} sched</td></tr>
            <tr><td>WhatsApp Broadcasts</td><td style="text-align:right">${report.channels.whatsapp.total}</td><td style="text-align:right">${report.channels.whatsapp.sent} (${report.channels.whatsapp.messagesDelivered} msgs)</td><td style="text-align:right">${report.channels.whatsapp.drafts} draft</td></tr>
          </tbody>
        </table>
      </section>

      <section class="card">
        <h2>Content Pillar Mix</h2>
        <table>
          <thead><tr><th>Pillar</th><th style="text-align:right">Posts</th><th style="text-align:right">Share</th></tr></thead>
          <tbody>${mixRows}</tbody>
        </table>
      </section>

      <section class="card">
        <h2>Priority Next Actions</h2>
        <ol>${recItems}</ol>
      </section>
      ${notesBlock}
    </div>
    <div class="foot">
      <span>${agency}</span>
      <span>Confidential Executive Summary · ${escapeHtml(report.generatedAt.slice(0, 10))}</span>
    </div>
  </div>
</body>
</html>`;
}
