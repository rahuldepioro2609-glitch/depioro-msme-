import cron from "node-cron";
import { createApp } from "./app.js";
import { config } from "./config.js";
import { prisma } from "./db.js";
import { providers } from "./services/notify.js";
import { runScheduledAutomations } from "./services/automation.js";
import { publishDuePosts } from "./services/posts.js";

const app = createApp();

const server = app.listen(config.port, () => {
  console.log(`\n🚀 Depioro API running on http://localhost:${config.port}`);
  console.log(`   WhatsApp: ${providers.whatsapp} · Calls: ${providers.voice} · SMS: ${config.smsProvider}`);
});

let running = false;
cron.schedule(config.automationCron, async () => {
  if (running) return;
  running = true;
  try {
    const result = await runScheduledAutomations();
    const posts = await publishDuePosts();
    console.log("[scheduler]", JSON.stringify({ ...result, socialPosts: posts }));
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
