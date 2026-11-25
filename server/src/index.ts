import cron from "node-cron";
import { createApp } from "./app.js";
import { config } from "./config.js";
import { prisma } from "./db.js";
import { providers } from "./services/notify.js";
import { runScheduledAutomations } from "./services/automation.js";
import { ensureAgentPosts } from "./services/contentAgent.js";
import { ensureGooglePosts, publishDueGoogle } from "./services/googleQueue.js";
import { forgetLostPosters } from "./services/images.js";
import { publishDuePosts } from "./services/posts.js";
import { autoReplyReviews } from "./services/reviews.js";

const app = createApp();

const server = app.listen(config.port, () => {
  console.log(`\n🚀 Depioro API running on http://localhost:${config.port}`);
  console.log(`   WhatsApp: ${providers.whatsapp} · Calls: ${providers.voice} · SMS: ${config.smsProvider}`);
});

forgetLostPosters()
  .then((n) => n && console.log(`[images] ${n} lost poster(s) will be drawn again`))
  .catch((err) => console.error("[images] check failed", err));

let running = false;
cron.schedule(config.automationCron, async () => {
  if (running) return;
  running = true;
  try {
    const result = await runScheduledAutomations();
    // content agent + Google updates: keep the next days planned, then publish what is due
    const agentRules = await prisma.automationRule.findMany({ where: { type: { in: ["CONTENT_AGENT", "GOOGLE_POSTS"] }, enabled: true }, include: { business: true } });
    let planned = 0;
    for (const r of agentRules) {
      try {
        planned += r.type === "CONTENT_AGENT" ? await ensureAgentPosts(r.business) : await ensureGooglePosts(r.business);
      } catch (err) {
        console.error("[scheduler] planning failed for", r.business.name, err);
      }
    }
    // auto-reply to good Google reviews (hourly, only for connected Google profiles)
    const replyRules = await prisma.automationRule.findMany({ where: { type: "REVIEW_AUTO_REPLY", enabled: true }, include: { business: true } });
    let autoReplies = 0;
    for (const r of replyRules) {
      if (r.lastRunAt && Date.now() - r.lastRunAt.getTime() < 55 * 60_000) continue;
      try {
        const lang = (["hinglish", "hindi", "english"].includes(r.business.aiLanguage) ? r.business.aiLanguage : "hinglish") as "hinglish" | "hindi" | "english";
        autoReplies += await autoReplyReviews(r.business, Number((r.config as { minStars?: number }).minStars ?? 4), lang);
        await prisma.automationRule.update({ where: { id: r.id }, data: { lastRunAt: new Date() } });
      } catch (err) {
        console.error("[scheduler] auto-reply failed for", r.business.name, err);
      }
    }
    const posts = await publishDuePosts();
    const google = await publishDueGoogle();
    console.log("[scheduler]", JSON.stringify({ ...result, planned, autoReplies, socialPosts: posts, google }));
  } catch (err) {
    console.error("[scheduler] failed", err);
  } finally {
    running = false;
  }
});

async function shutdown() {
  server.close();
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
