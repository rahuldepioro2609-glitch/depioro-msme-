import type { Business } from "@prisma/client";
import { config } from "../config.js";
import { decrypt } from "../lib/crypto.js";
import { classifyGbpError, type GbpErrorCode } from "../lib/gbpLifecycle.js";
import type { GbpServiceItem } from "../lib/gbpCatalog.js";
import type { GbpRegularPeriod, GbpSpecialPeriod } from "../lib/gbpHoursAndCategories.js";
import { buildGbpLocalPostPayload, type GbpPostPayloadInput } from "../lib/gbpPosts.js";
import type { GbpLocationProfile } from "../lib/gbpProfileSync.js";
import { HttpError } from "../lib/http.js";

/**
 * Google Business Profile APIs (plain REST, OAuth 2.0 with the business.manage scope).
 * - Accounts:      mybusinessaccountmanagement.googleapis.com/v1/accounts
 * - Locations:     mybusinessbusinessinformation.googleapis.com/v1/accounts/{a}/locations (readMask required)
 * - Reviews/reply: mybusiness.googleapis.com/v4/accounts/{a}/locations/{l}/reviews[/{r}/reply]
 * - Posts/photos:  mybusiness.googleapis.com/v4/accounts/{a}/locations/{l}/localPosts | media
 * - Insights:      businessprofileperformance.googleapis.com/v1/locations/{l}:fetchMultiDailyMetricsTimeSeries
 * Without a connection, posts and photos run in test mode (logged only).
 */

const SCOPE = "https://www.googleapis.com/auth/business.manage";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

export const gbpConfigured = () => Boolean(config.google.clientId && config.google.clientSecret);
export const gbpConnected = (b: Business) => Boolean(b.gbpRefreshToken && b.gbpAccount && b.gbpLocation);
export const redirectUri = () => config.google.redirectUri || `${config.publicApiUrl}/api/google/oauth/callback`;

export function authUrl(state: string) {
  const p = new URLSearchParams({
    client_id: config.google.clientId,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: SCOPE,
    access_type: "offline", // gives a refresh token
    prompt: "consent", // always return a refresh token, even on reconnect
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

async function tokenRequest(params: Record<string, string>) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: config.google.clientId, client_secret: config.google.clientSecret, ...params }),
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!res.ok || !data.access_token) throw new HttpError(502, `Google sign-in failed: ${data.error_description ?? data.error ?? res.status}`);
  return data;
}

export const exchangeCode = (code: string) => tokenRequest({ code, grant_type: "authorization_code", redirect_uri: redirectUri() });

export async function revoke(refreshToken: string) {
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(refreshToken)}`, { method: "POST" }).catch(() => {});
}

// short-lived access tokens, cached per business
const tokens = new Map<string, { token: string; exp: number }>();

async function accessToken(b: Pick<Business, "id" | "gbpRefreshToken">, force = false) {
  if (!b.gbpRefreshToken) throw new HttpError(400, "Google Business Profile is not connected");
  const cached = tokens.get(b.id);
  if (!force && cached && cached.exp > Date.now() + 60_000) return cached.token;
  const t = await tokenRequest({ refresh_token: decrypt(b.gbpRefreshToken), grant_type: "refresh_token" });
  tokens.set(b.id, { token: t.access_token!, exp: Date.now() + (t.expires_in ?? 3600) * 1000 });
  return t.access_token!;
}

export const forgetToken = (businessId: string) => tokens.delete(businessId);

export interface GbpTokenHealthResult {
  ok: boolean;
  checkedAt: string;
  accountCount?: number;
  errorCode?: GbpErrorCode;
  reconnectRequired?: boolean;
  message: string;
}

export async function verifyGbpTokenHealth(b: Pick<Business, "id" | "gbpRefreshToken">): Promise<GbpTokenHealthResult> {
  const checkedAt = new Date().toISOString();
  if (!b.gbpRefreshToken) {
    return { ok: false, checkedAt, errorCode: "TOKEN_REVOKED", reconnectRequired: true, message: "Google Business Profile is not connected." };
  }
  try {
    await accessToken(b, true);
    const accounts = await gfetch<{ accounts?: { name: string }[] }>(b, "https://mybusinessaccountmanagement.googleapis.com/v1/accounts?pageSize=20");
    const accountCount = accounts.accounts?.length ?? 0;
    return {
      ok: true,
      checkedAt,
      accountCount,
      message: `Connected and verified (${accountCount} Google Business ${accountCount === 1 ? "account" : "accounts"} accessible).`,
    };
  } catch (err) {
    const classified = classifyGbpError(err);
    return {
      ok: false,
      checkedAt,
      errorCode: classified.code,
      reconnectRequired: classified.reconnectRequired,
      message: classified.message,
    };
  }
}

async function gfetch<T>(b: Pick<Business, "id" | "gbpRefreshToken">, url: string, init: RequestInit = {}): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${await accessToken(b, attempt > 0)}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
      signal: init.signal ?? AbortSignal.timeout(10_000),
    });
    if (res.status === 401 && attempt === 0) continue; // token expired early: refresh once
    const data = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; status?: string } };
    if (!res.ok) {
      const msg = data.error?.message ?? `HTTP ${res.status}`;
      if (res.status === 403) throw new HttpError(502, `Google denied access: ${msg}. Make sure Business Profile API access is approved for this Google Cloud project.`);
      throw new HttpError(502, `Google: ${msg}`);
    }
    return data;
  }
  throw new HttpError(502, "Google: authentication failed");
}

const V4 = "https://mybusiness.googleapis.com/v4";
const locId = (b: Business) => b.gbpLocation!.replace(/^locations\//, "");
const v4Parent = (b: Business) => `${V4}/${b.gbpAccount}/locations/${locId(b)}`;

// ---------------------------------------------------------------- accounts & locations

export interface GbpLocation {
  account: string;
  accountName: string;
  location: string;
  title: string;
  address: string;
  placeId: string | null;
  mapsUri: string | null;
}

export async function listLocations(b: Pick<Business, "id" | "gbpRefreshToken">): Promise<GbpLocation[]> {
  const accounts = await gfetch<{ accounts?: { name: string; accountName?: string }[] }>(b, "https://mybusinessaccountmanagement.googleapis.com/v1/accounts?pageSize=20");
  const out: GbpLocation[] = [];
  for (const a of accounts.accounts ?? []) {
    let pageToken = "";
    do {
      const q = new URLSearchParams({ readMask: "name,title,storefrontAddress,metadata", pageSize: "100", ...(pageToken ? { pageToken } : {}) });
      const page = await gfetch<{
        locations?: {
          name: string;
          title?: string;
          storefrontAddress?: { addressLines?: string[]; locality?: string; postalCode?: string };
          metadata?: { placeId?: string; mapsUri?: string };
        }[];
        nextPageToken?: string;
      }>(b, `https://mybusinessbusinessinformation.googleapis.com/v1/${a.name}/locations?${q}`);
      for (const l of page.locations ?? []) {
        const addr = l.storefrontAddress;
        out.push({
          account: a.name,
          accountName: a.accountName ?? a.name,
          location: l.name,
          title: l.title ?? l.name,
          address: [...(addr?.addressLines ?? []), addr?.locality, addr?.postalCode].filter(Boolean).join(", "),
          placeId: l.metadata?.placeId ?? null,
          mapsUri: l.metadata?.mapsUri ?? null,
        });
      }
      pageToken = page.nextPageToken ?? "";
    } while (pageToken && out.length < 300);
  }
  return out;
}

export async function getLocationProfile(
  b: Pick<Business, "id" | "gbpRefreshToken" | "gbpLocation">,
): Promise<GbpLocationProfile> {
  if (!b.gbpLocation) throw new HttpError(400, "Select a Google Business Profile location first.");
  const q = new URLSearchParams({
    readMask: "name,title,storefrontAddress,phoneNumbers,websiteUri,categories,profile,regularHours,metadata",
  });
  const data = await gfetch<{
    name?: string;
    title?: string;
    storefrontAddress?: { addressLines?: string[]; locality?: string; postalCode?: string };
    phoneNumbers?: { primaryPhone?: string };
    websiteUri?: string;
    categories?: { primaryCategory?: { displayName?: string }; additionalCategories?: { displayName?: string }[] };
    profile?: { description?: string };
    regularHours?: { periods?: { openDay?: string }[] };
    metadata?: { placeId?: string; mapsUri?: string; newReviewUri?: string };
  }>(b, `https://mybusinessbusinessinformation.googleapis.com/v1/${b.gbpLocation}?${q}`);

  const addr = data.storefrontAddress;
  const periods = data.regularHours?.periods ?? [];
  const uniqueDays = new Set(periods.map((p) => p.openDay).filter(Boolean));
  return {
    location: data.name ?? b.gbpLocation,
    title: data.title ?? "",
    primaryCategory: data.categories?.primaryCategory?.displayName ?? null,
    additionalCategories: (data.categories?.additionalCategories ?? []).map((c) => c.displayName ?? "").filter(Boolean),
    phone: data.phoneNumbers?.primaryPhone ?? null,
    websiteUri: data.websiteUri ?? null,
    description: data.profile?.description ?? null,
    address: addr?.addressLines?.filter(Boolean).join(", ") || null,
    city: addr?.locality ?? null,
    pincode: addr?.postalCode ?? null,
    hasHours: uniqueDays.size > 0,
    hoursDaysCount: uniqueDays.size,
    placeId: data.metadata?.placeId ?? null,
    mapsUri: data.metadata?.mapsUri ?? null,
    newReviewUri: data.metadata?.newReviewUri ?? null,
  };
}

export async function updateLocationHours(
  b: Business,
  regularHours: { periods: GbpRegularPeriod[] },
  specialHours?: { specialHourPeriods: GbpSpecialPeriod[] },
): Promise<GbpResult> {
  if (!gbpConnected(b)) {
    console.log(
      `[google:mock] hours update for ${b.name}: ${regularHours.periods.length} regular periods, ${specialHours?.specialHourPeriods.length ?? 0} special periods`,
    );
    return { ok: true, provider: "mock" };
  }
  const fields = ["regularHours"];
  const body: Record<string, unknown> = { regularHours };
  if (specialHours) {
    fields.push("specialHours");
    body.specialHours = specialHours;
  }
  const q = new URLSearchParams({ updateMask: fields.join(",") });
  try {
    await gfetch(b, `https://mybusinessbusinessinformation.googleapis.com/v1/${b.gbpLocation}?${q}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
    return { ok: true, provider: "google" };
  } catch (e) {
    return { ok: false, provider: "google", error: (e as Error).message };
  }
}

export async function syncLocationServices(
  b: Business,
  serviceItems: GbpServiceItem[],
): Promise<GbpResult & { syncedCount: number }> {
  if (!gbpConnected(b)) {
    console.log(`[google:mock] services sync for ${b.name}: ${serviceItems.length} items`);
    return { ok: true, provider: "mock", syncedCount: serviceItems.length };
  }
  const q = new URLSearchParams({ updateMask: "serviceItems" });
  try {
    await gfetch(b, `https://mybusinessbusinessinformation.googleapis.com/v1/${b.gbpLocation}?${q}`, {
      method: "PATCH",
      body: JSON.stringify({ serviceItems }),
    });
    return { ok: true, provider: "google", syncedCount: serviceItems.length };
  } catch (e) {
    return { ok: false, provider: "google", syncedCount: 0, error: (e as Error).message };
  }
}

// ---------------------------------------------------------------- reviews

const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

export interface GbpReview {
  name: string;
  author: string;
  rating: number;
  text: string;
  createTime: string | null;
  reply: string | null;
}

export async function listReviews(b: Business, max = 200) {
  const out: GbpReview[] = [];
  let pageToken = "";
  let summary: { averageRating?: number; totalReviewCount?: number } = {};
  do {
    const q = new URLSearchParams({ pageSize: "50", orderBy: "updateTime desc", ...(pageToken ? { pageToken } : {}) });
    const page = await gfetch<{
      reviews?: { name: string; reviewer?: { displayName?: string; isAnonymous?: boolean }; starRating?: string; comment?: string; createTime?: string; reviewReply?: { comment?: string } }[];
      averageRating?: number;
      totalReviewCount?: number;
      nextPageToken?: string;
    }>(b, `${v4Parent(b)}/reviews?${q}`);
    summary = { averageRating: page.averageRating, totalReviewCount: page.totalReviewCount };
    for (const r of page.reviews ?? []) {
      out.push({
        name: r.name,
        author: r.reviewer?.isAnonymous ? "Google user" : (r.reviewer?.displayName ?? "Google user"),
        rating: STARS[r.starRating ?? ""] ?? 0,
        // Google adds "(Translated by Google)" blocks; keep the original text first
        text: (r.comment ?? "").split("\n\n(Original)\n").pop()!.trim(),
        createTime: r.createTime ?? null,
        reply: r.reviewReply?.comment ?? null,
      });
    }
    pageToken = page.nextPageToken ?? "";
  } while (pageToken && out.length < max);
  return { reviews: out, ...summary };
}

export async function replyToReview(b: Business, reviewName: string, comment: string) {
  return gfetch<{ comment: string }>(b, `${V4}/${reviewName}/reply`, { method: "PUT", body: JSON.stringify({ comment: comment.slice(0, 4000) }) });
}

// ---------------------------------------------------------------- Q&A

const QANDA_V1 = ["https:", "//mybusinessqanda.googleapis.com", "/v1"].join("");

export interface GbpQuestionItem {
  name: string;
  author: string;
  text: string;
  upvoteCount: number;
  createTime: string | null;
  topAnswer: string | null;
  topAnswerTime: string | null;
}

export async function listLocationQuestions(b: Business): Promise<GbpQuestionItem[]> {
  if (!gbpConnected(b)) return [];
  const q = new URLSearchParams({ pageSize: "50", answersPerQuestion: "1", orderBy: "updateTime desc" });
  const data = await gfetch<{
    questions?: Array<{
      name: string;
      author?: { displayName?: string };
      text?: string;
      upvoteCount?: number;
      createTime?: string;
      topAnswers?: Array<{ text?: string; updateTime?: string }>;
    }>;
  }>(b, `${QANDA_V1}/${b.gbpLocation}/questions?${q}`);

  return (data.questions ?? []).map((item) => ({
    name: item.name,
    author: item.author?.displayName ?? "Google user",
    text: (item.text ?? "").trim(),
    upvoteCount: item.upvoteCount ?? 0,
    createTime: item.createTime ?? null,
    topAnswer: item.topAnswers?.[0]?.text?.trim() ?? null,
    topAnswerTime: item.topAnswers?.[0]?.updateTime ?? null,
  }));
}

export async function upsertQuestionAnswer(b: Business, questionName: string | null, text: string): Promise<GbpResult> {
  if (!gbpConnected(b) || !questionName) {
    console.log(`[google:mock] Q&A answer for ${b.name}: ${text.slice(0, 120)}`);
    return { ok: true, provider: "mock" };
  }
  try {
    await gfetch(b, `${QANDA_V1}/${questionName}/answers:upsert`, {
      method: "POST",
      body: JSON.stringify({ answer: { text: text.slice(0, 4096) } }),
    });
    return { ok: true, provider: "google" };
  } catch (e) {
    return { ok: false, provider: "google", error: (e as Error).message };
  }
}

// ---------------------------------------------------------------- posts & photos

export interface GbpResult {
  ok: boolean;
  provider: string;
  error?: string;
}

export const googleBusiness = {
  async createPost(b: Business, postOrSummary: string | GbpPostPayloadInput, linkUrl?: string): Promise<GbpResult> {
    const input: GbpPostPayloadInput = typeof postOrSummary === "string" ? { summary: postOrSummary } : postOrSummary;
    const payload = buildGbpLocalPostPayload(input, linkUrl);
    if (!gbpConnected(b)) {
      console.log(`\n[google:mock] ${String(payload.topicType)} post for ${b.name}\n${input.summary}\n`);
      return { ok: true, provider: "mock" };
    }
    try {
      await gfetch(b, `${v4Parent(b)}/localPosts`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      return { ok: true, provider: "google" };
    } catch (e) {
      return { ok: false, provider: "google", error: (e as Error).message };
    }
  },
  async uploadPhoto(b: Business, url: string, category: string): Promise<GbpResult> {
    if (!gbpConnected(b)) {
      console.log(`[google:mock] photo for ${b.name} (${category}): ${url}`);
      return { ok: true, provider: "mock" };
    }
    if (!/^https:\/\//.test(url)) return { ok: false, provider: "google", error: "PUBLIC_API_URL must be a public https address so Google can download the photo" };
    try {
      await gfetch(b, `${v4Parent(b)}/media`, {
        method: "POST",
        body: JSON.stringify({ mediaFormat: "PHOTO", locationAssociation: { category: category === "TEAM" ? "TEAMS" : category }, sourceUrl: url }),
      });
      return { ok: true, provider: "google" };
    } catch (e) {
      return { ok: false, provider: "google", error: (e as Error).message };
    }
  },
};

// ---------------------------------------------------------------- insights

const METRICS = [
  "BUSINESS_IMPRESSIONS_DESKTOP_MAPS",
  "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH",
  "BUSINESS_IMPRESSIONS_MOBILE_MAPS",
  "BUSINESS_IMPRESSIONS_MOBILE_SEARCH",
  "CALL_CLICKS",
  "BUSINESS_DIRECTION_REQUESTS",
  "WEBSITE_CLICKS",
] as const;

export interface GbpDay {
  date: string;
  views: number;
  calls: number;
  directions: number;
  website: number;
}

/** Daily views (all impressions), calls, direction requests and website clicks between two YYYY-MM-DD dates. */
export async function dailyInsights(b: Business, from: string, to: string): Promise<GbpDay[]> {
  const q = new URLSearchParams();
  for (const m of METRICS) q.append("dailyMetrics", m);
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  q.set("dailyRange.start_date.year", String(fy));
  q.set("dailyRange.start_date.month", String(fm));
  q.set("dailyRange.start_date.day", String(fd));
  q.set("dailyRange.end_date.year", String(ty));
  q.set("dailyRange.end_date.month", String(tm));
  q.set("dailyRange.end_date.day", String(td));
  const data = await gfetch<{
    multiDailyMetricTimeSeries?: {
      dailyMetricTimeSeries?: { dailyMetric?: string; timeSeries?: { datedValues?: { date?: { year?: number; month?: number; day?: number }; value?: string | number }[] } }[];
    }[];
  }>(b, `https://businessprofileperformance.googleapis.com/v1/locations/${locId(b)}:fetchMultiDailyMetricsTimeSeries?${q}`);

  const days = new Map<string, GbpDay>();
  for (const group of data.multiDailyMetricTimeSeries ?? []) {
    for (const series of group.dailyMetricTimeSeries ?? []) {
      for (const dv of series.timeSeries?.datedValues ?? []) {
        if (!dv.date?.year) continue;
        const date = `${dv.date.year}-${String(dv.date.month).padStart(2, "0")}-${String(dv.date.day).padStart(2, "0")}`;
        const row = days.get(date) ?? { date, views: 0, calls: 0, directions: 0, website: 0 };
        const v = Number(dv.value ?? 0) || 0; // int64 values arrive as strings; missing = 0
        const m = series.dailyMetric ?? "";
        if (m.startsWith("BUSINESS_IMPRESSIONS")) row.views += v;
        else if (m === "CALL_CLICKS") row.calls += v;
        else if (m === "BUSINESS_DIRECTION_REQUESTS") row.directions += v;
        else if (m === "WEBSITE_CLICKS") row.website += v;
        days.set(date, row);
      }
    }
  }
  return [...days.values()].sort((a, c) => a.date.localeCompare(c.date));
}
