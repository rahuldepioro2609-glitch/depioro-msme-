import type { Business } from "@prisma/client";

/**
 * Google Business Profile publishing (posts + photos).
 * Test mode for now: items are logged and marked done. Live publishing needs the
 * Google Business Profile API (OAuth "business.manage" + Google's API access approval), planned as phase 2.
 */
export interface GbpResult {
  ok: boolean;
  provider: string;
  error?: string;
}

export const googleBusiness = {
  name: "mock",
  live: false,
  async createPost(b: Business, summary: string): Promise<GbpResult> {
    console.log(`\n[google:mock] post for ${b.name}\n${summary}\n`);
    return { ok: true, provider: "mock" };
  },
  async uploadPhoto(b: Business, url: string, category: string): Promise<GbpResult> {
    console.log(`[google:mock] photo for ${b.name} (${category}): ${url}`);
    return { ok: true, provider: "mock" };
  },
};
