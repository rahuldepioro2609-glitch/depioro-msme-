/**
 * Phase 113 — Prebuilt Local Growth Recipes Domain Engine
 *
 * Zero-dependency catalog of battle-tested Indian MSME marketing automation recipes:
 * - 8 vertical-aware, multi-language (Hinglish, English, Hindi) workflow blueprints
 * - Every recipe passes validateWorkflowBlueprint with zero errors
 * - Vertical recommendation matching, search/category filtering & 1-click materialization
 */

import { validateWorkflowBlueprint, type WorkflowValidationReport } from "./workflowBuilder.js";
import {
  normalizeTriggerConfig,
  normalizeWorkflowSteps,
  type WorkflowStatus,
  type WorkflowStepDefinition,
  type WorkflowTriggerConfig,
  type WorkflowTriggerType,
} from "./workflowEngine.js";

export const RECIPE_CATEGORIES = [
  "LEAD_CONVERSION",
  "REVENUE_RECOVERY",
  "REPUTATION",
  "RETENTION",
  "OPERATIONS",
] as const;

export type RecipeCategory = (typeof RECIPE_CATEGORIES)[number];

export const RECIPE_VERTICALS = [
  "ALL",
  "RETAIL",
  "RESTAURANT",
  "SALON_CLINIC",
  "SERVICES",
  "B2B_WHOLESALE",
] as const;

export type RecipeVertical = (typeof RECIPE_VERTICALS)[number];

export const RECIPE_LANGUAGES = ["HINGLISH", "ENGLISH", "HINDI"] as const;
export type RecipeLanguage = (typeof RECIPE_LANGUAGES)[number];

export interface WorkflowRecipeTemplate {
  key: string;
  title: string;
  summary: string;
  category: RecipeCategory;
  verticals: RecipeVertical[];
  estimatedImpact: string;
  setupMinutes: number;
  triggerType: WorkflowTriggerType;
  triggerConfig: WorkflowTriggerConfig;
  maxRunsPerContactPerDay: number;
  cooldownMinutes: number;
  respectQuietHours: boolean;
  steps: WorkflowStepDefinition[];
  /** Optional per-step localized message overrides keyed by stepId */
  localizedMessages?: Record<string, Partial<Record<RecipeLanguage, string>>>;
}

export interface WorkflowRecipeListItem extends WorkflowRecipeTemplate {
  stepCount: number;
  recommendedForVertical: boolean;
  alreadyInstalled: boolean;
  healthScore: number;
}

export const WORKFLOW_RECIPES: WorkflowRecipeTemplate[] = [
  {
    key: "instant_lead_welcome_speed_to_lead",
    title: "Instant Lead Welcome & Speed-to-Lead",
    summary:
      "Reply to every new inquiry within seconds on WhatsApp, tag the lead in CRM, schedule a 24-hour follow-up call, and alert the business owner.",
    category: "LEAD_CONVERSION",
    verticals: ["ALL", "RETAIL", "SALON_CLINIC", "SERVICES", "B2B_WHOLESALE"],
    estimatedImpact: "+38% faster lead response",
    setupMinutes: 1,
    triggerType: "LEAD_CREATED",
    triggerConfig: {},
    maxRunsPerContactPerDay: 2,
    cooldownMinutes: 120,
    respectQuietHours: true,
    steps: [
      {
        id: "welcome_wa",
        type: "SEND_WHATSAPP",
        name: "Instant WhatsApp Welcome",
        config: {
          message:
            "Namaste {{contactName}}! Thank you for contacting {{businessName}}. Humari team aapki requirement dekh rahi hai aur jaldi aapse baat karegi.",
        },
      },
      {
        id: "tag_lead",
        type: "ADD_CRM_TAG",
        name: "Tag Speed-to-Lead",
        config: { tag: "speed-to-lead" },
      },
      {
        id: "followup_call",
        type: "CREATE_FOLLOWUP_TASK",
        name: "Schedule Sales Callback",
        config: { taskTitle: "Call new lead {{contactName}}", taskType: "CALL", dueInHours: 4 },
      },
      {
        id: "alert_owner",
        type: "CREATE_NOTIFICATION",
        name: "Notify Store Owner",
        config: {
          notificationTitle: "New Lead Captured",
          message: "{{contactName}} ({{contactPhone}}) from {{source}} received instant WhatsApp welcome.",
          notificationType: "INFO",
        },
      },
    ],
    localizedMessages: {
      welcome_wa: {
        ENGLISH:
          "Hello {{contactName}}! Thank you for reaching out to {{businessName}}. Our team has received your inquiry and will connect with you shortly.",
        HINDI:
          "नमस्ते {{contactName}}! {{businessName}} से जुड़ने के लिए धन्यवाद। हमारी टीम जल्द ही आपसे संपर्क करेगी।",
      },
    },
  },
  {
    key: "high_value_order_vip_delight",
    title: "High-Value Order VIP Delight",
    summary:
      "Automatically thank high-ticket buyers (₹2,000+), tag them as VIP buyers in CRM, and notify the owner for priority fulfillment.",
    category: "RETENTION",
    verticals: ["RETAIL", "RESTAURANT", "B2B_WHOLESALE"],
    estimatedImpact: "+24% repeat VIP orders",
    setupMinutes: 1,
    triggerType: "ORDER_PLACED",
    triggerConfig: { minAmountPaise: 200_000 },
    maxRunsPerContactPerDay: 2,
    cooldownMinutes: 60,
    respectQuietHours: true,
    steps: [
      {
        id: "vip_wa",
        type: "SEND_WHATSAPP",
        name: "Send VIP Order Thank-You",
        config: {
          message:
            "Thank you {{contactName}}! Your order #{{orderNumber}} (₹{{amountInr}}) with {{businessName}} is confirmed with priority care.",
        },
      },
      {
        id: "tag_vip",
        type: "ADD_CRM_TAG",
        name: "Tag VIP Buyer",
        config: { tag: "vip-buyer" },
      },
      {
        id: "notify_vip",
        type: "CREATE_NOTIFICATION",
        name: "Priority Fulfillment Alert",
        config: {
          notificationTitle: "High-Value Order Placed",
          message: "Order #{{orderNumber}} worth ₹{{amountInr}} from {{contactName}} marked for VIP priority.",
          notificationType: "SUCCESS",
        },
      },
    ],
    localizedMessages: {
      vip_wa: {
        HINGLISH:
          "Shukriya {{contactName}}! Aapka order #{{orderNumber}} (₹{{amountInr}}) {{businessName}} par priority care ke saath confirm ho gaya hai.",
        HINDI:
          "धन्यवाद {{contactName}}! {{businessName}} पर आपका ऑर्डर #{{orderNumber}} (₹{{amountInr}}) प्राथमिकता के साथ कन्फर्म हो गया है।",
      },
    },
  },
  {
    key: "post_invoice_review_booster",
    title: "Post-Invoice 5-Star Review Booster",
    summary:
      "Wait 2 hours after a GST invoice is paid, then send a warm WhatsApp thank-you asking for a quick Google review.",
    category: "REPUTATION",
    verticals: ["ALL", "RETAIL", "SALON_CLINIC", "SERVICES"],
    estimatedImpact: "2.6x more monthly reviews",
    setupMinutes: 1,
    triggerType: "INVOICE_PAID",
    triggerConfig: {},
    maxRunsPerContactPerDay: 1,
    cooldownMinutes: 1440,
    respectQuietHours: true,
    steps: [
      {
        id: "wait_post_bill",
        type: "DELAY",
        name: "Wait 2 Hours After Payment",
        config: { delayMinutes: 120 },
      },
      {
        id: "ask_review_wa",
        type: "SEND_WHATSAPP",
        name: "Request Google Review",
        config: {
          message:
            "Hi {{contactName}}, invoice #{{invoiceNumber}} ke payment ke liye thank you! {{businessName}} ka experience kaisa raha? Ek quick 5-star review share karein.",
        },
      },
      {
        id: "tag_review_asked",
        type: "ADD_CRM_TAG",
        name: "Tag Review Invited",
        config: { tag: "review-invited" },
      },
    ],
    localizedMessages: {
      ask_review_wa: {
        ENGLISH:
          "Hi {{contactName}}, thank you for settling invoice #{{invoiceNumber}} with {{businessName}}! We'd love to hear how your experience was—please share a quick review.",
        HINDI:
          "नमस्ते {{contactName}}, {{businessName}} के बिल #{{invoiceNumber}} के भुगतान के लिए धन्यवाद! कृपया अपना अनुभव एक छोटे रिव्यू में साझा करें।",
      },
    },
  },
  {
    key: "low_rating_service_recovery",
    title: "Low-Rating Service Recovery (1–3★)",
    summary:
      "Instantly catch 1–3 star reviews, alert the owner with high priority, send an empathetic apology on WhatsApp, and schedule a 2-hour callback.",
    category: "REPUTATION",
    verticals: ["ALL", "RESTAURANT", "SALON_CLINIC", "RETAIL", "SERVICES"],
    estimatedImpact: "Saves 65% of at-risk customers",
    setupMinutes: 1,
    triggerType: "REVIEW_RECEIVED",
    triggerConfig: { maxRating: 3 },
    maxRunsPerContactPerDay: 1,
    cooldownMinutes: 720,
    respectQuietHours: false,
    steps: [
      {
        id: "urgent_owner_alert",
        type: "CREATE_NOTIFICATION",
        name: "Urgent Low-Rating Alert",
        config: {
          notificationTitle: "Low Rating Alert ({{rating}}★)",
          message: "{{contactName}} left a {{rating}}-star review. Immediate service recovery triggered.",
          notificationType: "WARNING",
        },
      },
      {
        id: "apology_wa",
        type: "SEND_WHATSAPP",
        name: "Send Empathetic Apology",
        config: {
          message:
            "Namaste {{contactName}}, {{businessName}} mein aapke {{rating}}-star feedback ke liye sorry. Hum ise turant theek karna chahte hain — humare manager aapko jaldi call karenge.",
        },
      },
      {
        id: "tag_recovery",
        type: "ADD_CRM_TAG",
        name: "Tag Needs Recovery",
        config: { tag: "needs-recovery" },
      },
      {
        id: "recovery_call",
        type: "CREATE_FOLLOWUP_TASK",
        name: "Manager Recovery Call",
        config: { taskTitle: "Urgent recovery call to {{contactName}} ({{rating}}★)", taskType: "CALL", dueInHours: 2 },
      },
    ],
    localizedMessages: {
      apology_wa: {
        ENGLISH:
          "Hello {{contactName}}, we're truly sorry your experience with {{businessName}} fell short ({{rating}}★). Our manager will reach out shortly to make this right.",
        HINDI:
          "नमस्ते {{contactName}}, {{businessName}} में आपके {{rating}}-स्टार अनुभव के लिए हमें खेद है। हमारे मैनेजर जल्द ही आपसे बात कर समाधान करेंगे।",
      },
    },
  },
  {
    key: "khata_due_polite_reminder",
    title: "Polite Khata Payment Reminder",
    summary:
      "When a customer's Khata due crosses ₹1,000, send a respectful WhatsApp payment reminder and schedule a 48-hour follow-up.",
    category: "REVENUE_RECOVERY",
    verticals: ["RETAIL", "B2B_WHOLESALE", "SERVICES"],
    estimatedImpact: "32% faster credit collection",
    setupMinutes: 1,
    triggerType: "KHATA_DUE_THRESHOLD",
    triggerConfig: { minAmountPaise: 100_000 },
    maxRunsPerContactPerDay: 1,
    cooldownMinutes: 4320,
    respectQuietHours: true,
    steps: [
      {
        id: "khata_wa",
        type: "SEND_WHATSAPP",
        name: "Send Polite Khata Reminder",
        config: {
          message:
            "Namaste {{contactName}} ji, {{businessName}} par aapka ₹{{amountInr}} ka balance due hai. Suvidha anusar UPI ya cash se clear kar dein. Dhanyavaad!",
        },
      },
      {
        id: "khata_followup",
        type: "CREATE_FOLLOWUP_TASK",
        name: "Follow-Up Payment Check",
        config: { taskTitle: "Verify Khata payment from {{contactName}} (₹{{amountInr}})", taskType: "CALL", dueInHours: 48 },
      },
      {
        id: "khata_owner_note",
        type: "CREATE_NOTIFICATION",
        name: "Log Khata Reminder Sent",
        config: {
          notificationTitle: "Khata Reminder Dispatched",
          message: "Polite reminder sent to {{contactName}} for ₹{{amountInr}} due.",
          notificationType: "INFO",
        },
      },
    ],
    localizedMessages: {
      khata_wa: {
        ENGLISH:
          "Hello {{contactName}}, this is a gentle reminder from {{businessName}} regarding your pending Khata balance of ₹{{amountInr}}. Please settle at your convenience. Thank you!",
        HINDI:
          "नमस्ते {{contactName}} जी, {{businessName}} पर आपका ₹{{amountInr}} बकाया है। कृपया अपनी सुविधानुसार भुगतान करें। धन्यवाद!",
      },
    },
  },
  {
    key: "proposal_sent_followup_cadence",
    title: "Proposal Sent Deal Closer",
    summary:
      "Wait 24 hours after a deal enters the Proposal Sent stage, check in on WhatsApp, and schedule a closing call.",
    category: "LEAD_CONVERSION",
    verticals: ["SERVICES", "B2B_WHOLESALE", "SALON_CLINIC"],
    estimatedImpact: "+21% quote-to-close rate",
    setupMinutes: 2,
    triggerType: "LEAD_STAGE_CHANGED",
    triggerConfig: { stageSlug: "proposal-sent" },
    maxRunsPerContactPerDay: 1,
    cooldownMinutes: 1440,
    respectQuietHours: true,
    steps: [
      {
        id: "wait_quote",
        type: "DELAY",
        name: "Wait 24 Hours After Quote",
        config: { delayMinutes: 1440 },
      },
      {
        id: "quote_checkin_wa",
        type: "SEND_WHATSAPP",
        name: "Send Quote Check-In",
        config: {
          message:
            "Hi {{contactName}}, {{businessName}} ki quote/proposal par koi sawaal ho toh zaroor batayein! Hum aapki help ke liye ready hain.",
        },
      },
      {
        id: "closing_call_task",
        type: "CREATE_FOLLOWUP_TASK",
        name: "Schedule Closing Call",
        config: { taskTitle: "Close proposal with {{contactName}}", taskType: "CALL", dueInHours: 48 },
      },
    ],
    localizedMessages: {
      quote_checkin_wa: {
        ENGLISH:
          "Hi {{contactName}}, checking in on the proposal we shared from {{businessName}}. Let us know if you have any questions or would like to finalize!",
        HINDI:
          "नमस्ते {{contactName}}, {{businessName}} द्वारा भेजे गए कोटेशन के बारे में कोई सवाल हो तो कृपया बताएं। हम आपकी सहायता के लिए तैयार हैं।",
      },
    },
  },
  {
    key: "vip_tag_loyalty_unlock",
    title: "VIP Customer Loyalty Welcome",
    summary:
      "When a contact is tagged as VIP, send an exclusive loyalty welcome message on WhatsApp and notify the team.",
    category: "RETENTION",
    verticals: ["ALL", "RETAIL", "RESTAURANT", "SALON_CLINIC"],
    estimatedImpact: "+30% customer LTV",
    setupMinutes: 1,
    triggerType: "TAG_ADDED",
    triggerConfig: { tag: "vip" },
    maxRunsPerContactPerDay: 1,
    cooldownMinutes: 10_080,
    respectQuietHours: true,
    steps: [
      {
        id: "vip_welcome_wa",
        type: "SEND_WHATSAPP",
        name: "Send VIP Club Welcome",
        config: {
          message:
            "Welcome to the {{businessName}} VIP Club, {{contactName}}! Ab aapko milega priority support aur special festive offers sabse pehle.",
        },
      },
      {
        id: "vip_team_alert",
        type: "CREATE_NOTIFICATION",
        name: "Notify Team of New VIP",
        config: {
          notificationTitle: "New VIP Member Unlocked",
          message: "{{contactName}} was tagged #vip and received the VIP welcome message.",
          notificationType: "SUCCESS",
        },
      },
    ],
    localizedMessages: {
      vip_welcome_wa: {
        ENGLISH:
          "Welcome to the {{businessName}} VIP Club, {{contactName}}! You now have priority service and early access to exclusive offers.",
        HINDI:
          "{{businessName}} VIP क्लब में आपका स्वागत है {{contactName}}! अब आपको प्राथमिकता सेवा और विशेष ऑफर सबसे पहले मिलेंगे।",
      },
    },
  },
  {
    key: "happy_reviewer_referral_loop",
    title: "5-Star Fan Referral Loop",
    summary:
      "Thank 5-star reviewers warmly on WhatsApp, invite them to refer friends & family, and tag them as brand advocates.",
    category: "OPERATIONS",
    verticals: ["ALL", "RETAIL", "RESTAURANT", "SALON_CLINIC", "SERVICES"],
    estimatedImpact: "+18% word-of-mouth referrals",
    setupMinutes: 1,
    triggerType: "REVIEW_RECEIVED",
    triggerConfig: { minRating: 5 },
    maxRunsPerContactPerDay: 1,
    cooldownMinutes: 10_080,
    respectQuietHours: true,
    steps: [
      {
        id: "referral_wa",
        type: "SEND_WHATSAPP",
        name: "Thank & Invite Referral",
        config: {
          message:
            "Dil se thank you {{contactName}} aapke 5-star review ke liye! Agar aapke friends ya family ko {{businessName}} ki zaroorat ho, toh humara number zaroor share karein.",
        },
      },
      {
        id: "tag_advocate",
        type: "ADD_CRM_TAG",
        name: "Tag Brand Advocate",
        config: { tag: "brand-advocate" },
      },
    ],
    localizedMessages: {
      referral_wa: {
        ENGLISH:
          "Thank you so much {{contactName}} for the 5-star review! If your friends or family ever need {{businessName}}, we'd be honored by your referral.",
        HINDI:
          "आपके 5-स्टार रिव्यू के लिए दिल से धन्यवाद {{contactName}}! यदि आपके मित्रों या परिवार को {{businessName}} की सेवा चाहिए, तो कृपया हमें रेफर करें।",
      },
    },
  },
];

export function inferVerticalFromBusinessCategory(category?: string | null): RecipeVertical {
  const c = String(category ?? "").toLowerCase();
  if (!c) return "ALL";
  if (/restaurant|cafe|bakery|food|sweet|dhaba|kitchen|catering|tea|coffee/.test(c)) {
    return "RESTAURANT";
  }
  if (/salon|spa|clinic|dental|doctor|health|gym|fitness|beauty|parlour/.test(c)) {
    return "SALON_CLINIC";
  }
  if (/wholesale|distributor|manufactur|b2b|hardware|supply|agency|traders/.test(c)) {
    return "B2B_WHOLESALE";
  }
  if (/repair|plumb|electric|service|coaching|tuition|consult|clean|travel|real estate/.test(c)) {
    return "SERVICES";
  }
  if (/shop|store|retail|mart|jewel|cloth|garment|electronics|mobile|grocery|kirana|pharmacy/.test(c)) {
    return "RETAIL";
  }
  return "ALL";
}

export function listWorkflowRecipes(options: {
  category?: string;
  vertical?: string;
  search?: string;
  businessCategory?: string | null;
  installedWorkflowNames?: string[];
} = {}): WorkflowRecipeListItem[] {
  const catFilter = options.category?.trim().toUpperCase();
  const verticalFilter = options.vertical?.trim().toUpperCase();
  const q = options.search?.trim().toLowerCase() ?? "";
  const bizVertical = inferVerticalFromBusinessCategory(options.businessCategory);
  const installedSet = new Set(
    (options.installedWorkflowNames ?? []).map((n) => n.trim().toLowerCase()),
  );

  return WORKFLOW_RECIPES.filter((r) => {
    if (catFilter && catFilter !== "ALL" && r.category !== catFilter) return false;
    if (
      verticalFilter &&
      verticalFilter !== "ALL" &&
      !r.verticals.includes("ALL") &&
      !r.verticals.includes(verticalFilter as RecipeVertical)
    ) {
      return false;
    }
    if (q) {
      const hay = `${r.title} ${r.summary} ${r.category} ${r.triggerType} ${r.estimatedImpact}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  })
    .map((r) => {
      const report = validateWorkflowBlueprint({
        triggerType: r.triggerType,
        triggerConfig: r.triggerConfig,
        steps: r.steps,
      });
      const recommendedForVertical =
        bizVertical !== "ALL"
          ? r.verticals.includes(bizVertical) || r.verticals.includes("ALL")
          : r.verticals.includes("ALL");
      const alreadyInstalled = installedSet.has(r.title.trim().toLowerCase());
      return {
        ...r,
        stepCount: r.steps.length,
        recommendedForVertical,
        alreadyInstalled,
        healthScore: report.score,
      };
    })
    .sort((a, b) => Number(b.recommendedForVertical) - Number(a.recommendedForVertical));
}

export function summarizeRecipeCatalog(items: WorkflowRecipeListItem[]) {
  const byCategory: Record<RecipeCategory, number> = {
    LEAD_CONVERSION: 0,
    REVENUE_RECOVERY: 0,
    REPUTATION: 0,
    RETENTION: 0,
    OPERATIONS: 0,
  };
  let installedCount = 0;
  let recommendedCount = 0;

  for (const item of items) {
    byCategory[item.category] = (byCategory[item.category] ?? 0) + 1;
    if (item.alreadyInstalled) installedCount += 1;
    if (item.recommendedForVertical) recommendedCount += 1;
  }

  return {
    totalRecipes: items.length,
    installedCount,
    recommendedCount,
    byCategory,
  };
}

export interface MaterializedRecipePayload {
  recipeKey: string;
  name: string;
  description: string;
  triggerType: WorkflowTriggerType;
  triggerConfig: WorkflowTriggerConfig;
  status: WorkflowStatus;
  steps: WorkflowStepDefinition[];
  maxRunsPerContactPerDay: number;
  cooldownMinutes: number;
  respectQuietHours: boolean;
  validation: WorkflowValidationReport;
}

export function materializeWorkflowRecipe(
  recipeKey: string,
  options: {
    language?: RecipeLanguage;
    customName?: string;
    activateImmediately?: boolean;
  } = {},
): MaterializedRecipePayload | null {
  const recipe = WORKFLOW_RECIPES.find((r) => r.key === recipeKey);
  if (!recipe) return null;

  const lang: RecipeLanguage = options.language ?? "HINGLISH";
  const localizedSteps: WorkflowStepDefinition[] = recipe.steps.map((st) => {
    const overrideMsg = recipe.localizedMessages?.[st.id]?.[lang];
    return {
      ...st,
      config: {
        ...st.config,
        ...(overrideMsg ? { message: overrideMsg } : {}),
      },
    };
  });

  const normalizedSteps = normalizeWorkflowSteps(localizedSteps);
  const triggerConfig = normalizeTriggerConfig(recipe.triggerConfig);
  const validation = validateWorkflowBlueprint({
    triggerType: recipe.triggerType,
    triggerConfig,
    steps: normalizedSteps.steps,
  });

  const name = options.customName?.trim()
    ? options.customName.trim().slice(0, 100)
    : recipe.title;

  return {
    recipeKey: recipe.key,
    name,
    description: `${recipe.summary} [Recipe: ${recipe.key}]`.slice(0, 300),
    triggerType: recipe.triggerType,
    triggerConfig,
    status: options.activateImmediately ? "ACTIVE" : "DRAFT",
    steps: normalizedSteps.steps,
    maxRunsPerContactPerDay: recipe.maxRunsPerContactPerDay,
    cooldownMinutes: recipe.cooldownMinutes,
    respectQuietHours: recipe.respectQuietHours,
    validation,
  };
}
