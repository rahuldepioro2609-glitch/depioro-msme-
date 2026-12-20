import { MetaConnectCard } from "../../components/MetaConnectCard";
import { tr } from "../../lib/i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Badge, Button, Card, Field, Select, Toggle, errorText, useToast } from "../../components/ui";
import { api, put } from "../../lib/api";
import { useAuth, useBusiness } from "../../lib/auth";
import type { AiStatus, Business } from "../../lib/types";
import { GoogleConnectCard } from "./GoogleConnect";

export function AiSettingsTab({ status }: { status: AiStatus }) {
  const business = useBusiness();
  const { setBusiness } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [language, setLanguage] = useState(business.aiLanguage ?? "hinglish");

  const save = useMutation({
    mutationFn: (body: object) => put<Business>("/ai/social", body),
    onSuccess: (b) => {
      setBusiness(b);
      qc.invalidateQueries({ queryKey: ["ai-status"] });
      toast(tr("Saved"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <GoogleConnectCard />
      <AgentSettings />
      <Card className="space-y-4 p-5">
        <h2 className="font-semibold">{tr("AI engine")}</h2>
        <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm">
          <span>{tr("Status")}</span>
          {status.mode === "hybrid" ? (
            <Badge color="green">{tr("Hybrid live (Claude + Gemini)")}</Badge>
          ) : status.mode === "claude" ? (
            <Badge color="green">{tr("Claude AI live (")}{status.model})</Badge>
          ) : status.mode === "gemini" ? (
            <Badge color="green">{tr("Gemini AI live (")}{status.model})</Badge>
          ) : (
            <Badge color="amber">{tr("Test mode (templates)")}</Badge>
          )}
        </div>
        {status.mode === "mock" && (
          <p className="text-xs text-slate-500">
            To turn on real AI, set <code className="rounded bg-slate-100 px-1">GEMINI_API_KEY</code> and/or <code className="rounded bg-slate-100 px-1">ANTHROPIC_API_KEY</code> on the server, then restart the API.
          </p>
        )}
        <Field label={tr("Default language for posts and replies")}>
          <Select value={language} onChange={(e) => setLanguage(e.target.value as typeof language)}>
            <option value="hinglish">Hinglish (Roman Hindi + English)</option>
            <option value="hindi">हिन्दी (Devanagari)</option>
            <option value="english">English</option>
          </Select>
        </Field>
        <Button onClick={() => save.mutate({ aiLanguage: language })} loading={save.isPending}>
          {tr("Save language")}
        </Button>
        <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm">
          <span>{tr("Google live data")}</span>
          {status.googlePlaces ? <Badge color="green">{tr("Connected")}</Badge> : <Badge>{tr("Checklist mode")}</Badge>}
        </div>
      </Card>

      <MetaConnectCard />
    </div>
  );
}

interface RuleT {
  type: string;
  enabled: boolean;
  config: { hour?: number; daysAhead?: number; autoPost?: boolean; channels?: string[]; everyDays?: number };
}

/** Content agent + Google updates schedule. */
function AgentSettings() {
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ["automations"], queryFn: () => api<{ rules: RuleT[] }>("/automations") });
  const save = useMutation({
    mutationFn: ({ type, body }: { type: string; body: object }) => put(`/automations/${type}`, body),
    onSuccess: () => ["automations", "ai-agent", "ai-calendar", "ai-gposts"].forEach((k) => qc.invalidateQueries({ queryKey: [k] })),
    onError: (e) => toast(errorText(e), "error"),
  });
  const agent = data?.rules.find((r) => r.type === "CONTENT_AGENT");
  const gp = data?.rules.find((r) => r.type === "GOOGLE_POSTS");
  if (!agent || !gp) return null;
  const channels = agent.config.channels ?? [];
  const hours = Array.from({ length: 15 }, (_, i) => i + 7);
  return (
    <Card className="space-y-4 p-5 lg:col-span-2">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-semibold">{tr("AI content agent")}</h2>
          <p className="text-xs text-slate-500">{tr("Plans a social post for every day; you approve, it posts")}</p>
        </div>
        <Toggle checked={agent.enabled} onChange={(v) => save.mutate({ type: "CONTENT_AGENT", body: { enabled: v } })} />
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label={tr("Post time")}>
          <Select value={agent.config.hour ?? 11} onChange={(e) => save.mutate({ type: "CONTENT_AGENT", body: { config: { hour: Number(e.target.value) } } })}>
            {hours.map((h) => (
              <option key={h} value={h}>
                {h > 12 ? `${h - 12}:00 PM` : h === 12 ? "12:00 PM" : `${h}:00 AM`}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={tr("Plan ahead")}>
          <Select value={agent.config.daysAhead ?? 3} onChange={(e) => save.mutate({ type: "CONTENT_AGENT", body: { config: { daysAhead: Number(e.target.value) } } })}>
            {[1, 2, 3, 5, 7].map((d) => (
              <option key={d} value={d}>
                {d} day{d > 1 ? "s" : ""}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={tr("If not reviewed")}>
          <Select value={agent.config.autoPost === false ? "skip" : "post"} onChange={(e) => save.mutate({ type: "CONTENT_AGENT", body: { config: { autoPost: e.target.value === "post" } } })}>
            <option value="post">{tr("Post automatically")}</option>
            <option value="skip">{tr("Don't post")}</option>
          </Select>
        </Field>
        <Field label={tr("Post to")}>
          <div className="flex gap-2 pt-2 text-sm">
            {["FACEBOOK", "INSTAGRAM"].map((c) => (
              <label key={c} className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  className="size-4 accent-brand-600"
                  checked={channels.includes(c)}
                  onChange={(e) => {
                    const next = e.target.checked ? [...channels, c] : channels.filter((x) => x !== c);
                    if (next.length) save.mutate({ type: "CONTENT_AGENT", body: { config: { channels: next } } });
                  }}
                />
                {c === "FACEBOOK" ? "Facebook" : "Instagram"}
              </label>
            ))}
          </div>
        </Field>
      </div>
      <div className="flex items-center justify-between border-t border-slate-100 pt-4">
        <div>
          <h3 className="font-semibold">{tr("Google profile updates")}</h3>
          <p className="text-xs text-slate-500">{tr("AI writes keyword-based updates for your Google profile")}</p>
        </div>
        <div className="flex items-center gap-3">
          <Select value={gp.config.everyDays ?? 2} onChange={(e) => save.mutate({ type: "GOOGLE_POSTS", body: { config: { everyDays: Number(e.target.value) } } })} className="w-36" aria-label={tr("How often")}>
            {[1, 2, 3, 7].map((d) => (
              <option key={d} value={d}>
                {d === 1 ? tr("Every day") : d === 7 ? tr("Every week") : tr("Every {n} days", { n: d })}
              </option>
            ))}
          </Select>
          <Toggle checked={gp.enabled} onChange={(v) => save.mutate({ type: "GOOGLE_POSTS", body: { enabled: v } })} />
        </div>
      </div>
    </Card>
  );
}
