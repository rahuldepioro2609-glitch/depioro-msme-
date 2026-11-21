import type { Business } from "@prisma/client";
import { config } from "../config.js";

/**
 * Facebook Page + Instagram publishing through the Meta Graph API.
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
}

const graph = (path: string) => `https://graph.facebook.com/${config.social.graphVersion}/${path}`;

async function postForm(url: string, params: Record<string, string>) {
  const res = await fetch(url, { method: "POST", body: new URLSearchParams(params) });
  const data = (await res.json().catch(() => ({}))) as { id?: string; post_id?: string; error?: { message?: string } };
  if (!res.ok || data.error) throw new Error(data.error?.message ?? `HTTP ${res.status}`);
  return data;
}

export function socialLive(b: Business) {
  return config.social.provider === "meta" && Boolean(b.metaAccessToken);
}

export async function publishPost(
  b: Business,
  post: { caption: string; imageUrl: string | null },
  channels: SocialChannel[],
): Promise<Record<string, ChannelResult>> {
  const results: Record<string, ChannelResult> = {};
  for (const ch of channels) {
    if (!socialLive(b)) {
      console.log(`\n[social:mock] ${ch} ← ${b.name}\n${post.caption}\n${post.imageUrl ?? "(no image)"}\n`);
      results[ch] = { ok: true, provider: "mock", ref: `mock-${ch.toLowerCase()}-${Date.now()}` };
      continue;
    }
    const token = b.metaAccessToken!;
    try {
      if (ch === "FACEBOOK") {
        if (!b.metaPageId) throw new Error("Facebook Page ID not set");
        const data = post.imageUrl
          ? await postForm(graph(`${b.metaPageId}/photos`), { url: post.imageUrl, caption: post.caption, access_token: token })
          : await postForm(graph(`${b.metaPageId}/feed`), { message: post.caption, access_token: token });
        results[ch] = { ok: true, provider: "meta", ref: data.post_id ?? data.id };
      } else {
        if (!b.metaIgUserId) throw new Error("Instagram account ID not set");
        if (!post.imageUrl) throw new Error("Instagram posts need a poster image");
        const media = await postForm(graph(`${b.metaIgUserId}/media`), { image_url: post.imageUrl, caption: post.caption, access_token: token });
        const published = await postForm(graph(`${b.metaIgUserId}/media_publish`), { creation_id: media.id!, access_token: token });
        results[ch] = { ok: true, provider: "meta", ref: published.id };
      }
    } catch (e) {
      results[ch] = { ok: false, provider: "meta", error: (e as Error).message };
    }
  }
  return results;
}
