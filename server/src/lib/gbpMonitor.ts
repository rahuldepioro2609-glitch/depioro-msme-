/**
 * Phase 49: GBP Multi-Location Health Monitor, Verification Alerts & Citation Checklist
 *
 * Pure, deterministic health scoring across all user-accessible workspaces/branches,
 * operational alert generation, portfolio rollup, and Indian local directory citation checklist.
 */

export type GbpAlertSeverity = "critical" | "warning" | "info";
export type GbpHealthStatus = "HEALTHY" | "ATTENTION" | "AT_RISK";

export interface GbpAlert {
  code:
    | "DISCONNECTED"
    | "LOCATION_UNLINKED"
    | "FAILED_POSTS"
    | "FAILED_MEDIA"
    | "UNANSWERED_QA"
    | "UNREPLIED_REVIEWS"
    | "NAP_INCOMPLETE"
    | "STALE_POSTING";
  severity: GbpAlertSeverity;
  title: string;
  detail: string;
}

export interface LocationHealthInput {
  id: string;
  name: string;
  branchLabel?: string | null;
  city?: string | null;
  phone?: string | null;
  address?: string | null;
  category?: string | null;
  websiteUrl?: string | null;
  hasRefreshToken: boolean;
  gbpLocation?: string | null;
  gbpLocationTitle?: string | null;
  gbpConnectedAt?: Date | string | null;
  hasBusinessHours: boolean;
  specialHoursCount: number;
  recentPosts30d: number;
  failedPosts: number;
  mediaCount: number;
  failedMedia: number;
  unansweredQuestions: number;
  totalReviews: number;
  unrepliedReviews: number;
  activeProducts: number;
}

export interface LocationHealthReport {
  businessId: string;
  name: string;
  branchLabel: string | null;
  city: string | null;
  connected: boolean;
  signedIn: boolean;
  gbpLocationTitle: string | null;
  score: number;
  status: GbpHealthStatus;
  alerts: GbpAlert[];
  metrics: {
    recentPosts30d: number;
    failedPosts: number;
    mediaCount: number;
    failedMedia: number;
    unansweredQuestions: number;
    unrepliedReviews: number;
    activeProducts: number;
  };
}

export interface PortfolioHealthSummary {
  totalLocations: number;
  connectedCount: number;
  healthyCount: number;
  attentionCount: number;
  atRiskCount: number;
  averageScore: number;
  criticalAlerts: number;
  warningAlerts: number;
}

export interface CitationDirectoryItem {
  id: string;
  name: string;
  priority: "HIGH" | "MEDIUM";
  status: "LINKED" | "READY_TO_LIST" | "NEEDS_NAP";
  hint: string;
}

export interface CitationChecklistResult {
  napReady: boolean;
  missingFields: string[];
  canonicalNap: {
    name: string;
    phone: string;
    address: string;
    category: string;
    website: string;
  };
  copySnippet: string;
  directories: CitationDirectoryItem[];
}

export function evaluateLocationHealth(input: LocationHealthInput): LocationHealthReport {
  const connected = Boolean(input.hasRefreshToken && input.gbpLocation);
  const signedIn = Boolean(input.hasRefreshToken);
  const alerts: GbpAlert[] = [];
  let score = 0;

  // 1. OAuth & Location Link (25 pts)
  if (connected) {
    score += 25;
  } else if (signedIn) {
    score += 10;
    alerts.push({
      code: "LOCATION_UNLINKED",
      severity: "warning",
      title: "Pick a Google Maps location",
      detail: "Google account is authorized, but no shop location is linked yet.",
    });
  } else {
    alerts.push({
      code: "DISCONNECTED",
      severity: "critical",
      title: "Google Business Profile not connected",
      detail: "Connect your Google account to sync reviews, posts, photos, and insights.",
    });
  }

  // 2. Core NAP Readiness (20 pts)
  const missingNap: string[] = [];
  if (!input.name?.trim()) missingNap.push("business name");
  if (!input.phone?.trim()) missingNap.push("phone");
  if (!input.address?.trim() && !input.city?.trim()) missingNap.push("address/city");
  if (!input.category?.trim()) missingNap.push("category");

  const napScore = Math.max(0, 20 - missingNap.length * 5);
  score += napScore;
  if (missingNap.length > 0) {
    alerts.push({
      code: "NAP_INCOMPLETE",
      severity: "warning",
      title: "Incomplete NAP details",
      detail: `Add missing ${missingNap.join(", ")} to prevent Google Maps verification or ranking issues.`,
    });
  }

  // 3. Regular & Holiday Hours (15 pts)
  if (input.hasBusinessHours) score += 10;
  if (input.specialHoursCount > 0) score += 5;

  // 4. Posting Cadence & Queue Health (15 pts)
  if (input.failedPosts > 0) {
    alerts.push({
      code: "FAILED_POSTS",
      severity: "critical",
      title: `${input.failedPosts} failed GBP post${input.failedPosts === 1 ? "" : "s"}`,
      detail: "Open GBP Posts to retry or inspect failed publishing attempts.",
    });
  } else {
    score += 7;
  }
  if (input.recentPosts30d > 0) {
    score += 8;
  } else if (connected) {
    alerts.push({
      code: "STALE_POSTING",
      severity: "info",
      title: "No GBP posts in the last 30 days",
      detail: "Weekly offers or updates help keep your Google Maps listing active.",
    });
  }

  // 5. Media & Q&A Hygiene (15 pts)
  if (input.failedMedia > 0) {
    alerts.push({
      code: "FAILED_MEDIA",
      severity: "warning",
      title: `${input.failedMedia} failed photo upload${input.failedMedia === 1 ? "" : "s"}`,
      detail: "Check GBP Photos to retry failed uploads.",
    });
  } else if (input.mediaCount >= 3) {
    score += 10;
  } else if (input.mediaCount > 0) {
    score += 5;
  }

  if (input.unansweredQuestions > 0) {
    alerts.push({
      code: "UNANSWERED_QA",
      severity: "warning",
      title: `${input.unansweredQuestions} unanswered customer question${input.unansweredQuestions === 1 ? "" : "s"}`,
      detail: "Answer pending GBP Q&A items so customers get verified shop info.",
    });
  } else {
    score += 5;
  }

  // 6. Reviews & Catalog (10 pts)
  if (input.unrepliedReviews > 0) {
    alerts.push({
      code: "UNREPLIED_REVIEWS",
      severity: "warning",
      title: `${input.unrepliedReviews} unreplied Google review${input.unrepliedReviews === 1 ? "" : "s"}`,
      detail: "Prompt owner replies improve local trust and Map Pack visibility.",
    });
  } else {
    score += 5;
  }
  if (input.activeProducts > 0) {
    score += 5;
  }

  score = Math.max(0, Math.min(100, score));
  const hasCritical = alerts.some((a) => a.severity === "critical");
  const status: GbpHealthStatus =
    !hasCritical && score >= 75 ? "HEALTHY" : score >= 45 && !hasCritical ? "ATTENTION" : "AT_RISK";

  return {
    businessId: input.id,
    name: input.name,
    branchLabel: input.branchLabel ?? null,
    city: input.city ?? null,
    connected,
    signedIn,
    gbpLocationTitle: input.gbpLocationTitle ?? null,
    score,
    status,
    alerts,
    metrics: {
      recentPosts30d: input.recentPosts30d,
      failedPosts: input.failedPosts,
      mediaCount: input.mediaCount,
      failedMedia: input.failedMedia,
      unansweredQuestions: input.unansweredQuestions,
      unrepliedReviews: input.unrepliedReviews,
      activeProducts: input.activeProducts,
    },
  };
}

export function aggregatePortfolioHealth(locations: LocationHealthReport[]): {
  portfolio: PortfolioHealthSummary;
  sortedLocations: LocationHealthReport[];
} {
  const totalLocations = locations.length;
  const connectedCount = locations.filter((l) => l.connected).length;
  const healthyCount = locations.filter((l) => l.status === "HEALTHY").length;
  const attentionCount = locations.filter((l) => l.status === "ATTENTION").length;
  const atRiskCount = locations.filter((l) => l.status === "AT_RISK").length;
  const averageScore =
    totalLocations > 0 ? Math.round(locations.reduce((acc, l) => acc + l.score, 0) / totalLocations) : 0;

  let criticalAlerts = 0;
  let warningAlerts = 0;
  for (const l of locations) {
    for (const a of l.alerts) {
      if (a.severity === "critical") criticalAlerts++;
      else if (a.severity === "warning") warningAlerts++;
    }
  }

  const sortedLocations = [...locations].sort((a, b) => a.score - b.score || a.name.localeCompare(b.name));

  return {
    portfolio: {
      totalLocations,
      connectedCount,
      healthyCount,
      attentionCount,
      atRiskCount,
      averageScore,
      criticalAlerts,
      warningAlerts,
    },
    sortedLocations,
  };
}

export function buildIndianCitationChecklist(input: {
  name: string;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  pincode?: string | null;
  category?: string | null;
  websiteUrl?: string | null;
  storeUrl: string;
  gbpConnected: boolean;
  hasGoogleMapsUrl: boolean;
  hasWhatsappNumber: boolean;
}): CitationChecklistResult {
  const fullAddress = [input.address, input.city, input.pincode].filter((s) => Boolean(s?.trim())).join(", ");
  const website = input.websiteUrl?.trim() || input.storeUrl;
  const missingFields: string[] = [];
  if (!input.name?.trim()) missingFields.push("Business Name");
  if (!input.phone?.trim()) missingFields.push("Phone Number");
  if (!fullAddress) missingFields.push("Street Address / City");
  if (!input.category?.trim()) missingFields.push("Primary Category");

  const napReady = missingFields.length === 0;
  const defaultStatus: CitationDirectoryItem["status"] = napReady ? "READY_TO_LIST" : "NEEDS_NAP";

  const directories: CitationDirectoryItem[] = [
    {
      id: "gbp",
      name: "Google Business Profile",
      priority: "HIGH",
      status: input.gbpConnected || input.hasGoogleMapsUrl ? "LINKED" : defaultStatus,
      hint: "Primary Map Pack ranking source — keep exact NAP, hours, and category synced.",
    },
    {
      id: "whatsapp",
      name: "WhatsApp Business Profile",
      priority: "HIGH",
      status: input.hasWhatsappNumber ? "LINKED" : defaultStatus,
      hint: "Matches your store phone and catalog link for Indian buyer discovery.",
    },
    {
      id: "justdial",
      name: "Justdial",
      priority: "HIGH",
      status: defaultStatus,
      hint: "Top Indian local directory citation; identical phone & pincode strengthen NAP trust.",
    },
    {
      id: "indiamart_sulekha",
      name: "IndiaMART / Sulekha",
      priority: "MEDIUM",
      status: defaultStatus,
      hint: "High-authority Indian trade & local service citation for B2B and home services.",
    },
    {
      id: "apple_maps",
      name: "Apple Business Connect",
      priority: "MEDIUM",
      status: defaultStatus,
      hint: "Covers iPhone/Siri Maps searches with zero-cost verified business cards.",
    },
    {
      id: "meta_local",
      name: "Facebook & Instagram Local Page",
      priority: "MEDIUM",
      status: defaultStatus,
      hint: "Reinforces brand entity signals when address and phone match Google Maps verbatim.",
    },
  ];

  const copySnippet = [
    `Name: ${input.name || "—"}`,
    `Category: ${input.category || "—"}`,
    `Phone: ${input.phone || "—"}`,
    `Address: ${fullAddress || "—"}`,
    `Website: ${website}`,
  ].join("\n");

  return {
    napReady,
    missingFields,
    canonicalNap: {
      name: input.name || "",
      phone: input.phone || "",
      address: fullAddress,
      category: input.category || "",
      website,
    },
    copySnippet,
    directories,
  };
}
