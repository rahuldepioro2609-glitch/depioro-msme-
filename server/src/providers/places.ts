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
  location?: { latitude: number; longitude: number };
  primaryTypeDisplayName?: { text?: string };
  reviews?: {
    name?: string;
    rating?: number;
    text?: { text?: string };
    authorAttribution?: { displayName?: string };
    publishTime?: string;
    relativePublishTimeDescription?: string;
    googleMapsUri?: string;
  }[];
}

/** Distance in km between two points (haversine). */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export interface CompetitorRow {
  placeId: string;
  name: string;
  address: string;
  rating: number | null;
  reviewCount: number;
  photoCount: number;
  distanceKm: number | null;
  mapsUrl: string | null;
}

/** Businesses that show up for the same search near the shop (excluding the shop itself). */
export async function findCompetitors(query: string, center: { lat: number; lng: number } | null, excludePlaceId: string | null): Promise<CompetitorRow[]> {
  const data = await call<{ places?: GPlace[] }>("/places:searchText", {
    method: "POST",
    body: JSON.stringify({
      textQuery: query,
      regionCode: "IN",
      languageCode: "en",
      pageSize: 20,
      // wide circle so we also get the surrounding area (the app splits results at 5 km)
      ...(center ? { locationBias: { circle: { center: { latitude: center.lat, longitude: center.lng }, radius: 20000 } } } : {}),
    }),
    fieldMask: "places.id,places.displayName,places.formattedAddress,places.rating,places.userRatingCount,places.photos,places.location,places.googleMapsUri",
  });
  return (data.places ?? [])
    .filter((p) => p.id !== excludePlaceId)
    .slice(0, 15)
    .map((p) => ({
      placeId: p.id,
      name: p.displayName?.text ?? "",
      address: p.formattedAddress ?? "",
      rating: p.rating ?? null,
      reviewCount: p.userRatingCount ?? 0,
      photoCount: p.photos?.length ?? 0,
      distanceKm: center && p.location ? Math.round(distanceKm(center, { lat: p.location.latitude, lng: p.location.longitude }) * 10) / 10 : null,
      mapsUrl: p.googleMapsUri ?? null,
    }));
}

/** Where the shop appears (1-20) when someone searches `keyword` near it; null if not in the top 20. */
export async function rankForKeyword(keyword: string, center: { lat: number; lng: number } | null, placeId: string) {
  const data = await call<{ places?: GPlace[] }>("/places:searchText", {
    method: "POST",
    body: JSON.stringify({
      textQuery: keyword,
      regionCode: "IN",
      languageCode: "en",
      pageSize: 20,
      ...(center ? { locationBias: { circle: { center: { latitude: center.lat, longitude: center.lng }, radius: 5000 } } } : {}),
    }),
    fieldMask: "places.id,places.displayName",
  });
  const places = data.places ?? [];
  const idx = places.findIndex((p) => p.id === placeId);
  return { rank: idx >= 0 ? idx + 1 : null, top: places.slice(0, 3).map((p) => p.displayName?.text ?? "") };
}

export async function placeDetails(placeId: string) {
  const p = await call<GPlace>(`/places/${encodeURIComponent(placeId)}`, {
    method: "GET",
    fieldMask:
      "id,displayName,formattedAddress,rating,userRatingCount,regularOpeningHours,websiteUri,nationalPhoneNumber,photos,editorialSummary,googleMapsUri,reviews,location,primaryTypeDisplayName",
  });
  const reviews = (p.reviews ?? []).map((r) => ({
    key: r.name ?? `${r.authorAttribution?.displayName ?? ""}|${r.publishTime ?? ""}`,
    author: r.authorAttribution?.displayName ?? "Customer",
    rating: r.rating ?? 0,
    text: r.text?.text ?? "",
    when: r.relativePublishTimeDescription ?? "",
    publishTime: r.publishTime ?? null,
    url: r.googleMapsUri ?? p.googleMapsUri ?? null,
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
    place: {
      lat: p.location?.latitude ?? null,
      lng: p.location?.longitude ?? null,
      category: p.primaryTypeDisplayName?.text ?? null,
      mapsUrl: p.googleMapsUri ?? null,
    },
  };
}
