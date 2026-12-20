export interface ActivationMilestoneState {
  daysSinceSignup: number;
  profileComplete: boolean;
  googleConnected: boolean;
  firstPostCreated: boolean;
  firstReviewLinkShared: boolean;
  firstWhatsappSent: boolean;
  sentStepIds?: string[];
}

export interface ActivationDripStep {
  id: string;
  dayOffset: number;
  milestoneKey: keyof Omit<ActivationMilestoneState, "daysSinceSignup" | "sentStepIds">;
  channel: "IN_APP" | "EMAIL" | "WHATSAPP";
  title: string;
  ctaPath: string;
  message: string;
}

export interface GrowthLoopPrompt {
  id: string;
  trigger: string;
  title: string;
  description: string;
  ctaPath: string;
  rewardHint: string;
}

export const ONBOARDING_DRIP_STEPS: ActivationDripStep[] = [
  {
    id: "day0_profile",
    dayOffset: 0,
    milestoneKey: "profileComplete",
    channel: "IN_APP",
    title: "Complete your business profile",
    ctaPath: "/settings",
    message: "Add your business hours, logo, and WhatsApp contact so every post and storefront card stays on brand.",
  },
  {
    id: "day1_google",
    dayOffset: 1,
    milestoneKey: "googleConnected",
    channel: "EMAIL",
    title: "Connect Google Business Profile",
    ctaPath: "/marketing",
    message: "Sync reviews, run your 40-point Local SEO audit, and schedule weekly Google updates automatically.",
  },
  {
    id: "day3_post",
    dayOffset: 3,
    milestoneKey: "firstPostCreated",
    channel: "WHATSAPP",
    title: "Publish your first AI post or poster",
    ctaPath: "/ai",
    message: "Generate a ready-to-share offer post in Hinglish, Hindi, or English in under a minute.",
  },
  {
    id: "day7_review_qr",
    dayOffset: 7,
    milestoneKey: "firstReviewLinkShared",
    channel: "EMAIL",
    title: "Share your review QR standee",
    ctaPath: "/marketing",
    message: "Download your printable QR counter kit to turn happy walk-ins into verified 5-star Google reviews.",
  },
  {
    id: "day14_whatsapp",
    dayOffset: 14,
    milestoneKey: "firstWhatsappSent",
    channel: "IN_APP",
    title: "Send your first WhatsApp follow-up",
    ctaPath: "/marketing",
    message: "Follow up with recent leads or customers inside your compliance-guarded WhatsApp inbox.",
  },
];

export function evaluateActivationDrip(state: ActivationMilestoneState): {
  completionPct: number;
  completedCount: number;
  totalCount: number;
  nextDueStep: ActivationDripStep | null;
} {
  const sent = new Set(state.sentStepIds ?? []);
  const completedCount = ONBOARDING_DRIP_STEPS.filter((step) => state[step.milestoneKey]).length;
  const totalCount = ONBOARDING_DRIP_STEPS.length;
  const completionPct = Math.round((completedCount / totalCount) * 100);

  const nextDueStep =
    ONBOARDING_DRIP_STEPS.find(
      (step) =>
        !state[step.milestoneKey] &&
        !sent.has(step.id) &&
        state.daysSinceSignup >= step.dayOffset
    ) ?? null;

  return { completionPct, completedCount, totalCount, nextDueStep };
}

export function buildGrowthLoopPrompts(state: ActivationMilestoneState): GrowthLoopPrompt[] {
  const prompts: GrowthLoopPrompt[] = [];

  if (state.firstPostCreated) {
    prompts.push({
      id: "loop_referral_invite",
      trigger: "first_post_created",
      title: "Invite a fellow local business",
      description: "Share your DEPIORO referral code and earn bonus AI credits when they launch their workspace.",
      ctaPath: "/billing",
      rewardHint: "+200 AI credits",
    });
  }

  if (state.googleConnected && !state.firstReviewLinkShared) {
    prompts.push({
      id: "loop_qr_standee",
      trigger: "google_connected",
      title: "Place your review QR at the counter",
      description: "Print a table tent or receipt sticker that links straight to your smart review funnel.",
      ctaPath: "/marketing",
      rewardHint: "More 5-star reviews",
    });
  }

  if (state.profileComplete && state.firstWhatsappSent) {
    prompts.push({
      id: "loop_storefront_share",
      trigger: "whatsapp_active",
      title: "Add your storefront link to WhatsApp Bio",
      description: "Turn profile visitors into direct inquiries and repeat catalog orders.",
      ctaPath: "/store",
      rewardHint: "24/7 lead capture",
    });
  }

  return prompts;
}
