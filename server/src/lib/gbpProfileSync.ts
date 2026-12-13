export interface GbpLocationProfile {
  location: string;
  title: string;
  primaryCategory: string | null;
  additionalCategories: string[];
  phone: string | null;
  websiteUri: string | null;
  description: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
  hasHours: boolean;
  hoursDaysCount: number;
  placeId: string | null;
  mapsUri: string | null;
  newReviewUri: string | null;
}

export interface LocalBusinessSnapshot {
  name: string;
  category: string | null;
  phone: string | null;
  websiteUrl: string | null;
  description: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
  businessHours: unknown;
}

export type DriftStatus = "MATCH" | "DRIFT" | "MISSING_LOCAL" | "MISSING_GOOGLE";

export interface ProfileDriftField {
  field: "name" | "category" | "phone" | "websiteUrl" | "address" | "description";
  label: string;
  localValue: string | null;
  googleValue: string | null;
  status: DriftStatus;
  importable: boolean;
}

export interface ProfileDriftReport {
  driftCount: number;
  missingLocalCount: number;
  missingGoogleCount: number;
  fields: ProfileDriftField[];
}

export interface CompletenessCheck {
  key: string;
  label: string;
  points: number;
  maxPoints: number;
  ok: boolean;
  tip: string;
}

export interface ProfileCompletenessReport {
  score: number;
  maxScore: number;
  grade: "EXCELLENT" | "GOOD" | "NEEDS_WORK";
  checks: CompletenessCheck[];
}

function normText(v: string | null | undefined): string {
  return (v ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

function normPhone(v: string | null | undefined): string {
  const digits = (v ?? "").replace(/\D/g, "");
  return digits.length > 10 && digits.startsWith("91") ? digits.slice(-10) : digits;
}

function normUrl(v: string | null | undefined): string {
  const raw = (v ?? "").trim().toLowerCase();
  if (!raw) return "";
  return raw.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");
}

function compareValues(
  localRaw: string | null | undefined,
  googleRaw: string | null | undefined,
  normalizer: (v: string | null | undefined) => string,
): DriftStatus {
  const l = normalizer(localRaw);
  const g = normalizer(googleRaw);
  if (!l && !g) return "MATCH";
  if (!l && g) return "MISSING_LOCAL";
  if (l && !g) return "MISSING_GOOGLE";
  return l === g ? "MATCH" : "DRIFT";
}

export function computeGbpProfileDrift(
  local: LocalBusinessSnapshot,
  remote: GbpLocationProfile,
): ProfileDriftReport {
  const fields: ProfileDriftField[] = [
    {
      field: "name",
      label: "Business Name",
      localValue: local.name || null,
      googleValue: remote.title || null,
      status: compareValues(local.name, remote.title, normText),
      importable: Boolean(remote.title),
    },
    {
      field: "category",
      label: "Primary Category",
      localValue: local.category || null,
      googleValue: remote.primaryCategory,
      status: compareValues(local.category, remote.primaryCategory, normText),
      importable: Boolean(remote.primaryCategory),
    },
    {
      field: "phone",
      label: "Phone Number",
      localValue: local.phone || null,
      googleValue: remote.phone,
      status: compareValues(local.phone, remote.phone, normPhone),
      importable: false,
    },
    {
      field: "websiteUrl",
      label: "Website URL",
      localValue: local.websiteUrl || null,
      googleValue: remote.websiteUri,
      status: compareValues(local.websiteUrl, remote.websiteUri, normUrl),
      importable: Boolean(remote.websiteUri),
    },
    {
      field: "address",
      label: "Street Address",
      localValue: local.address || null,
      googleValue: remote.address,
      status: compareValues(local.address, remote.address, normText),
      importable: Boolean(remote.address),
    },
    {
      field: "description",
      label: "Business Description",
      localValue: local.description || null,
      googleValue: remote.description,
      status: compareValues(local.description, remote.description, normText),
      importable: Boolean(remote.description),
    },
  ];

  const driftCount = fields.filter((f) => f.status === "DRIFT").length;
  const missingLocalCount = fields.filter((f) => f.status === "MISSING_LOCAL").length;
  const missingGoogleCount = fields.filter((f) => f.status === "MISSING_GOOGLE").length;

  return { driftCount, missingLocalCount, missingGoogleCount, fields };
}

export function evaluateGbpCompleteness(profile: {
  title?: string | null;
  primaryCategory?: string | null;
  phone?: string | null;
  address?: string | null;
  websiteUri?: string | null;
  description?: string | null;
  hasHours?: boolean;
}): ProfileCompletenessReport {
  const descLen = (profile.description ?? "").trim().length;
  const checks: CompletenessCheck[] = [
    {
      key: "title",
      label: "Business title",
      maxPoints: 15,
      points: (profile.title ?? "").trim().length >= 2 ? 15 : 0,
      ok: (profile.title ?? "").trim().length >= 2,
      tip: "Add your exact storefront business name.",
    },
    {
      key: "category",
      label: "Primary category",
      maxPoints: 15,
      points: (profile.primaryCategory ?? "").trim().length >= 2 ? 15 : 0,
      ok: (profile.primaryCategory ?? "").trim().length >= 2,
      tip: "Set an accurate primary business category to improve local Maps ranking.",
    },
    {
      key: "phone",
      label: "Phone number",
      maxPoints: 15,
      points: normPhone(profile.phone).length >= 10 ? 15 : 0,
      ok: normPhone(profile.phone).length >= 10,
      tip: "Add a reachable primary business phone number.",
    },
    {
      key: "address",
      label: "Storefront address",
      maxPoints: 15,
      points: (profile.address ?? "").trim().length >= 6 ? 15 : 0,
      ok: (profile.address ?? "").trim().length >= 6,
      tip: "Complete your street address, city, and pincode.",
    },
    {
      key: "hours",
      label: "Business hours",
      maxPoints: 15,
      points: profile.hasHours ? 15 : 0,
      ok: Boolean(profile.hasHours),
      tip: "Publish opening and closing hours so customers know when you are open.",
    },
    {
      key: "website",
      label: "Website / online store link",
      maxPoints: 10,
      points: normUrl(profile.websiteUri).length >= 4 ? 10 : 0,
      ok: normUrl(profile.websiteUri).length >= 4,
      tip: "Link your website or Depioro online store URL.",
    },
    {
      key: "description",
      label: "Keyword-rich description (80+ chars)",
      maxPoints: 15,
      points: descLen >= 80 ? 15 : descLen >= 20 ? 8 : 0,
      ok: descLen >= 80,
      tip: "Write at least 80 characters describing your products, services, and locality.",
    },
  ];

  const score = checks.reduce((sum, c) => sum + c.points, 0);
  const maxScore = checks.reduce((sum, c) => sum + c.maxPoints, 0);
  const grade = score >= 85 ? "EXCELLENT" : score >= 60 ? "GOOD" : "NEEDS_WORK";

  return { score, maxScore, grade, checks };
}

export const IMPORTABLE_GBP_FIELDS = [
  "name",
  "category",
  "websiteUrl",
  "address",
  "description",
  "googleReviewUrl",
] as const;

export type ImportableGbpField = (typeof IMPORTABLE_GBP_FIELDS)[number];

export function buildLocalImportPatch(
  remote: GbpLocationProfile,
  selectedFields: ImportableGbpField[],
): Record<string, string> {
  const patch: Record<string, string> = {};
  const set = new Set(selectedFields);

  if (set.has("name") && remote.title.trim()) patch.name = remote.title.trim().slice(0, 80);
  if (set.has("category") && remote.primaryCategory?.trim()) patch.category = remote.primaryCategory.trim().slice(0, 60);
  if (set.has("websiteUrl") && remote.websiteUri?.trim()) patch.websiteUrl = remote.websiteUri.trim().slice(0, 240);
  if (set.has("address") && remote.address?.trim()) {
    patch.address = remote.address.trim().slice(0, 300);
    if (remote.city?.trim()) patch.city = remote.city.trim().slice(0, 60);
    if (remote.pincode && /^\d{6}$/.test(remote.pincode.trim())) patch.pincode = remote.pincode.trim();
  }
  if (set.has("description") && remote.description?.trim()) patch.description = remote.description.trim().slice(0, 500);
  if (set.has("googleReviewUrl") && remote.newReviewUri?.trim()) patch.googleReviewUrl = remote.newReviewUri.trim().slice(0, 500);

  if (remote.placeId) patch.googlePlaceId = remote.placeId;
  if (remote.mapsUri) patch.googleMapsUrl = remote.mapsUri;

  return patch;
}
