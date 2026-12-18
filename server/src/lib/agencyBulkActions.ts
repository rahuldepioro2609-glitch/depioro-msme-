/**
 * Phase 146 — Bulk Multi-Location Actions
 *
 * Enterprise multi-branch bulk orchestration engine:
 * - 5 multi-location actions (GBP Post Broadcast, Social Post Broadcast,
 *   Business Hours Sync, Review Auto-Reply Sync, Store Banner Note Sync)
 * - Dynamic per-location token interpolation ({{businessName}}, {{city}}, {{branchLabel}}, {{phone}})
 * - Strict tenant-isolation validation & 50-location batch cap
 * - Zero-write dry-run preview builder
 * - Run history normalization, KPI summary & OWASP formula-safe CSV audit export
 */

export const AGENCY_BULK_ACTIONS_RULE_TYPE = "AGENCY_BULK_ACTIONS_LOG";

export const BULK_ACTION_MAX_LOCATIONS = 50;

export const BULK_ACTION_TYPES = [
  "GBP_POST_BROADCAST",
  "SOCIAL_POST_BROADCAST",
  "HOURS_SYNC",
  "REVIEW_AUTO_REPLY_SYNC",
  "STORE_BANNER_NOTE_SYNC",
] as const;

export type BulkActionType = (typeof BULK_ACTION_TYPES)[number];

export interface BulkActionCatalogItem {
  type: BulkActionType;
  label: string;
  description: string;
  supportsTokens: boolean;
  requiresGbpConnected: boolean;
}

export const BULK_ACTION_CATALOG: readonly BulkActionCatalogItem[] = [
  {
    type: "GBP_POST_BROADCAST",
    label: "GBP Post Broadcast",
    description: "Schedule a localized Google Business Profile update or offer across selected branches.",
    supportsTokens: true,
    requiresGbpConnected: false,
  },
  {
    type: "SOCIAL_POST_BROADCAST",
    label: "Social Post Broadcast",
    description: "Queue a localized Facebook/Instagram post draft or scheduled post across selected branches.",
    supportsTokens: true,
    requiresGbpConnected: false,
  },
  {
    type: "HOURS_SYNC",
    label: "Standardized Business Hours Sync",
    description: "Push uniform opening/closing hours (e.g., festival or seasonal schedule) to selected locations.",
    supportsTokens: false,
    requiresGbpConnected: false,
  },
  {
    type: "REVIEW_AUTO_REPLY_SYNC",
    label: "Review Auto-Reply Policy Sync",
    description: "Enable or standardize Google Review auto-reply rules across selected branch workspaces.",
    supportsTokens: false,
    requiresGbpConnected: false,
  },
  {
    type: "STORE_BANNER_NOTE_SYNC",
    label: "Storefront Banner & Delivery Note Sync",
    description: "Update the public storefront announcement / delivery note across selected branches.",
    supportsTokens: true,
    requiresGbpConnected: false,
  },
] as const;

export interface BulkLocationTarget {
  businessId: string;
  name: string;
  city: string | null;
  branchLabel: string | null;
  phone: string;
  groupName?: string;
  gbpConnected: boolean;
}

export interface BulkActionPayload {
  title?: string;
  body?: string;
  ctaType?: string;
  offerCoupon?: string;
  scheduledAt?: string;
  channels?: string[];
  hoursNote?: string;
  openTime?: string;
  closeTime?: string;
  closedDays?: string[];
  autoReplyEnabled?: boolean;
  minAutoReplyStars?: number;
}

export interface BulkActionRequestInput {
  actionType: BulkActionType;
  businessIds: string[];
  payload: BulkActionPayload;
}

export interface BulkActionValidationResult {
  valid: boolean;
  authorizedIds: string[];
  unauthorizedIds: string[];
  errors: string[];
}

export interface BulkActionPreviewItem {
  businessId: string;
  businessName: string;
  city: string | null;
  renderedTitle: string;
  renderedBody: string;
  willExecute: boolean;
  warning: string | null;
}

export interface BulkActionLocationResult {
  businessId: string;
  businessName: string;
  status: "SUCCESS" | "FAILED" | "SKIPPED";
  detail: string;
}

export interface BulkActionRunRecord {
  id: string;
  timestamp: string;
  actionType: BulkActionType;
  actorName: string;
  totalTargets: number;
  succeeded: number;
  failed: number;
  skipped: number;
  summary: string;
  results: BulkActionLocationResult[];
}

export interface BulkActionStore {
  runs: BulkActionRunRecord[];
  updatedAt: string;
}

export interface BulkActionSummary {
  totalRuns: number;
  totalLocationsTargeted: number;
  totalLocationsSucceeded: number;
  totalLocationsFailed: number;
  successRatePct: number;
  byActionType: Record<BulkActionType, number>;
}

const VALID_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export function interpolateLocationTemplate(
  template: string,
  location: Pick<BulkLocationTarget, "name" | "city" | "branchLabel" | "phone">,
): string {
  const raw = String(template ?? "");
  return raw
    .replace(/\{\{\s*businessName\s*\}\}/gi, location.name.trim() || "Our Store")
    .replace(/\{\{\s*city\s*\}\}/gi, (location.city ?? "").trim() || "your city")
    .replace(/\{\{\s*branchLabel\s*\}\}/gi, (location.branchLabel ?? "").trim() || location.name.trim() || "Main Branch")
    .replace(/\{\{\s*phone\s*\}\}/gi, (location.phone ?? "").trim());
}

export function buildStandardBusinessHoursJson(input: {
  openTime: string;
  closeTime: string;
  closedDays?: string[];
}): Record<string, { open: string; close: string; closed: boolean }> {
  const open = VALID_TIME_RE.test(input.openTime) ? input.openTime : "09:30";
  const close = VALID_TIME_RE.test(input.closeTime) ? input.closeTime : "20:30";
  const closedSet = new Set((input.closedDays ?? []).map((d) => d.trim().toLowerCase().slice(0, 3)));
  const out: Record<string, { open: string; close: string; closed: boolean }> = {};
  for (const day of WEEKDAYS) {
    out[day] = { open, close, closed: closedSet.has(day) };
  }
  return out;
}

export function validateBulkActionRequest(
  input: BulkActionRequestInput,
  accessibleBusinessIds: Set<string>,
): BulkActionValidationResult {
  const errors: string[] = [];

  if (!(BULK_ACTION_TYPES as readonly string[]).includes(input.actionType)) {
    errors.push(`Unsupported bulk action type: ${String(input.actionType)}`);
  }

  const deduped = Array.from(new Set((input.businessIds ?? []).map((id) => String(id).trim()).filter(Boolean)));
  if (deduped.length === 0) {
    errors.push("Select at least 1 location to run a bulk action.");
  }
  if (deduped.length > BULK_ACTION_MAX_LOCATIONS) {
    errors.push(`Bulk actions are capped at ${BULK_ACTION_MAX_LOCATIONS} locations per run.`);
  }

  const authorizedIds: string[] = [];
  const unauthorizedIds: string[] = [];
  for (const id of deduped) {
    if (accessibleBusinessIds.has(id)) {
      authorizedIds.push(id);
    } else {
      unauthorizedIds.push(id);
    }
  }

  if (unauthorizedIds.length > 0) {
    errors.push(`Tenant isolation blocked ${unauthorizedIds.length} inaccessible workspace ID(s).`);
  }

  const p = input.payload ?? {};
  if (input.actionType === "GBP_POST_BROADCAST" || input.actionType === "SOCIAL_POST_BROADCAST") {
    if (!String(p.body ?? "").trim() || String(p.body ?? "").trim().length < 6) {
      errors.push("Post body must be at least 6 characters.");
    }
  } else if (input.actionType === "STORE_BANNER_NOTE_SYNC") {
    if (!String(p.body ?? "").trim() || String(p.body ?? "").trim().length < 3) {
      errors.push("Storefront banner note must be at least 3 characters.");
    }
  } else if (input.actionType === "HOURS_SYNC") {
    const open = String(p.openTime ?? "09:30").trim();
    const close = String(p.closeTime ?? "20:30").trim();
    if (!VALID_TIME_RE.test(open) || !VALID_TIME_RE.test(close)) {
      errors.push("Opening and closing times must use 24h HH:MM format (e.g. 09:30 and 20:30).");
    } else if (open >= close) {
      errors.push("Closing time must be later than opening time.");
    }
  } else if (input.actionType === "REVIEW_AUTO_REPLY_SYNC") {
    const stars = Number(p.minAutoReplyStars ?? 4);
    if (!Number.isFinite(stars) || stars < 3 || stars > 5) {
      errors.push("Minimum auto-reply star rating must be between 3 and 5.");
    }
  }

  return {
    valid: errors.length === 0 && authorizedIds.length > 0,
    authorizedIds,
    unauthorizedIds,
    errors,
  };
}

export function buildBulkActionPreview(
  input: BulkActionRequestInput,
  targets: BulkLocationTarget[],
): BulkActionPreviewItem[] {
  const p = input.payload ?? {};
  return targets.map((loc) => {
    if (input.actionType === "GBP_POST_BROADCAST") {
      const renderedTitle = interpolateLocationTemplate(p.title || "Special Update at {{businessName}}", loc).slice(0, 100);
      const renderedBody = interpolateLocationTemplate(p.body || "", loc).slice(0, 1400);
      return {
        businessId: loc.businessId,
        businessName: loc.name,
        city: loc.city,
        renderedTitle,
        renderedBody,
        willExecute: true,
        warning: loc.gbpConnected ? null : "GBP not OAuth-connected yet — will queue as scheduled local post.",
      };
    }

    if (input.actionType === "SOCIAL_POST_BROADCAST") {
      const renderedTitle = interpolateLocationTemplate(p.title || "{{businessName}} Update", loc).slice(0, 120);
      const renderedBody = interpolateLocationTemplate(p.body || "", loc).slice(0, 2000);
      return {
        businessId: loc.businessId,
        businessName: loc.name,
        city: loc.city,
        renderedTitle,
        renderedBody,
        willExecute: true,
        warning: null,
      };
    }

    if (input.actionType === "HOURS_SYNC") {
      const open = p.openTime || "09:30";
      const close = p.closeTime || "20:30";
      const closed = (p.closedDays ?? []).length ? `Closed: ${(p.closedDays ?? []).join(", ").toUpperCase()}` : "Open all 7 days";
      return {
        businessId: loc.businessId,
        businessName: loc.name,
        city: loc.city,
        renderedTitle: `Business Hours (${open}–${close})`,
        renderedBody: `${closed}${p.hoursNote ? ` · ${p.hoursNote}` : ""}`,
        willExecute: true,
        warning: null,
      };
    }

    if (input.actionType === "REVIEW_AUTO_REPLY_SYNC") {
      const enabled = p.autoReplyEnabled !== false;
      const minStars = Math.max(3, Math.min(5, Number(p.minAutoReplyStars ?? 4)));
      return {
        businessId: loc.businessId,
        businessName: loc.name,
        city: loc.city,
        renderedTitle: `Review Auto-Reply: ${enabled ? "ENABLED" : "PAUSED"}`,
        renderedBody: `Auto-reply threshold: ${minStars}★+ reviews`,
        willExecute: true,
        warning: null,
      };
    }

    const renderedBody = interpolateLocationTemplate(p.body || "", loc).slice(0, 280);
    return {
      businessId: loc.businessId,
      businessName: loc.name,
      city: loc.city,
      renderedTitle: "Storefront Delivery / Offer Banner",
      renderedBody,
      willExecute: true,
      warning: null,
    };
  });
}

export function normalizeBulkActionStore(raw: unknown): BulkActionStore {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const rawRuns = Array.isArray(obj.runs) ? obj.runs : [];
  const runs: BulkActionRunRecord[] = rawRuns
    .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object"))
    .slice(0, 50)
    .map((r, idx) => {
      const typeRaw = String(r.actionType ?? "GBP_POST_BROADCAST");
      const actionType: BulkActionType = (BULK_ACTION_TYPES as readonly string[]).includes(typeRaw)
        ? (typeRaw as BulkActionType)
        : "GBP_POST_BROADCAST";
      const resultsRaw = Array.isArray(r.results) ? r.results : [];
      const results: BulkActionLocationResult[] = resultsRaw
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
        .slice(0, BULK_ACTION_MAX_LOCATIONS)
        .map((x) => {
          const stRaw = String(x.status ?? "SUCCESS").toUpperCase();
          const status: BulkActionLocationResult["status"] =
            stRaw === "FAILED" || stRaw === "SKIPPED" ? stRaw : "SUCCESS";
          return {
            businessId: String(x.businessId ?? ""),
            businessName: String(x.businessName ?? "Workspace").slice(0, 120),
            status,
            detail: String(x.detail ?? "").slice(0, 200),
          };
        });
      return {
        id: String(r.id ?? `blk_${idx}`).slice(0, 48),
        timestamp: typeof r.timestamp === "string" ? r.timestamp : new Date().toISOString(),
        actionType,
        actorName: String(r.actorName ?? "Agency Admin").slice(0, 80),
        totalTargets: Math.max(0, Number(r.totalTargets ?? results.length) || 0),
        succeeded: Math.max(0, Number(r.succeeded ?? 0) || 0),
        failed: Math.max(0, Number(r.failed ?? 0) || 0),
        skipped: Math.max(0, Number(r.skipped ?? 0) || 0),
        summary: String(r.summary ?? "").slice(0, 220),
        results,
      };
    });

  return {
    runs,
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : new Date().toISOString(),
  };
}

export function buildBulkActionSummary(store: BulkActionStore): BulkActionSummary {
  const byActionType: Record<BulkActionType, number> = {
    GBP_POST_BROADCAST: 0,
    SOCIAL_POST_BROADCAST: 0,
    HOURS_SYNC: 0,
    REVIEW_AUTO_REPLY_SYNC: 0,
    STORE_BANNER_NOTE_SYNC: 0,
  };
  let totalLocationsTargeted = 0;
  let totalLocationsSucceeded = 0;
  let totalLocationsFailed = 0;

  for (const run of store.runs) {
    byActionType[run.actionType] = (byActionType[run.actionType] ?? 0) + 1;
    totalLocationsTargeted += run.totalTargets;
    totalLocationsSucceeded += run.succeeded;
    totalLocationsFailed += run.failed;
  }

  const successRatePct =
    totalLocationsTargeted > 0 ? Math.round((totalLocationsSucceeded / totalLocationsTargeted) * 100) : 0;

  return {
    totalRuns: store.runs.length,
    totalLocationsTargeted,
    totalLocationsSucceeded,
    totalLocationsFailed,
    successRatePct,
    byActionType,
  };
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

export function formatBulkActionsAuditCsv(store: BulkActionStore): string {
  const header = ["run_id", "timestamp", "action_type", "actor", "targets", "succeeded", "failed", "skipped", "summary"];
  const lines = [header.join(",")];
  for (const run of store.runs) {
    lines.push(
      [
        run.id,
        run.timestamp,
        run.actionType,
        run.actorName,
        run.totalTargets,
        run.succeeded,
        run.failed,
        run.skipped,
        run.summary,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  return lines.join("\n");
}
