import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { Business } from "@prisma/client";
import * as z from "zod/v4";
import { aiLive, aiModel, aiProvider, config } from "../config.js";
import { HttpError } from "../lib/http.js";
import { links } from "./templates.js";

/**
 * Depioro AI: all AI calls live here.
 * - Claude (claude-opus-5-5) with structured outputs when ANTHROPIC_API_KEY is set
 * - Groq (free tier, openai/gpt-oss-120b) with JSON-schema outputs when GROQ_API_KEY is set
 * - built-in templates otherwise ("test mode"), so every screen works without a key
 */

export type Lang = "hinglish" | "hindi" | "english";
const LANG_RULE: Record<Lang, string> = {
  hinglish: "Write in Hinglish: conversational Hindi in Roman script mixed with simple English, the way Indian shop owners text customers.",
  hindi: "Write in simple Hindi using Devanagari script. Keep brand names and prices as they are.",
  english: "Write in simple Indian English.",
};

let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic());

export const aiStatus = () => ({ mode: aiProvider(), model: aiModel() });

// ---------- cost guard: simple per-business hourly limit ----------
const usage = new Map<string, number[]>();
function checkQuota(businessId: string) {
  const hourAgo = Date.now() - 3600_000;
  const calls = (usage.get(businessId) ?? []).filter((t) => t > hourAgo);
  if (calls.length >= config.ai.maxCallsPerHour) throw new HttpError(429, "AI limit reached for this hour. Please try again later.");
  calls.push(Date.now());
  usage.set(businessId, calls);
}

/** "Monday, 23 November 2026" in India time; for a YYYY-MM-DD date or today. */
const istDay = (isoDate?: string) =>
  new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(
    isoDate ? new Date(`${isoDate}T12:00:00+05:30`) : new Date(),
  );

/** Added to every system prompt: the free models in particular tend to fill gaps with invented details. */
const FACTS_RULE =
  "\n\nStrict facts rule: use ONLY the business facts given (name, type, city, products, prices, offers). " +
  "Never change what kind of business it is (a kirana/grocery store is not a café or restaurant). " +
  "Never invent products, dishes, services, prices, discounts or opening hours that are not given. " +
  "Spell the city exactly as given and use it in local hashtags. " +
  "Do not mention a weekday unless it is the publish day given; never write the wrong day.";

const businessContext = (b: Business) =>
  [
    `Today: ${istDay()} (India time)`,
    `Business: ${b.name}`,
    b.category ? `Type: ${b.category}` : null,
    b.city ? `City: ${b.city}` : null,
    `Phone/WhatsApp: ${b.phone}`,
    `Online store: ${links.store(b)}`,
    b.storeTagline ? `Tagline: ${b.storeTagline}` : null,
  ]
    .filter(Boolean)
    .join("\n");

type StructuredOpts = {
  system: string;
  prompt: string;
  effort?: "low" | "medium" | "high";
  history?: { role: "user" | "assistant"; content: string }[];
};

/** One structured AI call (Claude or Groq). Refusals, truncation and bad JSON become friendly errors. */
async function structured<S extends z.ZodType>(businessId: string, schema: S, opts: StructuredOpts): Promise<z.infer<S>> {
  checkQuota(businessId);
  const o = { ...opts, system: opts.system + FACTS_RULE };
  return aiProvider() === "groq" ? groqStructured(schema, o) : claudeStructured(schema, o);
}

async function claudeStructured<S extends z.ZodType>(schema: S, opts: StructuredOpts): Promise<z.infer<S>> {
  try {
    const res = await getClient().beta.messages.parse({
      model: aiModel(),
      max_tokens: 16000,
      // if a safety classifier declines, the API retries on a suitable fallback model in the same call
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: opts.effort ?? "medium", format: betaZodOutputFormat(schema) },
      system: opts.system,
      messages: [...(opts.history ?? []), { role: "user", content: opts.prompt }],
    });
    if (res.stop_reason === "refusal") throw new HttpError(422, "Depioro AI couldn't help with this request. Please rephrase it.");
    if (res.stop_reason === "max_tokens") throw new HttpError(502, "Depioro AI's answer was too long. Please ask for less at once.");
    if (!res.parsed_output) throw new HttpError(502, "Depioro AI gave an unexpected answer. Please try again.");
    return res.parsed_output as z.infer<S>;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (err instanceof Anthropic.AuthenticationError) throw new HttpError(503, "AI key is invalid. Check ANTHROPIC_API_KEY in server/.env");
    if (err instanceof Anthropic.RateLimitError) throw new HttpError(429, "AI is busy right now. Please try again in a minute.");
    if (err instanceof Anthropic.APIConnectionError) throw new HttpError(503, "Could not reach the AI service. Check the internet connection.");
    if (err instanceof Anthropic.APIError) {
      console.error("[ai]", err.status, err.message);
      throw new HttpError(502, "Depioro AI had a problem. Please try again.");
    }
    throw err;
  }
}

// ---------- Groq (OpenAI-compatible chat completions) ----------

const jsonSchemaCache = new WeakMap<z.ZodType, Record<string, unknown>>();
function jsonSchemaOf(schema: z.ZodType): Record<string, unknown> {
  let js = jsonSchemaCache.get(schema);
  if (!js) {
    js = z.toJSONSchema(schema) as Record<string, unknown>;
    delete js.$schema;
    jsonSchemaCache.set(schema, js);
  }
  return js;
}

/** Models sometimes wrap JSON in ``` fences or add a sentence around it; keep only the object. */
function extractJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf("{");
    const b = t.lastIndexOf("}");
    if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
    throw new Error("no JSON object in reply");
  }
}

async function groqStructured<S extends z.ZodType>(schema: S, opts: StructuredOpts): Promise<z.infer<S>> {
  const model = aiModel();
  const js = jsonSchemaOf(schema);
  // json_schema mode when the model supports it; plain JSON mode (schema in the prompt) as a fallback
  let useSchemaFormat = true;
  let lastProblem = "";

  for (let attempt = 0; attempt < 3; attempt++) {
    const system =
      opts.system +
      "\n\nReply with ONLY one JSON object (no markdown, no extra text) that matches this JSON schema:\n" +
      JSON.stringify(js) +
      (lastProblem ? `\nYour previous reply was invalid (${lastProblem}). Follow the schema exactly.` : "");
    const body: Record<string, unknown> = {
      model,
      messages: [{ role: "system", content: system }, ...(opts.history ?? []), { role: "user", content: opts.prompt }],
      response_format: useSchemaFormat ? { type: "json_schema", json_schema: { name: "answer", schema: js } } : { type: "json_object" },
      max_completion_tokens: 8000,
      temperature: 0.7,
    };
    if (model.includes("gpt-oss")) body.reasoning_effort = opts.effort ?? "medium";

    let res: Response;
    try {
      res = await fetch(`${config.ai.groqBaseUrl}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.ai.groqKey}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(90_000),
      });
    } catch (err) {
      console.error("[ai:groq] network", err);
      throw new HttpError(503, "Could not reach the AI service. Check the internet connection.");
    }

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      if (res.status === 401 || res.status === 403) throw new HttpError(503, "AI key is invalid. Check GROQ_API_KEY in server/.env");
      if (res.status === 429) throw new HttpError(429, "AI is busy right now (free limit reached). Please try again in a minute.");
      if (res.status === 404) {
        console.error("[ai:groq] 404", detail);
        throw new HttpError(503, `AI model "${model}" is not available on Groq. Set AI_MODEL in server/.env to a current model.`);
      }
      // the model may not support json_schema, or it produced output that failed Groq's own schema check: retry
      if (res.status === 400 && attempt < 2) {
        console.warn("[ai:groq] 400, retrying", detail.slice(0, 300));
        if (/response_format|json_schema/i.test(detail) && !/failed_generation|validate/i.test(detail)) useSchemaFormat = false;
        lastProblem = "it did not match the schema";
        continue;
      }
      console.error("[ai:groq]", res.status, detail.slice(0, 500));
      throw new HttpError(502, "Depioro AI had a problem. Please try again.");
    }

    const data = (await res.json()) as { choices?: { message?: { content?: string | null }; finish_reason?: string }[] };
    const choice = data.choices?.[0];
    if (choice?.finish_reason === "length") throw new HttpError(502, "Depioro AI's answer was too long. Please ask for less at once.");
    const content = choice?.message?.content ?? "";

    try {
      const parsed = schema.safeParse(extractJson(content));
      if (parsed.success) return parsed.data as z.infer<S>;
      lastProblem = parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "root"}: ${i.message}`).join("; ");
    } catch (err) {
      lastProblem = err instanceof Error ? err.message : "not valid JSON";
    }
    console.warn(`[ai:groq] bad output (attempt ${attempt + 1}): ${lastProblem}`);
  }
  throw new HttpError(502, "Depioro AI gave an unexpected answer. Please try again.");
}

// =====================================================================
// 1. Social posts (caption + poster text)
// =====================================================================

const THEMES = ["festive", "royal", "fresh", "night"] as const;

const PostIdea = z.object({
  caption: z.string().describe("Facebook/Instagram caption, 3-6 short lines with a few emojis and a clear call to action"),
  hashtags: z.array(z.string()).describe("5-8 hashtags including the # sign, mix of local and festival tags"),
  headline: z.string().describe("Poster headline, max 40 characters"),
  subtext: z.string().describe("Poster supporting line, max 90 characters"),
  badge: z.string().describe("Short offer badge in capitals, max 18 characters, e.g. FLAT 20% OFF. Empty string if not an offer"),
  theme: z.enum(THEMES).describe("Poster colour theme: festive (orange-red), royal (indigo-violet), fresh (green), night (dark)"),
});
const PostIdeas = z.object({ ideas: z.array(PostIdea) });
export type PostIdea = z.infer<typeof PostIdea>;

export interface PostRequest {
  kind: "FESTIVAL" | "OFFER" | "PRODUCT" | "GREETING" | "TIP" | "OTHER";
  occasion?: string | null;
  topic?: string | null;
  products?: { name: string; price: number; mrp: number | null }[];
  language: Lang;
  count: number;
  /** YYYY-MM-DD the post will be published (agent posts); defaults to today */
  forDate?: string | null;
}

const rs = (paise: number) => `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;

export async function generatePosts(b: Business, req: PostRequest): Promise<PostIdea[]> {
  if (!aiLive()) return mockPosts(b, req);
  const productLines = req.products?.length
    ? "Products to feature:\n" + req.products.map((p) => `- ${p.name}: ${rs(p.price)}${p.mrp && p.mrp > p.price ? ` (MRP ${rs(p.mrp)})` : ""}`).join("\n")
    : "";
  const out = await structured(b.id, PostIdeas, {
    system:
      "You are Depioro AI, a social media marketer for small Indian local businesses (kirana, retail, salons, restaurants, services). " +
      "You write warm, honest, festive posts that bring customers to the shop. Never invent discounts, prices or claims the owner did not give; " +
      "if no offer is given, write a greeting or general invitation instead and leave the badge empty. Keep posts respectful of all communities.",
    prompt: [
      businessContext(b),
      `Post type: ${req.kind}`,
      `This post will be published on: ${istDay(req.forDate ?? undefined)}`,
      req.occasion ? `Occasion: ${req.occasion}` : null,
      req.topic ? `Owner's note: ${req.topic}` : null,
      productLines || null,
      LANG_RULE[req.language],
      `Write ${req.count} different post options. Each caption should end with how to order: WhatsApp ${b.phone} or the online store link.`,
    ]
      .filter(Boolean)
      .join("\n"),
  });
  return out.ideas.slice(0, req.count).map(cleanIdea);
}

function cleanIdea(i: PostIdea): PostIdea {
  return {
    ...i,
    headline: i.headline.slice(0, 50),
    subtext: i.subtext.slice(0, 110),
    badge: i.badge.slice(0, 22),
    hashtags: i.hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`).replace(/\s+/g, "")).slice(0, 10),
  };
}

function mockPosts(b: Business, req: PostRequest): PostIdea[] {
  const occ = req.occasion ?? (req.kind === "OFFER" ? "Special Offer" : req.kind === "PRODUCT" ? "New Arrival" : "Aaj ka din");
  const store = links.store(b);
  const tag = `#${b.name.replace(/[^A-Za-z0-9]/g, "")}`;
  const product = req.products?.[0];
  const offer = req.topic?.match(/\d+\s?%/)?.[0];
  const hindi = req.language === "hindi";
  const english = req.language === "english";
  const ideas: PostIdea[] = [
    {
      caption: hindi
        ? `✨ ${occ} की हार्दिक शुभकामनाएं! ✨\n${b.name} की तरफ़ से आपको और आपके परिवार को ढेर सारी खुशियां।\n🛍️ ऑर्डर करें: ${store}\n📞 WhatsApp: ${b.phone}`
        : english
          ? `✨ Happy ${occ}! ✨\nWarm wishes from all of us at ${b.name}.\n🛍️ Order online: ${store}\n📞 WhatsApp: ${b.phone}`
          : `✨ ${occ} ki dher saari shubhkamnayein! ✨\n${b.name} ki taraf se aapko aur aapke parivaar ko khushiyon bhara tyohaar.\n🛍️ Ghar baithe order karein: ${store}\n📞 WhatsApp: ${b.phone}`,
      hashtags: [tag, `#${occ.replace(/[^A-Za-z]/g, "")}`, "#ShopLocal", "#VocalForLocal", "#India"],
      headline: hindi ? `${occ} की शुभकामनाएं` : `Happy ${occ}`,
      subtext: english ? `Warm wishes from ${b.name}` : `${b.name} ki taraf se shubhkamnayein`,
      badge: "",
      theme: "festive",
    },
    {
      caption: product
        ? `🆕 ${product.name} ab sirf ${rs(product.price)} mein${product.mrp && product.mrp > product.price ? ` (MRP ${rs(product.mrp)})` : ""}!\nStock limited hai, aaj hi mangwayein.\n🛒 ${store}\n📞 ${b.phone}`
        : `🎉 ${occ} special!\n${b.name} par aaiye aur dekhiye hamare naye products.${offer ? ` Sabhi products par ${offer} chhoot!` : ""}\n🛒 Order: ${store}\n📞 ${b.phone}`,
      hashtags: [tag, "#Offer", "#Sale", "#ShopLocal", `#${(b.city ?? "India").replace(/\s/g, "")}`],
      headline: product ? product.name.slice(0, 40) : `${occ} Special`,
      subtext: product ? `Sirf ${rs(product.price)} mein. Aaj hi order karein!` : "Naye products, best daam. Aaj hi visit karein!",
      badge: offer ? `FLAT ${offer.replace(/\s/g, "")} OFF` : product?.mrp && product.mrp > product.price ? `SAVE ${rs(product.mrp - product.price)}` : "",
      theme: "royal",
    },
    {
      caption: `🙏 Namaste!\n${b.name} mein aapka swagat hai. Quality saaman, sahi daam aur ghar tak delivery.\n📲 WhatsApp karein: ${b.phone}\n🛍️ ${store}`,
      hashtags: [tag, "#LocalBusiness", "#HomeDelivery", "#ShopLocal", "#Trust"],
      headline: "Aapki apni dukaan",
      subtext: "Quality saaman · Sahi daam · Ghar tak delivery",
      badge: "",
      theme: "fresh",
    },
  ];
  return ideas.slice(0, req.count);
}

// =====================================================================
// 2. Google profile advice + review replies
// =====================================================================

const ActionPlan = z.object({
  summary: z.string().describe("2-3 sentence plain-language verdict on the profile for the owner"),
  actions: z.array(
    z.object({
      title: z.string().describe("Short action, e.g. 'Upload 10 new shop photos'"),
      why: z.string().describe("One sentence on why it brings more customers"),
      how: z.string().describe("Concrete steps the owner can do from their phone today"),
      impact: z.enum(["HIGH", "MEDIUM", "LOW"]),
    }),
  ),
});
export type ActionPlan = z.infer<typeof ActionPlan>;

export interface ScoreItem {
  key: string;
  label: string;
  points: number;
  max: number;
  tip: string;
}

export async function googleAdvice(b: Business, profile: Record<string, unknown>, breakdown: ScoreItem[], language: Lang): Promise<ActionPlan> {
  const weak = breakdown.filter((x) => x.points < x.max).sort((a, b2) => b2.max - b2.points - (a.max - a.points));
  if (!aiLive()) {
    return {
      summary: `Aapka Google profile ${breakdown.reduce((s, x) => s + x.points, 0)}/100 par hai. Neeche diye kaam karne se Google Maps par aapki dukaan zyada logon ko dikhegi.`,
      actions: weak.slice(0, 5).map((x) => ({
        title: x.tip,
        why: `${x.label} se Google aapki dukaan ko upar dikhata hai (abhi ${x.points}/${x.max}).`,
        how: "Google Maps app → Aapka business profile → Edit profile mein ye update karein.",
        impact: x.max - x.points >= 10 ? "HIGH" : x.max - x.points >= 5 ? "MEDIUM" : "LOW",
      })),
    };
  }
  return structured(b.id, ActionPlan, {
    system:
      "You are Depioro AI, a local-SEO coach for small Indian businesses on Google Maps (Google Business Profile). " +
      "Give practical, honest advice a non-technical shop owner can follow on a phone. Never suggest fake reviews, review gating, or keyword stuffing.",
    prompt: [
      businessContext(b),
      "Profile facts (JSON):",
      JSON.stringify(profile),
      "Score breakdown (JSON):",
      JSON.stringify(breakdown),
      LANG_RULE[language],
      "Write a short summary and 4-6 prioritised actions, biggest score gain first.",
    ].join("\n"),
  });
}

const Replies = z.object({ replies: z.array(z.object({ index: z.number().int(), reply: z.string() })) });

export async function reviewReplies(b: Business, reviews: { author: string; rating: number; text: string }[], language: Lang) {
  if (!reviews.length) return [];
  if (!aiLive()) {
    return reviews.map((r) =>
      r.rating >= 4
        ? `Bahut bahut dhanyavaad ${r.author} ji! 🙏 Aapka vishwas hi hamari taakat hai. Phir se ${b.name} aaiyega!`
        : `${r.author} ji, aapke feedback ke liye dhanyavaad. Hamein afsos hai ki anubhav accha nahi raha. Kripya ${b.phone} par baat karein, hum zaroor theek karenge. 🙏`,
    );
  }
  const out = await structured(b.id, Replies, {
    system:
      "You are Depioro AI. Write short, polite public replies from a small Indian business owner to Google reviews. " +
      "Thank happy customers by name; for unhappy ones apologise, don't argue, and invite them to call. 1-3 sentences each, no hashtags.",
    prompt: [
      businessContext(b),
      LANG_RULE[language],
      "Reviews:",
      ...reviews.map((r, i) => `[${i}] ${r.author} (${r.rating}★): ${r.text || "(no text)"}`),
      "Return one reply per review using the same index.",
    ].join("\n"),
    effort: "low",
  });
  return reviews.map((_, i) => out.replies.find((r) => r.index === i)?.reply ?? "");
}

// =====================================================================
// 3. Depioro AI assistant chat (answers from a snapshot of the business data)
// =====================================================================

const ChatAnswer = z.object({
  reply: z.string().describe("Answer to the owner, short and practical. Use ₹ amounts and names from the data. Plain text with line breaks, no markdown tables."),
  campaign: z
    .object({
      name: z.string(),
      message: z.string().describe("WhatsApp message; may use {name}, {business}, {balance}, {store} placeholders"),
      audience: z.enum(["ALL", "DUE"]),
    })
    .nullable()
    .describe("Only when the owner asks to send/write a WhatsApp campaign or offer message; otherwise null"),
  post: z
    .object({ occasion: z.string(), kind: z.enum(["FESTIVAL", "OFFER", "PRODUCT", "GREETING"]) })
    .nullable()
    .describe("Only when the owner asks for a social media post or poster; otherwise null"),
});
export type ChatAnswer = z.infer<typeof ChatAnswer>;

export async function chatReply(
  b: Business,
  snapshot: string,
  history: { role: "user" | "assistant"; content: string }[],
  message: string,
  language: Lang,
): Promise<ChatAnswer> {
  if (!aiLive()) return mockChat(b, snapshot, message);
  return structured(b.id, ChatAnswer, {
    system:
      "You are Depioro AI, the marketing assistant inside the Depioro app for a small Indian local business owner. " +
      "You help them get more customers through Google Maps (profile score, reviews, keywords, competitors), Facebook/Instagram posts, WhatsApp offers and their website. " +
      "Answer questions about their marketing (and sales, customers or orders if asked) using ONLY the data snapshot given in the latest message; " +
      "if the data doesn't contain the answer, say so and suggest where in the app to look. Give practical marketing ideas for Indian local businesses. " +
      "You cannot send messages or change data yourself: when the owner wants a WhatsApp campaign, draft it in `campaign` and tell them to review and send it; " +
      `when they want a social post, fill \`post\`. ${LANG_RULE[language]}`,
    history: history.map((h) => ({ role: h.role, content: h.content })),
    prompt: `Business data snapshot (as of now):\n${snapshot}\n\nOwner's message: ${message}`,
    effort: "medium",
  });
}

function mockChat(b: Business, snapshot: string, message: string): ChatAnswer {
  const m = message.toLowerCase();
  const line = (label: string) => snapshot.split("\n").find((l) => l.startsWith(label)) ?? "";
  if (/(campaign|offer|message|bhej|whatsapp)/.test(m)) {
    return {
      reply: "Maine aapke customers ke liye ek WhatsApp offer message likha hai. Neeche 'Create campaign' dabakar check karein aur bhejein.",
      campaign: {
        name: "AI offer",
        message: `Namaste {name} ji 🙏\n${b.name} mein is hafte special offer! Naye products aur best daam.\nOrder karein: {store}`,
        audience: "ALL",
      },
      post: null,
    };
  }
  if (/(post|poster|instagram|facebook)/.test(m)) {
    return { reply: "Ye raha post ka idea. 'Create post' dabakar AI Studio mein poster aur caption banayein.", campaign: null, post: { occasion: "Weekend Sale", kind: "OFFER" } };
  }
  if (/(udhaar|due|baaki|pending|lena)/.test(m)) {
    return { reply: `${line("Total to collect")}\n${line("Top dues")}\n\nTip: Automation page par 'Automatic payment reminders' on kar dein.`, campaign: null, post: null };
  }
  if (/(sale|sales|bikri|kamai|revenue)/.test(m)) {
    return { reply: `${line("Sales today")}\n${line("Sales last 30 days")}\n${line("Top products (30 days)")}`, campaign: null, post: null };
  }
  return {
    reply:
      "Main Depioro AI hoon (abhi test mode mein). Aap mujhse pooch sakte hain:\n• Google par zyada customers kaise aayein?\n• Reviews kaise badhaun?\n• Customers ke liye offer message likho\n• Agle festival ka post banao\n\nAsli AI jawab ke liye server/.env mein GROQ_API_KEY (free) ya ANTHROPIC_API_KEY daalein.",
    campaign: null,
    post: null,
  };
}

// =====================================================================
// 4. Competitor comparison + keyword ideas
// =====================================================================

export interface CompetitorFacts {
  name: string;
  rating: number | null;
  reviewCount: number;
  photoCount: number;
}

const CompetitorInsights = z.object({
  summary: z.string().describe("2 sentences comparing the shop with nearby competitors"),
  strengths: z.array(z.string()).describe("2-4 things the shop does better than competitors, based only on the numbers given"),
  weaknesses: z.array(z.string()).describe("2-4 things competitors do better, based only on the numbers given"),
  actions: z.array(z.object({ title: z.string(), how: z.string() })).describe("3-4 concrete steps to beat these competitors on Google Maps"),
});
export type CompetitorInsights = z.infer<typeof CompetitorInsights>;

const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);

export async function competitorInsights(b: Business, you: CompetitorFacts, rows: CompetitorFacts[], language: Lang): Promise<CompetitorInsights> {
  if (!aiLive()) {
    const r = avg(rows.map((x) => x.rating ?? 0).filter(Boolean));
    const rc = Math.round(avg(rows.map((x) => x.reviewCount)));
    const pc = Math.round(avg(rows.map((x) => x.photoCount)));
    const strengths: string[] = [];
    const weaknesses: string[] = [];
    (you.rating ?? 0) >= r ? strengths.push(`Aapki rating (${you.rating ?? "-"}) area ke average ${r.toFixed(1)} se behtar hai`) : weaknesses.push(`Aapki rating (${you.rating ?? "-"}) area ke average ${r.toFixed(1)} se kam hai`);
    you.reviewCount >= rc ? strengths.push(`Aapke paas ${you.reviewCount} reviews hain, average ${rc} se zyada`) : weaknesses.push(`Competitors ke paas average ${rc} reviews hain, aapke sirf ${you.reviewCount}`);
    you.photoCount >= pc ? strengths.push(`Photos achhi sankhya mein hain (${you.photoCount})`) : weaknesses.push(`Competitors average ${pc} photos rakhte hain, aapke ${you.photoCount}`);
    return {
      summary: `Aapke paas ${rows.length} competitors mile. ${weaknesses.length > strengths.length ? "Kuch cheezon mein aap peeche hain, par sudhaar aasaan hai." : "Aap kaafi achhi position mein hain, isse banaye rakhein."}`,
      strengths,
      weaknesses,
      actions: [
        { title: "Har customer se review maangein", how: "Bill ke WhatsApp message ke saath Google review link bhejein." },
        { title: "Har hafte 3 nayi photos daalein", how: "Naye stock, dukaan aur team ki photos Google profile par upload karein." },
        { title: "Har review ka reply karein", how: "Depioro AI ke Reviews tab se ek click mein reply likhein." },
      ],
    };
  }
  return structured(b.id, CompetitorInsights, {
    system:
      "You are Depioro AI, a local-SEO coach for small Indian businesses. Compare the shop with nearby competitors on Google Maps using only the numbers given. " +
      "Be specific and encouraging; never suggest fake reviews or copying competitors' content.",
    prompt: [businessContext(b), "Your shop:", JSON.stringify(you), "Nearby competitors:", JSON.stringify(rows), LANG_RULE[language]].join("\n"),
  });
}

const KeywordIdeas = z.object({
  keywords: z.array(
    z.object({
      keyword: z.string().describe("A search phrase customers type into Google Maps, e.g. 'kirana store near me'"),
      popularity: z.enum(["HIGH", "MEDIUM", "LOW"]).describe("Your estimate of how often people search this"),
    }),
  ),
});
export type KeywordIdea = z.infer<typeof KeywordIdeas>["keywords"][number];

export async function keywordIdeas(b: Business, category: string, area: string, count: number): Promise<KeywordIdea[]> {
  if (!aiLive()) {
    const c = category.toLowerCase();
    return [
      { keyword: `${c} near me`, popularity: "HIGH" as const },
      { keyword: `best ${c} in ${area}`, popularity: "HIGH" as const },
      { keyword: `${c} ${area}`, popularity: "MEDIUM" as const },
      { keyword: `${c} home delivery ${area}`, popularity: "MEDIUM" as const },
      { keyword: `${c} open now`, popularity: "MEDIUM" as const },
      { keyword: `cheap ${c} near me`, popularity: "LOW" as const },
    ]
      .map((k) => ({ ...k, keyword: k.keyword.toLowerCase() }))
      .slice(0, count);
  }
  const out = await structured(b.id, KeywordIdeas, {
    system:
      "You are Depioro AI, a local-SEO expert for India. Suggest the Google Maps search phrases real customers type to find a business like this one. " +
      "Mostly English or Hinglish as typed on phones, short (2-6 words), include 'near me' and area/city variants, no brand names of other businesses.",
    prompt: `${businessContext(b)}\nGoogle category: ${category}\nArea: ${area}\nSuggest ${count} keywords, most important first.`,
    effort: "low",
  });
  const seen = new Set<string>();
  return out.keywords
    .map((k) => ({ ...k, keyword: k.keyword.trim().toLowerCase().slice(0, 80) }))
    .filter((k) => k.keyword && !seen.has(k.keyword) && seen.add(k.keyword))
    .slice(0, count);
}

// =====================================================================
// 5. Google Business Profile text updates (keyword-based)
// =====================================================================

const GoogleUpdate = z.object({
  summary: z.string().describe("Google Business Profile update, 300-900 characters, plain text, no hashtags, ends with a call to action"),
});

export async function googlePostText(b: Business, keyword: string | null, occasion: string | null, language: Lang): Promise<string> {
  const kw = keyword ?? (b.category ?? "local shop").toLowerCase();
  if (!aiLive()) {
    const city = b.city ?? "your area";
    return (
      `${occasion ? `${occasion} special at ${b.name}! ` : ""}Looking for the best ${kw.toLowerCase().includes(city.toLowerCase()) ? kw : `${kw} in ${city}`}? ${b.name} offers quality products at fair prices` +
      ` with friendly service and quick home delivery. Visit us or order on WhatsApp ${b.phone}.` +
      ` Browse our online store: ${links.store(b)}`
    ).slice(0, 1400);
  }
  const out = await structured(b.id, GoogleUpdate, {
    system:
      "You are Depioro AI. Write short, genuine Google Business Profile updates for small Indian businesses that help local search: " +
      "mention the keyword naturally once or twice, the area, what the shop offers and how to order. No fake offers, no prices unless given, no hashtags, no emojis overload.",
    prompt: [businessContext(b), `Keyword to rank for: ${kw}`, occasion ? `Occasion: ${occasion}` : null, LANG_RULE[language === "hindi" ? "hindi" : "english"]]
      .filter(Boolean)
      .join("\n"),
    effort: "low",
  });
  return out.summary.slice(0, 1450);
}
