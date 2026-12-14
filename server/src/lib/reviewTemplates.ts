export type ReviewTemplateCategory =
  | "POSITIVE_5STAR"
  | "POSITIVE_4STAR"
  | "NEUTRAL_3STAR"
  | "NEGATIVE_APOLOGY"
  | "NO_TEXT_RATING"
  | "CUSTOM";

export const REVIEW_TEMPLATE_CATEGORIES: ReviewTemplateCategory[] = [
  "POSITIVE_5STAR",
  "POSITIVE_4STAR",
  "NEUTRAL_3STAR",
  "NEGATIVE_APOLOGY",
  "NO_TEXT_RATING",
  "CUSTOM",
];

export type ReviewReplyLanguage = "hinglish" | "hindi" | "english";
export const REVIEW_REPLY_LANGUAGES: ReviewReplyLanguage[] = ["hinglish", "hindi", "english"];

export type ReviewReplyTone = "friendly" | "professional" | "concise";
export const REVIEW_REPLY_TONES: ReviewReplyTone[] = ["friendly", "professional", "concise"];

export const TEMPLATE_VARIABLES = [
  { key: "{{customer_name}}", description: "Reviewer's display name" },
  { key: "{{business_name}}", description: "Your business name" },
  { key: "{{rating}}", description: "Star rating (1–5)" },
  { key: "{{city}}", description: "Business city" },
  { key: "{{phone}}", description: "Escalation / shop contact phone" },
] as const;

export interface ReviewBrandVoiceConfig {
  defaultLanguage: ReviewReplyLanguage;
  defaultTone: ReviewReplyTone;
  signature: string;
  escalationPhone: string;
  includeEmojis: boolean;
  forbiddenPhrases: string[];
  customInstructions: string;
}

export const DEFAULT_BRAND_VOICE: ReviewBrandVoiceConfig = {
  defaultLanguage: "hinglish",
  defaultTone: "friendly",
  signature: "",
  escalationPhone: "",
  includeEmojis: true,
  forbiddenPhrases: [],
  customInstructions: "",
};

export interface StarterReviewTemplate {
  name: string;
  category: ReviewTemplateCategory;
  language: ReviewReplyLanguage;
  tone: ReviewReplyTone;
  body: string;
}

export const STARTER_REVIEW_TEMPLATES: StarterReviewTemplate[] = [
  {
    name: "5-Star Warm Thanks (Hinglish)",
    category: "POSITIVE_5STAR",
    language: "hinglish",
    tone: "friendly",
    body: "Namaste {{customer_name}} ji! {{rating}}★ review aur aapke pyar ke liye dil se dhanyavaad. {{business_name}} mein aapka phir se swagat rahega!",
  },
  {
    name: "5-Star Warm Thanks (English)",
    category: "POSITIVE_5STAR",
    language: "english",
    tone: "friendly",
    body: "Thank you so much, {{customer_name}}, for the {{rating}}-star review! We are delighted you enjoyed your visit to {{business_name}} and look forward to serving you again.",
  },
  {
    name: "5-Star Warm Thanks (Hindi)",
    category: "POSITIVE_5STAR",
    language: "hindi",
    tone: "friendly",
    body: "नमस्ते {{customer_name}} जी! आपके {{rating}}★ रिव्यू और विश्वास के लिए हृदय से धन्यवाद। {{business_name}} में आपका पुनः स्वागत है।",
  },
  {
    name: "4-Star Appreciation (English)",
    category: "POSITIVE_4STAR",
    language: "english",
    tone: "professional",
    body: "Thank you for rating {{business_name}} {{rating}} stars, {{customer_name}}! We appreciate your feedback and are always working to make your next visit a 5-star experience.",
  },
  {
    name: "3-Star Neutral Follow-Up (Hinglish)",
    category: "NEUTRAL_3STAR",
    language: "hinglish",
    tone: "professional",
    body: "Namaste {{customer_name}} ji, aapke feedback ke liye dhanyavaad. Hum {{business_name}} mein apni service aur behtar banana chahte hain — koi bhi sujhav ho to {{phone}} par zaroor batayein.",
  },
  {
    name: "Negative Review Apology & Escalation (English)",
    category: "NEGATIVE_APOLOGY",
    language: "english",
    tone: "professional",
    body: "Hi {{customer_name}}, we are truly sorry your experience at {{business_name}} fell short of expectations. Please reach out to us directly at {{phone}} so we can make this right promptly.",
  },
  {
    name: "Negative Review Apology (Hinglish)",
    category: "NEGATIVE_APOLOGY",
    language: "hinglish",
    tone: "professional",
    body: "Namaste {{customer_name}} ji, aapko hui asuvidha ke liye hum dil se kshama chahte hain. Kripya {{phone}} par humse sampark karein taaki hum aapki samasya turant suljha sakein.",
  },
  {
    name: "Negative Review Apology (Hindi)",
    category: "NEGATIVE_APOLOGY",
    language: "hindi",
    tone: "professional",
    body: "नमस्ते {{customer_name}} जी, आपको हुई असुविधा के लिए हमें खेद है। कृपया {{phone}} पर सीधे संपर्क करें ताकि हम इस विषय का शीघ्र समाधान कर सकें।",
  },
  {
    name: "Star-Only Quick Thanks (Concise)",
    category: "NO_TEXT_RATING",
    language: "english",
    tone: "concise",
    body: "Thank you for the {{rating}}-star rating, {{customer_name}}! We truly appreciate your support for {{business_name}} in {{city}}.",
  },
];

export function normalizeBrandVoice(raw: unknown, fallbackLanguage?: string, fallbackPhone?: string): ReviewBrandVoiceConfig {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const langCandidate = typeof obj.defaultLanguage === "string" ? obj.defaultLanguage : fallbackLanguage;
  const defaultLanguage = (REVIEW_REPLY_LANGUAGES.includes(langCandidate as ReviewReplyLanguage)
    ? langCandidate
    : "hinglish") as ReviewReplyLanguage;
  const defaultTone = (REVIEW_REPLY_TONES.includes(obj.defaultTone as ReviewReplyTone)
    ? obj.defaultTone
    : "friendly") as ReviewReplyTone;

  const signature = typeof obj.signature === "string" ? obj.signature.trim().slice(0, 120) : "";
  const escalationPhone =
    typeof obj.escalationPhone === "string" && obj.escalationPhone.trim()
      ? obj.escalationPhone.trim().slice(0, 30)
      : (fallbackPhone ?? "").trim().slice(0, 30);
  const includeEmojis = typeof obj.includeEmojis === "boolean" ? obj.includeEmojis : true;
  const customInstructions =
    typeof obj.customInstructions === "string" ? obj.customInstructions.trim().slice(0, 400) : "";

  const forbiddenRaw = Array.isArray(obj.forbiddenPhrases) ? obj.forbiddenPhrases : [];
  const forbiddenPhrases = Array.from(
    new Set(
      forbiddenRaw
        .filter((x): x is string => typeof x === "string")
        .map((x) => x.trim().slice(0, 40))
        .filter(Boolean),
    ),
  ).slice(0, 15);

  return {
    defaultLanguage,
    defaultTone,
    signature,
    escalationPhone,
    includeEmojis,
    forbiddenPhrases,
    customInstructions,
  };
}

export function recommendTemplateCategory(rating: number, reviewText?: string | null): ReviewTemplateCategory {
  const trimmed = (reviewText ?? "").trim();
  if (rating <= 2) return "NEGATIVE_APOLOGY";
  if (rating === 3) return "NEUTRAL_3STAR";
  if (!trimmed) return "NO_TEXT_RATING";
  if (rating === 4) return "POSITIVE_4STAR";
  return "POSITIVE_5STAR";
}

export interface RenderTemplateVars {
  customerName?: string | null;
  businessName: string;
  rating: number;
  city?: string | null;
  phone?: string | null;
}

/** Interpolate {{variables}}, apply brand voice guardrails (forbidden phrases, emoji policy, signature). */
export function renderReviewTemplate(
  templateBody: string,
  vars: RenderTemplateVars,
  brandVoice?: Partial<ReviewBrandVoiceConfig>,
): string {
  const voice = normalizeBrandVoice(brandVoice, undefined, vars.phone ?? "");
  const customer = (vars.customerName ?? "").trim() || "Valued Customer";
  const business = vars.businessName.trim() || "our business";
  const city = (vars.city ?? "").trim() || "your city";
  const phone = voice.escalationPhone || (vars.phone ?? "").trim() || "our store";
  const rating = String(Math.max(1, Math.min(5, Math.round(vars.rating || 5))));

  let rendered = templateBody
    .replace(/\{\{\s*customer_name\s*\}\}/gi, customer)
    .replace(/\{\{\s*business_name\s*\}\}/gi, business)
    .replace(/\{\{\s*rating\s*\}\}/gi, rating)
    .replace(/\{\{\s*city\s*\}\}/gi, city)
    .replace(/\{\{\s*phone\s*\}\}/gi, phone);

  for (const phrase of voice.forbiddenPhrases) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    rendered = rendered.replace(new RegExp(`\\b${escaped}\\b`, "gi"), "").replace(/\s{2,}/g, " ");
  }

  if (!voice.includeEmojis) {
    rendered = rendered.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "").replace(/\s{2,}/g, " ");
  }

  rendered = rendered.trim();

  if (voice.signature && !rendered.toLowerCase().includes(voice.signature.toLowerCase())) {
    rendered = `${rendered}\n— ${voice.signature}`;
  }

  return rendered;
}
