import { PrismaClient } from "@prisma/client";
import {
  buildPooledDatabaseUrl,
  createQueryMetricsTracker,
  normalizePoolConfig,
} from "./lib/dbPool.js";
import { logger } from "./lib/logger.js";

export const dbPoolConfig = normalizePoolConfig(process.env);
export const dbQueryMetrics = createQueryMetricsTracker(dbPoolConfig.slowQueryMs);

const pooledUrl = buildPooledDatabaseUrl(process.env.DATABASE_URL, dbPoolConfig);

export const prisma = new PrismaClient({
  ...(pooledUrl ? { datasources: { db: { url: pooledUrl } } } : {}),
  log: [{ emit: "event", level: "query" }],
});

prisma.$on("query", (event) => {
  const isSlow = dbQueryMetrics.record(event.duration, event.query);
  if (isSlow) {
    logger.warn("Slow Prisma query detected", {
      durationMs: Math.round(event.duration * 10) / 10,
      thresholdMs: dbPoolConfig.slowQueryMs,
      query: event.query.replace(/\s+/g, " ").trim().slice(0, 180),
    });
  }
});

export async function disconnectDb(): Promise<void> {
  await prisma.$disconnect();
}
