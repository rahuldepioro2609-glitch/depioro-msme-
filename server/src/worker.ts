import { config } from "./config.js";
import { disconnectDb } from "./db.js";
import { cacheStore } from "./lib/cache.js";
import { logger } from "./lib/logger.js";
import { startWorkerScheduler } from "./workerRunner.js";

/**
 * Dedicated background worker entrypoint (no HTTP listener).
 * Pair with stateless web replicas running `WORKER_ENABLED=false`.
 */
logger.info("worker_started", {
  processRole: "worker-only",
  automationCron: config.automationCron,
  cacheBackend: cacheStore.backend,
});

const cronTask = startWorkerScheduler(config.automationCron);

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info("worker_shutdown", { signal });
  cronTask.stop();
  await disconnectDb();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
