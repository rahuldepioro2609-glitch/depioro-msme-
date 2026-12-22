import { useQuery } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { lazy, Suspense } from "react";
import { useSearchParams } from "react-router-dom";
import { Badge, ErrorState, PageHeader } from "../../components/ui";
import { api } from "../../lib/api";
import { tr } from "../../lib/i18n";
import type { AiStatus } from "../../lib/types";

const AiSettingsTab = lazy(() => import("./AiSettings").then((m) => ({ default: m.AiSettingsTab })));
const AssistantTab = lazy(() => import("./Assistant").then((m) => ({ default: m.AssistantTab })));
const CompetitorsTab = lazy(() => import("./Competitors").then((m) => ({ default: m.CompetitorsTab })));
const GooglePostsTab = lazy(() => import("./GoogleProfile").then((m) => ({ default: m.GooglePostsTab })));
const GoogleMediaTab = lazy(() => import("./GoogleProfile").then((m) => ({ default: m.GoogleMediaTab })));
const GoogleTab = lazy(() => import("./GoogleScore").then((m) => ({ default: m.GoogleTab })));
const KeywordsTab = lazy(() => import("./Keywords").then((m) => ({ default: m.KeywordsTab })));
const OverviewTab = lazy(() => import("./Overview").then((m) => ({ default: m.OverviewTab })));
const ReviewsTab = lazy(() => import("./Reviews").then((m) => ({ default: m.ReviewsTab })));
const StudioTab = lazy(() => import("./Studio").then((m) => ({ default: m.StudioTab })));

const TABS = [
  { id: "overview", title: tr("Home"), subtitle: tr("Your Google, social media and reviews in one place") },
  { id: "reviews", title: tr("Review Replies"), subtitle: tr("Reply to Google reviews with AI and ask happy customers for more") },
  { id: "posts", title: tr("AI Post"), subtitle: tr("Your AI content agent plans posts; you approve, it posts to Facebook & Instagram") },
  { id: "gposts", title: tr("Google Post"), subtitle: tr("Keyword-rich updates for your Google Business Profile") },
  { id: "gmedia", title: tr("Google Media"), subtitle: tr("Photos for your Google Business Profile") },
  { id: "google", title: tr("Google Score"), subtitle: tr("How strong your Google Maps profile is, and what to fix") },
  { id: "competitors", title: tr("Competitors"), subtitle: tr("Who customers see instead of you, and how to beat them") },
  { id: "keywords", title: tr("Keywords"), subtitle: tr("Where you rank when people search on Google Maps") },
  { id: "assistant", title: tr("AI Assistant"), subtitle: tr("Ask anything about your marketing") },
  { id: "settings", title: tr("Marketing Settings"), subtitle: tr("Google, Facebook & Instagram connections, AI agent and language") },
] as const;
type TabId = (typeof TABS)[number]["id"];

export function AiPage() {
  const [params] = useSearchParams();
  const tab = (TABS.find((t) => t.id === params.get("tab"))?.id ?? "overview") as TabId;
  const { data: status, isError, error, refetch } = useQuery({
    queryKey: ["ai-status"],
    queryFn: () => api<AiStatus>("/ai/status"),
    retry: 2,
  });
  const errMsg = error instanceof Error && error.message && !/^failed to fetch|load failed|network/i.test(error.message) ? error.message : null;

  return (
    <>
      {/* on phones Home starts straight with the cards, like the app; the header already shows the business */}
      <div className={tab === "overview" ? "hidden lg:block" : undefined}>
      <PageHeader
        title={TABS.find((t) => t.id === tab)!.title}
        subtitle={TABS.find((t) => t.id === tab)!.subtitle}
        actions={
          status && (
            <Badge color={status.mode === "mock" ? "amber" : "green"} className="px-3 py-1">
              <Sparkles className="size-3.5" />{" "}
              {status.mode === "hybrid"
                ? tr("Claude + Gemini live")
                : status.mode === "gemini"
                  ? tr("Gemini AI live")
                  : status.mode === "claude"
                    ? tr("Claude AI live")
                    : tr("Test mode")}
            </Badge>
          )
        }
      />
      </div>
      {isError ? (
        <ErrorState
          title={errMsg ? tr("Could not load dashboard") : tr("Could not connect to server")}
          text={errMsg ?? tr("Server may be waking up or restarting. Wait a few seconds and tap Retry.")}
          onRetry={() => refetch()}
        />
      ) : !status ? (
        <TabSkeleton />
      ) : (
        <Suspense fallback={<TabSkeleton />}>
          {tab === "overview" ? (
            <OverviewTab />
          ) : tab === "assistant" ? (
            <AssistantTab status={status} />
          ) : tab === "posts" ? (
            <StudioTab key={params.toString()} status={status} preset={params.get("occasion") ? { occasion: params.get("occasion")!, kind: params.get("kind") ?? "FESTIVAL" } : undefined} />
          ) : tab === "google" ? (
            <GoogleTab status={status} />
          ) : tab === "reviews" ? (
            <ReviewsTab />
          ) : tab === "gposts" ? (
            <GooglePostsTab />
          ) : tab === "gmedia" ? (
            <GoogleMediaTab />
          ) : tab === "competitors" ? (
            <CompetitorsTab />
          ) : tab === "keywords" ? (
            <KeywordsTab />
          ) : (
            <AiSettingsTab status={status} />
          )}
        </Suspense>
      )}
    </>
  );
}

function TabSkeleton() {
  return (
    <div className="space-y-4 animate-pulse" aria-busy="true" aria-label={tr("Loading")}>
      <div className="h-12 rounded-2xl bg-slate-200/70" />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="h-44 rounded-2xl bg-slate-200/60" />
        <div className="h-44 rounded-2xl bg-slate-200/60" />
      </div>
      <div className="h-32 rounded-2xl bg-slate-200/50" />
    </div>
  );
}
