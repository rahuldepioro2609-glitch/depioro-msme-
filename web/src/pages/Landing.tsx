import { useState } from "react";
import { Link } from "react-router-dom";

interface TourStep {
  id: string;
  label: string;
  title: string;
  summary: string;
  highlights: string[];
  metricLabel: string;
  metricValue: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: "seo",
    label: "Google & SEO",
    title: "Rank higher in your local area",
    summary:
      "Sync your Google Business Profile, track 3x3 to 7x7 geo-grid rankings, fix citation drift, and publish offers with automatic retries.",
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
    summary:
      "Turn one product or festival idea into Brand-DNA-matched copy and visuals for Google, Instagram, Facebook, and WhatsApp.",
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
    summary:
      "Manage 2-way WhatsApp inquiries within Meta's 24-hour window, enforce STOP/START compliance, and move hot deals on a Kanban board.",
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
    summary:
      "Route satisfied customers straight to Google while catching negative feedback privately with SLA escalation alerts.",
    highlights: [
      "Printable A4 poster, tent card, and receipt QR kits",
      "English and Hinglish sentiment and topic tagging",
      "Embeddable storefront review widgets and trust badges",
    ],
    metricLabel: "Print Formats",
    metricValue: "4 kits",
  },
  {
    id: "agency",
    label: "Agency & BI",
    title: "Run multiple branches or clients from one command center",
    summary:
      "Roll out bulk updates across up to 50 locations, allocate AI credits by seat, and share white-label client portals and audit PDFs.",
    highlights: [
      "Cross-workspace health dashboard and priority queue",
      "Custom domain branding with client approval portals",
      "Growth Copilot with approval-gated AI agents",
    ],
    metricLabel: "Batch Limit",
    metricValue: "50 sites",
  },
];

const PLANS = [
  {
    name: "Free",
    monthly: "₹0",
    annual: "₹0",
    desc: "Start with store basics, billing, and 50 AI credits/mo.",
    bonus: null,
    cta: "Start Free",
  },
  {
    name: "Growth",
    monthly: "₹899/mo",
    annual: "₹8,990/yr",
    desc: "600 AI credits/mo, Google SEO, Reviews, WhatsApp CRM & AI Content.",
    bonus: "Free Business Website + Mobile App (PWA)",
    cta: "Start Growth Plan",
    featured: true,
  },
  {
    name: "Pro",
    monthly: "₹1,499/mo",
    annual: "₹14,990/yr",
    desc: "1,500 AI credits/mo, up to 3 locations, Geo-Grid & auto-posting.",
    bonus: "Free Website + App on 1-Year plan",
    cta: "Choose Pro",
  },
  {
    name: "Agency",
    monthly: "₹2,999/mo",
    annual: "₹29,990/yr",
    desc: "5,000 AI credits/mo, 10 locations, white-label portals & custom domains.",
    bonus: "Free Website + Branded PWA on 1-Year plan",
    cta: "Choose Agency",
  },
];

const FAQS = [
  {
    q: "Do I get a Free Website and App with the 1-Year plan?",
    a: "Yes. Every 1-Year paid plan unlocks your custom-domain Business Website (SEO-ready storefront) plus an installable PWA/mobile app experience at no extra setup cost.",
  },
  {
    q: "Do I need technical skills to set up DEPIORO AI?",
    a: "No. Guided onboarding connects your business details, Google profile, and WhatsApp templates in minutes without code.",
  },
  {
    q: "Does it support Hinglish and Hindi content?",
    a: "Yes. Content Studio, review replies, and WhatsApp smart replies support English, Hinglish, and Hindi tuned to your brand voice.",
  },
  {
    q: "Can agencies manage multiple client businesses safely?",
    a: "Yes. Each client lives in an isolated workspace with role-based permissions, audit logs, credit allocation, and white-label reporting.",
  },
];

export function LandingPage() {
  const [activeId, setActiveId] = useState(TOUR_STEPS[0].id);
  const [billingCycle, setBillingCycle] = useState<"annual" | "monthly">("annual");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const activeStep = TOUR_STEPS.find((s) => s.id === activeId) ?? TOUR_STEPS[0];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 to-violet-600 text-sm font-bold text-white">
              D
            </div>
            <span className="text-base font-bold tracking-tight">DEPIORO AI</span>
          </div>
          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300 md:flex">
            <a href="#tour" className="hover:text-indigo-600 dark:hover:text-indigo-400">Product Tour</a>
            <a href="#pricing" className="hover:text-indigo-600 dark:hover:text-indigo-400">Pricing</a>
            <a href="#faq" className="hover:text-indigo-600 dark:hover:text-indigo-400">FAQ</a>
          </nav>
          <div className="flex items-center gap-2">
            <Link
              to="/login"
              className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Sign in
            </Link>
            <Link
              to="/login"
              className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
            >
              Start Free
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
        <section className="mx-auto max-w-3xl text-center">
          <p className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300">
            AI Local Business Growth OS
          </p>
          <h1 className="mt-5 text-3xl font-extrabold tracking-tight sm:text-5xl">
            Grow your local business from Google search to repeat WhatsApp sales
          </h1>
          <p className="mt-4 text-base text-slate-600 dark:text-slate-300 sm:text-lg">
            One workspace for Google Business Profile, Local SEO, AI Content Studio, Reviews, CRM, WhatsApp Automation, and multi-branch agency management.
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/login"
              className="rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
            >
              Launch Your Workspace
            </Link>
            <a
              href="#tour"
              className="rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              Interactive Product Tour
            </a>
          </div>
        </section>

        <section id="tour" className="mt-16 scroll-mt-20">
          <div className="mb-6 text-center">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Explore the platform</h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Select a module to inspect how DEPIORO AI runs daily growth operations.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2" role="tablist" aria-label="Product tour modules">
            {TOUR_STEPS.map((step) => {
              const selected = step.id === activeStep.id;
              return (
                <button
                  key={step.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveId(step.id)}
                  className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                    selected
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "border border-slate-200 bg-white text-slate-700 hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                  }`}
                >
                  {step.label}
                </button>
              );
            })}
          </div>

          <div
            role="tabpanel"
            className="mt-6 grid gap-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 md:grid-cols-3 md:p-8"
          >
            <div className="md:col-span-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                {activeStep.label}
              </span>
              <h3 className="mt-1 text-xl font-bold sm:text-2xl">{activeStep.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{activeStep.summary}</p>
              <ul className="mt-5 space-y-2.5 text-sm">
                {activeStep.highlights.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <span className="mt-1 inline-block h-2 w-2 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex flex-col justify-between rounded-xl border border-slate-100 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-950">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {activeStep.metricLabel}
                </p>
                <p className="mt-2 text-3xl font-extrabold text-indigo-600 dark:text-indigo-400">
                  {activeStep.metricValue}
                </p>
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
                  Built with role-based permissions, audit logging, and mobile parity.
                </p>
              </div>
              <Link
                to="/login"
                className="mt-6 inline-flex items-center justify-center rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-700"
              >
                Try {activeStep.label}
              </Link>
            </div>
          </div>
        </section>

        <section id="pricing" className="mt-16 scroll-mt-20">
          <div className="mb-8 text-center">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Simple plans built to scale with you</h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Start at ₹899/mo or choose any 1-Year plan to get your Business Website & Mobile App (PWA) free.
            </p>
            <div className="mt-4 inline-flex rounded-full border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setBillingCycle("annual")}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                  billingCycle === "annual"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                }`}
              >
                1-Year Plan (Free Website + App)
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle("monthly")}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                  billingCycle === "monthly"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                }`}
              >
                Monthly
              </button>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PLANS.map((plan) => (
              <div
                key={plan.name}
                className={`flex flex-col justify-between rounded-2xl border p-5 ${
                  plan.featured
                    ? "border-indigo-500 bg-indigo-50/50 shadow-sm dark:border-indigo-500 dark:bg-indigo-950/30"
                    : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-bold">{plan.name}</h3>
                    {plan.featured && (
                      <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                        Popular
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-2xl font-extrabold">
                    {billingCycle === "annual" ? plan.annual : plan.monthly}
                  </p>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{plan.desc}</p>
                  {plan.bonus && billingCycle === "annual" && (
                    <p className="mt-3 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      + {plan.bonus}
                    </p>
                  )}
                </div>
                <Link
                  to="/login"
                  className={`mt-5 inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold ${
                    plan.featured
                      ? "bg-indigo-600 text-white hover:bg-indigo-700"
                      : "border border-slate-300 text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  {plan.cta}
                </Link>
              </div>
            ))}
          </div>
        </section>

        <section id="faq" className="mx-auto mt-16 max-w-3xl scroll-mt-20">
          <h2 className="mb-6 text-center text-2xl font-bold tracking-tight sm:text-3xl">Frequently asked questions</h2>
          <div className="space-y-3">
            {FAQS.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={faq.q} className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between px-5 py-4 text-left text-sm font-semibold"
                  >
                    <span>{faq.q}</span>
                    <span className="ml-4 text-slate-500">{isOpen ? "−" : "+"}</span>
                  </button>
                  {isOpen && <p className="px-5 pb-4 text-sm text-slate-600 dark:text-slate-300">{faq.a}</p>}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="mt-12 border-t border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
        © {new Date().getFullYear()} DEPIORO AI. Built for local businesses and growth agencies.
      </footer>
    </div>
  );
}
