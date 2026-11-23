import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Facebook, Instagram } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Field, Input, Select, Toggle, errorText, useToast } from "../../components/ui";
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
  const [meta, setMeta] = useState({ metaPageId: business.metaPageId ?? "", metaIgUserId: business.metaIgUserId ?? "", metaAccessToken: "" });

  const save = useMutation({
    mutationFn: (body: object) => put<Business>("/ai/social", body),
    onSuccess: (b) => {
      setBusiness(b);
      qc.invalidateQueries({ queryKey: ["ai-status"] });
      setMeta((m) => ({ ...m, metaAccessToken: "" }));
      toast("Saved");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <GoogleConnectCard />
      <AgentSettings />
      <Card className="space-y-4 p-5">
        <h2 className="font-semibold">AI engine</h2>
        <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm">
          <span>Status</span>
          {status.mode !== "mock" ? <Badge color="green">{status.mode === "groq" ? "Groq AI" : "Claude AI"} live ({status.model})</Badge> : <Badge color="amber">Test mode (templates)</Badge>}
        </div>
        {status.mode === "mock" && (
          <p className="text-xs text-slate-500">
            To turn on real AI, set <code className="rounded bg-slate-100 px-1">GROQ_API_KEY</code> (free, console.groq.com) or <code className="rounded bg-slate-100 px-1">ANTHROPIC_API_KEY</code> (console.anthropic.com) in <code className="rounded bg-slate-100 px-1">server/.env</code>, then restart the API.
          </p>
        )}
        <Field label="Default language for posts and replies">
          <Select value={language} onChange={(e) => setLanguage(e.target.value as typeof language)}>
            <option value="hinglish">Hinglish (Roman Hindi + English)</option>
            <option value="hindi">हिंदी (Devanagari)</option>
            <option value="english">English</option>
          </Select>
        </Field>
        <Button onClick={() => save.mutate({ aiLanguage: language })} loading={save.isPending && !meta.metaAccessToken}>
          Save language
        </Button>
        <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm">
          <span>Google live data</span>
          {status.googlePlaces ? <Badge color="green">Connected</Badge> : <Badge>Checklist mode</Badge>}
        </div>
      </Card>

      <Card className="space-y-4 p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Facebook & Instagram</h2>
          {business.metaConnected ? <Badge color="green">Connected</Badge> : <Badge>Not connected</Badge>}
        </div>
        <p className="text-xs text-slate-500">
          Needs a Facebook Page linked to an Instagram Business account. In Meta Business Suite / Graph API Explorer, create a Page access token with
          pages_manage_posts, instagram_basic and instagram_content_publish permissions. {status.social.provider === "mock" && "The server is in test mode (SOCIAL_PROVIDER=mock), so posts are only logged."}
        </p>
        <Field label="Facebook Page ID">
          <div className="relative">
            <Facebook className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input value={meta.metaPageId} onChange={(e) => setMeta({ ...meta, metaPageId: e.target.value.replace(/\D/g, "") })} className="pl-9" placeholder="1234567890" />
          </div>
        </Field>
        <Field label="Instagram business account ID">
          <div className="relative">
            <Instagram className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input value={meta.metaIgUserId} onChange={(e) => setMeta({ ...meta, metaIgUserId: e.target.value.replace(/\D/g, "") })} className="pl-9" placeholder="17841400000000000" />
          </div>
        </Field>
        <Field label="Page access token" hint={business.metaConnected ? "A token is saved. Paste a new one only to replace it." : "Stored on your server, never shown again."}>
          <Input type="password" autoComplete="off" value={meta.metaAccessToken} onChange={(e) => setMeta({ ...meta, metaAccessToken: e.target.value.trim() })} placeholder="EAAG…" />
        </Field>
        <Button
          onClick={() =>
            save.mutate({
              metaPageId: meta.metaPageId,
              metaIgUserId: meta.metaIgUserId,
              ...(meta.metaAccessToken ? { metaAccessToken: meta.metaAccessToken } : {}),
            })
          }
          loading={save.isPending}
        >
          Save connection
        </Button>
      </Card>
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
          <h2 className="font-semibold">AI content agent</h2>
          <p className="text-xs text-slate-500">Plans a social post for every day; you approve, it posts</p>
        </div>
        <Toggle checked={agent.enabled} onChange={(v) => save.mutate({ type: "CONTENT_AGENT", body: { enabled: v } })} />
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="Post time">
          <Select value={agent.config.hour ?? 11} onChange={(e) => save.mutate({ type: "CONTENT_AGENT", body: { config: { hour: Number(e.target.value) } } })}>
            {hours.map((h) => (
              <option key={h} value={h}>
                {h > 12 ? `${h - 12}:00 PM` : h === 12 ? "12:00 PM" : `${h}:00 AM`}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Plan ahead">
          <Select value={agent.config.daysAhead ?? 3} onChange={(e) => save.mutate({ type: "CONTENT_AGENT", body: { config: { daysAhead: Number(e.target.value) } } })}>
            {[1, 2, 3, 5, 7].map((d) => (
              <option key={d} value={d}>
                {d} day{d > 1 ? "s" : ""}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="If not reviewed">
          <Select value={agent.config.autoPost === false ? "skip" : "post"} onChange={(e) => save.mutate({ type: "CONTENT_AGENT", body: { config: { autoPost: e.target.value === "post" } } })}>
            <option value="post">Post automatically</option>
            <option value="skip">Don't post</option>
          </Select>
        </Field>
        <Field label="Post to">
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
          <h3 className="font-semibold">Google profile updates</h3>
          <p className="text-xs text-slate-500">AI writes keyword-based updates for your Google profile</p>
        </div>
        <div className="flex items-center gap-3">
          <Select value={gp.config.everyDays ?? 2} onChange={(e) => save.mutate({ type: "GOOGLE_POSTS", body: { config: { everyDays: Number(e.target.value) } } })} className="w-36" aria-label="How often">
            {[1, 2, 3, 7].map((d) => (
              <option key={d} value={d}>
                {d === 1 ? "Every day" : d === 7 ? "Every week" : `Every ${d} days`}
              </option>
            ))}
          </Select>
          <Toggle checked={gp.enabled} onChange={(v) => save.mutate({ type: "GOOGLE_POSTS", body: { enabled: v } })} />
        </div>
      </div>
    </Card>
  );
}
