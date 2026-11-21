import { useQuery } from "@tanstack/react-query";
import { Bot, MapPin, Settings2, Sparkles, Wand2 } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { Badge, PageHeader, Spinner, cx } from "../../components/ui";
import { api } from "../../lib/api";
import type { AiStatus } from "../../lib/types";
import { AiSettingsTab } from "./AiSettings";
import { AssistantTab } from "./Assistant";
import { GoogleTab } from "./GoogleScore";
import { StudioTab } from "./Studio";

const TABS = [
  { id: "assistant", label: "AI Assistant", icon: Bot },
  { id: "posts", label: "AI Posts & Calendar", icon: Wand2 },
  { id: "google", label: "Google Score", icon: MapPin },
  { id: "settings", label: "AI Settings", icon: Settings2 },
] as const;
type TabId = (typeof TABS)[number]["id"];

export function AiPage() {
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find((t) => t.id === params.get("tab"))?.id ?? "assistant") as TabId;
  const { data: status } = useQuery({ queryKey: ["ai-status"], queryFn: () => api<AiStatus>("/ai/status") });

  return (
    <>
      <PageHeader
        title="Depioro AI"
        subtitle="AI marketing for your dhanda: posts, festival calendar, Google score and a business assistant"
        actions={
          status && (
            <Badge color={status.mode === "claude" ? "green" : "amber"} className="px-3 py-1">
              <Sparkles className="size-3.5" /> {status.mode === "claude" ? "Claude AI live" : "Test mode"}
            </Badge>
          )
        }
      />
      <div className="mb-5 flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 text-sm font-medium">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setParams({ tab: t.id })}
            className={cx("flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2", tab === t.id ? "bg-white text-brand-700 shadow-sm" : "text-slate-600 hover:text-slate-900")}
          >
            <t.icon className="size-4" /> {t.label}
          </button>
        ))}
      </div>
      {!status ? (
        <Spinner />
      ) : tab === "assistant" ? (
        <AssistantTab status={status} />
      ) : tab === "posts" ? (
        <StudioTab key={params.toString()} status={status} preset={params.get("occasion") ? { occasion: params.get("occasion")!, kind: params.get("kind") ?? "FESTIVAL" } : undefined} />
      ) : tab === "google" ? (
        <GoogleTab status={status} />
      ) : (
        <AiSettingsTab status={status} />
      )}
    </>
  );
}
