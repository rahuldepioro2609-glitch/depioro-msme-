/**
 * Phase 144 — Custom Agency Domain Support & SSL Tenant Resolution
 */

import crypto from "node:crypto";

export const AGENCY_CUSTOM_DOMAIN_RULE_TYPE = "AGENCY_CUSTOM_DOMAIN_CONFIG";

export const DOMAIN_STATUSES = [
  "UNCONFIGURED",
  "PENDING_DNS",
  "DNS_VERIFIED",
  "SSL_PROVISIONING",
  "ACTIVE",
  "ERROR",
] as const;
export type DomainStatus = (typeof DOMAIN_STATUSES)[number];

export const SSL_MODES = ["MANAGED_LETS_ENCRYPT", "CLOUDFLARE_EDGE", "CUSTOM_PROXY"] as const;
export type SslMode = (typeof SSL_MODES)[number];

export const SSL_STATUSES = ["NOT_ISSUED", "PROVISIONING", "ACTIVE", "EXPIRING_SOON", "ERROR"] as const;
export type SslStatus = (typeof SSL_STATUSES)[number];

export const DEFAULT_CNAME_TARGET = "edge.depioro.ai";

const RESERVED_DOMAINS = [
  "localhost",
  "depioro.ai",
  "depioro.in",
  "local",
  "internal",
  "arpa",
];

export interface RequiredDnsRecord {
  type: "CNAME" | "TXT";
  host: string;
  value: string;
  ttl: number;
  purpose: string;
}

export interface DomainVerificationEvent {
  id: string;
  timestamp: string;
  action: string;
  status: DomainStatus;
  detail: string;
}

export interface AgencyCustomDomainState {
  enabled: boolean;
  primaryDomain: string;
  status: DomainStatus;
  sslMode: SslMode;
  sslStatus: SslStatus;
  sslIssuedAt: string | null;
  sslExpiresAt: string | null;
  forceHttps: boolean;
  hstsEnabled: boolean;
  verificationToken: string;
  cnameTarget: string;
  dnsRecords: RequiredDnsRecord[];
  lastCheckedAt: string | null;
  lastError: string | null;
  history: DomainVerificationEvent[];
  updatedAt: string;
}

export interface TenantResolutionRecord {
  businessId: string;
  domainState: AgencyCustomDomainState;
  branding: {
    brandName: string;
    tagline: string;
    logoUrl: string;
    primaryColor: string;
    secondaryColor: string;
    accentColor: string;
    hideDepioroBranding: boolean;
    supportUrl: string;
  };
}

export interface TenantResolutionResult {
  matched: boolean;
  hostname: string;
  businessId?: string;
  sslStatus?: SslStatus;
  forceHttps?: boolean;
  hstsEnabled?: boolean;
  branding?: TenantResolutionRecord["branding"];
}

export function normalizeHostname(raw: unknown): { valid: boolean; hostname: string; reason?: string } {
  let s = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (!s) return { valid: false, hostname: "", reason: "Hostname is required." };

  // Strip scheme, path, query, fragment, trailing dots, and port
  s = s.replace(/^[a-z]+:\/\//i, "");
  s = s.split(/[/?#]/)[0] ?? "";
  s = s.replace(/\.+$/, "");
  s = s.replace(/:\d+$/, "");
  s = s.replace(/\.+$/, "");

  if (!s || s.length > 253) {
    return { valid: false, hostname: "", reason: "Hostname must be between 3 and 253 characters." };
  }
  if (s.includes("*") || s.includes(" ") || /[\r\n\t]/.test(s)) {
    return { valid: false, hostname: "", reason: "Wildcards and whitespace are not permitted." };
  }
  // Reject IPv4 or IPv6 literals
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(s) || s.includes(":")) {
    return { valid: false, hostname: "", reason: "IP addresses cannot be used as custom domains." };
  }

  const labels = s.split(".");
  if (labels.length < 2) {
    return { valid: false, hostname: "", reason: "Provide a fully qualified domain (e.g. portal.youragency.in)." };
  }
  for (const label of labels) {
    if (!label || label.length > 63 || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) {
      return { valid: false, hostname: "", reason: `Invalid DNS label "${label}".` };
    }
  }
  const tld = labels[labels.length - 1];
  if (tld.length < 2 || /^\d+$/.test(tld)) {
    return { valid: false, hostname: "", reason: "Invalid top-level domain." };
  }

  for (const reserved of RESERVED_DOMAINS) {
    if (s === reserved || s.endsWith(`.${reserved}`)) {
      return { valid: false, hostname: "", reason: `Domain "${s}" is reserved and cannot be bound.` };
    }
  }

  return { valid: true, hostname: s };
}

export function generateDomainVerificationToken(businessId: string, hostname: string): string {
  const digest = crypto
    .createHash("sha256")
    .update(`depioro-domain-v1:${businessId}:${hostname.toLowerCase()}`)
    .digest("hex")
    .slice(0, 20);
  return `depioro-verify=${digest}`;
}

export function buildRequiredDnsRecords(
  hostname: string,
  verificationToken: string,
  cnameTarget: string = DEFAULT_CNAME_TARGET,
): RequiredDnsRecord[] {
  if (!hostname) return [];
  return [
    {
      type: "CNAME",
      host: hostname,
      value: cnameTarget,
      ttl: 300,
      purpose: "Routes agency custom domain traffic to DEPIORO Edge & SSL termination",
    },
    {
      type: "TXT",
      host: `_depioro-verify.${hostname}`,
      value: verificationToken,
      ttl: 300,
      purpose: "Proves cryptographic ownership of the agency domain",
    },
  ];
}

export function normalizeCustomDomainState(
  raw: unknown,
  cnameTarget: string = DEFAULT_CNAME_TARGET,
): AgencyCustomDomainState {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const hostCheck = obj.primaryDomain ? normalizeHostname(obj.primaryDomain) : { valid: false, hostname: "" };
  const primaryDomain = hostCheck.valid ? hostCheck.hostname : "";

  const statusRaw = String(obj.status ?? (primaryDomain ? "PENDING_DNS" : "UNCONFIGURED")).toUpperCase();
  const status: DomainStatus = (DOMAIN_STATUSES as readonly string[]).includes(statusRaw)
    ? (statusRaw as DomainStatus)
    : primaryDomain
      ? "PENDING_DNS"
      : "UNCONFIGURED";

  const sslModeRaw = String(obj.sslMode ?? "MANAGED_LETS_ENCRYPT").toUpperCase();
  const sslMode: SslMode = (SSL_MODES as readonly string[]).includes(sslModeRaw)
    ? (sslModeRaw as SslMode)
    : "MANAGED_LETS_ENCRYPT";

  const sslStatusRaw = String(obj.sslStatus ?? "NOT_ISSUED").toUpperCase();
  const sslStatus: SslStatus = (SSL_STATUSES as readonly string[]).includes(sslStatusRaw)
    ? (sslStatusRaw as SslStatus)
    : "NOT_ISSUED";

  const verificationToken = String(obj.verificationToken ?? "").trim();
  const resolvedCname = String(obj.cnameTarget ?? cnameTarget).trim() || DEFAULT_CNAME_TARGET;

  const rawHistory = Array.isArray(obj.history) ? obj.history : [];
  const history: DomainVerificationEvent[] = rawHistory
    .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === "object"))
    .slice(0, 30)
    .map((e, idx) => ({
      id: String(e.id ?? `dom_evt_${idx}`),
      timestamp: typeof e.timestamp === "string" ? e.timestamp : new Date().toISOString(),
      action: String(e.action ?? "DNS_CHECK").slice(0, 48),
      status: (DOMAIN_STATUSES as readonly string[]).includes(String(e.status ?? "").toUpperCase())
        ? (String(e.status).toUpperCase() as DomainStatus)
        : status,
      detail: String(e.detail ?? "").slice(0, 240),
    }));

  return {
    enabled: obj.enabled !== false && Boolean(primaryDomain),
    primaryDomain,
    status: primaryDomain ? status : "UNCONFIGURED",
    sslMode,
    sslStatus: primaryDomain ? sslStatus : "NOT_ISSUED",
    sslIssuedAt: typeof obj.sslIssuedAt === "string" ? obj.sslIssuedAt : null,
    sslExpiresAt: typeof obj.sslExpiresAt === "string" ? obj.sslExpiresAt : null,
    forceHttps: obj.forceHttps !== false,
    hstsEnabled: Boolean(obj.hstsEnabled),
    verificationToken,
    cnameTarget: resolvedCname,
    dnsRecords: primaryDomain && verificationToken ? buildRequiredDnsRecords(primaryDomain, verificationToken, resolvedCname) : [],
    lastCheckedAt: typeof obj.lastCheckedAt === "string" ? obj.lastCheckedAt : null,
    lastError: typeof obj.lastError === "string" ? obj.lastError : null,
    history,
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : new Date().toISOString(),
  };
}

export function evaluateDnsVerificationResult(input: {
  cnameTargets: string[];
  txtRecords: string[];
  expectedCname: string;
  expectedToken: string;
}): {
  cnameMatched: boolean;
  txtMatched: boolean;
  verified: boolean;
  nextStatus: DomainStatus;
  nextSslStatus: SslStatus;
  summary: string;
} {
  const normExpectedCname = input.expectedCname.trim().toLowerCase().replace(/\.+$/, "");
  const cnameMatched = input.cnameTargets.some(
    (c) => c.trim().toLowerCase().replace(/\.+$/, "") === normExpectedCname,
  );
  const txtMatched = input.txtRecords.some((t) => t.trim() === input.expectedToken.trim());

  if (cnameMatched && txtMatched) {
    return {
      cnameMatched: true,
      txtMatched: true,
      verified: true,
      nextStatus: "ACTIVE",
      nextSslStatus: "ACTIVE",
      summary: "CNAME and TXT ownership records verified; TLS/SSL certificate active.",
    };
  }

  const missing: string[] = [];
  if (!cnameMatched) missing.push(`CNAME -> ${normExpectedCname}`);
  if (!txtMatched) missing.push("TXT ownership token");

  return {
    cnameMatched,
    txtMatched,
    verified: false,
    nextStatus: "PENDING_DNS",
    nextSslStatus: "NOT_ISSUED",
    summary: `Waiting on DNS propagation: missing ${missing.join(" and ")}.`,
  };
}

export function resolveTenantByHost(input: {
  hostHeader: string;
  records: TenantResolutionRecord[];
}): TenantResolutionResult {
  const cleanHost = String(input.hostHeader ?? "")
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//i, "")
    .split(/[/?#]/)[0]
    .replace(/:\d+$/, "")
    .replace(/\.+$/, "");

  if (!cleanHost) return { matched: false, hostname: "" };

  for (const rec of input.records) {
    const ds = rec.domainState;
    if (!ds.enabled || !ds.primaryDomain) continue;
    if (ds.status !== "ACTIVE" && ds.status !== "DNS_VERIFIED") continue;
    if (ds.primaryDomain.toLowerCase() === cleanHost) {
      return {
        matched: true,
        hostname: cleanHost,
        businessId: rec.businessId,
        sslStatus: ds.sslStatus,
        forceHttps: ds.forceHttps,
        hstsEnabled: ds.hstsEnabled,
        branding: rec.branding,
      };
    }
  }

  return { matched: false, hostname: cleanHost };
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

export function formatCustomDomainAuditCsv(state: AgencyCustomDomainState): string {
  const header = ["section", "field_or_type", "host_or_key", "value_or_detail", "status"];
  const lines = [header.join(",")];
  lines.push(
    ["DOMAIN", "primary_domain", state.primaryDomain || "UNSET", state.cnameTarget, state.status]
      .map(escapeCsvCell)
      .join(","),
  );
  lines.push(
    ["SSL", state.sslMode, state.forceHttps ? "FORCE_HTTPS" : "HTTP_ALLOWED", state.sslExpiresAt ?? "N/A", state.sslStatus]
      .map(escapeCsvCell)
      .join(","),
  );
  for (const r of state.dnsRecords) {
    lines.push(["DNS_RECORD", r.type, r.host, r.value, `TTL=${r.ttl}`].map(escapeCsvCell).join(","));
  }
  for (const h of state.history) {
    lines.push(["HISTORY", h.action, h.timestamp, h.detail, h.status].map(escapeCsvCell).join(","));
  }
  return lines.join("\n");
}
