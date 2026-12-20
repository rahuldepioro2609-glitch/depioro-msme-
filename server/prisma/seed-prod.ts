/**
 * Idempotent, non-destructive production bootstrap seed.
 * Upserts canonical SaaS Plans and default SystemSettings without touching user/tenant data.
 * Run: npm --prefix server run db:seed:prod
 */
import { prisma } from "../src/db.js";

export const DEFAULT_PLANS = [
  {
    code: "FREE" as const,
    name: "Free",
    tagline: "Try Depioro AI on 1 business",
    monthlyPrice: 0,
    annualPrice: 0,
    monthlyCredits: 50,
    maxBusinesses: 1,
    sortOrder: 0,
    features: [
      "50 AI credits / month",
      "1 business profile",
      "Google Score & basic audit",
      "Manual social poster studio",
    ],
  },
  {
    code: "STARTER" as const,
    name: "Growth",
    tagline: "Core plan for local businesses (₹899/mo)",
    monthlyPrice: 89900,
    annualPrice: 899000,
    monthlyCredits: 600,
    maxBusinesses: 1,
    sortOrder: 1,
    features: [
      "600 AI credits / month",
      "Google Profile, AI Posts & Review Replies",
      "WhatsApp inbox, CRM & auto-reminders",
      "Free Business Website + PWA/Mobile App on 1-Year plan",
    ],
  },
  {
    code: "PROFESSIONAL" as const,
    name: "Pro",
    tagline: "Full autopilot for serious growth",
    monthlyPrice: 149900,
    annualPrice: 1499000,
    monthlyCredits: 1500,
    maxBusinesses: 3,
    sortOrder: 2,
    features: [
      "1,500 AI credits / month",
      "Up to 3 business profiles",
      "Facebook, Instagram & Google auto-posting",
      "Competitor radar, Geo-Grid & Free Website + App (Annual)",
    ],
  },
  {
    code: "BUSINESS" as const,
    name: "Agency",
    tagline: "For multi-branch brands & agencies",
    monthlyPrice: 299900,
    annualPrice: 2999000,
    monthlyCredits: 5000,
    maxBusinesses: 10,
    sortOrder: 3,
    features: [
      "5,000 AI credits / month",
      "Up to 10 business profiles",
      "White-label portals & custom domains",
      "Free Website + Branded PWA + priority support (Annual)",
    ],
  },
];

async function main() {
  for (const plan of DEFAULT_PLANS) {
    await prisma.plan.upsert({
      where: { code: plan.code },
      update: {
        name: plan.name,
        tagline: plan.tagline,
        monthlyPrice: plan.monthlyPrice,
        annualPrice: plan.annualPrice,
        monthlyCredits: plan.monthlyCredits,
        maxBusinesses: plan.maxBusinesses,
        sortOrder: plan.sortOrder,
        features: plan.features,
        active: true,
      },
      create: plan,
    });
  }

  await prisma.systemSetting.upsert({
    where: { key: "credit_costs" },
    update: {},
    create: {
      key: "credit_costs",
      value: {
        AI_POST: 2,
        AI_REWRITE: 1,
        AI_AUDIT: 3,
        AI_REPLY: 1,
        AI_CHAT: 1,
        AI_COMPETITOR: 2,
        AI_KEYWORDS: 2,
      },
    },
  });

  await prisma.systemSetting.upsert({
    where: { key: "platform_config" },
    update: {},
    create: {
      key: "platform_config",
      value: {
        maintenanceMode: false,
        announcementBanner: "",
        supportEmail: "support@depioro.ai",
        defaultFreeCredits: 50,
      },
    },
  });

  console.log(`✅ Production bootstrap complete (${DEFAULT_PLANS.length} plans + system settings verified).`);
}

main()
  .catch((err) => {
    console.error("Production seed failed:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
