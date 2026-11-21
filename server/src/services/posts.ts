import { config } from "../config.js";
import { prisma } from "../db.js";
import { publishPost, type SocialChannel } from "../providers/social.js";

/** Publish a saved post to its channels and record the results. */
export async function publishSocialPost(postId: string) {
  const post = await prisma.socialPost.findUniqueOrThrow({ where: { id: postId }, include: { business: true } });
  const caption = [post.caption, post.hashtags.join(" ")].filter(Boolean).join("\n\n");
  const imageUrl = post.imagePath ? `${config.publicApiUrl}${post.imagePath}` : null;
  const results = await publishPost(post.business, { caption, imageUrl }, post.channels as SocialChannel[]);
  const allOk = Object.values(results).every((r) => r.ok);
  return prisma.socialPost.update({
    where: { id: post.id },
    data: { status: allOk ? "PUBLISHED" : "FAILED", publishedAt: allOk ? new Date() : null, results: results as object },
  });
}

export async function publishDuePosts() {
  const due = await prisma.socialPost.findMany({ where: { status: "SCHEDULED", scheduledAt: { lte: new Date() } }, select: { id: true } });
  for (const p of due) await publishSocialPost(p.id);
  return due.length;
}
