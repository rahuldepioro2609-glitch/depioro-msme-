import type { CompetitorRow } from "../providers/places.js";

/**
 * Demo data shown ONLY when GOOGLE_PLACES_API_KEY is not set, so the screens can be tried out.
 * Every response that uses it is marked `sample: true` and the app shows a "sample data" banner.
 */
export function sampleCompetitors(category: string, city: string): CompetitorRow[] {
  const c = category.replace(/\b\w/g, (m) => m.toUpperCase());
  const names = [`Shree Ganesh ${c}`, `Agarwal ${c}`, `New Bharat ${c}`, `City ${c} & More`, `Jai Mata Di ${c}`, `Om Sai ${c}`, `Royal ${c}`, `Balaji ${c}`, `Super ${c} Mart`];
  const stats: [number, number, number, number][] = [
    [4.6, 214, 10, 0.6],
    [4.3, 128, 10, 1.1],
    [4.1, 61, 7, 1.8],
    [3.9, 22, 4, 2.4],
    [4.4, 95, 9, 2.9],
    [4.0, 15, 2, 3.5],
    [4.7, 340, 10, 7.2],
    [3.8, 44, 5, 9.6],
    [4.2, 157, 10, 12.4],
  ];
  return names.map((name, i) => ({
    placeId: `sample-${i}`,
    name,
    address: `Sample address, ${city}`,
    rating: stats[i][0],
    reviewCount: stats[i][1],
    photoCount: stats[i][2],
    distanceKm: stats[i][3],
    mapsUrl: null,
  }));
}

/** Deterministic pretend rank for a keyword (demo only). */
export function sampleRank(keyword: string): { rank: number | null; top: string[] } {
  let h = 0;
  for (const ch of keyword) h = (h * 31 + ch.charCodeAt(0)) % 997;
  const rank = h % 5 === 0 ? null : (h % 14) + 1;
  return { rank, top: ["Shree Ganesh Store", "Agarwal Store", "New Bharat Store"] };
}
