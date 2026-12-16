/**
 * Phase 101 — CRM Data Model & Core Foundation
 *
 * Zero-dependency domain engine for:
 * - Default Indian MSME Sales Pipeline (7 stages with win probabilities)
 * - Starter CRM Tags & Lead Sources / Temperatures / Activity Types
 * - Indian E.164 phone & tag normalization
 * - Deterministic Lead Score (0–100) & Temperature classification
 * - Pipeline KPIs, weighted revenue forecast & stage breakdown
 * - OWASP formula-safe RFC-4180 CSV export
 */

export const CRM_LEAD_SOURCES = [
  "MANUAL",
  "WHATSAPP",
  "WEB_STORE",
  "GBP",
  "SOCIAL",
  "REFERRAL",
  "WALK_IN",
  "IMPORT",
] as const;
export type CrmLeadSource = (typeof CRM_LEAD_SOURCES)[number];

export const CRM_LEAD_STATUSES = ["OPEN", "WON", "LOST"] as const;
export type CrmLeadStatus = (typeof CRM_LEAD_STATUSES)[number];

export const CRM_LEAD_TEMPERATURES = ["HOT", "WARM", "COLD"] as const;
export type CrmLeadTemperature = (typeof CRM_LEAD_TEMPERATURES)[number];

export const CRM_ACTIVITY_TYPES = [
  "NOTE",
  "CALL",
  "WHATSAPP",
  "EMAIL",
  "STAGE_CHANGE",
  "TASK",
  "SYSTEM",
] as const;
export type CrmActivityType = (typeof CRM_ACTIVITY_TYPES)[number];

export interface DefaultPipelineStageSeed {
  name: string;
  slug: string;
  position: number;
  color: string;
  winProbability: number;
  isWon: boolean;
  isLost: boolean;
}

export const DEFAULT_CRM_PIPELINE_NAME = "MSME Sales Pipeline";

export const DEFAULT_CRM_STAGES: readonly DefaultPipelineStageSeed[] = [
  { name: "New Inquiry", slug: "new-inquiry", position: 1, color: "#6366F1", winProbability: 10, isWon: false, isLost: false },
  { name: "Contacted", slug: "contacted", position: 2, color: "#3B82F6", winProbability: 25, isWon: false, isLost: false },
  { name: "Qualified", slug: "qualified", position: 3, color: "#0EA5E9", winProbability: 50, isWon: false, isLost: false },
  { name: "Proposal / Quote", slug: "proposal-quote", position: 4, color: "#F59E0B", winProbability: 75, isWon: false, isLost: false },
  { name: "Negotiation", slug: "negotiation", position: 5, color: "#8B5CF6", winProbability: 90, isWon: false, isLost: false },
  { name: "Won", slug: "won", position: 6, color: "#10B981", winProbability: 100, isWon: true, isLost: false },
  { name: "Lost", slug: "lost", position: 7, color: "#EF4444", winProbability: 0, isWon: false, isLost: true },
];

export const STARTER_CRM_TAGS: ReadonlyArray<{ name: string; color: string; description: string }> = [
  { name: "vip", color: "#7657F6", description: "High-value repeat or priority buyer" },
  { name: "wholesale", color: "#0EA5E9", description: "Bulk or B2B trade inquiry" },
  { name: "urgent", color: "#EF4444", description: "Needs same-day follow-up" },
  { name: "whatsapp-lead", color: "#10B981", description: "Captured from WhatsApp chat or catalog" },
  { name: "festival-offer", color: "#F59E0B", description: "Interested in seasonal or festive deals" },
];

export function normalizeCrmPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `+91${digits}`;
  }
  if (digits.length === 12 && digits.startsWith("91")) {
    return `+${digits}`;
  }
  if (digits.length >= 10 && digits.length <= 15) {
    return raw.trim().startsWith("+") ? `+${digits}` : `+${digits}`;
  }
  return null;
}

export function normalizeCrmTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of tags) {
    const clean = String(item ?? "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "-")
      .slice(0, 32);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= 15) break;
    }
  }
  return out;
}

export function slugifyStageName(name: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return base || "stage";
}

export function computeInitialLeadScore(input: {
  phone?: string | null;
  email?: string | null;
  company?: string | null;
  estimatedValuePaise?: number;
  source?: string;
  tags?: string[];
  notes?: string | null;
}): { score: number; temperature: CrmLeadTemperature } {
  let score = 20;
  if (input.phone) score += 20;
  if (input.email) score += 10;
  if (input.company) score += 5;

  const value = Math.max(0, Number(input.estimatedValuePaise ?? 0));
  if (value >= 5_000_000) score += 25; // >= ₹50,000
  else if (value >= 1_000_000) score += 18; // >= ₹10,000
  else if (value >= 200_000) score += 10; // >= ₹2,000
  else if (value > 0) score += 5;

  if (input.source === "WHATSAPP" || input.source === "REFERRAL" || input.source === "WALK_IN") {
    score += 12;
  } else if (input.source === "WEB_STORE" || input.source === "GBP") {
    score += 10;
  }

  const tags = input.tags ?? [];
  if (tags.includes("urgent") || tags.includes("vip") || tags.includes("wholesale")) {
    score += 8;
  }
  if (input.notes && input.notes.trim().length >= 12) {
    score += 5;
  }

  const bounded = Math.min(100, Math.max(0, Math.round(score)));
  const temperature: CrmLeadTemperature = bounded >= 70 ? "HOT" : bounded >= 40 ? "WARM" : "COLD";
  return { score: bounded, temperature };
}

export function resolveLeadStatusFromStage(stage: { isWon: boolean; isLost: boolean }): CrmLeadStatus {
  if (stage.isWon) return "WON";
  if (stage.isLost) return "LOST";
  return "OPEN";
}

export interface CrmStageSummaryInput {
  id: string;
  name: string;
  slug: string;
  position: number;
  color: string;
  winProbability: number;
  isWon: boolean;
  isLost: boolean;
}

export interface CrmLeadSummaryInput {
  id: string;
  stageId: string;
  status: string;
  temperature: string;
  estimatedValuePaise: number;
  score: number;
}

export interface CrmPipelineSummary {
  totalLeads: number;
  openLeads: number;
  wonLeads: number;
  lostLeads: number;
  hotLeads: number;
  openPipelineValuePaise: number;
  weightedForecastPaise: number;
  wonValuePaise: number;
  winRatePct: number;
  avgLeadScore: number;
  stages: Array<{
    stageId: string;
    name: string;
    slug: string;
    color: string;
    winProbability: number;
    isWon: boolean;
    isLost: boolean;
    count: number;
    totalValuePaise: number;
    weightedValuePaise: number;
  }>;
}

export function summarizeCrmPipeline(
  stages: CrmStageSummaryInput[],
  leads: CrmLeadSummaryInput[],
): CrmPipelineSummary {
  const sortedStages = [...stages].sort((a, b) => a.position - b.position);
  const stageMap = new Map(sortedStages.map((s) => [s.id, s]));

  const stageAgg = new Map<string, { count: number; totalValuePaise: number; weightedValuePaise: number }>();
  for (const s of sortedStages) {
    stageAgg.set(s.id, { count: 0, totalValuePaise: 0, weightedValuePaise: 0 });
  }

  let openLeads = 0;
  let wonLeads = 0;
  let lostLeads = 0;
  let hotLeads = 0;
  let openPipelineValuePaise = 0;
  let weightedForecastPaise = 0;
  let wonValuePaise = 0;
  let scoreSum = 0;

  for (const lead of leads) {
    const val = Math.max(0, lead.estimatedValuePaise || 0);
    const stage = stageMap.get(lead.stageId);
    const prob = stage ? stage.winProbability : 0;
    const weighted = Math.round((val * prob) / 100);

    scoreSum += lead.score || 0;
    if (lead.temperature === "HOT") hotLeads += 1;

    if (lead.status === "WON") {
      wonLeads += 1;
      wonValuePaise += val;
    } else if (lead.status === "LOST") {
      lostLeads += 1;
    } else {
      openLeads += 1;
      openPipelineValuePaise += val;
      weightedForecastPaise += weighted;
    }

    const bucket = stageAgg.get(lead.stageId);
    if (bucket) {
      bucket.count += 1;
      bucket.totalValuePaise += val;
      bucket.weightedValuePaise += weighted;
    }
  }

  const closedCount = wonLeads + lostLeads;
  const winRatePct = closedCount > 0 ? Math.round((wonLeads / closedCount) * 100) : 0;
  const avgLeadScore = leads.length > 0 ? Math.round(scoreSum / leads.length) : 0;

  return {
    totalLeads: leads.length,
    openLeads,
    wonLeads,
    lostLeads,
    hotLeads,
    openPipelineValuePaise,
    weightedForecastPaise,
    wonValuePaise,
    winRatePct,
    avgLeadScore,
    stages: sortedStages.map((s) => {
      const agg = stageAgg.get(s.id) ?? { count: 0, totalValuePaise: 0, weightedValuePaise: 0 };
      return {
        stageId: s.id,
        name: s.name,
        slug: s.slug,
        color: s.color,
        winProbability: s.winProbability,
        isWon: s.isWon,
        isLost: s.isLost,
        count: agg.count,
        totalValuePaise: agg.totalValuePaise,
        weightedValuePaise: agg.weightedValuePaise,
      };
    }),
  };
}

function csvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export interface CrmLeadCsvRow {
  name: string;
  phone?: string | null;
  email?: string | null;
  company?: string | null;
  stageName: string;
  status: string;
  temperature: string;
  score: number;
  estimatedValuePaise: number;
  source: string;
  tags: string[];
  createdAt: Date | string;
}

export function formatCrmLeadsCsv(rows: CrmLeadCsvRow[]): string {
  const header = [
    "Name",
    "Phone",
    "Email",
    "Company",
    "Stage",
    "Status",
    "Temperature",
    "Score",
    "Value (INR)",
    "Source",
    "Tags",
    "Created At",
  ];
  const lines = [header.map(csvCell).join(",")];
  for (const r of rows) {
    const valueInr = (Math.max(0, r.estimatedValuePaise || 0) / 100).toFixed(2);
    const ts = r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt);
    lines.push(
      [
        r.name,
        r.phone ?? "",
        r.email ?? "",
        r.company ?? "",
        r.stageName,
        r.status,
        r.temperature,
        r.score,
        valueInr,
        r.source,
        r.tags.join("; "),
        ts,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return lines.join("\n");
}
