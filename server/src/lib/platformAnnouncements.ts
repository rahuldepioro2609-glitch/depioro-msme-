export const PLATFORM_ANNOUNCEMENTS_KEY = "platform_announcements";
export const PLATFORM_CHANGELOG_KEY = "platform_changelog";
export const PLATFORM_MAINTENANCE_KEY = "platform_maintenance_banner";

export const ANNOUNCEMENT_SEVERITIES = ["INFO", "SUCCESS", "WARNING", "CRITICAL"] as const;
export type AnnouncementSeverity = (typeof ANNOUNCEMENT_SEVERITIES)[number];

export const CHANGELOG_TYPES = ["FEATURE", "IMPROVEMENT", "FIX", "SECURITY"] as const;
export type ChangelogType = (typeof CHANGELOG_TYPES)[number];

export const TARGET_PLANS = ["FREE", "STARTER", "PROFESSIONAL", "BUSINESS"] as const;
export type TargetPlanCode = (typeof TARGET_PLANS)[number];

export interface MaintenanceBannerConfig {
  enabled: boolean;
  title: string;
  message: string;
  severity: "WARNING" | "CRITICAL";
  startsAt: string | null;
  endsAt: string | null;
  allowDismiss: boolean;
  updatedAt: string;
}

export interface PlatformAnnouncement {
  id: string;
  title: string;
  message: string;
  severity: AnnouncementSeverity;
  ctaLabel: string;
  ctaUrl: string;
  targetPlans: TargetPlanCode[];
  dismissible: boolean;
  active: boolean;
  startsAt: string | null;
  endsAt: string | null;
  updatedAt: string;
}

export interface ChangelogEntry {
  id: string;
  version: string;
  title: string;
  summary: string;
  type: ChangelogType;
  highlights: string[];
  published: boolean;
  publishedAt: string;
  updatedAt: string;
}

export interface AnnouncementsSummary {
  activeAnnouncements: number;
  scheduledAnnouncements: number;
  totalAnnouncements: number;
  publishedChangelog: number;
  draftChangelog: number;
  maintenanceActive: boolean;
}

const DEFAULT_TS = "2026-12-20T00:00:00.000Z";
const ID_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const DEFAULT_MAINTENANCE_BANNER: MaintenanceBannerConfig = {
  enabled: false,
  title: "Scheduled Platform Maintenance",
  message: "We are upgrading our infrastructure to improve speed and reliability. Some actions may be briefly delayed.",
  severity: "WARNING",
  startsAt: null,
  endsAt: null,
  allowDismiss: false,
  updatedAt: DEFAULT_TS,
};

export const STARTER_ANNOUNCEMENTS: PlatformAnnouncement[] = [
  {
    id: "kb-walkthroughs-launch",
    title: "New In-App Knowledge Base & Guided Walkthroughs",
    message:
      "Explore step-by-step setup guides, interactive checklists, and two-way support threads right inside Help & Support.",
    severity: "SUCCESS",
    ctaLabel: "Open Help Center",
    ctaUrl: "/support",
    targetPlans: [],
    dismissible: true,
    active: true,
    startsAt: null,
    endsAt: null,
    updatedAt: DEFAULT_TS,
  },
];

export const STARTER_CHANGELOG: ChangelogEntry[] = [
  {
    id: "release-p158-kb",
    version: "v2.15.8",
    title: "In-App Knowledge Base, Tooltips & Guided Walkthroughs",
    summary:
      "Launched a searchable Help Center with 8 MSME guides, contextual tooltips, helpfulness voting, and interactive checklists.",
    type: "FEATURE",
    highlights: [
      "Searchable Knowledge Base articles with category filters",
      "Interactive First 10 Minutes, GBP & Review, and WhatsApp CRM walkthroughs",
      "Admin article manager with publish/draft toggle and CSV export",
    ],
    published: true,
    publishedAt: "2026-12-20T00:00:00.000Z",
    updatedAt: DEFAULT_TS,
  },
  {
    id: "release-p157-support-threads",
    version: "v2.15.7",
    title: "Two-Way Support Ticket Threads on Web & Mobile",
    summary:
      "Customers can now search tickets, view SLA response targets, reply in real time, and close or reopen threads from both web and mobile.",
    type: "IMPROVEMENT",
    highlights: [
      "Status filter pills (All, Active, Needs Reply, Closed)",
      "Mobile thread parity with Support vs You message bubbles",
      "Internal team notes automatically stripped from customer views",
    ],
    published: true,
    publishedAt: "2026-12-19T00:00:00.000Z",
    updatedAt: DEFAULT_TS,
  },
  {
    id: "release-p156-support-desk",
    version: "v2.15.6",
    title: "Super Admin Support Desk with SLA Timers & Canned Replies",
    summary:
      "Added live SLA tracking, deterministic priority routing, reusable canned replies, and private internal notes for support agents.",
    type: "FEATURE",
    highlights: [
      "Configurable first-response and resolution SLA targets per priority",
      "Auto-routing recommendations for urgent outages and billing tickets",
      "OWASP formula-safe CSV export for support queue reporting",
    ],
    published: true,
    publishedAt: "2026-12-18T00:00:00.000Z",
    updatedAt: DEFAULT_TS,
  },
  {
    id: "release-p155-ops-health",
    version: "v2.15.5",
    title: "Queue, Webhook & Integration Health Monitoring",
    summary:
      "Real-time visibility into background job queues, failed webhook deliveries, dead-letter dismissal, and integration readiness.",
    type: "SECURITY",
    highlights: [
      "1-click failed webhook replay with full audit trail",
      "Dead-letter job dismissal and failed-job counters across 24h/7d/30d",
      "Zero secret exposure across integration health diagnostics",
    ],
    published: true,
    publishedAt: "2026-12-17T00:00:00.000Z",
    updatedAt: DEFAULT_TS,
  },
];

function clampString(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function parseOptionalIso(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const ms = Date.parse(value.trim());
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toISOString();
}

function isSafeCtaUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith("/") && !url.startsWith("//")) return true;
  return /^https:\/\//i.test(url);
}

function normalizePlans(value: unknown): TargetPlanCode[] {
  if (!Array.isArray(value)) return [];
  const valid = new Set<string>(TARGET_PLANS);
  const out = new Set<TargetPlanCode>();
  for (const item of value) {
    if (typeof item !== "string") continue;
    const upper = item.trim().toUpperCase();
    if (valid.has(upper)) out.add(upper as TargetPlanCode);
  }
  return Array.from(out);
}

function normalizeHighlights(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    const cleaned = clampString(item, 200);
    if (!cleaned) continue;
    const k = cleaned.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(cleaned);
    if (out.length >= 10) break;
  }
  return out;
}

const SEVERITY_RANK: Record<AnnouncementSeverity, number> = {
  CRITICAL: 4,
  WARNING: 3,
  INFO: 2,
  SUCCESS: 1,
};

export function normalizeMaintenanceBanner(raw: unknown): MaintenanceBannerConfig {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_MAINTENANCE_BANNER };
  }
  const obj = raw as Record<string, unknown>;
  const title = clampString(obj.title, 120) || DEFAULT_MAINTENANCE_BANNER.title;
  const message = clampString(obj.message, 400) || DEFAULT_MAINTENANCE_BANNER.message;
  const sev = clampString(obj.severity, 20).toUpperCase();
  const severity: "WARNING" | "CRITICAL" = sev === "CRITICAL" ? "CRITICAL" : "WARNING";
  const startsAt = parseOptionalIso(obj.startsAt);
  const endsAt = parseOptionalIso(obj.endsAt);
  const validRange = startsAt && endsAt && Date.parse(endsAt) < Date.parse(startsAt) ? null : endsAt;

  return {
    enabled: Boolean(obj.enabled),
    title,
    message,
    severity,
    startsAt,
    endsAt: validRange,
    allowDismiss: Boolean(obj.allowDismiss),
    updatedAt: parseOptionalIso(obj.updatedAt) ?? DEFAULT_TS,
  };
}

export function normalizeAnnouncements(raw: unknown): PlatformAnnouncement[] {
  if (!Array.isArray(raw)) {
    return STARTER_ANNOUNCEMENTS.map((a) => ({ ...a, targetPlans: [...a.targetPlans] }));
  }

  const out: PlatformAnnouncement[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const id = clampString(obj.id, 80).toLowerCase();
    const title = clampString(obj.title, 120);
    const message = clampString(obj.message, 400);
    if (!ID_REGEX.test(id) || !title || !message || seen.has(id)) continue;
    seen.add(id);

    const sevRaw = clampString(obj.severity, 20).toUpperCase();
    const severity: AnnouncementSeverity = (ANNOUNCEMENT_SEVERITIES as readonly string[]).includes(sevRaw)
      ? (sevRaw as AnnouncementSeverity)
      : "INFO";
    const ctaUrl = clampString(obj.ctaUrl, 240);
    const startsAt = parseOptionalIso(obj.startsAt);
    const endsAt = parseOptionalIso(obj.endsAt);

    out.push({
      id,
      title,
      message,
      severity,
      ctaLabel: clampString(obj.ctaLabel, 40),
      ctaUrl: isSafeCtaUrl(ctaUrl) ? ctaUrl : "",
      targetPlans: normalizePlans(obj.targetPlans),
      dismissible: obj.dismissible !== false,
      active: obj.active !== false,
      startsAt,
      endsAt: startsAt && endsAt && Date.parse(endsAt) < Date.parse(startsAt) ? null : endsAt,
      updatedAt: parseOptionalIso(obj.updatedAt) ?? DEFAULT_TS,
    });
  }
  return out;
}

export function validateAnnouncementInput(
  input: unknown,
): { ok: true; value: Omit<PlatformAnnouncement, "updatedAt"> } | { ok: false; reason: string } {
  if (!input || typeof input !== "object") {
    return { ok: false, reason: "Announcement payload must be an object." };
  }
  const obj = input as Record<string, unknown>;
  const id = clampString(obj.id, 80).toLowerCase();
  const title = clampString(obj.title, 120);
  const message = clampString(obj.message, 400);
  const sevRaw = clampString(obj.severity, 20).toUpperCase() || "INFO";
  const ctaLabel = clampString(obj.ctaLabel, 40);
  const ctaUrl = clampString(obj.ctaUrl, 240);
  const startsAt = parseOptionalIso(obj.startsAt);
  const endsAt = parseOptionalIso(obj.endsAt);

  if (!id || !ID_REGEX.test(id)) {
    return { ok: false, reason: "ID must be lowercase letters, numbers, and hyphens only." };
  }
  if (title.length < 3) {
    return { ok: false, reason: "Title must be at least 3 characters." };
  }
  if (message.length < 8) {
    return { ok: false, reason: "Message must be at least 8 characters." };
  }
  if (!(ANNOUNCEMENT_SEVERITIES as readonly string[]).includes(sevRaw)) {
    return { ok: false, reason: `Severity must be one of: ${ANNOUNCEMENT_SEVERITIES.join(", ")}.` };
  }
  if (!isSafeCtaUrl(ctaUrl)) {
    return { ok: false, reason: "CTA URL must start with '/' (internal path) or 'https://'." };
  }
  if (startsAt && endsAt && Date.parse(endsAt) < Date.parse(startsAt)) {
    return { ok: false, reason: "End time must be after start time." };
  }

  return {
    ok: true,
    value: {
      id,
      title,
      message,
      severity: sevRaw as AnnouncementSeverity,
      ctaLabel,
      ctaUrl,
      targetPlans: normalizePlans(obj.targetPlans),
      dismissible: obj.dismissible !== false,
      active: obj.active !== false,
      startsAt,
      endsAt,
    },
  };
}

export function normalizeChangelog(raw: unknown): ChangelogEntry[] {
  if (!Array.isArray(raw)) {
    return STARTER_CHANGELOG.map((c) => ({ ...c, highlights: [...c.highlights] }));
  }

  const out: ChangelogEntry[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const id = clampString(obj.id, 80).toLowerCase();
    const version = clampString(obj.version, 32);
    const title = clampString(obj.title, 140);
    const summary = clampString(obj.summary, 600);
    if (!ID_REGEX.test(id) || !version || !title || !summary || seen.has(id)) continue;
    seen.add(id);

    const typeRaw = clampString(obj.type, 20).toUpperCase();
    const type: ChangelogType = (CHANGELOG_TYPES as readonly string[]).includes(typeRaw)
      ? (typeRaw as ChangelogType)
      : "FEATURE";

    out.push({
      id,
      version,
      title,
      summary,
      type,
      highlights: normalizeHighlights(obj.highlights),
      published: obj.published !== false,
      publishedAt: parseOptionalIso(obj.publishedAt) ?? DEFAULT_TS,
      updatedAt: parseOptionalIso(obj.updatedAt) ?? DEFAULT_TS,
    });
  }

  return out.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

export function validateChangelogInput(
  input: unknown,
): { ok: true; value: Omit<ChangelogEntry, "updatedAt"> } | { ok: false; reason: string } {
  if (!input || typeof input !== "object") {
    return { ok: false, reason: "Changelog payload must be an object." };
  }
  const obj = input as Record<string, unknown>;
  const id = clampString(obj.id, 80).toLowerCase();
  const version = clampString(obj.version, 32);
  const title = clampString(obj.title, 140);
  const summary = clampString(obj.summary, 600);
  const typeRaw = clampString(obj.type, 20).toUpperCase() || "FEATURE";

  if (!id || !ID_REGEX.test(id)) {
    return { ok: false, reason: "ID must be lowercase letters, numbers, and hyphens only." };
  }
  if (!version) {
    return { ok: false, reason: "Version label is required (e.g. 'v2.15.9')." };
  }
  if (title.length < 4) {
    return { ok: false, reason: "Title must be at least 4 characters." };
  }
  if (summary.length < 10) {
    return { ok: false, reason: "Summary must be at least 10 characters." };
  }
  if (!(CHANGELOG_TYPES as readonly string[]).includes(typeRaw)) {
    return { ok: false, reason: `Type must be one of: ${CHANGELOG_TYPES.join(", ")}.` };
  }

  return {
    ok: true,
    value: {
      id,
      version,
      title,
      summary,
      type: typeRaw as ChangelogType,
      highlights: normalizeHighlights(obj.highlights),
      published: obj.published !== false,
      publishedAt: parseOptionalIso(obj.publishedAt) ?? new Date().toISOString(),
    },
  };
}

function isWithinWindow(startsAt: string | null, endsAt: string | null, nowMs: number): boolean {
  if (startsAt && nowMs < Date.parse(startsAt)) return false;
  if (endsAt && nowMs > Date.parse(endsAt)) return false;
  return true;
}

export function getActivePublicNotices(params: {
  maintenance: MaintenanceBannerConfig;
  announcements: PlatformAnnouncement[];
  changelog: ChangelogEntry[];
  planCode?: string | null;
  now?: Date;
}) {
  const nowMs = (params.now ?? new Date()).getTime();
  const normalizedPlan = (params.planCode ?? "FREE").toUpperCase();

  const maintenanceActive =
    params.maintenance.enabled &&
    isWithinWindow(params.maintenance.startsAt, params.maintenance.endsAt, nowMs);

  const activeAnnouncements = params.announcements
    .filter((a) => {
      if (!a.active) return false;
      if (!isWithinWindow(a.startsAt, a.endsAt, nowMs)) return false;
      if (a.targetPlans.length > 0 && !a.targetPlans.includes(normalizedPlan as TargetPlanCode)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      const diff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
      if (diff !== 0) return diff;
      return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    });

  const publishedChangelog = params.changelog
    .filter((c) => c.published)
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));

  return {
    maintenance: maintenanceActive ? params.maintenance : null,
    announcements: activeAnnouncements,
    changelog: publishedChangelog,
  };
}

export function computeAnnouncementsSummary(params: {
  maintenance: MaintenanceBannerConfig;
  announcements: PlatformAnnouncement[];
  changelog: ChangelogEntry[];
  now?: Date;
}): AnnouncementsSummary {
  const nowMs = (params.now ?? new Date()).getTime();
  const maintenanceActive =
    params.maintenance.enabled &&
    isWithinWindow(params.maintenance.startsAt, params.maintenance.endsAt, nowMs);

  let activeAnnouncements = 0;
  let scheduledAnnouncements = 0;
  for (const a of params.announcements) {
    if (!a.active) continue;
    if (a.startsAt && nowMs < Date.parse(a.startsAt)) scheduledAnnouncements += 1;
    else if (isWithinWindow(a.startsAt, a.endsAt, nowMs)) activeAnnouncements += 1;
  }

  let publishedChangelog = 0;
  let draftChangelog = 0;
  for (const c of params.changelog) {
    if (c.published) publishedChangelog += 1;
    else draftChangelog += 1;
  }

  return {
    activeAnnouncements,
    scheduledAnnouncements,
    totalAnnouncements: params.announcements.length,
    publishedChangelog,
    draftChangelog,
    maintenanceActive,
  };
}

function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function formatAnnouncementsCsv(params: {
  announcements: PlatformAnnouncement[];
  changelog: ChangelogEntry[];
}): string {
  const headers = [
    "record_type",
    "id",
    "version_or_severity",
    "title",
    "status",
    "target_plans",
    "date",
    "summary_or_message",
  ];

  const rows: string[][] = [];
  for (const a of params.announcements) {
    rows.push([
      escapeCsvCell("ANNOUNCEMENT"),
      escapeCsvCell(a.id),
      escapeCsvCell(a.severity),
      escapeCsvCell(a.title),
      escapeCsvCell(a.active ? "ACTIVE" : "INACTIVE"),
      escapeCsvCell(a.targetPlans.length ? a.targetPlans.join("; ") : "ALL"),
      escapeCsvCell(a.updatedAt),
      escapeCsvCell(a.message),
    ]);
  }
  for (const c of params.changelog) {
    rows.push([
      escapeCsvCell("CHANGELOG"),
      escapeCsvCell(c.id),
      escapeCsvCell(`${c.version} (${c.type})`),
      escapeCsvCell(c.title),
      escapeCsvCell(c.published ? "PUBLISHED" : "DRAFT"),
      escapeCsvCell("ALL"),
      escapeCsvCell(c.publishedAt),
      escapeCsvCell(c.summary),
    ]);
  }

  return [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
}
