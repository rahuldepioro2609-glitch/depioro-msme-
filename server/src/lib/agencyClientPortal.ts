/**
 * Phase 145 — Client Portal Mode (Approvals, Reports & Reviews)
 */

import crypto from "node:crypto";

export const AGENCY_CLIENT_PORTAL_RULE_TYPE = "AGENCY_CLIENT_PORTAL_CONFIG";

export const PORTAL_APPROVAL_DECISIONS = ["APPROVED", "CHANGES_REQUESTED"] as const;
export type PortalApprovalDecision = (typeof PORTAL_APPROVAL_DECISIONS)[number];

export interface ClientPortalLink {
  id: string;
  businessId: string;
  businessName: string;
  slug: string;
  label: string;
  tokenHash: string;
  tokenPrefix: string;
  enabled: boolean;
  allowApprovals: boolean;
  allowReports: boolean;
  allowReviews: boolean;
  expiresAt: string | null;
  createdAt: string;
  lastAccessedAt: string | null;
}

export interface ClientPortalDecisionLog {
  id: string;
  timestamp: string;
  businessId: string;
  postId: string;
  postHeadline: string;
  decision: PortalApprovalDecision;
  clientName: string;
  comment: string;
}

export interface ClientPortalStore {
  enabled: boolean;
  welcomeMessage: string;
  links: ClientPortalLink[];
  decisions: ClientPortalDecisionLog[];
  updatedAt: string;
}

export interface ClientPortalSummary {
  totalLinks: number;
  activeLinks: number;
  disabledLinks: number;
  totalDecisions: number;
  approvedCount: number;
  changesRequestedCount: number;
  approvalRatePct: number;
}

export function hashPortalAccessToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken.trim()).digest("hex");
}

export function generatePortalAccessToken(): { rawToken: string; tokenHash: string; tokenPrefix: string } {
  const rawToken = `dp_prt_${crypto.randomBytes(18).toString("hex")}`;
  return {
    rawToken,
    tokenHash: hashPortalAccessToken(rawToken),
    tokenPrefix: rawToken.slice(0, 12),
  };
}

export function verifyPortalAccessToken(storedHash: string, providedRaw: string): boolean {
  const cleanStored = String(storedHash ?? "").trim();
  const cleanProvided = String(providedRaw ?? "").trim();
  if (!cleanStored || !cleanProvided || cleanStored.length !== 64) return false;
  const computed = hashPortalAccessToken(cleanProvided);
  try {
    const a = Buffer.from(cleanStored, "hex");
    const b = Buffer.from(computed, "hex");
    if (a.length !== b.length || a.length === 0) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function evaluatePortalLinkAccess(
  link: Pick<ClientPortalLink, "enabled" | "expiresAt" | "tokenHash">,
  providedToken: string,
  now: Date = new Date(),
): { allowed: boolean; code: "OK" | "DISABLED" | "EXPIRED" | "INVALID_TOKEN"; reason: string } {
  if (!link.enabled) {
    return { allowed: false, code: "DISABLED", reason: "This client portal link has been paused or revoked." };
  }
  if (link.expiresAt) {
    const exp = new Date(link.expiresAt);
    if (!Number.isNaN(exp.getTime()) && exp.getTime() < now.getTime()) {
      return { allowed: false, code: "EXPIRED", reason: "This client portal link has expired." };
    }
  }
  if (!verifyPortalAccessToken(link.tokenHash, providedToken)) {
    return { allowed: false, code: "INVALID_TOKEN", reason: "Invalid or missing client portal access token." };
  }
  return { allowed: true, code: "OK", reason: "Access granted." };
}

export function normalizeClientPortalStore(raw: unknown): ClientPortalStore {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const rawLinks = Array.isArray(obj.links) ? obj.links : [];
  const links: ClientPortalLink[] = rawLinks
    .filter((l): l is Record<string, unknown> => Boolean(l && typeof l === "object"))
    .slice(0, 50)
    .map((l, idx) => ({
      id: String(l.id ?? `prt_${idx}`).slice(0, 48),
      businessId: String(l.businessId ?? "").trim(),
      businessName: String(l.businessName ?? "Client Workspace").trim().slice(0, 120),
      slug: String(l.slug ?? "").trim().slice(0, 120),
      label: String(l.label ?? "Client Stakeholder Portal").trim().slice(0, 80),
      tokenHash: String(l.tokenHash ?? "").trim(),
      tokenPrefix: String(l.tokenPrefix ?? "dp_prt_").trim().slice(0, 16),
      enabled: l.enabled !== false,
      allowApprovals: l.allowApprovals !== false,
      allowReports: l.allowReports !== false,
      allowReviews: l.allowReviews !== false,
      expiresAt: typeof l.expiresAt === "string" ? l.expiresAt : null,
      createdAt: typeof l.createdAt === "string" ? l.createdAt : new Date().toISOString(),
      lastAccessedAt: typeof l.lastAccessedAt === "string" ? l.lastAccessedAt : null,
    }))
    .filter((l) => Boolean(l.businessId && l.tokenHash));

  const rawDecisions = Array.isArray(obj.decisions) ? obj.decisions : [];
  const decisions: ClientPortalDecisionLog[] = rawDecisions
    .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === "object"))
    .slice(0, 100)
    .map((d, idx) => {
      const decRaw = String(d.decision ?? "APPROVED").toUpperCase();
      const decision: PortalApprovalDecision = (PORTAL_APPROVAL_DECISIONS as readonly string[]).includes(decRaw)
        ? (decRaw as PortalApprovalDecision)
        : "APPROVED";
      return {
        id: String(d.id ?? `dec_${idx}`).slice(0, 48),
        timestamp: typeof d.timestamp === "string" ? d.timestamp : new Date().toISOString(),
        businessId: String(d.businessId ?? "").trim(),
        postId: String(d.postId ?? "").trim(),
        postHeadline: String(d.postHeadline ?? "Social Post").trim().slice(0, 140),
        decision,
        clientName: String(d.clientName ?? "Client Stakeholder").trim().slice(0, 80),
        comment: String(d.comment ?? "").trim().slice(0, 400),
      };
    });

  return {
    enabled: obj.enabled !== false,
    welcomeMessage:
      String(obj.welcomeMessage ?? "Review your monthly growth metrics, approve upcoming content, and track customer reviews.").trim().slice(0, 240),
    links,
    decisions,
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : new Date().toISOString(),
  };
}

export function buildClientPortalSummary(store: ClientPortalStore): ClientPortalSummary {
  const totalLinks = store.links.length;
  const activeLinks = store.links.filter((l) => l.enabled).length;
  const totalDecisions = store.decisions.length;
  const approvedCount = store.decisions.filter((d) => d.decision === "APPROVED").length;
  const changesRequestedCount = store.decisions.filter((d) => d.decision === "CHANGES_REQUESTED").length;
  const approvalRatePct = totalDecisions > 0 ? Math.round((approvedCount / totalDecisions) * 100) : 0;

  return {
    totalLinks,
    activeLinks,
    disabledLinks: totalLinks - activeLinks,
    totalDecisions,
    approvedCount,
    changesRequestedCount,
    approvalRatePct,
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

export function formatClientPortalAuditCsv(store: ClientPortalStore): string {
  const header = ["section", "timestamp", "workspace_or_post", "actor_or_label", "status_or_decision", "detail"];
  const lines = [header.join(",")];
  for (const l of store.links) {
    lines.push(
      [
        "PORTAL_LINK",
        l.createdAt,
        l.businessName,
        l.label,
        l.enabled ? "ACTIVE" : "PAUSED",
        `modules=${[l.allowReports && "REPORTS", l.allowApprovals && "APPROVALS", l.allowReviews && "REVIEWS"].filter(Boolean).join("+")}`,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  for (const d of store.decisions) {
    lines.push(
      ["APPROVAL_DECISION", d.timestamp, d.postHeadline, d.clientName, d.decision, d.comment]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  return lines.join("\n");
}
