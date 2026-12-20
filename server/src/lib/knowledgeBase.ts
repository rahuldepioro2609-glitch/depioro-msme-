export const KB_ARTICLES_SETTING_KEY = "support_kb_articles";
export const KB_WALKTHROUGHS_SETTING_KEY = "support_walkthroughs";

export const KB_CATEGORIES = [
  "GETTING_STARTED",
  "GBP_LOCAL_SEO",
  "REVIEWS",
  "CONTENT_SOCIAL",
  "WHATSAPP_CRM",
  "BILLING_PLANS",
] as const;

export type KbCategory = (typeof KB_CATEGORIES)[number];

export interface KbArticle {
  slug: string;
  title: string;
  category: KbCategory;
  summary: string;
  body: string;
  steps: string[];
  tags: string[];
  published: boolean;
  helpfulCount: number;
  notHelpfulCount: number;
  updatedAt: string;
}

export interface KbWalkthroughStep {
  id: string;
  title: string;
  description: string;
  route: string;
  tip?: string;
}

export interface KbWalkthrough {
  id: string;
  title: string;
  description: string;
  estimatedMinutes: number;
  category: KbCategory;
  steps: KbWalkthroughStep[];
}

export interface KbArticleInput {
  slug: string;
  title: string;
  category: string;
  summary: string;
  body: string;
  steps?: string[];
  tags?: string[];
  published?: boolean;
}

export interface KbSummary {
  totalArticles: number;
  publishedArticles: number;
  draftArticles: number;
  totalWalkthroughs: number;
  totalHelpfulVotes: number;
  totalNotHelpfulVotes: number;
  helpfulnessRatePct: number;
  categoryCounts: Record<KbCategory, number>;
}

export const KB_CATEGORY_LABELS: Record<KbCategory, string> = {
  GETTING_STARTED: "Getting Started",
  GBP_LOCAL_SEO: "Google Profile & SEO",
  REVIEWS: "Reviews & Reputation",
  CONTENT_SOCIAL: "Content & Social",
  WHATSAPP_CRM: "WhatsApp & CRM",
  BILLING_PLANS: "Billing & Plans",
};

const DEFAULT_TS = "2026-12-01T00:00:00.000Z";

export const STARTER_KB_ARTICLES: KbArticle[] = [
  {
    slug: "first-10-minutes-setup",
    title: "Complete your first 10 minutes setup in DEPIORO AI",
    category: "GETTING_STARTED",
    summary:
      "Connect your business profile, set your primary city and language, and activate your daily growth checklist.",
    body: "Start by adding your accurate business name, phone number, city, and core service categories. DEPIORO AI uses this profile to localize every post, WhatsApp message, review reply, and SEO recommendation for Indian local customers.",
    steps: [
      "Open Settings and confirm your business name, WhatsApp number, and city/locality.",
      "Choose your primary brand tone and customer language (English, Hindi, or Hinglish).",
      "Add 3–5 top products or services so AI drafts mention real offers.",
      "Review the Dashboard Action Queue and complete your first quick win.",
    ],
    tags: ["onboarding", "setup", "profile", "start", "hindi", "hinglish"],
    published: true,
    helpfulCount: 18,
    notHelpfulCount: 1,
    updatedAt: DEFAULT_TS,
  },
  {
    slug: "optimize-google-business-profile",
    title: "Rank higher in local search with Google Business Profile",
    category: "GBP_LOCAL_SEO",
    summary:
      "Keep your NAP details consistent, upload geo-relevant photos weekly, and publish keyword-rich Google updates.",
    body: "Local Pack rankings depend heavily on profile completeness, active updates, and consistent reviews. Focus on filling out your primary and secondary categories, business hours (including Indian festival hours), and weekly service posts.",
    steps: [
      "Audit your Name, Address, and Phone (NAP) so it matches your website and GST/bill header.",
      "Add real storefront, staff, and product photos at least twice a week.",
      "Publish one Google post per week highlighting a seasonal offer or popular service.",
      "Track weekly search impressions and direction requests inside Local SEO.",
    ],
    tags: ["gbp", "google", "local seo", "maps", "ranking", "nap"],
    published: true,
    helpfulCount: 24,
    notHelpfulCount: 2,
    updatedAt: DEFAULT_TS,
  },
  {
    slug: "automate-review-replies-safely",
    title: "Respond to Google reviews quickly with AI drafts",
    category: "REVIEWS",
    summary:
      "Use tone-matched reply templates for 5-star praise and calm, resolution-focused replies for negative feedback.",
    body: "Fast, personalized replies signal reliability to both customers and Google. Always thank happy reviewers with natural keyword context, and invite unhappy customers to resolve the issue privately over phone or WhatsApp without arguing publicly.",
    steps: [
      "Open the Reviews inbox and filter for unanswered reviews first.",
      "Generate a draft reply matching the star rating and customer language.",
      "Verify factual details (names, offers, callback numbers) before publishing.",
      "Flag recurring complaints as tasks for your store team.",
    ],
    tags: ["reviews", "reputation", "replies", "negative review", "rating"],
    published: true,
    helpfulCount: 19,
    notHelpfulCount: 1,
    updatedAt: DEFAULT_TS,
  },
  {
    slug: "collect-more-customer-reviews",
    title: "How to ask happy customers for more reviews",
    category: "REVIEWS",
    summary:
      "Share your review link via WhatsApp or QR standee right after a positive purchase or service visit.",
    body: "Timing matters most when asking for reviews. Send a short, polite WhatsApp note within 2 hours of order delivery or appointment completion, or place a printed QR standee at your billing counter.",
    steps: [
      "Copy your direct review link or download the QR poster from the Reviews tab.",
      "Trigger a polite thank-you message with the link after completed orders.",
      "Never offer cash or discounts in exchange for 5-star ratings.",
    ],
    tags: ["reviews", "qr", "whatsapp", "link", "feedback"],
    published: true,
    helpfulCount: 15,
    notHelpfulCount: 0,
    updatedAt: DEFAULT_TS,
  },
  {
    slug: "festival-content-calendar",
    title: "Plan festival & weekly social posts in minutes",
    category: "CONTENT_SOCIAL",
    summary:
      "Batch-create Instagram, Facebook, and Google posts around local events, weekends, and Indian festivals.",
    body: "Consistent posting keeps your brand top-of-mind without daily stress. Use the Content Studio to draft a full week of captions in one sitting, customize the offer line, and schedule posts for peak evening browsing hours.",
    steps: [
      "Open Content Studio and pick your goal (offer, tip, testimonial, or festival wish).",
      "Generate captions in English, Hindi, or Hinglish tailored to your audience.",
      "Attach a real product photo or generated creative and schedule the publish slot.",
    ],
    tags: ["content", "social", "instagram", "facebook", "festival", "calendar"],
    published: true,
    helpfulCount: 14,
    notHelpfulCount: 1,
    updatedAt: DEFAULT_TS,
  },
  {
    slug: "whatsapp-lead-followups",
    title: "Convert more inquiries with WhatsApp CRM follow-ups",
    category: "WHATSAPP_CRM",
    summary:
      "Organize leads by stage, set follow-up reminders, and reuse approved templates for faster replies.",
    body: "Most local sales are lost because inquiries go unanswered for hours. Track every call, walk-in, and WhatsApp lead in one pipeline and follow up politely at 1 hour, 1 day, and 3 days with clear pricing or booking links.",
    steps: [
      "Log incoming inquiries in CRM with source (Google, Instagram, Walk-in, Referral).",
      "Move active prospects across stages: New, Contacted, Quoted, Won/Lost.",
      "Send concise follow-up messages using saved WhatsApp templates.",
      "Review overdue follow-ups every morning before opening hours.",
    ],
    tags: ["whatsapp", "crm", "leads", "followup", "templates", "sales"],
    published: true,
    helpfulCount: 22,
    notHelpfulCount: 2,
    updatedAt: DEFAULT_TS,
  },
  {
    slug: "manage-subscription-and-invoices",
    title: "Manage your plan, GST invoices & AI usage credits",
    category: "BILLING_PLANS",
    summary:
      "Upgrade or downgrade plans, download GST-ready invoices, and monitor monthly AI generation usage.",
    body: "You can inspect your current plan limits, billing cycle, and invoice history anytime from the Billing page. Add your GSTIN in workspace settings so future invoices carry compliant tax details.",
    steps: [
      "Navigate to Billing to view your active plan and remaining monthly usage.",
      "Update your billing name, address, and GSTIN before the next renewal date.",
      "Download past invoices directly as PDF or contact Support for custom agency plans.",
    ],
    tags: ["billing", "plan", "invoice", "gst", "credits", "subscription"],
    published: true,
    helpfulCount: 11,
    notHelpfulCount: 0,
    updatedAt: DEFAULT_TS,
  },
  {
    slug: "contact-support-and-sla",
    title: "How to raise a support ticket & track response times",
    category: "GETTING_STARTED",
    summary:
      "Choose the right category and priority, attach clear details, and reply directly in the two-way ticket thread.",
    body: "Every ticket shows your current status, assigned SLA response target, and full conversation history on both web and mobile. When our team asks a clarifying question, the ticket is marked Needs Reply so you never miss an update.",
    steps: [
      "Open the Support page and switch to the Support Tickets tab.",
      "Select a category (Technical, Billing, Integration, or Feature) and priority.",
      "Include the page name, business account, and steps to reproduce any issue.",
      "Reply in the thread anytime or close/reopen resolved tickets in one click.",
    ],
    tags: ["support", "ticket", "sla", "help", "contact", "response time"],
    published: true,
    helpfulCount: 13,
    notHelpfulCount: 0,
    updatedAt: DEFAULT_TS,
  },
];

export const STARTER_WALKTHROUGHS: KbWalkthrough[] = [
  {
    id: "first-10-min-launch",
    title: "First 10 Minutes Launch Checklist",
    description: "Get your workspace localized, brand-ready, and generating daily leads.",
    estimatedMinutes: 10,
    category: "GETTING_STARTED",
    steps: [
      {
        id: "w1-profile",
        title: "Verify business profile & location",
        description: "Confirm business name, phone, city, and primary service category.",
        route: "/settings",
        tip: "Accurate city + locality names dramatically improve AI draft relevance.",
      },
      {
        id: "w1-offers",
        title: "Add core products or services",
        description: "List at least 3 flagship services or offers for personalized campaigns.",
        route: "/dashboard",
        tip: "Include typical price ranges or starting fees if you share them publicly.",
      },
      {
        id: "w1-post",
        title: "Generate your first social post",
        description: "Create one localized post in English, Hindi, or Hinglish.",
        route: "/content",
      },
      {
        id: "w1-support",
        title: "Bookmark Support & Help Center",
        description: "Know where to find guides, walkthroughs, and direct ticket threads.",
        route: "/support",
      },
    ],
  },
  {
    id: "gbp-review-growth",
    title: "GBP & Review Growth Setup",
    description: "Strengthen local Google rankings and turn happy customers into 5-star reviews.",
    estimatedMinutes: 15,
    category: "GBP_LOCAL_SEO",
    steps: [
      {
        id: "w2-audit",
        title: "Review Local SEO completeness",
        description: "Check categories, hours, address consistency, and photo freshness.",
        route: "/seo",
      },
      {
        id: "w2-reply",
        title: "Reply to pending Google reviews",
        description: "Clear unanswered reviews using AI-assisted empathetic replies.",
        route: "/reviews",
        tip: "Always take sensitive complaints offline to phone or WhatsApp.",
      },
      {
        id: "w2-qr",
        title: "Prepare your review collection message",
        description: "Save a short WhatsApp follow-up link to send after happy visits.",
        route: "/reviews",
      },
    ],
  },
  {
    id: "whatsapp-crm-pipeline",
    title: "WhatsApp & CRM Pipeline Setup",
    description: "Capture every inquiry cleanly and stop losing warm local leads to slow replies.",
    estimatedMinutes: 12,
    category: "WHATSAPP_CRM",
    steps: [
      {
        id: "w3-leads",
        title: "Add or import your recent inquiries",
        description: "Capture active walk-in, call, and WhatsApp leads in one board.",
        route: "/crm",
      },
      {
        id: "w3-stage",
        title: "Assign next follow-up dates",
        description: "Every open lead should have a clear owner and next action date.",
        route: "/crm",
        tip: "Follow up within 1 hour for hot inquiries to double conversion rates.",
      },
      {
        id: "w3-template",
        title: "Create your standard quote follow-up",
        description: "Prepare a friendly reminder template for quotes older than 48 hours.",
        route: "/whatsapp",
      },
    ],
  },
];

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isValidCategory(value: string): value is KbCategory {
  return (KB_CATEGORIES as readonly string[]).includes(value);
}

function clampString(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function normalizeStringList(value: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of value) {
    const cleaned = clampString(raw, maxLen);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function normalizeKbArticles(raw: unknown): KbArticle[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return STARTER_KB_ARTICLES.map((a) => ({
      ...a,
      steps: [...a.steps],
      tags: [...a.tags],
    }));
  }

  const out: KbArticle[] = [];
  const seen = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const slug = clampString(obj.slug, 80).toLowerCase();
    const title = clampString(obj.title, 140);
    const summary = clampString(obj.summary, 280);
    const body = clampString(obj.body, 4000);
    if (!SLUG_REGEX.test(slug) || !title || !body || seen.has(slug)) continue;
    seen.add(slug);

    const categoryRaw = clampString(obj.category, 40).toUpperCase();
    const category: KbCategory = isValidCategory(categoryRaw) ? categoryRaw : "GETTING_STARTED";
    const helpfulCount =
      typeof obj.helpfulCount === "number" && Number.isFinite(obj.helpfulCount) && obj.helpfulCount >= 0
        ? Math.floor(obj.helpfulCount)
        : 0;
    const notHelpfulCount =
      typeof obj.notHelpfulCount === "number" && Number.isFinite(obj.notHelpfulCount) && obj.notHelpfulCount >= 0
        ? Math.floor(obj.notHelpfulCount)
        : 0;
    const updatedAt =
      typeof obj.updatedAt === "string" && !Number.isNaN(Date.parse(obj.updatedAt))
        ? obj.updatedAt
        : DEFAULT_TS;

    out.push({
      slug,
      title,
      category,
      summary: summary || body.slice(0, 180),
      body,
      steps: normalizeStringList(obj.steps, 12, 240),
      tags: normalizeStringList(obj.tags, 12, 32).map((t) => t.toLowerCase()),
      published: obj.published !== false,
      helpfulCount,
      notHelpfulCount,
      updatedAt,
    });
  }

  if (out.length === 0) {
    return STARTER_KB_ARTICLES.map((a) => ({
      ...a,
      steps: [...a.steps],
      tags: [...a.tags],
    }));
  }

  return out;
}

export function normalizeWalkthroughs(raw: unknown): KbWalkthrough[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return STARTER_WALKTHROUGHS.map((w) => ({
      ...w,
      steps: w.steps.map((s) => ({ ...s })),
    }));
  }

  const out: KbWalkthrough[] = [];
  const seen = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const id = clampString(obj.id, 80).toLowerCase();
    const title = clampString(obj.title, 120);
    const description = clampString(obj.description, 260);
    if (!SLUG_REGEX.test(id) || !title || seen.has(id)) continue;

    const categoryRaw = clampString(obj.category, 40).toUpperCase();
    const category: KbCategory = isValidCategory(categoryRaw) ? categoryRaw : "GETTING_STARTED";
    const estimatedMinutes =
      typeof obj.estimatedMinutes === "number" && Number.isFinite(obj.estimatedMinutes)
        ? Math.min(60, Math.max(1, Math.round(obj.estimatedMinutes)))
        : 10;

    const stepsRaw = Array.isArray(obj.steps) ? obj.steps : [];
    const steps: KbWalkthroughStep[] = [];
    const stepIds = new Set<string>();
    for (const sRaw of stepsRaw) {
      if (!sRaw || typeof sRaw !== "object") continue;
      const sObj = sRaw as Record<string, unknown>;
      const sId = clampString(sObj.id, 80).toLowerCase();
      const sTitle = clampString(sObj.title, 120);
      const sDesc = clampString(sObj.description, 260);
      const sRoute = clampString(sObj.route, 120);
      if (!sId || !sTitle || !sRoute.startsWith("/") || stepIds.has(sId)) continue;
      stepIds.add(sId);
      const tip = clampString(sObj.tip, 200);
      steps.push({
        id: sId,
        title: sTitle,
        description: sDesc,
        route: sRoute,
        ...(tip ? { tip } : {}),
      });
      if (steps.length >= 12) break;
    }

    if (steps.length === 0) continue;
    seen.add(id);
    out.push({
      id,
      title,
      description,
      estimatedMinutes,
      category,
      steps,
    });
  }

  return out.length > 0
    ? out
    : STARTER_WALKTHROUGHS.map((w) => ({
        ...w,
        steps: w.steps.map((s) => ({ ...s })),
      }));
}

export function validateKbArticleInput(
  input: unknown,
): { ok: true; value: KbArticleInput } | { ok: false; reason: string } {
  if (!input || typeof input !== "object") {
    return { ok: false, reason: "Article payload must be an object." };
  }
  const obj = input as Record<string, unknown>;
  const slug = clampString(obj.slug, 80).toLowerCase();
  const title = clampString(obj.title, 140);
  const category = clampString(obj.category, 40).toUpperCase();
  const summary = clampString(obj.summary, 280);
  const body = clampString(obj.body, 4000);

  if (!slug || !SLUG_REGEX.test(slug)) {
    return {
      ok: false,
      reason: "Slug must be lowercase letters, numbers, and hyphens only (e.g. 'setup-guide').",
    };
  }
  if (title.length < 4) {
    return { ok: false, reason: "Title must be at least 4 characters." };
  }
  if (!isValidCategory(category)) {
    return {
      ok: false,
      reason: `Category must be one of: ${KB_CATEGORIES.join(", ")}.`,
    };
  }
  if (body.length < 20) {
    return { ok: false, reason: "Body must be at least 20 characters." };
  }

  return {
    ok: true,
    value: {
      slug,
      title,
      category,
      summary: summary || body.slice(0, 180),
      body,
      steps: normalizeStringList(obj.steps, 12, 240),
      tags: normalizeStringList(obj.tags, 12, 32).map((t) => t.toLowerCase()),
      published: obj.published !== false,
    },
  };
}

export function filterKbArticles(
  articles: KbArticle[],
  options: { category?: string; q?: string; includeDrafts?: boolean } = {},
): KbArticle[] {
  const categoryFilter = (options.category ?? "").trim().toUpperCase();
  const query = (options.q ?? "").trim().toLowerCase();
  const tokens = query ? query.split(/\s+/).filter(Boolean) : [];
  const includeDrafts = Boolean(options.includeDrafts);

  const scored: Array<{ article: KbArticle; score: number }> = [];

  for (const article of articles) {
    if (!includeDrafts && !article.published) continue;
    if (categoryFilter && categoryFilter !== "ALL" && article.category !== categoryFilter) {
      continue;
    }

    if (tokens.length === 0) {
      scored.push({ article, score: 0 });
      continue;
    }

    const title = article.title.toLowerCase();
    const summary = article.summary.toLowerCase();
    const body = article.body.toLowerCase();
    const tags = article.tags.join(" ").toLowerCase();
    const steps = article.steps.join(" ").toLowerCase();

    let score = 0;
    let matchedAll = true;
    for (const token of tokens) {
      let tokenScore = 0;
      if (title.includes(token)) tokenScore += 10;
      if (tags.includes(token)) tokenScore += 6;
      if (summary.includes(token)) tokenScore += 4;
      if (steps.includes(token)) tokenScore += 2;
      if (body.includes(token)) tokenScore += 1;
      if (tokenScore === 0) {
        matchedAll = false;
        break;
      }
      score += tokenScore;
    }

    if (matchedAll) {
      scored.push({ article, score });
    }
  }

  return scored
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.article.helpfulCount !== a.article.helpfulCount) {
        return b.article.helpfulCount - a.article.helpfulCount;
      }
      return a.article.title.localeCompare(b.article.title);
    })
    .map((entry) => entry.article);
}

export function applyKbFeedback(
  articles: KbArticle[],
  slug: string,
  helpful: boolean,
): { articles: KbArticle[]; updated: KbArticle } | null {
  const targetSlug = slug.trim().toLowerCase();
  const idx = articles.findIndex((a) => a.slug === targetSlug && a.published);
  if (idx === -1) return null;

  const current = articles[idx];
  const updated: KbArticle = {
    ...current,
    helpfulCount: helpful ? current.helpfulCount + 1 : current.helpfulCount,
    notHelpfulCount: helpful ? current.notHelpfulCount : current.notHelpfulCount + 1,
    updatedAt: new Date().toISOString(),
  };

  const next = articles.slice();
  next[idx] = updated;
  return { articles: next, updated };
}

export function computeKbSummary(
  articles: KbArticle[],
  walkthroughs: KbWalkthrough[],
  options: { publishedOnly?: boolean } = {},
): KbSummary {
  const categoryCounts: Record<KbCategory, number> = {
    GETTING_STARTED: 0,
    GBP_LOCAL_SEO: 0,
    REVIEWS: 0,
    CONTENT_SOCIAL: 0,
    WHATSAPP_CRM: 0,
    BILLING_PLANS: 0,
  };

  let publishedArticles = 0;
  let draftArticles = 0;
  let totalHelpfulVotes = 0;
  let totalNotHelpfulVotes = 0;

  for (const a of articles) {
    if (a.published) {
      publishedArticles += 1;
    } else {
      draftArticles += 1;
      if (options.publishedOnly) continue;
    }
    categoryCounts[a.category] += 1;
    totalHelpfulVotes += a.helpfulCount;
    totalNotHelpfulVotes += a.notHelpfulCount;
  }

  const totalVotes = totalHelpfulVotes + totalNotHelpfulVotes;
  const helpfulnessRatePct =
    totalVotes > 0 ? Math.round((totalHelpfulVotes / totalVotes) * 100) : 100;

  return {
    totalArticles: options.publishedOnly ? publishedArticles : articles.length,
    publishedArticles,
    draftArticles,
    totalWalkthroughs: walkthroughs.length,
    totalHelpfulVotes,
    totalNotHelpfulVotes,
    helpfulnessRatePct,
    categoryCounts,
  };
}

function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function formatKbCsv(articles: KbArticle[]): string {
  const headers = [
    "slug",
    "title",
    "category",
    "published",
    "summary",
    "tags",
    "steps_count",
    "helpful_count",
    "not_helpful_count",
    "updated_at",
  ];
  const rows = articles.map((a) => [
    escapeCsvCell(a.slug),
    escapeCsvCell(a.title),
    escapeCsvCell(a.category),
    escapeCsvCell(a.published ? "true" : "false"),
    escapeCsvCell(a.summary),
    escapeCsvCell(a.tags.join("; ")),
    escapeCsvCell(a.steps.length),
    escapeCsvCell(a.helpfulCount),
    escapeCsvCell(a.notHelpfulCount),
    escapeCsvCell(a.updatedAt),
  ]);
  return [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
}
