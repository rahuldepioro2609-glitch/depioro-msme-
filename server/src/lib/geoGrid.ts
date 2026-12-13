import { escapeCsvCell } from "./workspaceAudit.js";

/**
 * Phase 51: Geo-Grid Coordinate Engine & Multi-Point Local Rank Matrix
 *
 * Generates accurate lat/lng coordinate meshes (3x3, 5x5, 7x7) around a business
 * location and computes Local SEO Geo-Grid KPIs: SoLV %, ARP, and ATRP.
 */

export const ALLOWED_GRID_SIZES = [3, 5, 7] as const;
export type GeoGridSize = (typeof ALLOWED_GRID_SIZES)[number];

export interface GeoGridCoordinate {
  row: number;
  col: number;
  lat: number;
  lng: number;
  distanceKm: number;
  isCenter: boolean;
}

export interface GeoGridPointResult extends GeoGridCoordinate {
  rank: number | null; // 1..20 or null (>20 / unranked)
  topCompetitors: string[];
}

export interface GeoGridMetrics {
  solv: number; // Share of Local Voice (% of grid pins in top 3)
  arp: number | null; // Average Rank Position (ranked pins only)
  atrp: number; // Average Total Rank Position (unranked treated as 21)
  top3Count: number;
  top10Count: number;
  unrankedCount: number;
  totalPoints: number;
  visibilityGrade: "DOMINANT" | "COMPETITIVE" | "DEVELOPING" | "LOW";
}

const KM_PER_DEG_LAT = 111.32;

function roundCoord(n: number): number {
  return Math.round(n * 1_000_000) / 1_000_000;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)) * 100) / 100;
}

/**
 * Generates an N×N coordinate grid centered on (centerLat, centerLng) where the
 * northernmost/southernmost/easternmost/westernmost edges sit `radiusKm` from center.
 * Row 0 is North, row N-1 is South; col 0 is West, col N-1 is East.
 */
export function generateGeoGridPoints(input: {
  centerLat: number;
  centerLng: number;
  gridSize: GeoGridSize;
  radiusKm: number;
}): GeoGridCoordinate[] {
  const { centerLat, centerLng, gridSize } = input;
  const radiusKm = Math.max(0.5, Math.min(25, input.radiusKm));
  const clampedCenterLat = Math.max(-85, Math.min(85, centerLat));
  const half = (gridSize - 1) / 2;
  const stepKm = half > 0 ? radiusKm / half : 0;

  const cosLat = Math.max(0.05, Math.cos((clampedCenterLat * Math.PI) / 180));
  const kmPerDegLng = KM_PER_DEG_LAT * cosLat;

  const points: GeoGridCoordinate[] = [];
  for (let row = 0; row < gridSize; row++) {
    // Row 0 = North (+offset), row N-1 = South (-offset)
    const northOffsetKm = (half - row) * stepKm;
    const lat = roundCoord(Math.max(-85, Math.min(85, clampedCenterLat + northOffsetKm / KM_PER_DEG_LAT)));

    for (let col = 0; col < gridSize; col++) {
      // Col 0 = West (-offset), col N-1 = East (+offset)
      const eastOffsetKm = (col - half) * stepKm;
      let lng = centerLng + eastOffsetKm / kmPerDegLng;
      if (lng > 180) lng -= 360;
      if (lng < -180) lng += 360;
      lng = roundCoord(lng);

      const isCenter = row === half && col === half;
      const distanceKm = isCenter ? 0 : haversineKm(clampedCenterLat, centerLng, lat, lng);
      points.push({ row, col, lat, lng, distanceKm, isCenter });
    }
  }

  return points;
}

export function computeGeoGridMetrics(points: Array<{ rank: number | null }>): GeoGridMetrics {
  const totalPoints = points.length;
  if (totalPoints === 0) {
    return {
      solv: 0,
      arp: null,
      atrp: 21,
      top3Count: 0,
      top10Count: 0,
      unrankedCount: 0,
      totalPoints: 0,
      visibilityGrade: "LOW",
    };
  }

  let top3Count = 0;
  let top10Count = 0;
  let unrankedCount = 0;
  let rankedSum = 0;
  let rankedCount = 0;
  let totalRankSum = 0;

  for (const p of points) {
    if (p.rank == null || p.rank > 20 || p.rank < 1) {
      unrankedCount++;
      totalRankSum += 21;
    } else {
      rankedCount++;
      rankedSum += p.rank;
      totalRankSum += p.rank;
      if (p.rank <= 3) top3Count++;
      if (p.rank <= 10) top10Count++;
    }
  }

  const solv = Math.round((top3Count / totalPoints) * 1000) / 10;
  const arp = rankedCount > 0 ? Math.round((rankedSum / rankedCount) * 10) / 10 : null;
  const atrp = Math.round((totalRankSum / totalPoints) * 10) / 10;

  const visibilityGrade: GeoGridMetrics["visibilityGrade"] =
    solv >= 65 ? "DOMINANT" : solv >= 35 ? "COMPETITIVE" : solv >= 15 ? "DEVELOPING" : "LOW";

  return {
    solv,
    arp,
    atrp,
    top3Count,
    top10Count,
    unrankedCount,
    totalPoints,
    visibilityGrade,
  };
}

/**
 * Deterministic distance-decay simulator for demo/offline mode when GOOGLE_PLACES_API_KEY
 * is not configured. Closer pins rank stronger while outer corners decay realistically.
 */
export function simulateGeoGridRank(
  keyword: string,
  coord: GeoGridCoordinate,
  radiusKm: number,
  businessName = "Your Shop",
): { rank: number | null; topCompetitors: string[] } {
  let hash = 0;
  const seed = `${keyword.toLowerCase().trim()}|${coord.row}|${coord.col}`;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }

  const ratio = radiusKm > 0 ? Math.min(1.5, coord.distanceKm / radiusKm) : 0;
  const base = coord.isCenter ? 1 + (hash % 3) : Math.round(1 + ratio * 11 + (hash % 6));
  const rank = base <= 20 ? base : null;

  const sampleRivals = [
    "Shree Balaji Mart",
    "Mahadev Traders",
    "City Center Emporium",
    "Apna Bazaar Local",
    "Royal Choice Store",
  ];
  const rotated = [
    sampleRivals[hash % sampleRivals.length],
    sampleRivals[(hash + 1) % sampleRivals.length],
    sampleRivals[(hash + 2) % sampleRivals.length],
  ];
  const topCompetitors =
    rank != null && rank <= 3
      ? [...rotated.slice(0, rank - 1), businessName, ...rotated.slice(rank - 1)].slice(0, 3)
      : rotated;

  return { rank, topCompetitors };
}

export function formatGeoGridCsv(scan: {
  keyword: string;
  gridSize: number;
  radiusKm: number;
  points: GeoGridPointResult[];
}): string {
  const headers = [
    "Keyword",
    "Row",
    "Col",
    "Latitude",
    "Longitude",
    "Distance (km)",
    "Rank",
    "Top 3 Competitors",
  ];
  const lines = [headers.join(",")];
  for (const p of scan.points) {
    lines.push(
      [
        scan.keyword,
        p.row + 1,
        p.col + 1,
        p.lat,
        p.lng,
        p.distanceKm,
        p.rank == null ? "20+" : p.rank,
        (p.topCompetitors ?? []).join(" | "),
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  return lines.join("\r\n");
}
