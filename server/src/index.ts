import { createApp } from "./app.js";
import { config } from "./config.js";
import { disconnectDb } from "./db.js";
import { logger } from "./lib/logger.js";
import { resolveProcessRole } from "./lib/scalingPosture.js";
import { ensureProdBootstrap } from "./services/bootstrap.js";
import { forgetLostPosters } from "./services/images.js";
import { providers } from "./services/notify.js";
import { startWorkerScheduler } from "./workerRunner.js";

const app = createApp();
const processRole = resolveProcessRole({ httpEnabled: true, workerEnabled: config.workerEnabled });

const server = app.listen(config.port, () => {
  logger.info("server_started", {
    port: config.port,
    processRole,
    whatsapp: providers.whatsapp,
    voice: providers.voice,
    sms: config.smsProvider,
    workerEnabled: config.workerEnabled,
  });
});

ensureProdBootstrap().catch((err) =>
  logger.error("prod_bootstrap_failed", { error: err instanceof Error ? err.message : String(err) }),
);

forgetLostPosters()
  .then((n) => n && logger.info("images_cleanup", { lostPostersReset: n }))
  .catch((err) => logger.error("images_cleanup_failed", { error: err instanceof Error ? err.message : String(err) }));

const cronTask = config.workerEnabled ? startWorkerScheduler(config.automationCron) : null;

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info("server_shutdown", { signal, processRole });
  cronTask?.stop();
  server.close();
  await disconnectDb();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
