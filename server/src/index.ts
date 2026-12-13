import cron from "node-cron";
import { createApp } from "./app.js";
import { config } from "./config.js";
import { prisma } from "./db.js";
import { jobQueue } from "./lib/jobQueue.js";
import { logger } from "./lib/logger.js";
import { runScheduledAutomations } from "./services/automation.js";
import { ensureAgentPosts } from "./services/contentAgent.js";
import { ensureGooglePosts, publishDueGoogle } from "./services/googleQueue.js";
import { forgetLostPosters } from "./services/images.js";
import { providers } from "./services/notify.js";
import { publishDuePosts } from "./services/posts.js";
import { autoReplyReviews } from "./services/reviews.js";

const app = createApp();

const server = app.listen(config.port, () => {
  logger.info("server_started", {
    port: config.port,
    whatsapp: providers.whatsapp,
    voice: providers.voice,
    sms: config.smsProvider,
    workerEnabled: config.workerEnabled,
  });
});

forgetLostPosters()
  .then((n) => n && logger.info("images_cleanup", { lostPostersReset: n }))
  .catch((err) => logger.error("images_cleanup_failed", { error: err instanceof Error ? err.message : String(err) }));

const cronTask = config.workerEnabled
  ? cron.schedule(config.automationCron, () => {
      void jobQueue.runLocked(
        "automation-tick",
        async () => {
          const result = await runScheduledAutomations();
          const agentRules = await prisma.automationRule.findMany({
            where: { type: { in: ["CONTENT_AGENT", "GOOGLE_POSTS"] }, enabled: true },
            include: { business: true },
          });
          let planned = 0;
          for (const r of agentRules) {
            try {
              planned +=
                r.type === "CONTENT_AGENT"
                  ? await ensureAgentPosts(r.business)
                  : await ensureGooglePosts(r.business);
            } catch (err) {
              logger.error("scheduler_plan_failed", {
                businessId: r.business.id,
                type: r.type,
                error: err instanceof Error ? err.message : String(err),
              });
            }
          }
          const replyRules = await prisma.automationRule.findMany({
            where: { type: "REVIEW_AUTO_REPLY", enabled: true },
            include: { business: true },
          });
          let autoReplies = 0;
          for (const r of replyRules) {
            if (r.lastRunAt && Date.now() - r.lastRunAt.getTime() < 55 * 60_000) continue;
            try {
              const lang = (
                ["hinglish", "hindi", "english"].includes(r.business.aiLanguage) ? r.business.aiLanguage : "hinglish"
              ) as "hinglish" | "hindi" | "english";
              autoReplies += await autoReplyReviews(
                r.business,
                Number((r.config as { minStars?: number }).minStars ?? 4),
                lang,
              );
              await prisma.automationRule.update({ where: { id: r.id }, data: { lastRunAt: new Date() } });
            } catch (err) {
              logger.error("scheduler_autoreply_failed", {
                businessId: r.business.id,
                error: err instanceof Error ? err.message : String(err),
              });
            }
          }
          const posts = await publishDuePosts();
          const google = await publishDueGoogle();
          const summary = { ...result, planned, autoReplies, socialPosts: posts, google };
          logger.info("scheduler_tick_summary", summary);
          return summary;
        },
        { lockTtlMs: 10 * 60_000, maxAttempts: 2, baseDelayMs: 500 },
      );
    })
  : null;

async function shutdown() {
  cronTask?.stop();
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
