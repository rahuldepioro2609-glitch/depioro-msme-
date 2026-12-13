/**
 * Local Citations & NAP (Name, Address, Phone) Consistency Audit Engine.
 * Tracks Indian + global directory listings, detects NAP drift, and scores citation health.
 */

export type CitationStatus = "NOT_LISTED" | "LISTED" | "NEEDS_FIX" | "VERIFIED";
export type CitationAuthority = "HIGH" | "MEDIUM";
export type CitationTier = "PRIMARY" | "INDIA_CORE" | "SOCIAL" | "VERTICAL";
export type NapMismatchField = "NAME" | "PHONE" | "ADDRESS";

export interface DirectoryDefinition {
  key: string;
  name: string;
  authority: CitationAuthority;
  tier: CitationTier;
  weight: number;
  hint: string;
}

export const CITATION_DIRECTORIES: DirectoryDefinition[] = [
  {
    key: "google_business",
    name: "Google Business Profile",
    authority: "HIGH",
    tier: "PRIMARY",
    weight: 18,
    hint: "Primary local ranking anchor for Google Maps & Search.",
  },
  {
    key: "justdial",
    name: "Justdial",
    authority: "HIGH",
    tier: "INDIA_CORE",
    weight: 14,
    hint: "Top Indian local discovery directory indexed heavily by Google.",
  },
  {
    key: "indiamart",
    name: "IndiaMART",
    authority: "HIGH",
    tier: "INDIA_CORE",
    weight: 12,
    hint: "High-authority Indian B2B & local supplier directory.",
  },
  {
    key: "apple_maps",
    name: "Apple Business Connect",
    authority: "HIGH",
    tier: "PRIMARY",
    weight: 10,
    hint: "Powers Apple Maps, Siri, and iOS Spotlight local searches.",
  },
  {
    key: "facebook_page",
    name: "Facebook Business Page",
    authority: "HIGH",
    tier: "SOCIAL",
    weight: 10,
    hint: "High-trust social entity & NAP corroboration signal.",
  },
  {
    key: "sulekha",
    name: "Sulekha",
    authority: "MEDIUM",
    tier: "INDIA_CORE",
    weight: 8,
    hint: "Popular Indian local services and storefront directory.",
  },
  {
    key: "bing_places",
    name: "Bing Places for Business",
    authority: "MEDIUM",
    tier: "PRIMARY",
    weight: 8,
    hint: "Powers Microsoft Bing, Edge, and Copilot local results.",
  },
  {
    key: "instagram_bio",
    name: "Instagram Business Profile",
    authority: "MEDIUM",
    tier: "SOCIAL",
    weight: 7,
    hint: "Keep city, phone, and store link synced in your bio.",
  },
  {
    key: "magicpin",
    name: "Magicpin",
    authority: "MEDIUM",
    tier: "VERTICAL",
    weight: 7,
    hint: "Strong hyperlocal discovery directory across Indian cities.",
  },
  {
    key: "tradeindia",
    name: "TradeIndia",
    authority: "MEDIUM",
    tier: "INDIA_CORE",
    weight: 6,
    hint: "Additional authoritative Indian business citation signal.",
  },
];

export const DIRECTORY_KEYS = new Set(CITATION_DIRECTORIES.map((d) => d.key));

export interface CanonicalNapInput {
  name: string;
  phone: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
}

export interface CanonicalNap {
  name: string;
  phone: string;
  fullAddress: string;
  pincode: string;
  missingFields: string[];
  copyText: string;
}

export interface StoredCitationInput {
  directoryKey: string;
  listingUrl?: string | null;
  listedName?: string | null;
  listedPhone?: string | null;
  listedAddress?: string | null;
  status: CitationStatus;
  notes?: string | null;
  lastCheckedAt?: Date | string | null;
}

export interface EvaluatedCitation {
  directoryKey: string;
  directoryName: string;
  authority: CitationAuthority;
  tier: CitationTier;
  hint: string;
  status: CitationStatus;
  listingUrl: string | null;
  listedName: string | null;
  listedPhone: string | null;
  listedAddress: string | null;
  notes: string | null;
  lastCheckedAt: string | null;
  napScore: number | null;
  mismatches: NapMismatchField[];
}

export interface CitationPortfolioSummary {
  healthScore: number; // 0-100
  coveragePct: number; // 0-100
  avgNapScore: number | null; // 0-100 across listed directories
  totalDirectories: number;
  listedCount: number;
  verifiedCount: number;
  needsFixCount: number;
  missingCount: number;
}

export function buildCanonicalNap(input: CanonicalNapInput): CanonicalNap {
  const name = (input.name ?? "").trim();
  const phone = (input.phone ?? "").trim();
  const parts = [input.address, input.city, input.pincode].map((s) => (s ?? "").trim()).filter(Boolean);
  const fullAddress = parts.join(", ");
  const pincode = (input.pincode ?? "").trim();

  const missingFields: string[] = [];
  if (!name) missingFields.push("Business Name");
  if (!phone) missingFields.push("Phone");
  if (!input.address?.trim()) missingFields.push("Street Address");
  if (!input.city?.trim()) missingFields.push("City");
  if (!pincode) missingFields.push("PIN Code");

  const copyText = [name, fullAddress, phone ? `Phone: ${phone}` : ""].filter(Boolean).join("\n");
  return { name, phone, fullAddress, pincode, missingFields, copyText };
}

function normalizeName(v: string): string {
  return v
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizePhoneDigits(v: string): string {
  const digits = v.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return digits;
}

const ADDR_ABBREV: Record<string, string> = {
  rd: "road",
  st: "street",
  ave: "avenue",
  opp: "opposite",
  nr: "near",
  bldg: "building",
  flr: "floor",
  mkt: "market",
  sq: "square",
  ngr: "nagar",
  clny: "colony",
};

function tokenizeAddress(v: string): string[] {
  return v
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((tok) => ADDR_ABBREV[tok] ?? tok);
}

/**
 * Compare a directory listing's NAP against the workspace's canonical NAP.
 * Returns a 0-100 consistency score and exact mismatched fields.
 */
export function compareNapAgainstCanonical(
  canonical: CanonicalNap,
  listed: { name?: string | null; phone?: string | null; address?: string | null },
): { napScore: number; mismatches: NapMismatchField[] } {
  const mismatches: NapMismatchField[] = [];
  let earned = 0;

  // 1. Name (35 pts)
  const cName = normalizeName(canonical.name);
  const lName = normalizeName(listed.name ?? "");
  if (!lName) {
    // If user didn't enter a separate listedName yet, treat as unverified mismatch only when explicitly blank vs canonical
    mismatches.push("NAME");
  } else if (lName === cName) {
    earned += 35;
  } else {
    mismatches.push("NAME");
  }

  // 2. Phone (35 pts)
  const cPhone = normalizePhoneDigits(canonical.phone);
  const lPhone = normalizePhoneDigits(listed.phone ?? "");
  if (!cPhone) {
    earned += 35;
  } else if (lPhone && lPhone === cPhone) {
    earned += 35;
  } else {
    mismatches.push("PHONE");
  }

  // 3. Address (30 pts)
  const cTokens = tokenizeAddress(canonical.fullAddress);
  const lTokens = tokenizeAddress(listed.address ?? "");
  if (cTokens.length === 0) {
    earned += 30;
  } else if (lTokens.length === 0) {
    mismatches.push("ADDRESS");
  } else {
    const lSet = new Set(lTokens);
    const matched = cTokens.filter((t) => lSet.has(t)).length;
    const overlap = matched / cTokens.length;
    const pinOk = !canonical.pincode || lSet.has(canonical.pincode.toLowerCase());
    if (overlap >= 0.75 && pinOk) {
      earned += 30;
    } else if (overlap >= 0.5) {
      earned += 15;
      mismatches.push("ADDRESS");
    } else {
      mismatches.push("ADDRESS");
    }
  }

  return { napScore: earned, mismatches };
}

export function evaluateCitationPortfolio(
  canonical: CanonicalNap,
  stored: StoredCitationInput[],
): { summary: CitationPortfolioSummary; directories: EvaluatedCitation[] } {
  const storedByKey = new Map(stored.map((s) => [s.directoryKey, s]));
  const totalWeight = CITATION_DIRECTORIES.reduce((s, d) => s + d.weight, 0);

  let coveredWeight = 0;
  let napScoreSum = 0;
  let napScoredCount = 0;
  let listedCount = 0;
  let verifiedCount = 0;
  let needsFixCount = 0;
  let missingCount = 0;

  const directories: EvaluatedCitation[] = CITATION_DIRECTORIES.map((def) => {
    const rec = storedByKey.get(def.key);
    const rawStatus: CitationStatus = rec?.status ?? "NOT_LISTED";

    if (rawStatus === "NOT_LISTED") {
      missingCount++;
      return {
        directoryKey: def.key,
        directoryName: def.name,
        authority: def.authority,
        tier: def.tier,
        hint: def.hint,
        status: "NOT_LISTED",
        listingUrl: rec?.listingUrl ?? null,
        listedName: rec?.listedName ?? null,
        listedPhone: rec?.listedPhone ?? null,
        listedAddress: rec?.listedAddress ?? null,
        notes: rec?.notes ?? null,
        lastCheckedAt: rec?.lastCheckedAt ? new Date(rec.lastCheckedAt).toISOString() : null,
        napScore: null,
        mismatches: [],
      };
    }

    listedCount++;
    coveredWeight += def.weight;

    // If the user marked it LISTED/VERIFIED without overriding NAP fields, default to canonical values for baseline check
    const hasAnyNapField = Boolean(rec?.listedName || rec?.listedPhone || rec?.listedAddress);
    const comparison = hasAnyNapField
      ? compareNapAgainstCanonical(canonical, {
          name: rec?.listedName,
          phone: rec?.listedPhone,
          address: rec?.listedAddress,
        })
      : { napScore: 100, mismatches: [] as NapMismatchField[] };

    napScoreSum += comparison.napScore;
    napScoredCount++;

    const effectiveStatus: CitationStatus =
      comparison.mismatches.length > 0 ? "NEEDS_FIX" : rawStatus === "NEEDS_FIX" ? "NEEDS_FIX" : rawStatus;

    if (effectiveStatus === "VERIFIED") verifiedCount++;
    else if (effectiveStatus === "NEEDS_FIX") needsFixCount++;

    return {
      directoryKey: def.key,
      directoryName: def.name,
      authority: def.authority,
      tier: def.tier,
      hint: def.hint,
      status: effectiveStatus,
      listingUrl: rec?.listingUrl ?? null,
      listedName: rec?.listedName ?? null,
      listedPhone: rec?.listedPhone ?? null,
      listedAddress: rec?.listedAddress ?? null,
      notes: rec?.notes ?? null,
      lastCheckedAt: rec?.lastCheckedAt ? new Date(rec.lastCheckedAt).toISOString() : null,
      napScore: comparison.napScore,
      mismatches: comparison.mismatches,
    };
  });

  const coveragePct = totalWeight > 0 ? Math.round((coveredWeight / totalWeight) * 100) : 0;
  const avgNapScore = napScoredCount > 0 ? Math.round(napScoreSum / napScoredCount) : null;
  const healthScore = Math.round(coveragePct * 0.6 + (avgNapScore ?? 0) * 0.4);

  return {
    summary: {
      healthScore,
      coveragePct,
      avgNapScore,
      totalDirectories: CITATION_DIRECTORIES.length,
      listedCount,
      verifiedCount,
      needsFixCount,
      missingCount,
    },
    directories,
  };
}

function csvCell(value: unknown): string {
  let str = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatCitationsCsv(directories: EvaluatedCitation[]): string {
  const header = [
    "Directory",
    "Authority",
    "Tier",
    "Status",
    "NAP Score",
    "Mismatches",
    "Listing URL",
    "Listed Name",
    "Listed Phone",
    "Listed Address",
  ];
  const lines = [header.join(",")];
  for (const d of directories) {
    lines.push(
      [
        d.directoryName,
        d.authority,
        d.tier,
        d.status,
        d.napScore ?? "",
        d.mismatches.join("; "),
        d.listingUrl ?? "",
        d.listedName ?? "",
        d.listedPhone ?? "",
        d.listedAddress ?? "",
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}
