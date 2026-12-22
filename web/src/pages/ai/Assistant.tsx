import { tr } from "../../lib/i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, BarChart3, Bot, Eye, FileText, Gauge, Globe2, Megaphone, MessageSquare, Send, Sparkles, Star, Trash2, Wand2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AgentOrchestratorCard } from "../../components/AgentOrchestratorCard";
import { AiEvaluationHarnessCard } from "../../components/AiEvaluationHarnessCard";
import { AnomalyDetectionCard } from "../../components/AnomalyDetectionCard";
import { AutonomousCampaignAgentCard } from "../../components/AutonomousCampaignAgentCard";
import { AutonomousReputationAgentCard } from "../../components/AutonomousReputationAgentCard";
import { AutonomousSeoAgentCard } from "../../components/AutonomousSeoAgentCard";
import { CompetitorWatchdogAgentCard } from "../../components/CompetitorWatchdogAgentCard";
import { ExecutiveBiDashboardCard } from "../../components/ExecutiveBiDashboardCard";
import { ExecutiveReportsCard } from "../../components/ExecutiveReportsCard";
import { GrowthCopilotCard } from "../../components/GrowthCopilotCard";
import { Button, Card, Spinner, cx, errorText, useToast } from "../../components/ui";
import { api, del, post } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { aiHref } from "../../lib/features";
import type { AiChatMessage, AiStatus } from "../../lib/types";

const SUGGESTIONS = [tr("Google par zyada customers kaise aayein?"), tr("Agle festival ke liye kya post karun?"), tr("Customers ke liye weekend offer message likho"), tr("Mere competitors se aage kaise niklun?"), tr("Reviews badhane ke tips do"), tr("Is hafte kya marketing karun?")];

interface ChatResult {
  message: AiChatMessage;
  campaign: { name: string; message: string; audience: "ALL" | "DUE" } | null;
  post: { occasion: string; kind: string } | null;
}

export function AssistantTab({ status }: { status: AiStatus }) {
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: history, isLoading } = useQuery({ queryKey: ["ai-chat"], queryFn: () => api<AiChatMessage[]>("/ai/chat") });
  const [section, setSection] = useState<"chat" | "agents" | "bi" | "monitor">("chat");
  const [chatView, setChatView] = useState<"copilot" | "classic">("copilot");
  const [agentView, setAgentView] = useState<"orchestrator" | "seo" | "reputation" | "campaigns" | "watchdog">("orchestrator");
  const [biView, setBiView] = useState<"bi" | "reports">("bi");
  const [monitorView, setMonitorView] = useState<"anomalies" | "evals">("anomalies");
  const [text, setText] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [actions, setActions] = useState<Record<string, Pick<ChatResult, "campaign" | "post">>>({});
  const bottom = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const askedFromHome = useRef(false);

  const send = useMutation({
    mutationFn: (message: string) => post<ChatResult>("/ai/chat", { message }),
    onMutate: (m) => setPending(m),
    onSuccess: (r) => {
      if (r.campaign || r.post) setActions((a) => ({ ...a, [r.message.id]: { campaign: r.campaign, post: r.post } }));
      qc.invalidateQueries({ queryKey: ["ai-chat"] });
    },
    onError: (e) => toast(errorText(e), "error"),
    onSettled: () => setPending(null),
  });
  const clear = useMutation({ mutationFn: () => del("/ai/chat"), onSuccess: () => qc.invalidateQueries({ queryKey: ["ai-chat"] }) });
  const createCampaign = useMutation({
    mutationFn: (c: NonNullable<ChatResult["campaign"]>) => post("/campaigns", { ...c, channel: "WHATSAPP" }),
    onSuccess: () => {
      toast(tr("Campaign saved as draft. Review and send it in Marketing."));
      navigate("/marketing");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  useEffect(() => {
    // newer browsers return a Promise from scrollIntoView, so don't return it from the effect
    void bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [history, pending]);

  const submit = (m: string) => {
    const msg = m.trim();
    if (!msg || send.isPending) return;
    setText("");
    send.mutate(msg);
  };

  // a question spoken on Home (mic button) arrives as router state: send it once, then clear it so a refresh doesn't resend
  const homeAsk = (location.state as { ask?: string } | null)?.ask;
  useEffect(() => {
    if (!homeAsk || askedFromHome.current || isLoading) return;
    askedFromHome.current = true;
    setSection("chat");
    setChatView("classic");
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
    submit(homeAsk);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homeAsk, isLoading]);

  const messages = history ?? [];
  return (
    <div className="space-y-4">
      <div className="flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm">
        {(
          [
            ["chat", "Copilot & Chat", Sparkles],
            ["agents", "AI Agents", Bot],
            ["bi", "BI & Reports", BarChart3],
            ["monitor", "Anomalies & Evals", Activity],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={cx(
              "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition sm:flex-1 sm:text-sm",
              section === id ? "bg-[#7657F6] text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
            )}
          >
            <Icon className="size-4" /> {label}
          </button>
        ))}
      </div>

      {section === "agents" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/90 p-2">
            {(
              [
                ["orchestrator", "Agent Orchestrator", Bot],
                ["seo", "SEO Agent", Globe2],
                ["reputation", "Reputation Agent", Star],
                ["campaigns", "Campaign Agent", Megaphone],
                ["watchdog", "Watchdog Agent", Eye],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setAgentView(id)}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition",
                  agentView === id ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/60 hover:text-slate-900",
                )}
              >
                <Icon className="size-3.5" /> {label}
              </button>
            ))}
          </div>
          {agentView === "orchestrator" && <AgentOrchestratorCard />}
          {agentView === "seo" && <AutonomousSeoAgentCard />}
          {agentView === "reputation" && <AutonomousReputationAgentCard />}
          {agentView === "campaigns" && <AutonomousCampaignAgentCard />}
          {agentView === "watchdog" && <CompetitorWatchdogAgentCard />}
        </div>
      ) : section === "bi" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/90 p-2">
            {(
              [
                ["bi", "Executive BI", BarChart3],
                ["reports", "Auto Reports", FileText],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setBiView(id)}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition",
                  biView === id ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/60 hover:text-slate-900",
                )}
              >
                <Icon className="size-3.5" /> {label}
              </button>
            ))}
          </div>
          {biView === "bi" ? <ExecutiveBiDashboardCard /> : <ExecutiveReportsCard />}
        </div>
      ) : section === "monitor" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/90 p-2">
            {(
              [
                ["anomalies", "Anomalies", Activity],
                ["evals", "AI Evals", Gauge],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setMonitorView(id)}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition",
                  monitorView === id ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/60 hover:text-slate-900",
                )}
              >
                <Icon className="size-3.5" /> {label}
              </button>
            ))}
          </div>
          {monitorView === "anomalies" ? <AnomalyDetectionCard /> : <AiEvaluationHarnessCard />}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/90 p-2">
            {(
              [
                ["copilot", "Growth Copilot", Sparkles],
                ["classic", "Classic Chat", MessageSquare],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setChatView(id)}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition",
                  chatView === id ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/60 hover:text-slate-900",
                )}
              >
                <Icon className="size-3.5" /> {label}
              </button>
            ))}
          </div>
          {chatView === "copilot" ? (
            <GrowthCopilotCard />
          ) : (
    <Card className="flex h-[calc(100vh-310px)] min-h-[460px] flex-col">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex size-8 items-center justify-center rounded-full bg-brand-gradient text-white">
            <Sparkles className="size-4" />
          </div>
          <div>
            <p className="text-sm font-semibold">DEPIORO AI Gemini</p>
            <p className="text-[11px] text-slate-500">{tr("Aapki marketing ka data dekh kar jawab deta hai")}</p>
          </div>
        </div>
        {messages.length > 0 && (
          <button onClick={() => confirm(tr("Clear the chat?")) && clear.mutate()} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title={tr("Clear chat")}>
            <Trash2 className="size-4" />
          </button>
        )}
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {isLoading ? (
          <Spinner />
        ) : messages.length === 0 && !pending ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <Sparkles className="size-10 text-brand-500" />
            <p className="mt-2 font-semibold">{tr("Namaste")}{user?.name ? ` ${user.name.split(" ")[0]}` : ""}{tr("! Main DEPIORO AI Gemini hoon.")}</p>
            <p className="mt-1 max-w-sm text-sm text-slate-500">{tr("Google, reviews, posts, offers ya competitors ke baare mein kuch bhi poochhiye.")}</p>
            {status.mode === "mock" && <p className="mt-2 text-xs text-amber-700">{tr("Test mode: add GEMINI_API_KEY on the server for real Gemini AI answers.")}</p>}
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={cx("flex", m.role === "user" ? "justify-end" : "justify-start")}>
              <div className={cx("max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm", m.role === "user" ? "rounded-br-md bg-brand-600 text-white" : "rounded-bl-md bg-slate-100 text-slate-800")}>
                <p className="whitespace-pre-line">{m.content}</p>
                {actions[m.id]?.campaign && (
                  <div className="mt-2 rounded-xl bg-white p-2.5 text-slate-700">
                    <p className="text-xs font-semibold text-brand-700">{tr("WhatsApp campaign draft ·")} {actions[m.id].campaign!.audience === "DUE" ? tr("customers with dues") : tr("all customers")}</p>
                    <p className="mt-1 whitespace-pre-line text-xs">{actions[m.id].campaign!.message}</p>
                    <Button size="sm" className="mt-2" onClick={() => createCampaign.mutate(actions[m.id].campaign!)} loading={createCampaign.isPending}>
                      <Megaphone className="size-3.5" /> {tr("Create campaign")}
                    </Button>
                  </div>
                )}
                {actions[m.id]?.post && (
                  <Button size="sm" className="mt-2" onClick={() => navigate(aiHref("posts", `occasion=${encodeURIComponent(actions[m.id].post!.occasion)}&kind=${actions[m.id].post!.kind}`))}>
                    <Wand2 className="size-3.5" /> {tr("Create post:")} {actions[m.id].post!.occasion}
                  </Button>
                )}
              </div>
            </div>
          ))
        )}
        {pending && (
          <>
            <div className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl rounded-br-md bg-brand-600 px-3.5 py-2.5 text-sm text-white">{pending}</div>
            </div>
            <div className="flex justify-start">
              <div className="rounded-2xl rounded-bl-md bg-slate-100 px-4 py-3 text-sm text-slate-500">
                <span className="inline-flex gap-1">
                  <span className="size-1.5 animate-bounce rounded-full bg-slate-400" />
                  <span className="size-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:150ms]" />
                  <span className="size-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:300ms]" />
                </span>
              </div>
            </div>
          </>
        )}
        <div ref={bottom} />
      </div>

      <div className="border-t border-slate-100 p-3">
        <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1">
          {SUGGESTIONS.map((s) => (
            <button key={s} onClick={() => submit(s)} disabled={send.isPending} className="shrink-0 rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-600 hover:border-brand-500 hover:text-brand-700 disabled:opacity-50">
              {s}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(text);
          }}
          className="flex gap-2"
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={1000}
            placeholder={tr("DEPIORO AI Gemini se poochhiye…")}
            className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100"
          />
          <Button type="submit" disabled={!text.trim()} loading={send.isPending} aria-label={tr("Send")}>
            <Send className="size-4" />
          </Button>
        </form>
      </div>
    </Card>
          )}
        </div>
      )}
    </div>
  );
}
