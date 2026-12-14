export const APPROVAL_STAGES = [
  "DRAFT",
  "IN_REVIEW",
  "CHANGES_REQUESTED",
  "APPROVED",
  "SCHEDULED",
  "PUBLISHED",
] as const;
export type ApprovalStage = (typeof APPROVAL_STAGES)[number];

export const APPROVER_MIN_ROLES = ["MANAGER", "ADMIN", "OWNER"] as const;
export type ApproverMinRole = (typeof APPROVER_MIN_ROLES)[number];

const ROLE_RANK: Record<string, number> = {
  VIEWER: 1,
  STAFF: 2,
  MANAGER: 3,
  ADMIN: 4,
  OWNER: 5,
};

export interface ApprovalWorkflowPolicy {
  enabled: boolean;
  requireApprovalBeforePublish: boolean;
  approverMinRole: ApproverMinRole;
  slaHours: number;
}

export const DEFAULT_APPROVAL_POLICY: ApprovalWorkflowPolicy = {
  enabled: true,
  requireApprovalBeforePublish: false,
  approverMinRole: "MANAGER",
  slaHours: 24,
};

export interface ContentVersionSnapshot {
  version: number;
  headline: string;
  subtext: string;
  caption: string;
  hashtags: string[];
  savedAt: string;
  savedBy: string;
  note: string;
}

export interface ApprovalComment {
  id: string;
  author: string;
  stage: ApprovalStage;
  message: string;
  createdAt: string;
}

export interface PostApprovalRecord {
  postId: string;
  stage: ApprovalStage;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  comments: ApprovalComment[];
  versions: ContentVersionSnapshot[];
}

export interface ApprovalWorkflowStore {
  policy: ApprovalWorkflowPolicy;
  records: Record<string, PostApprovalRecord>;
}

export const ALLOWED_TRANSITIONS: Record<ApprovalStage, ApprovalStage[]> = {
  DRAFT: ["IN_REVIEW", "APPROVED"],
  IN_REVIEW: ["APPROVED", "CHANGES_REQUESTED", "DRAFT"],
  CHANGES_REQUESTED: ["IN_REVIEW", "DRAFT"],
  APPROVED: ["IN_REVIEW", "DRAFT", "SCHEDULED"],
  SCHEDULED: ["APPROVED", "DRAFT"],
  PUBLISHED: [],
};

export function normalizeApprovalPolicy(raw: unknown): ApprovalWorkflowPolicy {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_APPROVAL_POLICY };
  const obj = raw as Record<string, unknown>;
  const approverMinRole =
    typeof obj.approverMinRole === "string" && (APPROVER_MIN_ROLES as readonly string[]).includes(obj.approverMinRole)
      ? (obj.approverMinRole as ApproverMinRole)
      : DEFAULT_APPROVAL_POLICY.approverMinRole;
  const slaRaw = typeof obj.slaHours === "number" ? obj.slaHours : Number(obj.slaHours);
  const slaHours = Number.isFinite(slaRaw) ? Math.min(168, Math.max(4, Math.round(slaRaw))) : DEFAULT_APPROVAL_POLICY.slaHours;
  return {
    enabled: typeof obj.enabled === "boolean" ? obj.enabled : true,
    requireApprovalBeforePublish: typeof obj.requireApprovalBeforePublish === "boolean" ? obj.requireApprovalBeforePublish : false,
    approverMinRole,
    slaHours,
  };
}

export function normalizeWorkflowStore(raw: unknown): ApprovalWorkflowStore {
  if (!raw || typeof raw !== "object") {
    return { policy: { ...DEFAULT_APPROVAL_POLICY }, records: {} };
  }
  const obj = raw as Record<string, unknown>;
  const policy = normalizeApprovalPolicy(obj.policy);
  const rawRecords = obj.records && typeof obj.records === "object" ? (obj.records as Record<string, unknown>) : {};
  const records: Record<string, PostApprovalRecord> = {};

  for (const [postId, val] of Object.entries(rawRecords)) {
    if (!val || typeof val !== "object") continue;
    const r = val as Record<string, unknown>;
    const stage =
      typeof r.stage === "string" && (APPROVAL_STAGES as readonly string[]).includes(r.stage)
        ? (r.stage as ApprovalStage)
        : "DRAFT";
    const comments: ApprovalComment[] = Array.isArray(r.comments)
      ? r.comments
          .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === "object"))
          .map((c) => ({
            id: typeof c.id === "string" ? c.id : "",
            author: typeof c.author === "string" ? c.author.slice(0, 60) : "Team",
            stage:
              typeof c.stage === "string" && (APPROVAL_STAGES as readonly string[]).includes(c.stage)
                ? (c.stage as ApprovalStage)
                : stage,
            message: typeof c.message === "string" ? c.message.slice(0, 400) : "",
            createdAt: typeof c.createdAt === "string" ? c.createdAt : new Date().toISOString(),
          }))
          .filter((c) => c.message)
          .slice(-20)
      : [];

    const versions: ContentVersionSnapshot[] = Array.isArray(r.versions)
      ? r.versions
          .filter((v): v is Record<string, unknown> => Boolean(v && typeof v === "object"))
          .map((v, idx) => ({
            version: typeof v.version === "number" ? v.version : idx + 1,
            headline: typeof v.headline === "string" ? v.headline.slice(0, 80) : "",
            subtext: typeof v.subtext === "string" ? v.subtext.slice(0, 160) : "",
            caption: typeof v.caption === "string" ? v.caption.slice(0, 2200) : "",
            hashtags: Array.isArray(v.hashtags) ? v.hashtags.filter((h): h is string => typeof h === "string").slice(0, 20) : [],
            savedAt: typeof v.savedAt === "string" ? v.savedAt : new Date().toISOString(),
            savedBy: typeof v.savedBy === "string" ? v.savedBy.slice(0, 60) : "Team",
            note: typeof v.note === "string" ? v.note.slice(0, 160) : "",
          }))
          .slice(-10)
      : [];

    records[postId] = {
      postId,
      stage,
      submittedAt: typeof r.submittedAt === "string" ? r.submittedAt : null,
      reviewedAt: typeof r.reviewedAt === "string" ? r.reviewedAt : null,
      reviewedBy: typeof r.reviewedBy === "string" ? r.reviewedBy : null,
      comments,
      versions,
    };
  }

  return { policy, records };
}

export function canTransitionApprovalStage(from: ApprovalStage, to: ApprovalStage): boolean {
  if (from === to) return true;
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function canApproveWithRole(userRole: string | null | undefined, minRole: ApproverMinRole): boolean {
  const rank = ROLE_RANK[(userRole ?? "").toUpperCase()] ?? 0;
  const required = ROLE_RANK[minRole] ?? ROLE_RANK.MANAGER;
  return rank >= required;
}

export function appendContentVersion(
  existing: ContentVersionSnapshot[],
  snapshot: Omit<ContentVersionSnapshot, "version">,
): ContentVersionSnapshot[] {
  const nextVersion = existing.length ? Math.max(...existing.map((v) => v.version)) + 1 : 1;
  const updated = [...existing, { ...snapshot, version: nextVersion }];
  return updated.slice(-10);
}

export function computeVersionDiff(
  previous: Pick<ContentVersionSnapshot, "headline" | "subtext" | "caption" | "hashtags"> | null,
  current: Pick<ContentVersionSnapshot, "headline" | "subtext" | "caption" | "hashtags">,
): string[] {
  if (!previous) return ["Initial version"];
  const changed: string[] = [];
  if (previous.headline.trim() !== current.headline.trim()) changed.push("headline");
  if (previous.subtext.trim() !== current.subtext.trim()) changed.push("subtext");
  if (previous.caption.trim() !== current.caption.trim()) changed.push("caption");
  if (previous.hashtags.join(" ").trim() !== current.hashtags.join(" ").trim()) changed.push("hashtags");
  return changed.length ? changed : ["no text changes"];
}

export interface SocialPostLite {
  id: string;
  headline: string;
  subtext: string | null;
  caption: string;
  hashtags: string[];
  occasion: string | null;
  status: string;
  language: string;
  scheduledAt: Date | null;
  publishedAt: Date | null;
  createdAt: Date;
}

export interface EnrichedApprovalItem {
  postId: string;
  title: string;
  headline: string;
  subtext: string;
  caption: string;
  hashtags: string[];
  postStatus: string;
  stage: ApprovalStage;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  slaBreached: boolean;
  hoursInReview: number | null;
  versionCount: number;
  latestDiff: string[];
  comments: ApprovalComment[];
  versions: ContentVersionSnapshot[];
  createdAt: string;
}

export interface ApprovalQueueSummary {
  total: number;
  counts: Record<ApprovalStage, number>;
  overdueReviewCount: number;
  approvalRatePct: number;
  items: EnrichedApprovalItem[];
}

export function buildApprovalQueueSummary(
  posts: SocialPostLite[],
  store: ApprovalWorkflowStore,
  now: Date = new Date(),
): ApprovalQueueSummary {
  const counts: Record<ApprovalStage, number> = {
    DRAFT: 0,
    IN_REVIEW: 0,
    CHANGES_REQUESTED: 0,
    APPROVED: 0,
    SCHEDULED: 0,
    PUBLISHED: 0,
  };

  let overdueReviewCount = 0;

  const items: EnrichedApprovalItem[] = posts.map((p) => {
    const rec = store.records[p.id];
    let stage: ApprovalStage = rec?.stage ?? "DRAFT";
    if (p.status === "PUBLISHED") stage = "PUBLISHED";
    else if (p.status === "SCHEDULED" && stage !== "PUBLISHED") stage = "SCHEDULED";

    counts[stage]++;

    let hoursInReview: number | null = null;
    let slaBreached = false;
    if (stage === "IN_REVIEW" && rec?.submittedAt) {
      const diffMs = Math.max(0, now.getTime() - new Date(rec.submittedAt).getTime());
      hoursInReview = Math.round((diffMs / 3_600_000) * 10) / 10;
      if (hoursInReview > store.policy.slaHours) {
        slaBreached = true;
        overdueReviewCount++;
      }
    }

    const versions = rec?.versions ?? [];
    const latestDiff =
      versions.length >= 2
        ? computeVersionDiff(versions[versions.length - 2], versions[versions.length - 1])
        : versions.length === 1
          ? ["Initial version"]
          : [];

    return {
      postId: p.id,
      title: p.occasion || p.headline,
      headline: p.headline,
      subtext: p.subtext ?? "",
      caption: p.caption,
      hashtags: p.hashtags,
      postStatus: p.status,
      stage,
      submittedAt: rec?.submittedAt ?? null,
      reviewedAt: rec?.reviewedAt ?? null,
      reviewedBy: rec?.reviewedBy ?? null,
      slaBreached,
      hoursInReview,
      versionCount: versions.length,
      latestDiff,
      comments: rec?.comments ?? [],
      versions,
      createdAt: p.createdAt.toISOString(),
    };
  });

  const reviewedTotal = counts.APPROVED + counts.SCHEDULED + counts.PUBLISHED + counts.CHANGES_REQUESTED;
  const approvedTotal = counts.APPROVED + counts.SCHEDULED + counts.PUBLISHED;
  const approvalRatePct = reviewedTotal > 0 ? Math.round((approvedTotal / reviewedTotal) * 100) : 100;

  return {
    total: items.length,
    counts,
    overdueReviewCount,
    approvalRatePct,
    items,
  };
}

function csvCell(v: string | number | boolean | null): string {
  const s = v === null || v === undefined ? "" : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function formatApprovalQueueCsv(summary: ApprovalQueueSummary): string {
  const rows: string[] = [
    ["Post_ID", "Title", "Stage", "Post_Status", "SLA_Breached", "Hours_In_Review", "Versions", "Reviewed_By", "Created_At"]
      .map(csvCell)
      .join(","),
  ];
  for (const item of summary.items) {
    rows.push(
      [
        item.postId,
        item.title,
        item.stage,
        item.postStatus,
        item.slaBreached ? "YES" : "NO",
        item.hoursInReview ?? "",
        item.versionCount,
        item.reviewedBy ?? "",
        item.createdAt,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return rows.join("\n");
}
