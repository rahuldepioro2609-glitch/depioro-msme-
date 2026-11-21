import type { Business } from "@prisma/client";
import { prisma } from "../db.js";
import { HttpError } from "../lib/http.js";
import { placeDetails, placesEnabled } from "../providers/places.js";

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
