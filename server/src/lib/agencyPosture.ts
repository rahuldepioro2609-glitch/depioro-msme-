/**
 * Phase 150 — Agency Isolation & Bulk Operations QA (Stage 15 Posture Engine)
 *
 * Runtime posture reporting & deterministic QA checks uniting all 10 Stage 15 modules:
 * P141 Architecture, P142 Command Dashboard, P143 White-Label, P144 Custom Domain,
 * P145 Client Portal, P146 Bulk Actions, P147 Credits & Seats, P148 Prospect Audits,
 * P149 Team Workload, and P150 Isolation & Bulk QA.
 */

import { evaluateClientEnrollmentGuard, normalizeAgencyState } from "./agencyArchitecture.js";
import { validateBulkActionRequest, interpolateLocationTemplate } from "./agencyBulkActions.js";
import { generatePortalAccessToken, verifyPortalAccessToken } from "./agencyClientPortal.js";
import { validateCreditTransfer } from "./agencyCreditSeats.js";
import { normalizeHostname } from "./agencyCustomDomain.js";
import { generateProspectAuditToken, verifyProspectAuditToken } from "./agencyProspectAudit.js";
import { validateClientAssignment } from "./agencyTeamWorkload.js";
import { normalizeWhiteLabelConfig } from "./agencyWhiteLabel.js";

export interface AgencyControlCheck {
  phase: string;
  key: string;
  title: string;
  status: "ACTIVE" | "DEGRADED";
  summary: string;
}

export interface AgencyPostureReport {
  stage: "STAGE_15_AGENCY_AND_MULTI_BRANCH";
  score: number;
  maxScore: number;
  status: "HEALTHY" | "ATTENTION";
  controlsPassed: number;
  controlsTotal: number;
  capabilities: {
    bulkBatchMaxLocations: number;
    bulkOperationTypes: number;
    seatTiers: number;
    teamSpecialties: number;
    clientPriorities: number;
    hashedTokenFlows: number;
  };
  controls: AgencyControlCheck[];
  evaluatedAt: string;
}

export interface AgencyQaCheckResult {
  id: string;
  category: "TENANT_ISOLATION" | "BULK_SAFETY" | "TOKEN_CRYPTO" | "XSS_AND_CSV";
  title: string;
  passed: boolean;
  detail: string;
}

export function getAgencyPosture(): AgencyPostureReport {
  const controls: AgencyControlCheck[] = [
    {
      phase: "P141",
      key: "agency_architecture",
      title: "Multi-Client Workspace Architecture",
      status: "ACTIVE",
      summary: "AGENCY/MULTI_BRANCH/FRANCHISE modes with tenant-isolated client bindings and atomic workspace creation.",
    },
    {
      phase: "P142",
      key: "command_dashboard",
      title: "Agency Master Command Dashboard",
      status: "ACTIVE",
      summary: "Batched zero-N+1 groupBy rollups for 7/30/90d revenue, leads, reviews, and weighted health scores.",
    },
    {
      phase: "P143",
      key: "white_label_branding",
      title: "White-Label Branding Engine",
      status: "ACTIVE",
      summary: "Strict #RRGGBB hex sanitization, javascript:/svg+xml blocking, WCAG contrast scoring, and CSP-guarded HTML previews.",
    },
    {
      phase: "P144",
      key: "custom_domain_ssl",
      title: "Custom Domain & SSL Tenant Resolution",
      status: "ACTIVE",
      summary: "RFC-1035 hostname guard blocking IPs/wildcards/reserved hosts with deterministic DNS TXT verification.",
    },
    {
      phase: "P145",
      key: "client_portal_mode",
      title: "Client Portal Mode (Approvals & Reports)",
      status: "ACTIVE",
      summary: "Opaque dp_prt_* tokens stored as SHA-256 hashes with constant-time verification and expiry enforcement.",
    },
    {
      phase: "P146",
      key: "bulk_multi_location",
      title: "Bulk Multi-Location Actions",
      status: "ACTIVE",
      summary: "50-location batch cap, dry-run preview, strict workspace authorization, and isolated per-branch try/catch execution.",
    },
    {
      phase: "P147",
      key: "credits_and_seats",
      title: "Sub-Account Credit Allocation & Seat Billing",
      status: "ACTIVE",
      summary: "Double-entry atomic Prisma $transaction credit transfers with tenant, self-transfer, and balance guards.",
    },
    {
      phase: "P148",
      key: "prospecting_audit_tool",
      title: "Prospecting Audit Tool & Shareable Report",
      status: "ACTIVE",
      summary: "5-pillar Local Growth scorer with SHA-256-hashed dp_aud_* links, CSP print/PDF HTML, and 1-click CRM conversion.",
    },
    {
      phase: "P149",
      key: "team_workload_assignment",
      title: "Agency Team Workload & Client Assignment",
      status: "ACTIVE",
      summary: "Capacity & weekly hours utilization bands, primary/backup ownership, and smart auto-rebalancing.",
    },
    {
      phase: "P150",
      key: "isolation_and_bulk_qa",
      title: "Agency Isolation & Bulk Operations QA",
      status: "ACTIVE",
      summary: "Automated runtime self-checks verifying tenant isolation, bulk safety caps, token crypto, and XSS/CSV hygiene.",
    },
  ];

  const controlsPassed = controls.filter((c) => c.status === "ACTIVE").length;
  const score = Math.round((controlsPassed / controls.length) * 100);

  return {
    stage: "STAGE_15_AGENCY_AND_MULTI_BRANCH",
    score,
    maxScore: 100,
    status: score === 100 ? "HEALTHY" : "ATTENTION",
    controlsPassed,
    controlsTotal: controls.length,
    capabilities: {
      bulkBatchMaxLocations: 50,
      bulkOperationTypes: 5,
      seatTiers: 3,
      teamSpecialties: 6,
      clientPriorities: 4,
      hashedTokenFlows: 2,
    },
    controls,
    evaluatedAt: new Date().toISOString(),
  };
}

export function runAgencyIsolationQaSuite(): {
  passed: number;
  total: number;
  allPassed: boolean;
  checks: AgencyQaCheckResult[];
} {
  const checks: AgencyQaCheckResult[] = [];
  const accessible = new Set(["biz_a", "biz_b"]);
  const baseState = normalizeAgencyState({}, { businessName: "Demo Agency" });

  // 1. P141 enrollment isolation
  const enrollCross = evaluateClientEnrollmentGuard({
    state: baseState,
    businessId: "biz_foreign",
    accessibleBusinessIds: accessible,
  });
  checks.push({
    id: "qa_p141_enroll_isolation",
    category: "TENANT_ISOLATION",
    title: "Cross-tenant client enrollment rejected",
    passed: !enrollCross.allowed && enrollCross.code === "TENANT_FORBIDDEN",
    detail: enrollCross.allowed ? "Allowed foreign workspace" : `Blocked (${enrollCross.code})`,
  });

  // 2. P146 bulk action unauthorized ID rejection
  const bulkCross = validateBulkActionRequest(
    {
      actionType: "STORE_BANNER_NOTE_SYNC",
      businessIds: ["biz_a", "biz_foreign"],
      payload: { body: "Festive sale live!" },
    },
    accessible,
  );
  checks.push({
    id: "qa_p146_bulk_isolation",
    category: "TENANT_ISOLATION",
    title: "Bulk action blocks mixed unauthorized workspace IDs",
    passed: !bulkCross.valid && bulkCross.unauthorizedIds.includes("biz_foreign"),
    detail: bulkCross.unauthorizedIds.length > 0 ? "Foreign ID rejected" : "Failed to flag foreign ID",
  });

  // 3. P146 bulk batch cap (> 50 locations)
  const manyIds = Array.from({ length: 55 }, (_, i) => `biz_${i}`);
  const bulkCap = validateBulkActionRequest(
    {
      actionType: "STORE_BANNER_NOTE_SYNC",
      businessIds: manyIds,
      payload: { body: "Update" },
    },
    new Set(manyIds),
  );
  checks.push({
    id: "qa_p146_bulk_cap",
    category: "BULK_SAFETY",
    title: "Bulk action enforces 50-location maximum batch cap",
    passed: !bulkCap.valid,
    detail: !bulkCap.valid ? "Batch >50 rejected" : "Batch >50 allowed",
  });

  // 4. P146 template interpolation isolation
  const interpolated = interpolateLocationTemplate("Hi from {{businessName}} in {{city}}", {
    name: "Apex Indore",
    city: "Indore",
    branchLabel: "Vijay Nagar",
    phone: "9999900001",
  });
  checks.push({
    id: "qa_p146_template_isolation",
    category: "BULK_SAFETY",
    title: "Bulk template interpolates per-branch tokens accurately",
    passed: interpolated === "Hi from Apex Indore in Indore",
    detail: interpolated,
  });

  // 5. P147 credit transfer cross-tenant & self-transfer blocks
  const xferCross = validateCreditTransfer({
    sourceBusinessId: "biz_a",
    targetBusinessId: "biz_foreign",
    amount: 50,
    sourceBalance: 500,
    accessibleBusinessIds: accessible,
  });
  const xferSelf = validateCreditTransfer({
    sourceBusinessId: "biz_a",
    targetBusinessId: "biz_a",
    amount: 50,
    sourceBalance: 500,
    accessibleBusinessIds: accessible,
  });
  checks.push({
    id: "qa_p147_credit_isolation",
    category: "TENANT_ISOLATION",
    title: "Credit transfer blocks cross-tenant and self transfers",
    passed: !xferCross.valid && xferCross.code === "TENANT_FORBIDDEN" && !xferSelf.valid,
    detail: !xferCross.valid && !xferSelf.valid ? "Both blocked" : "Guard gap detected",
  });

  // 6. P149 team assignment isolation
  const assignCross = validateClientAssignment(
    { businessId: "biz_foreign", assigneeUserId: "usr_1", estimatedHoursPerWeek: 3 },
    new Set(["usr_1"]),
    accessible,
  );
  checks.push({
    id: "qa_p149_assign_isolation",
    category: "TENANT_ISOLATION",
    title: "Team assignment blocks inaccessible client workspaces",
    passed: !assignCross.valid && assignCross.code === "TENANT_FORBIDDEN",
    detail: !assignCross.valid ? `Blocked (${assignCross.code})` : "Allowed foreign workspace",
  });

  // 7. P145 + P148 SHA-256 constant-time token verification
  const portalTok = generatePortalAccessToken();
  const auditTok = generateProspectAuditToken();
  const portalOk =
    verifyPortalAccessToken(portalTok.tokenHash, portalTok.rawToken) &&
    !verifyPortalAccessToken(portalTok.tokenHash, "dp_prt_tampered");
  const auditOk =
    verifyProspectAuditToken(auditTok.rawToken, auditTok.tokenHash) &&
    !verifyProspectAuditToken("dp_aud_tampered", auditTok.tokenHash);
  checks.push({
    id: "qa_p145_p148_token_crypto",
    category: "TOKEN_CRYPTO",
    title: "Portal & Prospect Audit tokens verify via SHA-256 constant-time checks",
    passed: portalOk && auditOk,
    detail: portalOk && auditOk ? "Tampered tokens rejected" : "Token verification mismatch",
  });

  // 8. P144 custom domain reserved/IP host guard
  const ipHost = normalizeHostname("127.0.0.1");
  const wildcardHost = normalizeHostname("*.client.local");
  checks.push({
    id: "qa_p144_domain_guard",
    category: "XSS_AND_CSV",
    title: "Custom domain rejects IP literals and wildcard hostnames",
    passed: !ipHost.valid && !wildcardHost.valid,
    detail: !ipHost.valid && !wildcardHost.valid ? "Unsafe hostnames blocked" : "Unsafe hostname accepted",
  });

  // 9. P143 white-label XSS URL neutralization
  const wl = normalizeWhiteLabelConfig(
    {
      logoUrl: "javascript:alert(1)",
      supportUrl: "javascript:alert(2)",
      primaryColor: "not-a-hex",
    },
    { agencyName: "Safe Agency" },
  );
  checks.push({
    id: "qa_p143_whitelabel_xss",
    category: "XSS_AND_CSV",
    title: "White-label sanitizer strips javascript: URLs and invalid hex colors",
    passed: wl.logoUrl === "" && wl.supportUrl === "" && /^#[0-9A-Fa-f]{6}$/.test(wl.primaryColor),
    detail: wl.logoUrl === "" && wl.supportUrl === "" ? "XSS vectors neutralized" : "Unsanitized URL survived",
  });

  const passed = checks.filter((c) => c.passed).length;
  return {
    passed,
    total: checks.length,
    allPassed: passed === checks.length,
    checks,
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

export function formatAgencyPostureCsv(
  posture: AgencyPostureReport,
  qa: { checks: AgencyQaCheckResult[] },
): string {
  const header = ["kind", "phase_or_id", "category", "title", "status", "detail"];
  const lines = [header.join(",")];

  for (const c of posture.controls) {
    lines.push(["CONTROL", c.phase, "STAGE_15", c.title, c.status, c.summary].map(escapeCsvCell).join(","));
  }
  for (const q of qa.checks) {
    lines.push(
      ["QA_CHECK", q.id, q.category, q.title, q.passed ? "PASS" : "FAIL", q.detail].map(escapeCsvCell).join(","),
    );
  }
  return lines.join("\n");
}
