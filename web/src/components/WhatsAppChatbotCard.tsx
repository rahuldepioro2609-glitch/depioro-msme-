import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Clock, Play, Plus, Sparkles, Trash2, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { api, del, patch, post, put } from "../lib/api";
import { tr } from "../lib/i18n";
import { Badge, Button, Card, Field, Input, Select, Spinner, Textarea, errorText, useToast } from "./ui";

interface ChatbotFlow {
  id: string;
  name: string;
  enabled: boolean;
  keywords: string[];
  matchType: "CONTAINS" | "EXACT" | "STARTS_WITH";
  priority: number;
  replyText: string;
  includeStoreLink: boolean;
  tagCustomer: string | null;
  hitCount: number;
  updatedAt: string;
}

interface ChatbotSettings {
  enabled: boolean;
  welcomeEnabled: boolean;
  welcomeMessage: string;
  awayEnabled: boolean;
  awayMessage: string;
  businessStartHourIst: number;
  businessEndHourIst: number;
  cooldownMinutes: number;
}

interface ChatbotSummary {
  botEnabled: boolean;
  totalFlows: number;
  enabledFlows: number;
  totalHits: number;
  outsideBusinessHours: boolean;
  currentIstHour: number;
}

interface ChatbotResponse {
  summary: ChatbotSummary;
  settings: ChatbotSettings;
  flows: ChatbotFlow[];
}

interface SimulateResult {
  matched: boolean;
  trigger: "KEYWORD_FLOW" | "AWAY_HOURS" | "WELCOME" | "NONE";
  flowId?: string;
  flowName?: string;
  matchedKeyword?: string;
  replyText?: string;
  tagCustomer?: string | null;
  reason?: string;
}

export function WhatsAppChatbotCard() {
  const qc = useQueryClient();
  const toast = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ["whatsapp-chatbot"],
    queryFn: () => api<ChatbotResponse>("/whatsapp/chatbot"),
  });

  const [settings, setSettings] = useState<ChatbotSettings | null>(null);
  const [showNewFlow, setShowNewFlow] = useState(false);
  const [newFlow, setNewFlow] = useState({
    name: "",
    keywordsText: "",
    matchType: "CONTAINS" as "CONTAINS" | "EXACT" | "STARTS_WITH",
    priority: 60,
    replyText: "",
    includeStoreLink: true,
    tagCustomer: "",
  });

  const [simMsg, setSimMsg] = useState("price kitna hai?");
  const [simFirst, setSimFirst] = useState(false);
  const [simAfterHours, setSimAfterHours] = useState(false);
  const [simResult, setSimResult] = useState<SimulateResult | null>(null);

  useEffect(() => {
    if (data?.settings && !settings) {
      setSettings(data.settings);
    }
  }, [data, settings]);

  const saveSettings = useMutation({
    mutationFn: () => put("/whatsapp/chatbot/settings", settings),
    onSuccess: () => {
      toast(tr("Chatbot & business hours saved"), "success");
      qc.invalidateQueries({ queryKey: ["whatsapp-chatbot"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const seedFlows = useMutation({
    mutationFn: () => post<{ addedCount: number }>("/whatsapp/chatbot/flows/seed", {}),
    onSuccess: (r) => {
      toast(
        r.addedCount > 0
          ? tr("Added {n} MSME starter flows", { n: r.addedCount })
          : tr("Starter flows are already installed"),
        "success",
      );
      qc.invalidateQueries({ queryKey: ["whatsapp-chatbot"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const createFlow = useMutation({
    mutationFn: () => {
      const keywords = newFlow.keywordsText
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean);
      return post("/whatsapp/chatbot/flows", {
        name: newFlow.name,
        keywords,
        matchType: newFlow.matchType,
        priority: Number(newFlow.priority) || 50,
        replyText: newFlow.replyText,
        includeStoreLink: newFlow.includeStoreLink,
        tagCustomer: newFlow.tagCustomer.trim() || null,
      });
    },
    onSuccess: () => {
      toast(tr("Chatbot flow created"), "success");
      setNewFlow({
        name: "",
        keywordsText: "",
        matchType: "CONTAINS",
        priority: 60,
        replyText: "",
        includeStoreLink: true,
        tagCustomer: "",
      });
      setShowNewFlow(false);
      qc.invalidateQueries({ queryKey: ["whatsapp-chatbot"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const toggleFlow = useMutation({
    mutationFn: (flow: ChatbotFlow) =>
      patch(`/whatsapp/chatbot/flows/${flow.id}`, { enabled: !flow.enabled }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["whatsapp-chatbot"] }),
    onError: (e) => toast(errorText(e), "error"),
  });

  const deleteFlow = useMutation({
    mutationFn: (flowId: string) => del(`/whatsapp/chatbot/flows/${flowId}`),
    onSuccess: () => {
      toast(tr("Flow deleted"), "success");
      qc.invalidateQueries({ queryKey: ["whatsapp-chatbot"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const runSim = useMutation({
    mutationFn: () =>
      post<{ ok: boolean; result: SimulateResult }>("/whatsapp/chatbot/simulate", {
        message: simMsg,
        isFirstMessage: simFirst,
        simulateAfterHours: simAfterHours,
      }),
    onSuccess: (r) => setSimResult(r.result),
    onError: (e) => toast(errorText(e), "error"),
  });

  if (isLoading || !data || !settings) return <Spinner />;

  const { summary, flows } = data;

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{tr("Chatbot Engine")}</p>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-lg font-bold text-[#10172D]">
              {summary.botEnabled ? tr("Active") : tr("Paused")}
            </span>
            <Badge color={summary.botEnabled ? "green" : "gray"}>
              {summary.botEnabled ? "ON" : "OFF"}
            </Badge>
          </div>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{tr("Active Keyword Flows")}</p>
          <p className="mt-1 text-lg font-bold text-[#10172D]">
            {summary.enabledFlows} / {summary.totalFlows}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{tr("Total Auto-Replies Sent")}</p>
          <p className="mt-1 text-lg font-bold text-[#7657F6]">{summary.totalHits}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">{tr("IST Business Hours Now")}</p>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-sm font-bold text-[#10172D]">
              {summary.currentIstHour}:00 IST
            </span>
            <Badge color={summary.outsideBusinessHours ? "amber" : "green"}>
              {summary.outsideBusinessHours ? tr("Away Mode") : tr("Open")}
            </Badge>
          </div>
        </Card>
      </div>

      {/* Master Settings & Simulator */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="size-4 text-[#7657F6]" />
              <h3 className="font-semibold text-[#10172D]">{tr("Auto-Responder & IST Business Hours")}</h3>
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={settings.enabled}
                onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })}
                className="size-4 rounded border-slate-300 accent-[#7657F6]"
              />
              {tr("Enable Bot")}
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={tr("Open Hour (IST)")}>
              <Input
                type="number"
                min={0}
                max={23}
                value={settings.businessStartHourIst}
                onChange={(e) =>
                  setSettings({ ...settings, businessStartHourIst: Number(e.target.value) })
                }
              />
            </Field>
            <Field label={tr("Close Hour (IST)")}>
              <Input
                type="number"
                min={0}
                max={23}
                value={settings.businessEndHourIst}
                onChange={(e) =>
                  setSettings({ ...settings, businessEndHourIst: Number(e.target.value) })
                }
              />
            </Field>
            <Field label={tr("Cooldown (min)")}>
              <Input
                type="number"
                min={0}
                max={1440}
                value={settings.cooldownMinutes}
                onChange={(e) =>
                  setSettings({ ...settings, cooldownMinutes: Number(e.target.value) })
                }
              />
            </Field>
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={settings.welcomeEnabled}
                onChange={(e) => setSettings({ ...settings, welcomeEnabled: e.target.checked })}
                className="size-4 rounded border-slate-300 accent-[#7657F6]"
              />
              {tr("First-Message Welcome Greeting")}
            </label>
            <Textarea
              value={settings.welcomeMessage}
              onChange={(e) => setSettings({ ...settings, welcomeMessage: e.target.value })}
              className="min-h-20 text-xs"
            />
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={settings.awayEnabled}
                onChange={(e) => setSettings({ ...settings, awayEnabled: e.target.checked })}
                className="size-4 rounded border-slate-300 accent-[#7657F6]"
              />
              {tr("After-Hours Away Auto-Reply")}
            </label>
            <Textarea
              value={settings.awayMessage}
              onChange={(e) => setSettings({ ...settings, awayMessage: e.target.value })}
              className="min-h-20 text-xs"
            />
          </div>

          <p className="text-[11px] text-slate-500">
            {tr("Tokens supported:")} <code>{"{business}"}</code>, <code>{"{store}"}</code>,{" "}
            <code>{"{address}"}</code>, <code>{"{phone}"}</code>
          </p>

          <Button onClick={() => saveSettings.mutate()} loading={saveSettings.isPending}>
            {tr("Save Bot Settings")}
          </Button>
        </Card>

        {/* Interactive Bot Simulator */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Bot className="size-4 text-[#128C7E]" />
            <h3 className="font-semibold text-[#10172D]">{tr("Live Bot Simulator")}</h3>
          </div>
          <p className="text-xs text-slate-500">
            {tr("Test how your keyword flows, IST away hours, and welcome greeting respond before going live.")}
          </p>

          <Field label={tr("Simulated customer message")}>
            <Input
              value={simMsg}
              onChange={(e) => setSimMsg(e.target.value)}
              placeholder={tr("e.g. price kitna hai? or hello")}
            />
          </Field>

          <div className="flex flex-wrap gap-4 text-xs text-slate-700">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={simFirst}
                onChange={(e) => setSimFirst(e.target.checked)}
                className="size-4 rounded border-slate-300 accent-[#7657F6]"
              />
              {tr("First message in thread")}
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={simAfterHours}
                onChange={(e) => setSimAfterHours(e.target.checked)}
                className="size-4 rounded border-slate-300 accent-[#7657F6]"
              />
              {tr("Simulate after-hours (11 PM IST)")}
            </label>
          </div>

          <Button
            variant="secondary"
            onClick={() => runSim.mutate()}
            loading={runSim.isPending}
            disabled={!simMsg.trim()}
          >
            <Play className="size-3.5" /> {tr("Test Bot Reply")}
          </Button>

          {simResult && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge color={simResult.matched ? "green" : "gray"}>
                  {simResult.trigger}
                </Badge>
                {simResult.flowName && (
                  <span className="text-xs font-semibold text-slate-700">{simResult.flowName}</span>
                )}
                {simResult.matchedKeyword && (
                  <Badge color="indigo">kw: {simResult.matchedKeyword}</Badge>
                )}
                {simResult.tagCustomer && (
                  <Badge color="blue">tag: {simResult.tagCustomer}</Badge>
                )}
              </div>
              {simResult.matched && simResult.replyText ? (
                <div className="whitespace-pre-line rounded-xl bg-[#e7fbe9] p-3 text-sm text-slate-800">
                  {simResult.replyText}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  {tr("No automated reply triggered")} ({simResult.reason ?? "NONE"}).
                </p>
              )}
            </div>
          )}
        </Card>
      </div>

      {/* Keyword Auto-Responder Flows */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Zap className="size-4 text-amber-500" />
            <h3 className="font-semibold text-[#10172D]">{tr("Keyword Auto-Responder Flows")}</h3>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => seedFlows.mutate()}
              loading={seedFlows.isPending}
            >
              <Sparkles className="size-3.5" /> {tr("Seed MSME Flows")}
            </Button>
            <Button size="sm" onClick={() => setShowNewFlow((v) => !v)}>
              <Plus className="size-3.5" /> {tr("New Flow")}
            </Button>
          </div>
        </div>

        {showNewFlow && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label={tr("Flow name")}>
                <Input
                  value={newFlow.name}
                  onChange={(e) => setNewFlow({ ...newFlow, name: e.target.value })}
                  placeholder={tr("e.g. Bulk Wholesale Inquiry")}
                />
              </Field>
              <Field label={tr("Match mode")}>
                <Select
                  value={newFlow.matchType}
                  onChange={(e) =>
                    setNewFlow({
                      ...newFlow,
                      matchType: e.target.value as "CONTAINS" | "EXACT" | "STARTS_WITH",
                    })
                  }
                >
                  <option value="CONTAINS">{tr("Contains keyword")}</option>
                  <option value="EXACT">{tr("Exact match")}</option>
                  <option value="STARTS_WITH">{tr("Starts with")}</option>
                </Select>
              </Field>
              <Field label={tr("Priority (1–100)")}>
                <Input
                  type="number"
                  min={1}
                  max={100}
                  value={newFlow.priority}
                  onChange={(e) => setNewFlow({ ...newFlow, priority: Number(e.target.value) })}
                />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={tr("Trigger keywords (comma-separated)")}>
                <Input
                  value={newFlow.keywordsText}
                  onChange={(e) => setNewFlow({ ...newFlow, keywordsText: e.target.value })}
                  placeholder="wholesale, bulk, dealer, rate list"
                />
              </Field>
              <Field label={tr("Auto-tag customer (optional)")}>
                <Input
                  value={newFlow.tagCustomer}
                  onChange={(e) => setNewFlow({ ...newFlow, tagCustomer: e.target.value })}
                  placeholder="e.g. Wholesale-Lead"
                />
              </Field>
            </div>
            <Field label={tr("Auto-reply message")}>
              <Textarea
                value={newFlow.replyText}
                onChange={(e) => setNewFlow({ ...newFlow, replyText: e.target.value })}
                placeholder="Namaste! Check {business} catalog at {store} or call {phone} for wholesale rates."
                className="min-h-20"
              />
            </Field>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={newFlow.includeStoreLink}
                  onChange={(e) => setNewFlow({ ...newFlow, includeStoreLink: e.target.checked })}
                  className="size-4 rounded border-slate-300 accent-[#7657F6]"
                />
                {tr("Append online store link if not already in message")}
              </label>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => setShowNewFlow(false)}>
                  {tr("Cancel")}
                </Button>
                <Button
                  size="sm"
                  onClick={() => createFlow.mutate()}
                  loading={createFlow.isPending}
                  disabled={!newFlow.name.trim() || !newFlow.keywordsText.trim() || newFlow.replyText.trim().length < 5}
                >
                  {tr("Create Flow")}
                </Button>
              </div>
            </div>
          </div>
        )}

        {!flows.length ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
            {tr('No keyword flows configured yet. Click "Seed MSME Flows" to install 4 ready-to-use Indian business auto-responders.')}
          </div>
        ) : (
          <div className="space-y-3">
            {flows.map((flow) => (
              <div
                key={flow.id}
                className="rounded-xl border border-slate-200 bg-white p-4 space-y-2"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-[#10172D]">{flow.name}</span>
                      <Badge color={flow.enabled ? "green" : "gray"}>
                        {flow.enabled ? tr("Active") : tr("Paused")}
                      </Badge>
                      <Badge color="slate">P{flow.priority}</Badge>
                      <Badge color="indigo">{flow.matchType}</Badge>
                      {flow.tagCustomer && <Badge color="blue">{flow.tagCustomer}</Badge>}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {flow.keywords.map((kw) => (
                        <span
                          key={kw}
                          className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700"
                        >
                          {kw}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-slate-500">
                      {flow.hitCount} {tr("hits")}
                    </span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => toggleFlow.mutate(flow)}
                      loading={toggleFlow.isPending && toggleFlow.variables?.id === flow.id}
                    >
                      {flow.enabled ? tr("Pause") : tr("Enable")}
                    </Button>
                    <button
                      type="button"
                      onClick={() => confirm(tr("Delete this chatbot flow?")) && deleteFlow.mutate(flow.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                      title={tr("Delete")}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
                <p className="whitespace-pre-line rounded-lg bg-[#e7fbe9] p-2.5 text-xs text-slate-700">
                  {flow.replyText}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
