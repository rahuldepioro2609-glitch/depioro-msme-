import type { Business } from "@prisma/client";
import { prisma } from "../db.js";
import {
  classifyRankMovement,
  computeRankDelta,
  normalizeRankSchedule,
  type RankAlert,
} from "../lib/rankAlerts.js";
import { placesEnabled, rankForKeyword } from "../providers/places.js";
import { sampleRank } from "./sampleGoogle.js";

export interface RunRankCheckResult {
  checked: number;
  sample: boolean;
  alerts: RankAlert[];
  snapshotsCreated: number;
}

/**
 * Checks up to `maxKeywords` tracked keywords for a business, records KeywordRankHistory snapshots
 * in a single batched transaction, and emits an in-app Notification when significant rank drops
 * or Top-3 exits occur.
 */
export async function runKeywordRankCheck(
  b: Business,
  opts: { maxKeywords?: number; dropThreshold?: number; notifyInApp?: boolean } = {},
): Promise<RunRankCheckResult> {
  const sample = !placesEnabled();
  const maxKeywords = opts.maxKeywords ?? 10;

  const [keywords, rule] = await Promise.all([
    prisma.keywordRank.findMany({
      where: { businessId: b.id },
      take: maxKeywords,
      orderBy: { checkedAt: { sort: "asc", nulls: "first" } },
    }),
    prisma.automationRule.findUnique({
      where: { businessId_type: { businessId: b.id, type: "RANK_TRACKING" } },
    }),
  ]);

  if (!keywords.length) {
    return { checked: 0, sample, alerts: [], snapshotsCreated: 0 };
  }

  const scheduleCfg = normalizeRankSchedule(rule?.config);
  const dropThreshold = opts.dropThreshold ?? scheduleCfg.dropThreshold;
  const notifyInApp = opts.notifyInApp ?? scheduleCfg.notifyInApp;

  const center = b.googleLat != null && b.googleLng != null ? { lat: b.googleLat, lng: b.googleLng } : null;
  const checkedAt = new Date();
  const alerts: RankAlert[] = [];

  const updateOps = [];
  const historyRows = [];

  for (const k of keywords) {
    const previousRank = k.checkedAt ? k.rank : null;
    const r = sample ? sampleRank(k.keyword) : await rankForKeyword(k.keyword, center, b.googlePlaceId!);
    const delta = k.checkedAt ? computeRankDelta(previousRank, r.rank) : null;

    updateOps.push(
      prisma.keywordRank.update({
        where: { id: k.id },
        data: { rank: r.rank, topResults: r.top, sample, checkedAt },
      }),
    );
    historyRows.push({
      businessId: b.id,
      keywordId: k.id,
      keyword: k.keyword,
      rank: r.rank,
      previousRank,
      delta,
      sample,
      checkedAt,
    });

    if (k.checkedAt) {
      const alert = classifyRankMovement({
        keyword: k.keyword,
        previousRank,
        currentRank: r.rank,
        dropThreshold,
      });
      if (alert) alerts.push(alert);
    }
  }

  // Batched write: 1 transaction instead of N sequential per-keyword transactions.
  await prisma.$transaction([
    ...updateOps,
    prisma.keywordRankHistory.createMany({ data: historyRows }),
  ]);

  const snapshotsCreated = historyRows.length;

  if (notifyInApp && alerts.length > 0) {
    const negatives = alerts.filter((a) => a.kind === "TOP3_EXIT" || a.kind === "RANK_DROP");
    const positives = alerts.filter((a) => a.kind === "TOP3_ENTRY" || a.kind === "RANK_GAIN");

    if (negatives.length > 0) {
      const top = negatives[0];
      const title =
        negatives.length === 1
          ? top.title
          : `${negatives.length} local keywords dropped in rank`;
      const body =
        negatives.length === 1
          ? top.body
          : negatives
              .slice(0, 3)
              .map((a) => a.body)
              .join(" ");
      await prisma.notification.create({
        data: {
          businessId: b.id,
          title,
          body,
          type: "WARNING",
          link: "/ai?tab=keywords",
        },
      });
    } else if (positives.length > 0) {
      const top = positives[0];
      const title =
        positives.length === 1
          ? top.title
          : `${positives.length} local keywords gained rank`;
      const body =
        positives.length === 1
          ? top.body
          : positives
              .slice(0, 3)
              .map((a) => a.body)
              .join(" ");
      await prisma.notification.create({
        data: {
          businessId: b.id,
          title,
          body,
          type: "SUCCESS",
          link: "/ai?tab=keywords",
        },
      });
    }
  }

  return { checked: keywords.length, sample, alerts, snapshotsCreated };
}
