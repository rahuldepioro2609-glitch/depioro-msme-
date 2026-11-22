import { useQuery } from "@tanstack/react-query";
import { Bot, FileText, House, Images, MapPin, MessageSquareReply, Search, Settings2, Sparkles, Swords, Wand2 } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { Badge, PageHeader, Spinner, cx } from "../../components/ui";
import { api } from "../../lib/api";
import type { AiStatus } from "../../lib/types";
import { AiSettingsTab } from "./AiSettings";
import { AssistantTab } from "./Assistant";
import { CompetitorsTab } from "./Competitors";
import { GoogleMediaTab, GooglePostsTab } from "./GoogleProfile";
import { GoogleTab } from "./GoogleScore";
import { KeywordsTab } from "./Keywords";
import { OverviewTab } from "./Overview";
import { ReviewsTab } from "./Reviews";
import { StudioTab } from "./Studio";

const TABS = [
  { id: "overview", label: "Home", icon: House },
  { id: "reviews", label: "Review Replies", icon: MessageSquareReply },
  { id: "posts", label: "AI Post", icon: Wand2 },
  { id: "gposts", label: "Google Post", icon: FileText },
  { id: "gmedia", label: "Google Media", icon: Images },
  { id: "google", label: "Google Score", icon: MapPin },
  { id: "competitors", label: "Competitors", icon: Swords },
  { id: "keywords", label: "Keywords", icon: Search },
  { id: "assistant", label: "AI Assistant", icon: Bot },
  { id: "settings", label: "Settings", icon: Settings2 },
] as const;
type TabId = (typeof TABS)[number]["id"];

export function AiPage() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find((t) => t.id === params.get("tab"))?.id ?? "overview") as TabId;
  const { data: status } = useQuery({ queryKey: ["ai-status"], queryFn: () => api<AiStatus>("/ai/status") });

  return (
    <>
      <PageHeader
        title="Depioro AI"
        subtitle="AI marketing for your dhanda: Google score, reviews, posts, competitors and keywords"
        actions={
          status && (
            <Badge color={status.mode === "claude" ? "green" : "amber"} className="px-3 py-1">
              <Sparkles className="size-3.5" /> {status.mode === "claude" ? "Claude AI live" : "Test mode"}
            </Badge>
          )
        }
      />
      <div className="-mx-4 mb-5 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div className="inline-flex gap-1 rounded-full bg-white p-1 text-sm font-semibold shadow-sm ring-1 ring-slate-200/70">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setParams({ tab: t.id })}
              className={cx("flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 transition", tab === t.id ? "bg-ink-900 text-white" : "text-slate-600 hover:bg-slate-100 hover:text-ink")}
            >
              <t.icon className="size-4" /> {t.label}
            </button>
          ))}
        </div>
      </div>
      {!status ? (
        <Spinner />
      ) : tab === "overview" ? (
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
    </>
  );
}
