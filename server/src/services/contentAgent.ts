import type { Business, SocialPost } from "@prisma/client";
import { aiLive } from "../config.js";
import { prisma } from "../db.js";
import { FESTIVALS } from "../lib/festivals.js";
import { generatePosts, type Lang, type PostRequest } from "./ai.js";
import { listRules } from "./automation.js";
import { istDate } from "./dailyReport.js";

/**
 * AI content agent: keeps one planned social post for each of the next few days.
 * Posts start as PENDING approval; approved (or, with autoPost, unreviewed) posts are published at the set hour.
 */
export interface AgentConfig {
  enabled: boolean;
  hour: number;
  daysAhead: number;
  autoPost: boolean;
  channels: ("FACEBOOK" | "INSTAGRAM")[];
}

export const istAt = (date: string, hour: number) => new Date(`${date}T${String(hour).padStart(2, "0")}:00:00+05:30`);
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);

export async function agentConfig(businessId: string): Promise<AgentConfig> {
  const rule = (await listRules(businessId)).find((r) => r.type === "CONTENT_AGENT")!;
  const c = rule.config as Partial<AgentConfig>;
  return {
    enabled: rule.enabled,
    hour: Number(c.hour ?? 11),
    daysAhead: Number(c.daysAhead ?? 3),
    autoPost: c.autoPost !== false,
    channels: c.channels?.length ? c.channels : ["FACEBOOK", "INSTAGRAM"],
  };
}

// what to post on days without a festival
const ROTATION: PostRequest["kind"][] = ["PRODUCT", "GREETING", "TIP"];

export async function generateAgentPost(b: Business, date: string, cfg: AgentConfig): Promise<SocialPost> {
  const fest = FESTIVALS.find((f) => f.date === date);
  const day = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86400_000);
  const kind: PostRequest["kind"] = fest ? "FESTIVAL" : ROTATION[day % ROTATION.length];
  let products: PostRequest["products"] = [];
  if (kind === "PRODUCT") {
    const all = await prisma.product.findMany({ where: { businessId: b.id, active: true, showInStore: true }, orderBy: { name: "asc" } });
    const p = all.length ? all[day % all.length] : null;
    if (p) products = [{ name: p.name, price: b.gstin ? Math.round(p.price * (1 + p.gstRate / 100)) : p.price, mrp: p.mrp }];
  }
  const language = (["hinglish", "hindi", "english"].includes(b.aiLanguage) ? b.aiLanguage : "hinglish") as Lang;
  const live = aiLive();
  const ideas = await generatePosts(b, {
    kind: products.length || kind !== "PRODUCT" ? kind : "GREETING",
    occasion: fest?.name ?? null,
    topic: fest?.idea ?? (kind === "TIP" ? "A helpful tip for customers related to what we sell" : null),
    products,
    language,
    count: live ? 1 : 3,
    forDate: date,
  });
  // test-mode templates return several styles; pick one that matches the day
  const idea = live ? ideas[0] : ideas[{ FESTIVAL: 0, PRODUCT: 1, GREETING: 2, TIP: 2, OFFER: 1, OTHER: 2 }[kind]] ?? ideas[0];
  return prisma.socialPost.create({
    data: {
      businessId: b.id,
      kind,
      occasion: fest?.name ?? (products[0]?.name ?? null),
      language,
      caption: idea.caption,
      hashtags: idea.hashtags,
      headline: idea.headline,
      subtext: idea.subtext,
      badge: idea.badge || null,
      theme: fest?.theme ?? idea.theme,
      source: "AGENT",
      approval: "PENDING",
      status: "SCHEDULED",
      forDate: date,
      scheduledAt: istAt(date, cfg.hour),
      channels: cfg.channels,
    },
  });
}

/** Make sure each of the next `daysAhead` days has a (non-rejected) agent post. Returns how many were created. */
export async function ensureAgentPosts(b: Business): Promise<number> {
  const cfg = await agentConfig(b.id);
  if (!cfg.enabled) return 0;
  const today = istDate();
  let created = 0;
  for (let i = 0; i < cfg.daysAhead; i++) {
    const date = addDays(today, i);
    if (i === 0 && Date.now() > istAt(date, cfg.hour).getTime()) continue; // today's slot already passed
    const exists = await prisma.socialPost.findFirst({ where: { businessId: b.id, source: "AGENT", forDate: date, approval: { not: "REJECTED" } } });
    if (exists) continue;
    await generateAgentPost(b, date, cfg);
    created++;
  }
  return created;
}

/** Reject a planned post and immediately plan a fresh one for the same day. */
export async function rejectAgentPost(b: Business, post: SocialPost) {
  await prisma.socialPost.update({ where: { id: post.id }, data: { approval: "REJECTED", status: "FAILED", results: { reason: "Rejected by owner" } } });
  if (post.source !== "AGENT" || !post.forDate || (post.scheduledAt && post.scheduledAt.getTime() < Date.now())) return null;
  return generateAgentPost(b, post.forDate, await agentConfig(b.id));
}

/** One calendar status per day of a month: GENERATED | APPROVED | POSTED | NOT_POSTED. */
export async function calendarMonth(businessId: string, month: string) {
  const from = new Date(`${month}-01T00:00:00+05:30`);
  const to = new Date(new Date(from).setUTCMonth(from.getUTCMonth() + 1));
  const posts = await prisma.socialPost.findMany({
    where: {
      businessId,
      OR: [{ forDate: { startsWith: month } }, { publishedAt: { gte: from, lt: to } }, { scheduledAt: { gte: from, lt: to } }],
    },
    orderBy: { createdAt: "asc" },
  });
  const rank = { POSTED: 4, APPROVED: 3, GENERATED: 2, NOT_POSTED: 1 } as const;
  const days: Record<string, { status: keyof typeof rank; postId: string; headline: string }> = {};
  for (const p of posts) {
    const date = p.forDate ?? istDate(p.publishedAt ?? p.scheduledAt ?? p.createdAt);
    if (!date.startsWith(month)) continue;
    const status: keyof typeof rank =
      p.status === "PUBLISHED" ? "POSTED" : p.status === "FAILED" ? "NOT_POSTED" : p.approval === "APPROVED" ? "APPROVED" : p.approval === "PENDING" ? "GENERATED" : "NOT_POSTED";
    if (!days[date] || rank[status] > rank[days[date].status]) days[date] = { status, postId: p.id, headline: p.headline };
  }
  return days;
}
