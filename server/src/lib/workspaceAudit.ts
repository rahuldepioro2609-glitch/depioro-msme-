/**
 * Workspace Governance Audit Trail utilities:
 * - Action categorization & severity classification
 * - Human-readable event summaries
 * - Date-range validation
 * - RFC-4180 CSV export with OWASP formula-injection neutralization
 */

export const AUDIT_CATEGORIES = [
  "ALL",
  "TEAM",
  "LIFECYCLE",
  "BRANDING",
  "BILLING",
  "SECURITY",
  "OTHER",
] as const;

export type AuditCategory = (typeof AUDIT_CATEGORIES)[number];
export type AuditSeverity = "info" | "warning" | "critical";

export interface AuditActor {
  id: string;
  name: string | null;
  email: string | null;
  avatarUrl?: string | null;
}

export interface RawAuditRow {
  id: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  meta: unknown;
  ip: string | null;
  createdAt: Date;
  actor: AuditActor | null;
}

export interface FormattedAuditEvent {
  id: string;
  action: string;
  category: Exclude<AuditCategory, "ALL">;
  severity: AuditSeverity;
  label: string;
  summary: string;
  targetType: string | null;
  targetId: string | null;
  ip: string | null;
  createdAt: string;
  actor: AuditActor | null;
  meta: Record<string, unknown> | null;
}

export function classifyAuditCategory(action: string): {
  category: Exclude<AuditCategory, "ALL">;
  severity: AuditSeverity;
} {
  const upper = action.toUpperCase();
  if (
    upper.startsWith("WORKSPACE_OWNERSHIP_") ||
    upper === "WORKSPACE_ARCHIVED" ||
    upper === "WORKSPACE_RESTORED"
  ) {
    return {
      category: "LIFECYCLE",
      severity: upper === "WORKSPACE_RESTORED" ? "warning" : "critical",
    };
  }
  if (
    upper.startsWith("WORKSPACE_MEMBER_") ||
    upper.startsWith("WORKSPACE_INVITE_")
  ) {
    return {
      category: "TEAM",
      severity:
        upper === "WORKSPACE_MEMBER_REMOVED" || upper === "WORKSPACE_MEMBER_LEFT"
          ? "warning"
          : "info",
    };
  }
  if (
    upper.startsWith("WORKSPACE_BRAND_") ||
    upper.startsWith("WORKSPACE_PROFILE_")
  ) {
    return { category: "BRANDING", severity: "info" };
  }
  if (
    upper.startsWith("BILLING_") ||
    upper.startsWith("SUBSCRIPTION_") ||
    upper.startsWith("PAYMENT_") ||
    upper.startsWith("PLAN_") ||
    upper === "WORKSPACE_FEATURE_FLAGS_UPDATED"
  ) {
    return {
      category: "BILLING",
      severity: upper.includes("CANCEL") || upper.includes("FAIL") || upper === "WORKSPACE_FEATURE_FLAGS_UPDATED" ? "warning" : "info",
    };
  }
  if (
    upper.startsWith("AUTH_") ||
    upper === "WORKSPACE_AUDIT_EXPORTED" ||
    upper.startsWith("WORKSPACE_API_KEY_") ||
    upper.startsWith("WORKSPACE_WEBHOOK_") ||
    upper.startsWith("GBP_")
  ) {
    return {
      category: "SECURITY",
      severity: upper.includes("LOCKED") || upper.includes("REUSE") ? "critical" : upper.includes("REVOKED") || upper.includes("ROTATED") || upper.includes("DELETED") || upper.includes("DISCONNECTED") ? "warning" : "info",
    };
  }
  return { category: "OTHER", severity: "info" };
}

function asMetaRecord(meta: unknown): Record<string, unknown> | null {
  if (!meta) return null;
  if (typeof meta === "string") {
    try {
      const parsed = JSON.parse(meta);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
  if (typeof meta === "object" && !Array.isArray(meta)) {
    return meta as Record<string, unknown>;
  }
  return null;
}

export function describeAuditEvent(row: RawAuditRow): FormattedAuditEvent {
  const { category, severity } = classifyAuditCategory(row.action);
  const meta = asMetaRecord(row.meta);
  const actorLabel = row.actor?.name || row.actor?.email || "System";

  let label = row.action.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
  let summary = `${actorLabel} performed ${label}`;

  switch (row.action) {
    case "WORKSPACE_MEMBER_ROLE_UPDATED":
      label = "Member role updated";
      summary = `${actorLabel} changed a member's role from ${String(meta?.fromRole ?? "?")} to ${String(meta?.toRole ?? "?")}`;
      break;
    case "WORKSPACE_MEMBER_REMOVED":
      label = "Member removed";
      summary = `${actorLabel} removed a ${String(meta?.removedRole ?? "team")} member from the workspace`;
      break;
    case "WORKSPACE_MEMBER_LEFT":
      label = "Member left workspace";
      summary = `${actorLabel} left the workspace (previous role: ${String(meta?.previousRole ?? "member")})`;
      break;
    case "WORKSPACE_INVITE_CREATED":
      label = "Team invitation sent";
      summary = `${actorLabel} invited ${String(meta?.email ?? "a user")} as ${String(meta?.role ?? "STAFF")}`;
      break;
    case "WORKSPACE_INVITE_REVOKED":
      label = "Invitation revoked";
      summary = `${actorLabel} revoked the pending invitation for ${String(meta?.email ?? "a user")}`;
      break;
    case "WORKSPACE_INVITE_ACCEPTED":
      label = "Invitation accepted";
      summary = `${actorLabel} joined the workspace as ${String(meta?.role ?? "STAFF")}`;
      break;
    case "WORKSPACE_BRAND_ASSET_UPDATED":
      label = "Brand asset updated";
      summary = `${actorLabel} uploaded a new workspace ${String(meta?.kind ?? "brand asset")}`;
      break;
    case "WORKSPACE_BRAND_ASSET_REMOVED":
      label = "Brand asset removed";
      summary = `${actorLabel} removed the workspace ${String(meta?.kind ?? "brand asset")}`;
      break;
    case "WORKSPACE_PROFILE_UPDATED":
      label = "Business profile updated";
      summary = `${actorLabel} updated workspace profile settings`;
      break;
    case "WORKSPACE_OWNERSHIP_TRANSFERRED":
      label = "Ownership transferred";
      summary = `${actorLabel} transferred workspace ownership to ${String(meta?.newOwnerEmail ?? meta?.newOwnerId ?? "a team member")}`;
      break;
    case "WORKSPACE_ARCHIVED":
      label = "Workspace archived";
      summary = `${actorLabel} archived the workspace${meta?.reason ? ` (${String(meta.reason)})` : ""}`;
      break;
    case "WORKSPACE_RESTORED":
      label = "Workspace restored";
      summary = `${actorLabel} restored the workspace from archive`;
      break;
    case "WORKSPACE_AUDIT_EXPORTED":
      label = "Audit log exported";
      summary = `${actorLabel} exported ${String(meta?.count ?? 0)} audit event(s) as ${String(meta?.format ?? "CSV").toUpperCase()}`;
      break;
    case "WORKSPACE_API_KEY_CREATED":
      label = "API key created";
      summary = `${actorLabel} created API key "${String(meta?.name ?? "key")}" (${String(meta?.keyPrefix ?? "")}…)`;
      break;
    case "WORKSPACE_API_KEY_ROTATED":
      label = "API key rotated";
      summary = `${actorLabel} rotated API key "${String(meta?.name ?? "key")}" to ${String(meta?.newKeyPrefix ?? "")}…`;
      break;
    case "WORKSPACE_API_KEY_REVOKED":
      label = "API key revoked";
      summary = `${actorLabel} revoked API key "${String(meta?.name ?? "key")}" (${String(meta?.keyPrefix ?? "")}…)`;
      break;
    case "WORKSPACE_WEBHOOK_CREATED":
      label = "Webhook created";
      summary = `${actorLabel} created webhook "${String(meta?.name ?? "webhook")}"`;
      break;
    case "WORKSPACE_WEBHOOK_UPDATED":
      label = "Webhook updated";
      summary = `${actorLabel} updated webhook "${String(meta?.name ?? "webhook")}"`;
      break;
    case "WORKSPACE_WEBHOOK_DELETED":
      label = "Webhook deleted";
      summary = `${actorLabel} deleted webhook "${String(meta?.name ?? "webhook")}"`;
      break;
    case "WORKSPACE_FEATURE_FLAGS_UPDATED":
      label = "Feature overrides updated";
      summary = `${actorLabel} updated workspace feature flag overrides`;
      break;
    case "GBP_CONNECTED":
      label = "Google Business Profile connected";
      summary = `${actorLabel} authorized Google Business Profile OAuth access`;
      break;
    case "GBP_LOCATION_SELECTED":
      label = "GBP location linked";
      summary = `${actorLabel} linked Google Business location "${String(meta?.title ?? meta?.location ?? "listing")}"`;
      break;
    case "GBP_DISCONNECTED":
      label = "Google Business Profile disconnected";
      summary = `${actorLabel} disconnected Google Business Profile`;
      break;
    case "GBP_PROFILE_IMPORTED":
      label = "GBP profile imported";
      summary = `${actorLabel} synced business profile fields from Google Business Profile`;
      break;
    case "GBP_HOURS_SYNCED":
      label = "GBP hours updated";
      summary = `${actorLabel} updated business & holiday hours (${String(meta?.holidayCount ?? 0)} special date${Number(meta?.holidayCount ?? 0) === 1 ? "" : "s"}${meta?.syncedToGoogle ? ", synced to Google" : ""})`;
      break;
    case "GBP_QA_ANSWERED":
      label = "GBP Q&A answered";
      summary = `${actorLabel} published an answer to a Google Business Profile question`;
      break;
    case "GBP_CATALOG_SYNCED":
      label = "GBP catalog synced";
      summary = `${actorLabel} synced ${String(meta?.syncedCount ?? 0)} service/product item(s) to Google Business Profile`;
      break;
    default:
      break;
  }

  return {
    id: row.id,
    action: row.action,
    category,
    severity,
    label,
    summary,
    targetType: row.targetType,
    targetId: row.targetId,
    ip: row.ip,
    createdAt: row.createdAt.toISOString(),
    actor: row.actor,
    meta,
  };
}

export function parseAuditDateRange(from?: string, to?: string): { fromDate?: Date; toDate?: Date; error?: string } {
  let fromDate: Date | undefined;
  let toDate: Date | undefined;
  if (from && from.trim()) {
    const parsed = new Date(from);
    if (Number.isNaN(parsed.getTime())) return { error: "Invalid 'from' date parameter." };
    fromDate = parsed;
  }
  if (to && to.trim()) {
    const parsed = new Date(to);
    if (Number.isNaN(parsed.getTime())) return { error: "Invalid 'to' date parameter." };
    toDate = parsed;
  }
  if (fromDate && toDate && fromDate.getTime() > toDate.getTime()) {
    return { error: "'from' date must be earlier than or equal to 'to' date." };
  }
  return { fromDate, toDate };
}

/**
 * Escapes a single CSV cell per RFC-4180 and neutralizes spreadsheet formula prefixes
 * (=, +, -, @, tab, CR) to prevent CSV injection in Excel / Google Sheets.
 */
export function escapeCsvCell(value: unknown): string {
  if (value == null) return "";
  let str = typeof value === "string" ? value : JSON.stringify(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatAuditCsv(events: FormattedAuditEvent[]): string {
  const headers = [
    "Timestamp (UTC)",
    "Event ID",
    "Category",
    "Severity",
    "Action",
    "Label",
    "Summary",
    "Actor Name",
    "Actor Email",
    "Target Type",
    "Target ID",
    "IP Address",
    "Metadata",
  ];
  const lines = [headers.join(",")];
  for (const ev of events) {
    lines.push(
      [
        ev.createdAt,
        ev.id,
        ev.category,
        ev.severity,
        ev.action,
        ev.label,
        ev.summary,
        ev.actor?.name ?? "",
        ev.actor?.email ?? "",
        ev.targetType ?? "",
        ev.targetId ?? "",
        ev.ip ?? "",
        ev.meta ? JSON.stringify(ev.meta) : "",
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  return lines.join("\r\n");
}
