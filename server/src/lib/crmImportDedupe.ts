/**
 * Phase 108 — CRM CSV / Excel Import & Deduplication Engine
 *
 * Zero-dependency domain engine for:
 * - RFC 4180 CSV, Excel TSV (tab-separated paste), and semicolon-delimited parsing
 * - Smart header auto-mapping for Indian MSME sheets (Justdial, IndiaMART, Tally, Excel, Google Contacts)
 * - Row normalization (Indian E.164 phones, INR paise currency parsing, emails, tags, sources)
 * - 3-way deduplication preview (within-file duplicates + existing CrmLead & Customer matches)
 * - Workspace duplicate cluster scanner & safe merge plan builder
 * - Ready-to-use sample CSV template generator
 */

import {
  CRM_LEAD_SOURCES,
  computeInitialLeadScore,
  normalizeCrmPhone,
  normalizeCrmTags,
  type CrmLeadSource,
} from "./crmFoundation.js";

export const CRM_IMPORT_MAX_ROWS = 500;

export const CRM_DEDUPE_POLICIES = ["SKIP", "MERGE", "CREATE_ANYWAY"] as const;
export type CrmDedupePolicy = (typeof CRM_DEDUPE_POLICIES)[number];

export interface CrmColumnMapping {
  name: string | null;
  phone: string | null;
  email: string | null;
  company: string | null;
  source: string | null;
  estimatedValueInr: string | null;
  tags: string | null;
  notes: string | null;
}

export interface ParsedTabularSheet {
  delimiter: "," | "\t" | ";";
  headers: string[];
  rows: Array<Record<string, string>>;
  truncated: boolean;
}

export interface ExistingLeadRef {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  company: string | null;
  tags: string[];
  notes: string | null;
  estimatedValuePaise: number;
  score: number;
  status: string;
  createdAt: Date | string;
}

export interface ExistingCustomerRef {
  id: string;
  name: string;
  phone: string | null;
}

export type ImportRowStatus =
  | "READY_NEW"
  | "DUPLICATE_EXISTING"
  | "DUPLICATE_IN_FILE"
  | "INVALID";

export interface NormalizedImportRow {
  rowNumber: number;
  name: string;
  phone: string | null;
  email: string | null;
  company: string | null;
  source: CrmLeadSource;
  estimatedValuePaise: number;
  tags: string[];
  notes: string | null;
  score: number;
  temperature: "HOT" | "WARM" | "COLD";
  status: ImportRowStatus;
  error: string | null;
  matchedLeadId: string | null;
  matchedLeadName: string | null;
  matchedCustomerId: string | null;
  matchReason: "PHONE" | "EMAIL" | null;
}

export interface ImportPreviewResult {
  delimiter: "," | "\t" | ";";
  headers: string[];
  mapping: CrmColumnMapping;
  totalRows: number;
  truncated: boolean;
  readyNewCount: number;
  duplicateExistingCount: number;
  duplicateInFileCount: number;
  invalidCount: number;
  rows: NormalizedImportRow[];
}

export interface DuplicateLeadCluster {
  clusterKey: string;
  matchType: "PHONE" | "EMAIL";
  matchValue: string;
  primaryLead: ExistingLeadRef;
  duplicateLeads: ExistingLeadRef[];
  mergedTags: string[];
  combinedValuePaise: number;
}

function detectDelimiter(headerLine: string): "," | "\t" | ";" {
  const tabs = (headerLine.match(/\t/g) ?? []).length;
  const commas = (headerLine.match(/,/g) ?? []).length;
  const semis = (headerLine.match(/;/g) ?? []).length;
  if (tabs >= commas && tabs >= semis && tabs > 0) return "\t";
  if (semis > commas && semis > 0) return ";";
  return ",";
}

/** Parses RFC-4180 CSV or Excel-pasted TSV/semicolon data cleanly without external dependencies. */
export function parseTabularData(rawInput: string, maxRows = CRM_IMPORT_MAX_ROWS): ParsedTabularSheet {
  const cleaned = rawInput.replace(/^\uFEFF/, "").trim();
  if (!cleaned) {
    return { delimiter: ",", headers: [], rows: [], truncated: false };
  }

  const firstNewline = cleaned.search(/\r?\n/);
  const firstLine = firstNewline === -1 ? cleaned : cleaned.slice(0, firstNewline);
  const delimiter = detectDelimiter(firstLine);

  const records: string[][] = [];
  let current: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      current.push(field.trim());
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && cleaned[i + 1] === "\n") i += 1;
      current.push(field.trim());
      if (current.some((cell) => cell.length > 0)) {
        records.push(current);
      }
      current = [];
      field = "";
    } else {
      field += ch;
    }
  }

  current.push(field.trim());
  if (current.some((cell) => cell.length > 0)) {
    records.push(current);
  }

  if (records.length === 0) {
    return { delimiter, headers: [], rows: [], truncated: false };
  }

  const headers = records[0].map((h, idx) => h || `Column_${idx + 1}`);
  const dataRecords = records.slice(1);
  const truncated = dataRecords.length > maxRows;
  const bounded = dataRecords.slice(0, maxRows);

  const rows = bounded.map((cells) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = (cells[idx] ?? "").trim();
    });
    return obj;
  });

  return { delimiter, headers, rows, truncated };
}

const HEADER_ALIASES: Record<keyof CrmColumnMapping, string[]> = {
  name: ["name", "full name", "fullname", "lead name", "customer name", "party name", "contact", "contact name", "client"],
  phone: ["phone", "mobile", "mobile no", "phone number", "whatsapp", "whatsapp no", "contact no", "tel", "cell"],
  email: ["email", "email id", "email address", "e-mail", "mail"],
  company: ["company", "business", "shop", "shop name", "firm", "organization", "org", "store"],
  source: ["source", "lead source", "channel", "origin"],
  estimatedValueInr: ["value", "deal value", "amount", "budget", "estimated value", "value (inr)", "inr", "price", "revenue"],
  tags: ["tags", "tag", "labels", "label", "category", "segment"],
  notes: ["notes", "note", "remarks", "remark", "requirement", "requirements", "comment", "comments", "message"],
};

export function autoDetectColumnMapping(
  headers: string[],
  overrides?: Partial<CrmColumnMapping>,
): CrmColumnMapping {
  const normalizedHeaders = headers.map((h) => ({
    raw: h,
    norm: h.toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim(),
  }));

  const findMatch = (aliases: string[]): string | null => {
    for (const alias of aliases) {
      const exact = normalizedHeaders.find((h) => h.norm === alias);
      if (exact) return exact.raw;
    }
    for (const alias of aliases) {
      const partial = normalizedHeaders.find((h) => h.norm.includes(alias));
      if (partial) return partial.raw;
    }
    return null;
  };

  const detected: CrmColumnMapping = {
    name: findMatch(HEADER_ALIASES.name),
    phone: findMatch(HEADER_ALIASES.phone),
    email: findMatch(HEADER_ALIASES.email),
    company: findMatch(HEADER_ALIASES.company),
    source: findMatch(HEADER_ALIASES.source),
    estimatedValueInr: findMatch(HEADER_ALIASES.estimatedValueInr),
    tags: findMatch(HEADER_ALIASES.tags),
    notes: findMatch(HEADER_ALIASES.notes),
  };

  if (!overrides) return detected;
  const headerSet = new Set(headers);
  const pick = (key: keyof CrmColumnMapping): string | null => {
    const val = overrides[key];
    if (val === undefined) return detected[key];
    if (val === null || val === "") return null;
    return headerSet.has(val) ? val : detected[key];
  };

  return {
    name: pick("name"),
    phone: pick("phone"),
    email: pick("email"),
    company: pick("company"),
    source: pick("source"),
    estimatedValueInr: pick("estimatedValueInr"),
    tags: pick("tags"),
    notes: pick("notes"),
  };
}

function parseInrToPaise(raw: string): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/[₹,\s]/g, "").replace(/^rs\.?/i, "");
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(1_000_000_000, Math.round(num * 100));
}

function normalizeSource(raw: string, fallback: CrmLeadSource): CrmLeadSource {
  if (!raw) return fallback;
  const upper = raw.trim().toUpperCase().replace(/[\s-]+/g, "_");
  if ((CRM_LEAD_SOURCES as readonly string[]).includes(upper)) {
    return upper as CrmLeadSource;
  }
  if (upper.includes("WHATSAPP") || upper === "WA") return "WHATSAPP";
  if (upper.includes("GOOGLE") || upper.includes("GBP") || upper.includes("MAPS")) return "GBP";
  if (upper.includes("WEB") || upper.includes("SITE") || upper.includes("STORE")) return "WEB_STORE";
  if (upper.includes("META") || upper.includes("FB") || upper.includes("INSTA") || upper.includes("SOCIAL")) {
    return "SOCIAL";
  }
  if (upper.includes("REF")) return "REFERRAL";
  if (upper.includes("WALK")) return "WALK_IN";
  return fallback;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function previewCrmImport(params: {
  rawText: string;
  mappingOverrides?: Partial<CrmColumnMapping>;
  defaultSource?: CrmLeadSource;
  defaultTags?: string[];
  existingLeads: ExistingLeadRef[];
  existingCustomers: ExistingCustomerRef[];
}): ImportPreviewResult {
  const parsed = parseTabularData(params.rawText);
  const mapping = autoDetectColumnMapping(parsed.headers, params.mappingOverrides);
  const defaultSource = params.defaultSource ?? "IMPORT";
  const baseTags = normalizeCrmTags(params.defaultTags ?? []);

  const leadByPhone = new Map<string, ExistingLeadRef>();
  const leadByEmail = new Map<string, ExistingLeadRef>();
  for (const l of params.existingLeads) {
    if (l.phone) {
      const p = normalizeCrmPhone(l.phone) ?? l.phone;
      if (!leadByPhone.has(p)) leadByPhone.set(p, l);
    }
    if (l.email) {
      const e = l.email.trim().toLowerCase();
      if (!leadByEmail.has(e)) leadByEmail.set(e, l);
    }
  }

  const custByPhone = new Map<string, ExistingCustomerRef>();
  for (const c of params.existingCustomers) {
    if (c.phone) {
      const p = normalizeCrmPhone(c.phone) ?? c.phone;
      if (!custByPhone.has(p)) custByPhone.set(p, c);
    }
  }

  const seenPhonesInFile = new Set<string>();
  const seenEmailsInFile = new Set<string>();

  const rows: NormalizedImportRow[] = [];
  let readyNewCount = 0;
  let duplicateExistingCount = 0;
  let duplicateInFileCount = 0;
  let invalidCount = 0;

  parsed.rows.forEach((rawRow, idx) => {
    const rowNumber = idx + 2;
    const name = (mapping.name ? rawRow[mapping.name] : "").trim().slice(0, 100);
    const rawPhone = mapping.phone ? rawRow[mapping.phone] : "";
    const rawEmail = (mapping.email ? rawRow[mapping.email] : "").trim().toLowerCase();
    const company = (mapping.company ? rawRow[mapping.company] : "").trim().slice(0, 100) || null;
    const source = normalizeSource(mapping.source ? rawRow[mapping.source] : "", defaultSource);
    const estimatedValuePaise = parseInrToPaise(
      mapping.estimatedValueInr ? rawRow[mapping.estimatedValueInr] : "",
    );
    const rawTags = mapping.tags ? rawRow[mapping.tags] : "";
    const parsedTags = rawTags
      ? rawTags
          .split(/[;,|]/)
          .map((t) => t.trim())
          .filter(Boolean)
      : [];
    const tags = normalizeCrmTags([...baseTags, ...parsedTags]);
    const notes = (mapping.notes ? rawRow[mapping.notes] : "").trim().slice(0, 1000) || null;

    const phone = normalizeCrmPhone(rawPhone);
    const email = rawEmail && EMAIL_RE.test(rawEmail) ? rawEmail : null;

    let error: string | null = null;
    if (!name) {
      error = "Missing required Name";
    } else if (rawPhone && !phone) {
      error = `Invalid phone number "${rawPhone}"`;
    } else if (rawEmail && !email) {
      error = `Invalid email "${rawEmail}"`;
    } else if (!phone && !email) {
      error = "At least a valid Phone or Email is required";
    }

    const scored = computeInitialLeadScore({
      phone,
      email,
      company,
      estimatedValuePaise,
      source,
      tags,
      notes,
    });

    if (error) {
      invalidCount += 1;
      rows.push({
        rowNumber,
        name: name || "(Unnamed)",
        phone,
        email,
        company,
        source,
        estimatedValuePaise,
        tags,
        notes,
        score: scored.score,
        temperature: scored.temperature,
        status: "INVALID",
        error,
        matchedLeadId: null,
        matchedLeadName: null,
        matchedCustomerId: null,
        matchReason: null,
      });
      return;
    }

    const matchedCust = phone ? custByPhone.get(phone) ?? null : null;

    if ((phone && seenPhonesInFile.has(phone)) || (email && seenEmailsInFile.has(email))) {
      duplicateInFileCount += 1;
      rows.push({
        rowNumber,
        name,
        phone,
        email,
        company,
        source,
        estimatedValuePaise,
        tags,
        notes,
        score: scored.score,
        temperature: scored.temperature,
        status: "DUPLICATE_IN_FILE",
        error: null,
        matchedLeadId: null,
        matchedLeadName: null,
        matchedCustomerId: matchedCust?.id ?? null,
        matchReason: phone && seenPhonesInFile.has(phone) ? "PHONE" : "EMAIL",
      });
      return;
    }
    if (phone) seenPhonesInFile.add(phone);
    if (email) seenEmailsInFile.add(email);

    const matchedLead = (phone ? leadByPhone.get(phone) : undefined) ?? (email ? leadByEmail.get(email) : undefined);
    if (matchedLead) {
      duplicateExistingCount += 1;
      rows.push({
        rowNumber,
        name,
        phone,
        email,
        company,
        source,
        estimatedValuePaise,
        tags,
        notes,
        score: scored.score,
        temperature: scored.temperature,
        status: "DUPLICATE_EXISTING",
        error: null,
        matchedLeadId: matchedLead.id,
        matchedLeadName: matchedLead.name,
        matchedCustomerId: matchedCust?.id ?? null,
        matchReason: phone && leadByPhone.has(phone) ? "PHONE" : "EMAIL",
      });
      return;
    }

    readyNewCount += 1;
    rows.push({
      rowNumber,
      name,
      phone,
      email,
      company,
      source,
      estimatedValuePaise,
      tags,
      notes,
      score: scored.score,
      temperature: scored.temperature,
      status: "READY_NEW",
      error: null,
      matchedLeadId: null,
      matchedLeadName: null,
      matchedCustomerId: matchedCust?.id ?? null,
      matchReason: null,
    });
  });

  return {
    delimiter: parsed.delimiter,
    headers: parsed.headers,
    mapping,
    totalRows: parsed.rows.length,
    truncated: parsed.truncated,
    readyNewCount,
    duplicateExistingCount,
    duplicateInFileCount,
    invalidCount,
    rows,
  };
}

/** Scans existing workspace CrmLeads for duplicate phone or email clusters and picks a primary record. */
export function scanWorkspaceDuplicates(leads: ExistingLeadRef[]): DuplicateLeadCluster[] {
  const byKey = new Map<string, { matchType: "PHONE" | "EMAIL"; matchValue: string; items: ExistingLeadRef[] }>();

  for (const lead of leads) {
    const normPhone = normalizeCrmPhone(lead.phone);
    const normEmail = lead.email?.trim().toLowerCase() || null;

    if (normPhone) {
      const key = `phone:${normPhone}`;
      const bucket = byKey.get(key) ?? { matchType: "PHONE", matchValue: normPhone, items: [] };
      bucket.items.push(lead);
      byKey.set(key, bucket);
    } else if (normEmail) {
      const key = `email:${normEmail}`;
      const bucket = byKey.get(key) ?? { matchType: "EMAIL", matchValue: normEmail, items: [] };
      bucket.items.push(lead);
      byKey.set(key, bucket);
    }
  }

  const statusRank: Record<string, number> = { WON: 0, OPEN: 1, LOST: 2 };
  const clusters: DuplicateLeadCluster[] = [];

  for (const [clusterKey, group] of byKey.entries()) {
    if (group.items.length < 2) continue;
    const sorted = [...group.items].sort((a, b) => {
      const sr = (statusRank[a.status] ?? 9) - (statusRank[b.status] ?? 9);
      if (sr !== 0) return sr;
      if (b.score !== a.score) return b.score - a.score;
      return Date.parse(String(a.createdAt)) - Date.parse(String(b.createdAt));
    });

    const primaryLead = sorted[0];
    const duplicateLeads = sorted.slice(1);
    const mergedTags = normalizeCrmTags(sorted.flatMap((l) => l.tags ?? []));
    const combinedValuePaise = sorted.reduce((sum, l) => sum + Math.max(0, l.estimatedValuePaise || 0), 0);

    clusters.push({
      clusterKey,
      matchType: group.matchType,
      matchValue: group.matchValue,
      primaryLead,
      duplicateLeads,
      mergedTags,
      combinedValuePaise,
    });
  }

  return clusters.sort((a, b) => b.duplicateLeads.length - a.duplicateLeads.length);
}

export function buildSampleImportCsv(): string {
  return [
    "Name,Phone,Email,Company,Value (INR),Source,Tags,Notes",
    '"Ramesh Gupta",9876543210,ramesh@guptatraders.in,"Gupta Traders",45000,WHATSAPP,"wholesale; vip","Bulk Diwali packaging order"',
    '"Priya Sharma",+919822334455,priya@sharmacafe.in,"Sharma Cafe",18500,GBP,"urgent","Asked for GST quotation"',
    '"Vikram Patel",9811122233,,"Patel Hardware",32000,REFERRAL,"wholesale","Referred by Rajesh ji"',
  ].join("\n");
}
