import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Facebook, Instagram } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Field, Input, Select, errorText, useToast } from "../../components/ui";
import { put } from "../../lib/api";
import { useAuth, useBusiness } from "../../lib/auth";
import type { AiStatus, Business } from "../../lib/types";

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
      <Card className="space-y-4 p-5">
        <h2 className="font-semibold">AI engine</h2>
        <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm">
          <span>Status</span>
          {status.mode === "claude" ? <Badge color="green">Claude AI live ({status.model})</Badge> : <Badge color="amber">Test mode (templates)</Badge>}
        </div>
        {status.mode === "mock" && (
          <p className="text-xs text-slate-500">
            To turn on real AI, create an API key at console.anthropic.com and set <code className="rounded bg-slate-100 px-1">ANTHROPIC_API_KEY</code> in <code className="rounded bg-slate-100 px-1">server/.env</code>, then restart the API.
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
