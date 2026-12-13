/**
 * Competitor Intelligence Radar & Share-of-Voice (SoV) Benchmarking engine.
 * Aggregates nearby competitor snapshots, tracked keyword top-3 results, and Geo-Grid pin appearances.
 */

export interface CompetitorEntityInput {
  placeId?: string;
  name: string;
  rating: number | null;
  reviewCount: number;
  photoCount: number;
  distanceKm?: number | null;
  mapsUrl?: string | null;
}

export interface KeywordAppearancesInput {
  keyword: string;
  rank: number | null;
  topResults: string[] | null;
}

export interface GeoGridAppearancesInput {
  keyword: string;
  points: { rank: number | null; topCompetitors?: string[] }[];
}

export type ThreatLevel = "HIGH" | "MEDIUM" | "LOW";

export interface CompetitorBenchmarkRow {
  id: string;
  name: string;
  isYou: boolean;
  rating: number | null;
  reviewCount: number;
  photoCount: number;
  distanceKm: number | null;
  mapsUrl: string | null;
  authorityScore: number; // 0-100
  sovPct: number; // 0-100
  sovAppearances: number;
  threatLevel: ThreatLevel | null; // null for "you"
}

export interface ShareOfVoiceEntry {
  name: string;
  isYou: boolean;
  appearances: number;
  sharePct: number;
}

export interface CompetitorRadarReport {
  you: {
    name: string;
    authorityScore: number;
    marketRank: number;
    totalEntities: number;
    sovPct: number;
    rating: number | null;
    reviewCount: number;
    photoCount: number;
  };
  benchmarks: {
    marketAvgRating: number | null;
    marketAvgReviews: number;
    marketAvgPhotos: number;
    leaderName: string | null;
    leaderAuthority: number;
    reviewsNeededToBeatAvg: number;
    reviewsNeededToLead: number;
    ratingGapToLeader: number | null;
    photosGapToAvg: number;
  };
  entities: CompetitorBenchmarkRow[];
  shareOfVoice: ShareOfVoiceEntry[];
  totalSovSlots: number;
  playbook: { title: string; detail: string; priority: "HIGH" | "MEDIUM" }[];
}

function normName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function computeAuthorityScore(
  entity: { rating: number | null; reviewCount: number; photoCount: number },
  leaderReviews: number,
  sovPct: number,
): number {
  const ratingPts = entity.rating != null ? Math.min(40, Math.max(0, (entity.rating / 5) * 40)) : 0;
  const denom = Math.log10(Math.max(50, leaderReviews) + 1);
  const reviewPts = denom > 0 ? Math.min(35, (Math.log10(Math.max(0, entity.reviewCount) + 1) / denom) * 35) : 0;
  const photoPts = Math.min(15, (Math.max(0, entity.photoCount) / 10) * 15);
  const sovPts = Math.min(10, (Math.max(0, sovPct) / 100) * 20); // 50%+ SoV earns full 10 pts
  return Math.min(100, Math.round(ratingPts + reviewPts + photoPts + sovPts));
}

function classifyThreat(competitor: CompetitorBenchmarkRow, youScore: number, youRating: number, youReviews: number): ThreatLevel {
  if (
    competitor.authorityScore >= youScore + 10 ||
    ((competitor.rating ?? 0) >= youRating + 0.3 && competitor.reviewCount > youReviews)
  ) {
    return "HIGH";
  }
  if (competitor.authorityScore >= youScore - 10) return "MEDIUM";
  return "LOW";
}

export function buildCompetitorRadar(input: {
  you: CompetitorEntityInput;
  competitors: CompetitorEntityInput[];
  keywords?: KeywordAppearancesInput[];
  geoGridScans?: GeoGridAppearancesInput[];
}): CompetitorRadarReport {
  const youNorm = normName(input.you.name);

  // 1. Aggregate Share-of-Voice appearances across tracked keywords & Geo-Grid pins
  const sovMap = new Map<string, { displayName: string; appearances: number; isYou: boolean }>();
  let totalSovSlots = 0;

  const bump = (rawName: string, forceYou = false) => {
    const clean = rawName.trim();
    if (!clean) return;
    const key = normName(clean);
    const isYou = forceYou || key === youNorm;
    const existing = sovMap.get(key);
    if (existing) {
      existing.appearances++;
      if (isYou) existing.isYou = true;
    } else {
      sovMap.set(key, { displayName: isYou ? input.you.name : clean, appearances: 1, isYou });
    }
    totalSovSlots++;
  };

  for (const kw of input.keywords ?? []) {
    const tops = Array.isArray(kw.topResults) ? kw.topResults.slice(0, 3) : [];
    let countedYou = false;
    for (const t of tops) {
      if (typeof t === "string" && t.trim()) {
        if (normName(t) === youNorm) countedYou = true;
        bump(t);
      }
    }
    if (!countedYou && kw.rank != null && kw.rank <= 3) {
      bump(input.you.name, true);
    }
  }

  for (const scan of input.geoGridScans ?? []) {
    for (const pt of scan.points ?? []) {
      const tops = Array.isArray(pt.topCompetitors) ? pt.topCompetitors.slice(0, 3) : [];
      let countedYou = false;
      for (const t of tops) {
        if (typeof t === "string" && t.trim()) {
          if (normName(t) === youNorm) countedYou = true;
          bump(t);
        }
      }
      if (!countedYou && pt.rank != null && pt.rank <= 3) {
        bump(input.you.name, true);
      }
    }
  }

  const shareOfVoice: ShareOfVoiceEntry[] = Array.from(sovMap.values())
    .map((e) => ({
      name: e.displayName,
      isYou: e.isYou,
      appearances: e.appearances,
      sharePct: totalSovSlots > 0 ? round1((e.appearances / totalSovSlots) * 100) : 0,
    }))
    .sort((a, b) => b.appearances - a.appearances || a.name.localeCompare(b.name))
    .slice(0, 10);

  const sovLookup = (name: string) => {
    const entry = sovMap.get(normName(name));
    if (!entry || totalSovSlots === 0) return { appearances: 0, pct: 0 };
    return { appearances: entry.appearances, pct: round1((entry.appearances / totalSovSlots) * 100) };
  };

  // 2. Market averages & composite authority scores
  const allReviewCounts = [input.you.reviewCount, ...input.competitors.map((c) => c.reviewCount)];
  const leaderReviews = Math.max(0, ...allReviewCounts);
  const compRatings = input.competitors.map((c) => c.rating).filter((r): r is number => r != null);
  const marketAvgRating = compRatings.length
    ? round1(compRatings.reduce((a, b) => a + b, 0) / compRatings.length)
    : null;
  const marketAvgReviews = input.competitors.length
    ? Math.round(input.competitors.reduce((a, b) => a + b.reviewCount, 0) / input.competitors.length)
    : 0;
  const marketAvgPhotos = input.competitors.length
    ? Math.round(input.competitors.reduce((a, b) => a + b.photoCount, 0) / input.competitors.length)
    : 0;

  const youSov = sovLookup(input.you.name);
  const youScore = computeAuthorityScore(input.you, leaderReviews, youSov.pct);
  const youRating = input.you.rating ?? 0;

  const youRow: CompetitorBenchmarkRow = {
    id: "you",
    name: input.you.name,
    isYou: true,
    rating: input.you.rating,
    reviewCount: input.you.reviewCount,
    photoCount: input.you.photoCount,
    distanceKm: 0,
    mapsUrl: null,
    authorityScore: youScore,
    sovPct: youSov.pct,
    sovAppearances: youSov.appearances,
    threatLevel: null,
  };

  const competitorRows: CompetitorBenchmarkRow[] = input.competitors.map((c, idx) => {
    const cSov = sovLookup(c.name);
    const score = computeAuthorityScore(c, leaderReviews, cSov.pct);
    const base: CompetitorBenchmarkRow = {
      id: c.placeId || `comp-${idx + 1}`,
      name: c.name,
      isYou: false,
      rating: c.rating,
      reviewCount: c.reviewCount,
      photoCount: c.photoCount,
      distanceKm: c.distanceKm ?? null,
      mapsUrl: c.mapsUrl ?? null,
      authorityScore: score,
      sovPct: cSov.pct,
      sovAppearances: cSov.appearances,
      threatLevel: "LOW",
    };
    base.threatLevel = classifyThreat(base, youScore, youRating, input.you.reviewCount);
    return base;
  });

  const entities = [youRow, ...competitorRows].sort(
    (a, b) => b.authorityScore - a.authorityScore || b.reviewCount - a.reviewCount,
  );
  const marketRank = entities.findIndex((e) => e.isYou) + 1;
  const topCompetitor = [...competitorRows].sort((a, b) => b.authorityScore - a.authorityScore)[0] ?? null;

  const reviewsNeededToBeatAvg = Math.max(0, marketAvgReviews - input.you.reviewCount + (marketAvgReviews > 0 && input.you.reviewCount <= marketAvgReviews ? 1 : 0));
  const maxCompReviews = competitorRows.length ? Math.max(...competitorRows.map((c) => c.reviewCount)) : 0;
  const reviewsNeededToLead = Math.max(0, maxCompReviews - input.you.reviewCount + (maxCompReviews > 0 && input.you.reviewCount <= maxCompReviews ? 1 : 0));
  const ratingGapToLeader =
    topCompetitor?.rating != null && input.you.rating != null
      ? round1(topCompetitor.rating - input.you.rating)
      : null;
  const photosGapToAvg = Math.max(0, marketAvgPhotos - input.you.photoCount);

  // 3. Deterministic quantified playbook
  const playbook: CompetitorRadarReport["playbook"] = [];
  if (reviewsNeededToBeatAvg > 0) {
    playbook.push({
      title: `Close the review gap (+${reviewsNeededToBeatAvg} reviews)`,
      detail: `Nearby competitors average ${marketAvgReviews} reviews vs your ${input.you.reviewCount}. Send WhatsApp review requests after each invoice to pass the local average.`,
      priority: "HIGH",
    });
  } else if (reviewsNeededToLead > 0 && topCompetitor) {
    playbook.push({
      title: `Overtake ${topCompetitor.name} in review volume (+${reviewsNeededToLead})`,
      detail: `You already beat the local average (${marketAvgReviews}). Adding ${reviewsNeededToLead} more reviews puts you #1 in the neighbourhood.`,
      priority: "MEDIUM",
    });
  }

  if (ratingGapToLeader != null && ratingGapToLeader > 0.1 && topCompetitor) {
    playbook.push({
      title: `Lift rating by +${ratingGapToLeader}★ to match ${topCompetitor.name}`,
      detail: `Reply to all recent reviews within 24 hours and proactively resolve 1–3★ feedback to push your rating above ${topCompetitor.rating}★.`,
      priority: "HIGH",
    });
  }

  if (photosGapToAvg > 0) {
    playbook.push({
      title: `Upload ${photosGapToAvg}+ fresh Google Business photos`,
      detail: `Rivals average ${marketAvgPhotos} photos vs your ${input.you.photoCount}. Add storefront, interior, team, and bestseller photos in the GBP Media tab.`,
      priority: "MEDIUM",
    });
  }

  const topSovRival = shareOfVoice.find((s) => !s.isYou);
  if (topSovRival && topSovRival.sharePct > youSov.pct) {
    playbook.push({
      title: `Reclaim Share of Voice from ${topSovRival.name} (${topSovRival.sharePct}%)`,
      detail: `${topSovRival.name} appears in ${topSovRival.appearances} top-3 slots across your keywords and Geo-Grid scans vs your ${youSov.pct}%. Publish weekly keyword-focused GBP Updates.`,
      priority: "HIGH",
    });
  }

  if (playbook.length === 0) {
    playbook.push({
      title: "Defend your #1 local authority lead",
      detail: "Keep automated weekly rank tracking on and publish 2 GBP updates per week so nearby rivals cannot close the gap.",
      priority: "MEDIUM",
    });
  }

  return {
    you: {
      name: input.you.name,
      authorityScore: youScore,
      marketRank,
      totalEntities: entities.length,
      sovPct: youSov.pct,
      rating: input.you.rating,
      reviewCount: input.you.reviewCount,
      photoCount: input.you.photoCount,
    },
    benchmarks: {
      marketAvgRating,
      marketAvgReviews,
      marketAvgPhotos,
      leaderName: topCompetitor?.name ?? null,
      leaderAuthority: topCompetitor?.authorityScore ?? 0,
      reviewsNeededToBeatAvg,
      reviewsNeededToLead,
      ratingGapToLeader,
      photosGapToAvg,
    },
    entities,
    shareOfVoice,
    totalSovSlots,
    playbook: playbook.slice(0, 4),
  };
}

function csvCell(value: unknown): string {
  let str = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatCompetitorRadarCsv(report: CompetitorRadarReport): string {
  const header = [
    "Rank",
    "Business",
    "Is You",
    "Authority Score",
    "Threat Level",
    "Rating",
    "Reviews",
    "Photos",
    "Distance (km)",
    "Share of Voice (%)",
  ];
  const lines = [header.join(",")];
  report.entities.forEach((e, idx) => {
    lines.push(
      [
        idx + 1,
        e.name,
        e.isYou ? "YES" : "NO",
        e.authorityScore,
        e.isYou ? "SELF" : e.threatLevel ?? "LOW",
        e.rating ?? "",
        e.reviewCount,
        e.photoCount,
        e.distanceKm ?? "",
        e.sovPct,
      ]
        .map(csvCell)
        .join(","),
    );
  });
  return `${lines.join("\n")}\n`;
}
