import type { ScoreItem } from "./ai.js";

/** The facts a Google Business Profile score is based on. */
export interface ProfileFacts {
  name: string;
  address?: string | null;
  mapsUrl?: string | null;
  rating: number | null;
  reviewCount: number;
  photoCount: number;
  hasHours: boolean;
  hasPhone: boolean;
  hasWebsite: boolean;
  hasDescription: boolean;
  latestReviewDays: number | null; // days since the newest review
  postsLast30Days: number; // social posts published via Depioro
}

const tier = (value: number, steps: [number, number][]) => steps.find(([min]) => value >= min)?.[1] ?? 0;

/** 100-point profile health score with a tip for every item that isn't full. */
export function scoreProfile(f: ProfileFacts): { score: number; breakdown: ScoreItem[] } {
  const breakdown: ScoreItem[] = [
    {
      key: "rating",
      label: "Star rating",
      max: 20,
      points: f.rating == null ? 0 : tier(f.rating, [[4.5, 20], [4.2, 16], [4.0, 12], [3.5, 7], [0, 3]]),
      tip: "Happy customers se review maangein (bill ke saath review link bhejein)",
    },
    {
      key: "reviews",
      label: "Number of reviews",
      max: 20,
      points: tier(f.reviewCount, [[200, 20], [100, 17], [50, 14], [20, 10], [5, 5], [1, 2]]),
      tip: "Har hafte 5 naye Google reviews ka target rakhein",
    },
    {
      key: "photos",
      label: "Photos",
      max: 15,
      points: tier(f.photoCount, [[20, 15], [10, 11], [5, 7], [1, 3]]),
      tip: "Dukaan, products aur team ki kam se kam 20 achhi photos daalein",
    },
    { key: "hours", label: "Opening hours", max: 10, points: f.hasHours ? 10 : 0, tip: "Dukaan khulne-band hone ka samay add karein" },
    { key: "phone", label: "Phone number", max: 8, points: f.hasPhone ? 8 : 0, tip: "Phone / WhatsApp number add karein" },
    { key: "website", label: "Website / store link", max: 7, points: f.hasWebsite ? 7 : 0, tip: "Website mein apna Depioro store link daalein" },
    { key: "description", label: "Business description", max: 5, points: f.hasDescription ? 5 : 0, tip: "Business description likhein (kya bechte hain, area, delivery)" },
    {
      key: "freshness",
      label: "Recent reviews",
      max: 5,
      points: f.latestReviewDays == null ? 0 : f.latestReviewDays <= 30 ? 5 : f.latestReviewDays <= 90 ? 3 : 1,
      tip: "Pichhle 30 din mein naye reviews aate rahein",
    },
    {
      key: "posts",
      label: "Regular posting",
      max: 10,
      points: tier(f.postsLast30Days, [[8, 10], [4, 7], [1, 4]]),
      tip: "Hafte mein 2 baar post karein (Depioro AI Studio se)",
    },
  ];
  return { score: breakdown.reduce((s, x) => s + x.points, 0), breakdown };
}
