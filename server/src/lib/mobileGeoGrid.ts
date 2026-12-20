export type GeoGridSize = 3 | 5 | 7;
export type ThreatLevel = "HIGH" | "MEDIUM" | "LOW";

export interface HeatColorStyle {
  bg: string;
  text: string;
  label: string;
}

export function normalizeGridSize(raw: number | string | null | undefined): GeoGridSize {
  const n = Number(raw);
  if (n === 5) return 5;
  if (n === 7) return 7;
  return 3;
}

export function normalizeRadiusKm(raw: number | string | null | undefined): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 5;
  return Math.max(1, Math.min(25, Math.round(n)));
}

export function getRankHeatColor(rank: number | null | undefined): HeatColorStyle {
  if (rank != null && rank >= 1 && rank <= 3) {
    return { bg: "#16a34a", text: "#ffffff", label: "Top 3" };
  }
  if (rank != null && rank >= 4 && rank <= 10) {
    return { bg: "#f59e0b", text: "#422006", label: "4–10" };
  }
  if (rank != null && rank >= 11 && rank <= 20) {
    return { bg: "#f97316", text: "#ffffff", label: "11–20" };
  }
  return { bg: "#e2e8f0", text: "#475569", label: "20+" };
}

export function getThreatBadgeStyle(level: ThreatLevel | null | undefined): {
  color: string;
  bg: string;
  label: string;
} {
  if (level === "HIGH") {
    return { color: "#b91c1c", bg: "#fee2e2", label: "High threat" };
  }
  if (level === "MEDIUM") {
    return { color: "#b45309", bg: "#fef3c7", label: "Medium" };
  }
  return { color: "#047857", bg: "#d1fae5", label: "Low" };
}

export function summarizeRadarLead(input: {
  marketRank: number;
  totalEntities: number;
  reviewsNeededToBeatAvg: number;
  photosGapToAvg: number;
}): string {
  const rankText = `Ranked #${input.marketRank} of ${Math.max(1, input.totalEntities)} nearby`;
  if (input.reviewsNeededToBeatAvg > 0) {
    return `${rankText} · Need +${input.reviewsNeededToBeatAvg} reviews to beat local avg`;
  }
  if (input.photosGapToAvg > 0) {
    return `${rankText} · Add ${input.photosGapToAvg}+ photos to match rivals`;
  }
  return `${rankText} · Ahead of local average`;
}
