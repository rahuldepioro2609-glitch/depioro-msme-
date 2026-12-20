export type BillingPlanCode = "FREE" | "STARTER" | "PROFESSIONAL" | "BUSINESS";
export type BillingCycleCode = "MONTHLY" | "ANNUAL";
export type SubscriptionState = "ACTIVE" | "TRIALING" | "PAST_DUE" | "CANCELLED" | "EXPIRED";

export interface AnnualBundleInput {
  planCode: BillingPlanCode;
  billingCycle: BillingCycleCode;
  subscriptionStatus: SubscriptionState;
  slug?: string | null;
}

export interface AnnualBundleEntitlement {
  eligible: boolean;
  freeWebsiteStorefront: boolean;
  freeCustomDomain: boolean;
  freeInstallablePwaApp: boolean;
  websitePath: string | null;
  reason: string;
  upgradeCtaPath: string | null;
}

export function evaluateAnnualWebsiteAppPerk(input: AnnualBundleInput): AnnualBundleEntitlement {
  const isPaidPlan = input.planCode !== "FREE";
  const isAnnual = input.billingCycle === "ANNUAL";
  const isGoodStanding =
    input.subscriptionStatus === "ACTIVE" || input.subscriptionStatus === "TRIALING";

  const eligible = isPaidPlan && isAnnual && isGoodStanding;
  const cleanSlug = input.slug?.trim() ? input.slug.trim() : null;

  if (eligible) {
    return {
      eligible: true,
      freeWebsiteStorefront: true,
      freeCustomDomain: true,
      freeInstallablePwaApp: true,
      websitePath: cleanSlug ? `/s/${cleanSlug}` : "/store",
      reason: "Active 1-Year paid plan unlocks Free Business Website, Custom Domain, and Installable PWA/Mobile App.",
      upgradeCtaPath: null,
    };
  }

  let reason = "Upgrade to any 1-Year paid plan (starting ₹8,990/yr) to unlock your Free Business Website and Mobile App (PWA).";
  if (!isGoodStanding && isPaidPlan && isAnnual) {
    reason = `Subscription is ${input.subscriptionStatus}. Renew your 1-Year plan to restore the Free Website & App bonus.`;
  } else if (isPaidPlan && !isAnnual) {
    reason = "Switch from Monthly to the 1-Year plan to unlock your Free Business Website, Custom Domain, and Mobile App (PWA).";
  }

  return {
    eligible: false,
    freeWebsiteStorefront: false,
    freeCustomDomain: false,
    freeInstallablePwaApp: false,
    websitePath: null,
    reason,
    upgradeCtaPath: "/billing",
  };
}
