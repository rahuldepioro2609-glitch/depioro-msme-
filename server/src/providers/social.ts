import type { Business } from "@prisma/client";
import { config } from "../config.js";
import {
  classifyMetaError,
  decryptMetaToken,
  META_REQUIRED_SCOPES,
  type MetaDiscoveredPage,
  type MetaErrorCode,
} from "../lib/metaLifecycle.js";
import {
  generateMockChannelMetrics,
  type ChannelPostMetrics,
} from "../lib/socialAnalytics.js";
import {
  buildIgCarouselPayloads,
  buildIgReelPayload,
  resolvePublicMediaUrl,
  type FirstCommentResult,
  type SocialFormatConfig,
  type SocialMediaFormat,
} from "../lib/socialFormats.js";

/**
 * Facebook Page + Instagram publishing & Meta Graph OAuth through the Meta Graph API.
 * - All stored `Business.metaAccessToken` values are decrypted via AES-256-GCM (`decryptMetaToken`)
 *   just-in-time before outbound Graph requests (SEC-01).
 * - Facebook: POST /{page-id}/photos (url + caption), or /{page-id}/feed for text-only posts
 * - Instagram: POST /{ig-user-id}/media (image_url + caption) → POST /{ig-user-id}/media_publish
 * Instagram needs an image at a public URL, so PUBLIC_API_URL must be reachable from the internet.
 */
export type SocialChannel = "FACEBOOK" | "INSTAGRAM";
export interface ChannelResult {
  ok: boolean;
  provider: string;
  ref?: string;
  error?: string;
  errorCode?: MetaErrorCode;
  reconnectRequired?: boolean;
}

export interface MetaTokenHealthResult {
  ok: boolean;
  valid: boolean;
  provider: string;
  accountName: string | null;
  expiresAt: string | null;
  scopes: string[];
  code?: MetaErrorCode;
  reconnectRequired: boolean;
  wasPlaintext: boolean;
  message: string;
}

const META_TIMEOUT_MS = 10_000;
const graph = (path: string) => `https://graph.facebook.com/${config.social.graphVersion}/${path}`;

interface GraphErrorShape {
  message?: string;
  code?: number;
  error_subcode?: number;
}

class MetaGraphError extends Error {
  graphCode?: number;
  constructor(message: string, graphCode?: number) {
    super(message);
    this.name = "MetaGraphError";
    this.graphCode = graphCode;
  }
}

async function graphFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(META_TIMEOUT_MS),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: GraphErrorShape };
  if (!res.ok || data?.error) {
    throw new MetaGraphError(data?.error?.message ?? `HTTP ${res.status}`, data?.error?.code);
  }
  return data;
}

async function postForm(url: string, params: Record<string, string>) {
  return graphFetch<{ id?: string; post_id?: string }>(url, {
    method: "POST",
    body: new URLSearchParams(params),
  });
}

export function metaOAuthConfigured(): boolean {
  return Boolean(config.social.metaAppId && config.social.metaAppSecret);
}

export function metaOAuthRedirectUri(): string {
  return config.social.metaRedirectUri || `${config.publicApiUrl}/api/meta-social/oauth/callback`;
}

export function buildMetaOAuthUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: config.social.metaAppId,
    redirect_uri: metaOAuthRedirectUri(),
    state,
    scope: META_REQUIRED_SCOPES.join(","),
    response_type: "code",
  });
  return `https://www.facebook.com/${config.social.graphVersion}/dialog/oauth?${params.toString()}`;
}

/** Exchanges an OAuth authorization code for a 60-day long-lived Meta user access token. */
export async function exchangeMetaCodeForLongLivedToken(code: string): Promise<{
  accessToken: string;
  expiresInSec: number | null;
}> {
  const shortParams = new URLSearchParams({
    client_id: config.social.metaAppId,
    client_secret: config.social.metaAppSecret,
    redirect_uri: metaOAuthRedirectUri(),
    code,
  });
  const shortRes = await graphFetch<{ access_token?: string; expires_in?: number }>(
    `${graph("oauth/access_token")}?${shortParams.toString()}`,
  );
  if (!shortRes.access_token) throw new Error("Meta OAuth did not return an access token");

  try {
    const longParams = new URLSearchParams({
      grant_type: "fb_exchange_token",
      client_id: config.social.metaAppId,
      client_secret: config.social.metaAppSecret,
      fb_exchange_token: shortRes.access_token,
    });
    const longRes = await graphFetch<{ access_token?: string; expires_in?: number }>(
      `${graph("oauth/access_token")}?${longParams.toString()}`,
    );
    if (longRes.access_token) {
      return {
        accessToken: longRes.access_token,
        expiresInSec: longRes.expires_in ?? 60 * 86_400,
      };
    }
  } catch {
    // Fall back to short-lived token if long-lived exchange is unavailable for this app tier.
  }

  return {
    accessToken: shortRes.access_token,
    expiresInSec: shortRes.expires_in ?? null,
  };
}

export function socialLive(b: Pick<Business, "metaAccessToken">): boolean {
  return config.social.provider === "meta" && Boolean(b.metaAccessToken);
}

/** Verifies Meta token health & permissions against Meta Graph API (or returns mock diagnostics). */
export async function verifyMetaTokenHealth(
  b: Pick<Business, "id" | "name" | "metaAccessToken" | "metaPageId" | "metaIgUserId">,
): Promise<MetaTokenHealthResult> {
  const { token, wasPlaintext } = decryptMetaToken(b.metaAccessToken);

  if (!token) {
    return {
      ok: false,
      valid: false,
      provider: config.social.provider,
      accountName: null,
      expiresAt: null,
      scopes: [],
      reconnectRequired: true,
      wasPlaintext: false,
      message: "No Meta access token saved for this workspace.",
    };
  }

  if (config.social.provider !== "meta") {
    return {
      ok: true,
      valid: true,
      provider: "mock",
      accountName: b.name,
      expiresAt: null,
      scopes: [...META_REQUIRED_SCOPES],
      reconnectRequired: false,
      wasPlaintext,
      message: "Token is stored and encrypted. Server is running in mock mode (SOCIAL_PROVIDER=mock).",
    };
  }

  try {
    const meUrl = `${graph("me")}?${new URLSearchParams({ fields: "id,name", access_token: token }).toString()}`;
    const me = await graphFetch<{ id?: string; name?: string }>(meUrl);

    let expiresAt: string | null = null;
    let scopes: string[] = [];

    if (metaOAuthConfigured()) {
      try {
        const appToken = `${config.social.metaAppId}|${config.social.metaAppSecret}`;
        const debugUrl = `${graph("debug_token")}?${new URLSearchParams({ input_token: token, access_token: appToken }).toString()}`;
        const dbg = await graphFetch<{
          data?: { is_valid?: boolean; expires_at?: number; scopes?: string[] };
        }>(debugUrl);
        if (dbg.data?.expires_at && dbg.data.expires_at > 0) {
          expiresAt = new Date(dbg.data.expires_at * 1000).toISOString();
        }
        if (Array.isArray(dbg.data?.scopes)) {
          scopes = dbg.data.scopes;
        }
      } catch {
        // debug_token is best-effort enrichment
      }
    }

    return {
      ok: true,
      valid: true,
      provider: "meta",
      accountName: me.name ?? null,
      expiresAt,
      scopes,
      reconnectRequired: false,
      wasPlaintext,
      message: me.name ? `Verified Meta connection for ${me.name}.` : "Verified Meta access token.",
    };
  } catch (err) {
    const graphCode = err instanceof MetaGraphError ? err.graphCode : null;
    const classified = classifyMetaError(err, graphCode);
    return {
      ok: false,
      valid: false,
      provider: "meta",
      accountName: null,
      expiresAt: null,
      scopes: [],
      code: classified.code,
      reconnectRequired: classified.reconnectRequired,
      wasPlaintext,
      message: classified.message,
    };
  }
}

/** Discovers Facebook Pages & linked Instagram Business Accounts for a connected Meta token. */
export async function listMetaPagesWithIg(
  b: Pick<Business, "name" | "category" | "metaAccessToken" | "metaPageId" | "metaIgUserId">,
): Promise<{ provider: string; pages: MetaDiscoveredPage[] }> {
  const { token } = decryptMetaToken(b.metaAccessToken);
  if (!token) {
    return { provider: config.social.provider, pages: [] };
  }

  if (config.social.provider !== "meta") {
    const slug = b.name.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 18) || "localshop";
    return {
      provider: "mock",
      pages: [
        {
          pageId: b.metaPageId || "104200998877661",
          pageName: `${b.name} Official`,
          category: b.category || "Local Business",
          igUserId: b.metaIgUserId || "17841405998877661",
          igUsername: `${slug}_official`,
          igName: b.name,
          igFollowersCount: 1240,
        },
      ],
    };
  }

  const params = new URLSearchParams({
    fields: "id,name,category,access_token,instagram_business_account{id,username,name,followers_count}",
    limit: "50",
    access_token: token,
  });
  const res = await graphFetch<{
    data?: Array<{
      id: string;
      name: string;
      category?: string;
      access_token?: string;
      instagram_business_account?: {
        id: string;
        username?: string;
        name?: string;
        followers_count?: number;
      };
    }>;
  }>(`${graph("me/accounts")}?${params.toString()}`);

  const pages: MetaDiscoveredPage[] = (res.data ?? []).map((p) => ({
    pageId: p.id,
    pageName: p.name,
    category: p.category || "Business Page",
    pageAccessToken: p.access_token,
    igUserId: p.instagram_business_account?.id ?? null,
    igUsername: p.instagram_business_account?.username ?? null,
    igName: p.instagram_business_account?.name ?? null,
    igFollowersCount: p.instagram_business_account?.followers_count ?? null,
  }));

  return { provider: "meta", pages };
}

export async function publishPost(
  b: Business,
  post: { caption: string; imageUrl: string | null; formatConfig?: SocialFormatConfig },
  channels: SocialChannel[],
): Promise<Record<string, ChannelResult>> {
  const results: Record<string, ChannelResult> = {};
  const { token } = decryptMetaToken(b.metaAccessToken);
  const fmt = post.formatConfig?.format ?? "SINGLE_IMAGE";

  for (const ch of channels) {
    if (!socialLive(b) || !token) {
      const formatLabel =
        fmt === "CAROUSEL"
          ? `CAROUSEL (${post.formatConfig?.carouselSlides?.length ?? 0} slides)`
          : fmt === "REEL"
            ? `REEL (${post.formatConfig?.reel?.durationSec ?? 0}s)`
            : "SINGLE_IMAGE";
      console.log(
        `\n[social:mock] ${ch} [${formatLabel}] ← ${b.name}\n${post.caption}\n${post.imageUrl ?? "(no image)"}\n`,
      );
      results[ch] = {
        ok: true,
        provider: "mock",
        ref: `mock-${ch.toLowerCase()}-${fmt.toLowerCase()}-${Date.now()}`,
      };
      continue;
    }
    try {
      if (ch === "FACEBOOK") {
        if (!b.metaPageId) throw new Error("Facebook Page ID not set");

        if (fmt === "CAROUSEL" && (post.formatConfig?.carouselSlides?.length ?? 0) >= 2) {
          const mediaFbids: string[] = [];
          for (const slide of post.formatConfig!.carouselSlides!) {
            const uploaded = await postForm(graph(`${b.metaPageId}/photos`), {
              url: resolvePublicMediaUrl(slide.imageUrl, config.publicApiUrl),
              published: "false",
              access_token: token,
            });
            if (uploaded.id) mediaFbids.push(uploaded.id);
          }
          const feedParams: Record<string, string> = {
            message: post.caption,
            access_token: token,
          };
          mediaFbids.forEach((fbid, idx) => {
            feedParams[`attached_media[${idx}]`] = JSON.stringify({ media_fbid: fbid });
          });
          const data = await postForm(graph(`${b.metaPageId}/feed`), feedParams);
          results[ch] = { ok: true, provider: "meta", ref: data.post_id ?? data.id };
        } else if (fmt === "REEL" && post.formatConfig?.reel?.videoUrl) {
          const data = await postForm(graph(`${b.metaPageId}/videos`), {
            file_url: resolvePublicMediaUrl(post.formatConfig.reel.videoUrl, config.publicApiUrl),
            description: post.caption,
            access_token: token,
          });
          results[ch] = { ok: true, provider: "meta", ref: data.id };
        } else {
          const data = post.imageUrl
            ? await postForm(graph(`${b.metaPageId}/photos`), {
                url: post.imageUrl,
                caption: post.caption,
                access_token: token,
              })
            : await postForm(graph(`${b.metaPageId}/feed`), {
                message: post.caption,
                access_token: token,
              });
          results[ch] = { ok: true, provider: "meta", ref: data.post_id ?? data.id };
        }
      } else {
        if (!b.metaIgUserId) throw new Error("Instagram account ID not set");

        if (fmt === "CAROUSEL" && (post.formatConfig?.carouselSlides?.length ?? 0) >= 2) {
          const { childrenParams, parentCaption } = buildIgCarouselPayloads(
            post.formatConfig!.carouselSlides!,
            post.caption,
            config.publicApiUrl,
          );
          const childIds: string[] = [];
          for (const child of childrenParams) {
            const c = await postForm(graph(`${b.metaIgUserId}/media`), {
              ...child,
              access_token: token,
            });
            if (c.id) childIds.push(c.id);
          }
          const parent = await postForm(graph(`${b.metaIgUserId}/media`), {
            media_type: "CAROUSEL",
            children: childIds.join(","),
            caption: parentCaption,
            access_token: token,
          });
          const published = await postForm(graph(`${b.metaIgUserId}/media_publish`), {
            creation_id: parent.id!,
            access_token: token,
          });
          results[ch] = { ok: true, provider: "meta", ref: published.id };
        } else if (fmt === "REEL" && post.formatConfig?.reel?.videoUrl) {
          const reelParams = buildIgReelPayload(
            post.formatConfig.reel,
            post.caption,
            config.publicApiUrl,
          );
          const container = await postForm(graph(`${b.metaIgUserId}/media`), {
            ...reelParams,
            access_token: token,
          });
          const published = await postForm(graph(`${b.metaIgUserId}/media_publish`), {
            creation_id: container.id!,
            access_token: token,
          });
          results[ch] = { ok: true, provider: "meta", ref: published.id };
        } else {
          if (!post.imageUrl) throw new Error("Instagram posts need a poster image");
          const media = await postForm(graph(`${b.metaIgUserId}/media`), {
            image_url: post.imageUrl,
            caption: post.caption,
            access_token: token,
          });
          const published = await postForm(graph(`${b.metaIgUserId}/media_publish`), {
            creation_id: media.id!,
            access_token: token,
          });
          results[ch] = { ok: true, provider: "meta", ref: published.id };
        }
      }
    } catch (e) {
      const graphCode = e instanceof MetaGraphError ? e.graphCode : null;
      const classified = classifyMetaError(e, graphCode);
      results[ch] = {
        ok: false,
        provider: "meta",
        error: classified.message,
        errorCode: classified.code,
        reconnectRequired: classified.reconnectRequired,
      };
    }
  }
  return results;
}

/** Publishes a scheduled first comment onto a newly published Facebook or Instagram post. */
export async function publishFirstComment(
  b: Business,
  channel: SocialChannel,
  postRef: string,
  commentText: string,
): Promise<FirstCommentResult> {
  const { token } = decryptMetaToken(b.metaAccessToken);
  const nowIso = new Date().toISOString();

  if (!socialLive(b) || !token) {
    console.log(`\n[social:mock:comment] ${channel} (${postRef}) ← ${commentText}\n`);
    return {
      ok: true,
      provider: "mock",
      ref: `mock-comment-${channel.toLowerCase()}-${Date.now()}`,
      postedAt: nowIso,
    };
  }

  try {
    const res = await postForm(graph(`${postRef}/comments`), {
      message: commentText,
      access_token: token,
    });
    return {
      ok: true,
      provider: "meta",
      ref: res.id,
      postedAt: nowIso,
    };
  } catch (e) {
    const graphCode = e instanceof MetaGraphError ? e.graphCode : null;
    const classified = classifyMetaError(e, graphCode);
    return {
      ok: false,
      provider: "meta",
      error: classified.message,
      postedAt: nowIso,
    };
  }
}

export interface FetchedMetaComment {
  externalId: string;
  authorName: string;
  text: string;
  createdAt: string;
}

/** Fetches recent comments on a Facebook or Instagram post (with realistic mock data in mock mode). */
export async function fetchMetaPostComments(
  b: Pick<Business, "name" | "city" | "metaAccessToken">,
  channel: SocialChannel,
  postRef: string,
  postHeadline: string,
): Promise<{ provider: string; comments: FetchedMetaComment[] }> {
  const { token } = decryptMetaToken(b.metaAccessToken);

  if (!socialLive(b) || !token) {
    const city = b.city || "Indore";
    const now = Date.now();
    const key = postRef.slice(-8) || "demo";
    const mockComments: FetchedMetaComment[] =
      channel === "INSTAGRAM"
        ? [
            {
              externalId: `mock-ig-${key}-1`,
              authorName: "Priya Sharma",
              text: `Ye "${postHeadline.slice(0, 28)}" kitne ka hai? Price please & WhatsApp number!`,
              createdAt: new Date(now - 35 * 60_000).toISOString(),
            },
            {
              externalId: `mock-ig-${key}-2`,
              authorName: "Rohan Patidar",
              text: `Bahut accha collection hai ${b.name}! Loved the quality.`,
              createdAt: new Date(now - 2 * 3600_000).toISOString(),
            },
          ]
        : [
            {
              externalId: `mock-fb-${key}-1`,
              authorName: "Amit Verma",
              text: `Home delivery available in ${city}? Shop timing aur address share kijiye.`,
              createdAt: new Date(now - 55 * 60_000).toISOString(),
            },
          ];
    return { provider: "mock", comments: mockComments };
  }

  const fields = channel === "INSTAGRAM" ? "id,text,username,timestamp" : "id,message,from,created_time";
  const params = new URLSearchParams({ fields, limit: "25", access_token: token });
  const res = await graphFetch<{
    data?: Array<{
      id: string;
      text?: string;
      message?: string;
      username?: string;
      from?: { name?: string };
      timestamp?: string;
      created_time?: string;
    }>;
  }>(`${graph(`${postRef}/comments`)}?${params.toString()}`);

  const comments: FetchedMetaComment[] = (res.data ?? [])
    .map((c) => ({
      externalId: c.id,
      authorName: c.username || c.from?.name || "Customer",
      text: (c.text ?? c.message ?? "").trim(),
      createdAt: c.timestamp || c.created_time || new Date().toISOString(),
    }))
    .filter((c) => Boolean(c.text));

  return { provider: "meta", comments };
}

/** Replies to a Facebook or Instagram comment via Meta Graph API (or mock mode). */
export async function replyToMetaComment(
  b: Pick<Business, "metaAccessToken">,
  channel: SocialChannel,
  commentExternalId: string,
  replyText: string,
): Promise<{ ok: boolean; provider: string; ref?: string; error?: string }> {
  const { token } = decryptMetaToken(b.metaAccessToken);

  if (!socialLive(b) || !token) {
    console.log(`\n[social:mock:reply] ${channel} (${commentExternalId}) ← ${replyText}\n`);
    return { ok: true, provider: "mock", ref: `mock-reply-${channel.toLowerCase()}-${Date.now()}` };
  }

  try {
    const endpoint = channel === "INSTAGRAM" ? `${commentExternalId}/replies` : `${commentExternalId}/comments`;
    const res = await postForm(graph(endpoint), {
      message: replyText,
      access_token: token,
    });
    return { ok: true, provider: "meta", ref: res.id };
  } catch (e) {
    const graphCode = e instanceof MetaGraphError ? e.graphCode : null;
    const classified = classifyMetaError(e, graphCode);
    return { ok: false, provider: "meta", error: classified.message };
  }
}

/** Fetches per-post reach, impressions, likes, comments, shares, and saves from Meta Graph API (or mock). */
export async function fetchMetaPostInsights(
  b: Pick<Business, "metaAccessToken">,
  channel: SocialChannel,
  postRef: string,
  format: SocialMediaFormat = "SINGLE_IMAGE",
): Promise<ChannelPostMetrics> {
  const { token } = decryptMetaToken(b.metaAccessToken);
  const nowIso = new Date().toISOString();

  if (!socialLive(b) || !token) {
    return generateMockChannelMetrics(`${postRef}:${channel}`, channel, format, nowIso);
  }

  if (channel === "INSTAGRAM") {
    const params = new URLSearchParams({
      metric: "reach,impressions,likes,comments,shares,saved",
      access_token: token,
    });
    const res = await graphFetch<{
      data?: Array<{ name?: string; values?: Array<{ value?: number }> }>;
    }>(`${graph(`${postRef}/insights`)}?${params.toString()}`);

    const map = new Map<string, number>();
    for (const item of res.data ?? []) {
      if (item.name) map.set(item.name, Number(item.values?.[0]?.value ?? 0));
    }
    const reach = Math.max(0, Math.round(map.get("reach") ?? 0));
    const impressions = Math.max(reach, Math.round(map.get("impressions") ?? reach));
    return {
      reach,
      impressions,
      likes: Math.max(0, Math.round(map.get("likes") ?? 0)),
      comments: Math.max(0, Math.round(map.get("comments") ?? 0)),
      shares: Math.max(0, Math.round(map.get("shares") ?? 0)),
      saves: Math.max(0, Math.round(map.get("saved") ?? 0)),
      syncedAt: nowIso,
      provider: "meta",
    };
  }

  const params = new URLSearchParams({
    fields:
      "shares,likes.summary(true),comments.summary(true),insights.metric(post_impressions_unique,post_impressions)",
    access_token: token,
  });
  const res = await graphFetch<{
    shares?: { count?: number };
    likes?: { summary?: { total_count?: number } };
    comments?: { summary?: { total_count?: number } };
    insights?: { data?: Array<{ name?: string; values?: Array<{ value?: number }> }> };
  }>(`${graph(postRef)}?${params.toString()}`);

  const insightMap = new Map<string, number>();
  for (const item of res.insights?.data ?? []) {
    if (item.name) insightMap.set(item.name, Number(item.values?.[0]?.value ?? 0));
  }
  const reach = Math.max(0, Math.round(insightMap.get("post_impressions_unique") ?? 0));
  const impressions = Math.max(reach, Math.round(insightMap.get("post_impressions") ?? reach));
  return {
    reach,
    impressions,
    likes: Math.max(0, Math.round(res.likes?.summary?.total_count ?? 0)),
    comments: Math.max(0, Math.round(res.comments?.summary?.total_count ?? 0)),
    shares: Math.max(0, Math.round(res.shares?.count ?? 0)),
    saves: 0,
    syncedAt: nowIso,
    provider: "meta",
  };
}
