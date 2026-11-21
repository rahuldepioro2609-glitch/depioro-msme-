import { config } from "../config.js";
import { HttpError } from "../lib/http.js";

/**
 * Google Places API (New): https://developers.google.com/maps/documentation/places/web-service/op-overview
 * Needs GOOGLE_PLACES_API_KEY with the "Places API (New)" enabled. Without it, owners fill the checklist manually.
 */
const BASE = "https://places.googleapis.com/v1";

export const placesEnabled = () => Boolean(config.googlePlacesKey);

async function call<T>(path: string, init: RequestInit & { fieldMask: string }): Promise<T> {
  if (!placesEnabled()) throw new HttpError(400, "Google search needs GOOGLE_PLACES_API_KEY in server/.env. You can fill the checklist manually instead.");
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": config.googlePlacesKey, "X-Goog-FieldMask": init.fieldMask },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new HttpError(502, `Google: ${data.error?.message ?? res.status}`);
  return data;
}

export interface PlaceCandidate {
  placeId: string;
  name: string;
  address: string;
  rating: number | null;
  reviewCount: number;
}

export async function searchPlaces(query: string): Promise<PlaceCandidate[]> {
  const data = await call<{ places?: GPlace[] }>("/places:searchText", {
    method: "POST",
    body: JSON.stringify({ textQuery: query, regionCode: "IN", languageCode: "en" }),
    fieldMask: "places.id,places.displayName,places.formattedAddress,places.rating,places.userRatingCount",
  });
  return (data.places ?? []).slice(0, 8).map((p) => ({
    placeId: p.id,
    name: p.displayName?.text ?? "",
    address: p.formattedAddress ?? "",
    rating: p.rating ?? null,
    reviewCount: p.userRatingCount ?? 0,
  }));
}

interface GPlace {
  id: string;
  displayName?: { text: string };
  formattedAddress?: string;
  rating?: number;
  userRatingCount?: number;
  regularOpeningHours?: { weekdayDescriptions?: string[] };
  websiteUri?: string;
  nationalPhoneNumber?: string;
  photos?: unknown[];
  editorialSummary?: { text?: string };
  googleMapsUri?: string;
  reviews?: { rating?: number; text?: { text?: string }; authorAttribution?: { displayName?: string }; publishTime?: string; relativePublishTimeDescription?: string }[];
}

export async function placeDetails(placeId: string) {
  const p = await call<GPlace>(`/places/${encodeURIComponent(placeId)}`, {
    method: "GET",
    fieldMask:
      "id,displayName,formattedAddress,rating,userRatingCount,regularOpeningHours,websiteUri,nationalPhoneNumber,photos,editorialSummary,googleMapsUri,reviews",
  });
  const reviews = (p.reviews ?? []).map((r) => ({
    author: r.authorAttribution?.displayName ?? "Customer",
    rating: r.rating ?? 0,
    text: r.text?.text ?? "",
    when: r.relativePublishTimeDescription ?? "",
    publishTime: r.publishTime ?? null,
  }));
  const newest = reviews.map((r) => (r.publishTime ? Date.parse(r.publishTime) : NaN)).filter((t) => !Number.isNaN(t));
  return {
    facts: {
      name: p.displayName?.text ?? "",
      address: p.formattedAddress ?? null,
      mapsUrl: p.googleMapsUri ?? null,
      rating: p.rating ?? null,
      reviewCount: p.userRatingCount ?? 0,
      photoCount: p.photos?.length ?? 0, // the API returns up to 10 photos
      hasHours: Boolean(p.regularOpeningHours?.weekdayDescriptions?.length),
      hasPhone: Boolean(p.nationalPhoneNumber),
      hasWebsite: Boolean(p.websiteUri),
      hasDescription: Boolean(p.editorialSummary?.text),
      latestReviewDays: newest.length ? Math.round((Date.now() - Math.max(...newest)) / 86400_000) : null,
    },
    reviews,
  };
}
