import { config } from "../config.js";
import { prisma } from "../db.js";
import { extractFormatConfig, type SocialFormatConfig } from "../lib/socialFormats.js";
import {
  buildCombinedCaption,
  computeSocialRetryDecision,
  DEFAULT_SOCIAL_MAX_RETRIES,
  extractRetryMeta,
  selectChannelsToAttempt,
  type StoredSocialResults,
} from "../lib/socialPublishQueue.js";
import {
  publishFirstComment,
  publishPost,
  type ChannelResult,
  type SocialChannel,
} from "../providers/social.js";
import { agentConfig } from "./contentAgent.js";

/**
 * Publish a saved post to its target channels with:
 *  - Multi-format publishing (SINGLE_IMAGE, CAROUSEL, REEL) & automatic First-Comment posting
 *  - Partial-success idempotency (never re-posts a channel or first comment that already succeeded)
 *  - Exponential-backoff automatic retry scheduling (15m -> 60m -> 240m) on transient/rate-limit errors
 *  - Immediate failure + in-app alert on permanent auth/permission/media errors or exhausted retries
 */
export async function publishSocialPost(postId: string, opts?: { resetRetries?: boolean }) {
  const post = await prisma.socialPost.findUniqueOrThrow({ where: { id: postId }, include: { business: true } });
  const caption = buildCombinedCaption(post.caption, post.hashtags);
  const imageUrl = post.imagePath ? `${config.publicApiUrl}${post.imagePath}` : null;
  const requestedChannels = (post.channels as SocialChannel[]).filter(
    (c): c is SocialChannel => c === "FACEBOOK" || c === "INSTAGRAM",
  );

  const priorObj =
    post.results && typeof post.results === "object" ? (post.results as StoredSocialResults) : {};
  const priorMeta = extractRetryMeta(priorObj);
  const formatConfig: SocialFormatConfig = extractFormatConfig(priorObj);
  const currentRetryCount = opts?.resetRetries ? 0 : priorMeta.retryCount;

  const { toAttempt, alreadySucceeded } = selectChannelsToAttempt(requestedChannels, priorObj);
  const mergedResults: Record<string, ChannelResult & { skipped?: boolean }> = {};

  // Preserve previously succeeded channel refs so retries never double-post
  for (const ch of alreadySucceeded) {
    if (priorObj[ch]) mergedResults[ch] = priorObj[ch]!;
  }

  let runnable = [...toAttempt];
  const hasFormatMedia =
    (formatConfig.format === "CAROUSEL" && (formatConfig.carouselSlides?.length ?? 0) >= 2) ||
    (formatConfig.format === "REEL" && Boolean(formatConfig.reel?.videoUrl));

  if (!imageUrl && !hasFormatMedia && runnable.includes("INSTAGRAM")) {
    mergedResults.INSTAGRAM = {
      ok: false,
      skipped: true,
      provider: "-",
      error: "Skipped: no poster image yet",
    };
    runnable = runnable.filter((c) => c !== "INSTAGRAM");
  }

  if (runnable.length > 0) {
    const fresh = await publishPost(post.business, { caption, imageUrl, formatConfig }, runnable);
    Object.assign(mergedResults, fresh);
  }

  // Post scheduled first comment on newly succeeded channels (idempotent: skip if already posted)
  let updatedFormatConfig: SocialFormatConfig = formatConfig;
  if (formatConfig.firstComment?.enabled && formatConfig.firstComment.text) {
    const fc = formatConfig.firstComment;
    const fcResults = { ...(fc.results ?? {}) };
    for (const ch of requestedChannels) {
      const chRes = mergedResults[ch];
      if (!chRes?.ok || !chRes.ref) continue;
      if (!fc.channels.includes(ch)) continue;
      if (fcResults[ch]?.ok) continue;
      fcResults[ch] = await publishFirstComment(post.business, ch, chRes.ref, fc.text);
    }
    updatedFormatConfig = {
      ...formatConfig,
      firstComment: {
        ...fc,
        results: fcResults,
      },
    };
  }

  const now = new Date();
  const decision = computeSocialRetryDecision({
    results: mergedResults,
    currentRetryCount,
    maxRetries: DEFAULT_SOCIAL_MAX_RETRIES,
    now,
  });

  const storedPayload = {
    ...mergedResults,
    _meta: {
      retryCount: decision.nextRetryCount,
      maxRetries: DEFAULT_SOCIAL_MAX_RETRIES,
      nextRetryAt: decision.nextRetryAt ? decision.nextRetryAt.toISOString() : null,
      lastAttemptAt: now.toISOString(),
      lastErrorCode: decision.lastErrorCode,
      reconnectRequired: decision.reconnectRequired,
      retrying: decision.retryScheduled,
    },
    ...(updatedFormatConfig.format !== "SINGLE_IMAGE" || updatedFormatConfig.firstComment
      ? { _format: updatedFormatConfig }
      : {}),
  };

  const updated = await prisma.socialPost.update({
    where: { id: post.id },
    data: {
      status: decision.finalStatus,
      approval: post.approval === "PENDING" ? "APPROVED" : post.approval,
      publishedAt: decision.finalStatus === "PUBLISHED" ? now : null,
      scheduledAt: decision.retryScheduled && decision.nextRetryAt ? decision.nextRetryAt : post.scheduledAt,
      results: storedPayload as unknown as object,
    },
  });

  if (decision.finalStatus === "FAILED") {
    await prisma.notification.create({
      data: {
        businessId: post.businessId,
        type: decision.reconnectRequired ? "ERROR" : "WARNING",
        title: decision.reconnectRequired
          ? "Meta reconnect required for social publishing"
          : `Social post failed: ${post.headline.slice(0, 48)}`,
        body: decision.reconnectRequired
          ? "Your Facebook/Instagram token expired or lacks permissions. Reconnect in Marketing Settings and retry the post."
          : `Publishing failed after ${decision.nextRetryCount}/${DEFAULT_SOCIAL_MAX_RETRIES} retries. Open AI Post to inspect and retry.`,
        link: decision.reconnectRequired ? "/ai?tab=settings" : "/ai?tab=posts",
      },
    });
  }

  return updated;
}

/** Manually retry a failed or retrying post immediately or re-queue it into the scheduler. */
export async function retrySocialPost(businessId: string, postId: string, mode: "now" | "requeue" = "now") {
  const post = await prisma.socialPost.findFirst({ where: { id: postId, businessId } });
  if (!post) return null;

  if (mode === "requeue") {
    const priorObj =
      post.results && typeof post.results === "object" ? (post.results as StoredSocialResults) : {};
    const nextAt = new Date(Date.now() + 2 * 60_000);
    const nextResults: StoredSocialResults = {
      ...priorObj,
      _meta: {
        retryCount: 0,
        maxRetries: DEFAULT_SOCIAL_MAX_RETRIES,
        nextRetryAt: nextAt.toISOString(),
        lastAttemptAt: extractRetryMeta(priorObj).lastAttemptAt,
        lastErrorCode: null,
        reconnectRequired: false,
        retrying: true,
      },
    };
    return prisma.socialPost.update({
      where: { id: post.id },
      data: {
        status: "SCHEDULED",
        scheduledAt: nextAt,
        results: nextResults as unknown as object,
      },
    });
  }

  return publishSocialPost(post.id, { resetRetries: true });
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

/** Scheduled + agent + backoff-retry posts whose time has come: publish approved ones, skip rejected / unapproved. */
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
