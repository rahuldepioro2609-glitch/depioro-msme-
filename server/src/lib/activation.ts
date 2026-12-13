export interface ActivationStep {
  id: "profile" | "google" | "customers" | "products" | "marketing" | "store";
  title: string;
  description: string;
  completed: boolean;
  weight: number;
  ctaLabel: string;
  href: string;
}

export interface ActivationSnapshot {
  score: number;
  completedCount: number;
  totalCount: number;
  isLaunchReady: boolean;
  nextStep: ActivationStep | null;
  steps: ActivationStep[];
}

export interface ActivationSignals {
  hasProfileBasics: boolean;
  hasGoogleConnected: boolean;
  customerCount: number;
  productCount: number;
  socialPostCount: number;
  campaignCount: number;
  storeEnabled: boolean;
  hasStoreSlug: boolean;
}

export function computeBusinessActivation(signals: ActivationSignals): ActivationSnapshot {
  const steps: ActivationStep[] = [
    {
      id: "profile",
      title: "Complete your business profile",
      description: "Add your business category, city, and contact details so AI tailors every post and reply.",
      completed: signals.hasProfileBasics,
      weight: 15,
      ctaLabel: "Complete profile",
      href: "/settings",
    },
    {
      id: "google",
      title: "Connect Google Business Profile",
      description: "Sync Google Maps reviews, local search score, and automated daily updates.",
      completed: signals.hasGoogleConnected,
      weight: 25,
      ctaLabel: "Connect Google",
      href: "/?tab=settings",
    },
    {
      id: "customers",
      title: "Add your first customer",
      description: "Import or add contacts with WhatsApp numbers to send offers and review links.",
      completed: signals.customerCount > 0,
      weight: 15,
      ctaLabel: "Add customers",
      href: "/customers",
    },
    {
      id: "products",
      title: "List your first product or service",
      description: "Add items with pricing so customers can browse and order from your online store.",
      completed: signals.productCount > 0,
      weight: 15,
      ctaLabel: "Add products",
      href: "/products",
    },
    {
      id: "marketing",
      title: "Create your first AI post or campaign",
      description: "Generate a festival poster or broadcast a WhatsApp offer to bring customers back.",
      completed: signals.socialPostCount > 0 || signals.campaignCount > 0,
      weight: 15,
      ctaLabel: "Create AI post",
      href: "/?tab=posts",
    },
    {
      id: "store",
      title: "Publish your online storefront",
      description: "Enable your public website link and add it to Google Maps to boost your local rank.",
      completed: signals.storeEnabled && signals.hasStoreSlug,
      weight: 15,
      ctaLabel: "Setup store",
      href: "/store",
    },
  ];

  const completedCount = steps.filter((s) => s.completed).length;
  const totalWeight = steps.reduce((acc, s) => acc + s.weight, 0);
  const earnedWeight = steps.reduce((acc, s) => acc + (s.completed ? s.weight : 0), 0);
  const score = totalWeight > 0 ? Math.round((earnedWeight / totalWeight) * 100) : 0;
  const nextStep = steps.find((s) => !s.completed) ?? null;

  return {
    score,
    completedCount,
    totalCount: steps.length,
    isLaunchReady: completedCount === steps.length,
    nextStep,
    steps,
  };
}
