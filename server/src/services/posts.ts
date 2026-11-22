import { config } from "../config.js";
import { prisma } from "../db.js";
import { publishPost, type ChannelResult, type SocialChannel } from "../providers/social.js";
import { agentConfig } from "./contentAgent.js";

/** Publish a saved post to its channels and record the results. */
export async function publishSocialPost(postId: string) {
  const post = await prisma.socialPost.findUniqueOrThrow({ where: { id: postId }, include: { business: true } });
  const caption = [post.caption, post.hashtags.join(" ")].filter(Boolean).join("\n\n");
  const imageUrl = post.imagePath ? `${config.publicApiUrl}${post.imagePath}` : null;
  let channels = post.channels as SocialChannel[];
  const results: Record<string, ChannelResult & { skipped?: boolean }> = {};
  // Instagram can't post without an image; the poster is made when the owner opens/approves the post
  if (!imageUrl && channels.includes("INSTAGRAM")) {
    results.INSTAGRAM = { ok: false, skipped: true, provider: "-", error: "Skipped: no poster image yet" };
    channels = channels.filter((c) => c !== "INSTAGRAM");
  }
  Object.assign(results, channels.length ? await publishPost(post.business, { caption, imageUrl }, channels) : {});
  const attempted = Object.values(results).filter((r) => !r.skipped);
  const allOk = attempted.length > 0 && attempted.every((r) => r.ok);
  return prisma.socialPost.update({
    where: { id: post.id },
    data: {
      status: allOk ? "PUBLISHED" : "FAILED",
      approval: post.approval === "PENDING" ? "APPROVED" : post.approval,
      publishedAt: allOk ? new Date() : null,
      results: results as object,
    },
  });
}

/** With auto-post on, an unreviewed agent post is approved this long before it goes out. */
export const AUTO_APPROVE_BEFORE_MS = 2 * 3600_000;

/** When the owner's review window closes for a pending agent post (null when auto-post is off). */
export const autoApproveAt = (scheduledAt: Date | null, autoPost: boolean) =>
  autoPost && scheduledAt ? new Date(scheduledAt.getTime() - AUTO_APPROVE_BEFORE_MS) : null;

/** Approve pending agent posts that are 2 hours (or less) away, for businesses with auto-post on. */
export async function autoApproveDuePosts() {
  const soon = new Date(Date.now() + AUTO_APPROVE_BEFORE_MS);
  const due = await prisma.socialPost.findMany({
    where: { source: "AGENT", status: "SCHEDULED", approval: "PENDING", scheduledAt: { lte: soon } },
    select: { id: true, businessId: true },
  });
  const autoPost = new Map<string, boolean>();
  let approved = 0;
  for (const p of due) {
    if (!autoPost.has(p.businessId)) autoPost.set(p.businessId, (await agentConfig(p.businessId)).autoPost);
    if (!autoPost.get(p.businessId)) continue;
    await prisma.socialPost.update({ where: { id: p.id }, data: { approval: "APPROVED" } });
    approved++;
  }
  return approved;
}

/** Scheduled + agent posts whose time has come: publish approved ones, skip rejected / unapproved. */
export async function publishDuePosts() {
  await autoApproveDuePosts();
  const due = await prisma.socialPost.findMany({ where: { status: "SCHEDULED", scheduledAt: { lte: new Date() } } });
  let published = 0;
  for (const p of due) {
    if (p.approval === "REJECTED") {
      await prisma.socialPost.update({ where: { id: p.id }, data: { status: "FAILED", results: { reason: "Rejected by owner" } } });
      continue;
    }
    if (p.approval === "PENDING" && !(await agentConfig(p.businessId)).autoPost) {
      await prisma.socialPost.update({ where: { id: p.id }, data: { status: "FAILED", results: { reason: "Not approved in time" } } });
      continue;
    }
    await publishSocialPost(p.id);
    published++;
  }
  return published;
}
