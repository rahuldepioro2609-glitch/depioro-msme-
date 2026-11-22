import type { Business } from "@prisma/client";
import { prisma } from "../db.js";
import { HttpError } from "../lib/http.js";
import { gbpConnected, listReviews, replyToReview } from "../providers/googleBusiness.js";
import { placeDetails, placesEnabled } from "../providers/places.js";
import { reviewReplies, type Lang } from "./ai.js";

/** Share of tracked reviews that have a reply (null when there are none). */
export async function replyRate(businessId: string): Promise<number | null> {
  const [total, replied] = await Promise.all([
    prisma.googleReview.count({ where: { businessId } }),
    prisma.googleReview.count({ where: { businessId, replyStatus: "REPLIED" } }),
  ]);
  return total ? replied / total : null;
}

/**
 * Pull the latest reviews from Google into the inbox (the Places API returns up to 5).
 * Also stores the shop's map location and category for competitor/keyword checks.
 */
export async function syncGoogle(b: Business) {
  if (!placesEnabled()) throw new HttpError(400, "Add GOOGLE_PLACES_API_KEY on the server to sync reviews from Google. You can add reviews manually meanwhile.");
  if (!b.googlePlaceId) throw new HttpError(400, "First find your business in the Google Score tab");
  const details = await placeDetails(b.googlePlaceId);
  await prisma.business.update({
    where: { id: b.id },
    data: { googleLat: details.place.lat, googleLng: details.place.lng, googleCategory: details.place.category, googleMapsUrl: details.place.mapsUrl },
  });
  let added = 0;
  for (const r of details.reviews) {
    const existing = await prisma.googleReview.findUnique({ where: { businessId_externalKey: { businessId: b.id, externalKey: r.key } } });
    if (existing) continue;
    await prisma.googleReview.create({
      data: {
        businessId: b.id,
        source: "GOOGLE",
        externalKey: r.key,
        author: r.author,
        rating: Math.round(r.rating),
        text: r.text,
        reviewedAt: r.publishTime ? new Date(r.publishTime) : null,
        reviewUrl: r.url,
      },
    });
    added++;
  }
  return { added, details };
}

/**
 * Bring reviews into the inbox: from the connected Google Business Profile (all reviews, with replies),
 * otherwise from the Places API (latest 5).
 */
export async function syncReviews(b: Business): Promise<{ added: number; updated: number; source: "gbp" | "places" }> {
  if (!gbpConnected(b)) {
    const { added } = await syncGoogle(b);
    return { added, updated: 0, source: "places" };
  }
  const { reviews } = await listReviews(b);
  let added = 0;
  let updated = 0;
  for (const r of reviews) {
    const existing = await prisma.googleReview.findUnique({ where: { businessId_externalKey: { businessId: b.id, externalKey: r.name } } });
    if (!existing) {
      await prisma.googleReview.create({
        data: {
          businessId: b.id,
          source: "GOOGLE",
          externalKey: r.name,
          googleName: r.name,
          author: r.author,
          rating: r.rating || 5,
          text: r.text,
          reviewedAt: r.createTime ? new Date(r.createTime) : null,
          reviewUrl: b.googleMapsUrl,
          reply: r.reply,
          replyStatus: r.reply ? "REPLIED" : "PENDING",
          repliedAt: r.reply ? new Date() : null,
        },
      });
      added++;
    } else if (r.reply && existing.replyStatus !== "REPLIED") {
      // replied directly on Google
      await prisma.googleReview.update({ where: { id: existing.id }, data: { reply: r.reply, replyStatus: "REPLIED", repliedAt: new Date() } });
      updated++;
    }
  }
  return { added, updated, source: "gbp" };
}

/** Post a reply on Google for a review in the inbox and mark it replied. */
export async function postReplyToGoogle(b: Business, reviewId: string, reply: string) {
  const r = await prisma.googleReview.findFirst({ where: { id: reviewId, businessId: b.id } });
  if (!r) throw new HttpError(404, "Review not found");
  if (!gbpConnected(b)) throw new HttpError(400, "Connect your Google Business Profile in Depioro AI → Settings to post replies directly");
  if (!r.googleName) throw new HttpError(400, "This review was added manually, so it can't be replied to from Depioro. Copy the reply and paste it on Google.");
  await replyToReview(b, r.googleName, reply);
  return prisma.googleReview.update({ where: { id: r.id }, data: { reply, replyStatus: "REPLIED", repliedAt: new Date() } });
}

/** Auto-reply rule: AI replies to new reviews with at least `minStars` stars (lower ratings wait for the owner). */
export async function autoReplyReviews(b: Business, minStars: number, language: Lang) {
  if (!gbpConnected(b)) return 0;
  await syncReviews(b);
  const targets = await prisma.googleReview.findMany({
    where: { businessId: b.id, replyStatus: { not: "REPLIED" }, googleName: { not: null }, rating: { gte: minStars } },
    orderBy: { createdAt: "asc" },
    take: 10,
  });
  if (!targets.length) return 0;
  const replies = await reviewReplies(b, targets.map((r) => ({ author: r.author, rating: r.rating, text: r.text })), language);
  let posted = 0;
  for (const [i, r] of targets.entries()) {
    const reply = r.reply || replies[i];
    if (!reply) continue;
    try {
      await postReplyToGoogle(b, r.id, reply);
      posted++;
    } catch (e) {
      console.error("[auto-reply]", b.name, (e as Error).message);
    }
  }
  return posted;
}
