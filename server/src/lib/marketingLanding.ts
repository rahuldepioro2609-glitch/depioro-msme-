export interface ProductTourStep {
  id: string;
  label: string;
  title: string;
  summary: string;
  highlights: string[];
  metricLabel: string;
  metricValue: string;
}

export interface LandingFaq {
  question: string;
  answer: string;
}

export const LANDING_TOUR_STEPS: ProductTourStep[] = [
  {
    id: "seo",
    label: "Google & SEO",
    title: "Rank higher in your local area",
    summary: "Sync Google Business Profile, track 3x3 to 7x7 geo-grid rankings, fix citation drift, and publish offers with automatic retries.",
    highlights: [
      "40-point Local SEO audit with prioritized quick wins",
      "Multi-point geo-grid heatmap with Share of Local Voice",
      "Holiday hours, Q&A drafts, and service catalog sync",
    ],
    metricLabel: "Audit Checks",
    metricValue: "40 pts",
  },
  {
    id: "content",
    label: "AI Studio",
    title: "Create posters, reels, and campaigns in minutes",
    summary: "Turn one product or festival idea into Brand-DNA-matched copy and visuals for Google, Instagram, Facebook, and WhatsApp.",
    highlights: [
      "Hinglish, Hindi, and English brand voice guardrails",
      "Multi-aspect poster templates with 1-click product cards",
      "Visual approval queue with version rollback",
    ],
    metricLabel: "Channels",
    metricValue: "5 native",
  },
  {
    id: "whatsapp",
    label: "WhatsApp & CRM",
    title: "Capture leads and convert chats into repeat sales",
    summary: "Manage 2-way WhatsApp inquiries within Meta's 24-hour window, enforce STOP/START compliance, and move hot deals on a Kanban board.",
    highlights: [
      "Visual Kanban pipeline with AI lead scoring",
      "IST quiet-hours pacing and missed-call text-back",
      "Automated order, invoice, and khata reminders",
    ],
    metricLabel: "Automation Triggers",
    metricValue: "6 built-in",
  },
  {
    id: "reviews",
    label: "Reviews & QR",
    title: "Turn happy walk-ins into 5-star Google reviews",
    summary: "Route satisfied customers straight to Google while catching negative feedback privately with SLA escalation alerts.",
    highlights: [
      "Printable A4 poster, tent card, and receipt QR kits",
      "English and Hinglish sentiment & topic tagging",
      "Embeddable storefront review widgets and trust badges",
    ],
    metricLabel: "Print Formats",
    metricValue: "4 kits",
  },
  {
    id: "agency",
    label: "Agency & BI",
    title: "Run multiple branches or clients from one command center",
    summary: "Roll out bulk updates across up to 50 locations, allocate AI credits by seat, and share white-label client portals and audit PDFs.",
    highlights: [
      "Cross-workspace health dashboard and priority queue",
      "Custom domain branding with client approval portals",
      "Growth Copilot with approval-gated AI agents",
    ],
    metricLabel: "Batch Limit",
    metricValue: "50 sites",
  },
];

export const LANDING_FAQS: LandingFaq[] = [
  {
    question: "Do I need technical skills to set up DEPIORO AI?",
    answer: "No. Guided onboarding connects your business details, Google profile, and WhatsApp templates in minutes without code.",
  },
  {
    question: "Does it support Hinglish and Hindi content?",
    answer: "Yes. Content Studio, review replies, and WhatsApp smart replies support English, Hinglish, and Hindi tuned to your brand voice.",
  },
  {
    question: "Can agencies manage multiple client businesses safely?",
    answer: "Yes. Each client lives in an isolated workspace with role-based permissions, audit logs, credit allocation, and white-label reporting.",
  },
  {
    question: "Is my data protected if I change plans or leave?",
    answer: "Yes. You can export your workspace data, manage consent records, and review deletion retention rules from privacy controls.",
  },
];

export function validateLandingCatalog(): { valid: boolean; issues: string[] } {
  const issues: string[] = [];
  const ids = new Set<string>();
  for (const step of LANDING_TOUR_STEPS) {
    if (ids.has(step.id)) issues.push(`Duplicate tour step id: ${step.id}`);
    ids.add(step.id);
    if (!step.title.trim() || !step.summary.trim()) issues.push(`Incomplete copy for step: ${step.id}`);
    if (step.highlights.length < 3) issues.push(`Step ${step.id} should include at least 3 highlights`);
  }
  if (LANDING_TOUR_STEPS.length < 5) issues.push("Expected at least 5 interactive tour steps");
  if (LANDING_FAQS.length < 4) issues.push("Expected at least 4 FAQs");
  return { valid: issues.length === 0, issues };
}
