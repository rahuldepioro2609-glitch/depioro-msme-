import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ExternalLink, RefreshCw, Search, ShieldCheck, Unplug, AlertTriangle } from "lucide-react";
import { useState } from "react";
import { FacebookIcon, InstagramIcon } from "./BrandIcons";
import { Alert, Badge, Button, Card, Field, Input, errorText, useToast } from "./ui";
import { api, post, put } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { tr } from "../lib/i18n";
import type { Business } from "../lib/types";

interface MetaStatusPayload {
  provider: string;
  graphVersion: string;
  oauthConfigured: boolean;
  connectionState: "MOCK_MODE" | "NOT_CONNECTED" | "NEEDS_ACCOUNT" | "TOKEN_EXPIRED" | "CONNECTED";
  tokenEncryption: "ENCRYPTED" | "LEGACY_PLAINTEXT" | "NONE";
  facebookConnected: boolean;
  instagramConnected: boolean;
  metaPageId: string | null;
  metaIgUserId: string | null;
  requiredScopes: string[];
}

interface MetaHealthPayload {
  ok: boolean;
  valid: boolean;
  provider: string;
  accountName: string | null;
  expiresAt: string | null;
  scopes: string[];
  code?: string;
  reconnectRequired: boolean;
  migratedToEncrypted?: boolean;
  message: string;
}

interface MetaDiscoveredPage {
  pageId: string;
  pageName: string;
  category: string;
  igUserId: string | null;
  igUsername: string | null;
  igName: string | null;
  igFollowersCount: number | null;
}

export function MetaConnectCard() {
  const business = useBusiness();
  const { setBusiness, can } = useAuth();
  const canManage = can("workspace.marketing.manage");
  const qc = useQueryClient();
  const toast = useToast();

  const [meta, setMeta] = useState({
    metaPageId: business.metaPageId ?? "",
    metaIgUserId: business.metaIgUserId ?? "",
    metaAccessToken: "",
  });
  const [health, setHealth] = useState<MetaHealthPayload | null>(null);
  const [showPicker, setShowPicker] = useState(false);
  const [pageQuery, setPageQuery] = useState("");
  const [discoveredPages, setDiscoveredPages] = useState<MetaDiscoveredPage[] | null>(null);

  const statusQ = useQuery({
    queryKey: ["meta-social-status", business.id],
    queryFn: () => api<MetaStatusPayload>("/meta-social/status"),
  });

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ["meta-social-status"] });
    qc.invalidateQueries({ queryKey: ["ai-status"] });
  };

  const saveManual = useMutation({
    mutationFn: (body: object) => put<Business>("/ai/social", body),
    onSuccess: (b) => {
      setBusiness(b);
      setMeta((m) => ({ ...m, metaAccessToken: "" }));
      invalidateAll();
      toast(tr("Facebook & Instagram connection saved (AES-256-GCM encrypted)"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const startOAuth = useMutation({
    mutationFn: () => post<{ url: string }>("/meta-social/oauth/start", {}),
    onSuccess: ({ url }) => {
      window.location.href = url;
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const checkHealth = useMutation({
    mutationFn: () => post<MetaHealthPayload>("/meta-social/health/check", {}),
    onSuccess: (res) => {
      setHealth(res);
      invalidateAll();
      if (res.migratedToEncrypted) {
        toast(tr("Legacy token upgraded to AES-256-GCM encryption"));
      } else {
        toast(res.message, res.valid ? "success" : "error");
      }
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const loadPages = useMutation({
    mutationFn: (q: string) =>
      api<{ provider: string; total: number; pages: MetaDiscoveredPage[] }>(
        `/meta-social/pages${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`,
      ),
    onSuccess: (res) => {
      setDiscoveredPages(res.pages);
      setShowPicker(true);
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const selectPage = useMutation({
    mutationFn: (p: MetaDiscoveredPage) =>
      post<{ ok: boolean; business: Business }>("/meta-social/select-page", {
        metaPageId: p.pageId,
        metaIgUserId: p.igUserId ?? "",
      }),
    onSuccess: ({ business: updated }) => {
      setBusiness(updated);
      setMeta((m) => ({
        ...m,
        metaPageId: updated.metaPageId ?? "",
        metaIgUserId: updated.metaIgUserId ?? "",
      }));
      setShowPicker(false);
      invalidateAll();
      toast(tr("Facebook Page & Instagram account linked"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const disconnect = useMutation({
    mutationFn: () => post<{ ok: boolean; business: Business }>("/meta-social/disconnect", {}),
    onSuccess: ({ business: updated }) => {
      setBusiness(updated);
      setMeta({ metaPageId: "", metaIgUserId: "", metaAccessToken: "" });
      setHealth(null);
      setDiscoveredPages(null);
      setShowPicker(false);
      invalidateAll();
      toast(tr("Facebook & Instagram disconnected"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const st = statusQ.data;
  const stateBadge = () => {
    if (!st) return <Badge>{tr("Loading...")}</Badge>;
    switch (st.connectionState) {
      case "CONNECTED":
        return <Badge color="green">{tr("Connected")}</Badge>;
      case "MOCK_MODE":
        return <Badge color="amber">{tr("Mock Mode")}</Badge>;
      case "TOKEN_EXPIRED":
        return <Badge color="red">{tr("Token Expired")}</Badge>;
      case "NEEDS_ACCOUNT":
        return <Badge color="amber">{tr("Select Page")}</Badge>;
      default:
        return <Badge>{tr("Not connected")}</Badge>;
    }
  };

  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold">Facebook & Instagram</h2>
          <p className="text-xs text-slate-500">
            {tr("Meta Graph")} {st?.graphVersion ?? "v21.0"} · {st?.provider === "meta" ? tr("Live publishing") : tr("Test mode (SOCIAL_PROVIDER=mock)")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {st?.tokenEncryption === "ENCRYPTED" && (
            <Badge color="green">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="size-3" /> AES-256-GCM
              </span>
            </Badge>
          )}
          {st?.tokenEncryption === "LEGACY_PLAINTEXT" && (
            <Badge color="amber">{tr("Click Verify to encrypt")}</Badge>
          )}
          {stateBadge()}
        </div>
      </div>

      {!canManage && (
        <Alert tone="info" title={tr("Read-only access")}>
          {tr("Ask a workspace Manager, Admin, or Owner to connect or update Facebook & Instagram credentials.")}
        </Alert>
      )}

      {health && (
        <Alert
          tone={health.valid ? "success" : "danger"}
          title={health.valid ? tr("Meta token verified") : tr("Action needed")}
        >
          <div className="space-y-1 text-xs">
            <p>{health.message}</p>
            {health.expiresAt && (
              <p className="text-slate-600">
                {tr("Token expires")}: {new Date(health.expiresAt).toLocaleDateString()}
              </p>
            )}
            {health.scopes.length > 0 && (
              <p className="text-slate-600">
                {tr("Scopes")}: {health.scopes.join(", ")}
              </p>
            )}
          </div>
        </Alert>
      )}

      <div className="flex flex-wrap gap-2">
        {st?.oauthConfigured && (
          <Button
            variant="brand"
            size="sm"
            disabled={!canManage}
            loading={startOAuth.isPending}
            onClick={() => startOAuth.mutate()}
          >
            <ExternalLink className="size-3.5" /> {tr("Connect with Meta")}
          </Button>
        )}
        <Button
          variant="secondary"
          size="sm"
          disabled={!canManage || st?.tokenEncryption === "NONE"}
          loading={checkHealth.isPending}
          onClick={() => checkHealth.mutate()}
        >
          <RefreshCw className="size-3.5" /> {tr("Verify Token")}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={!canManage || st?.tokenEncryption === "NONE"}
          loading={loadPages.isPending}
          onClick={() => loadPages.mutate(pageQuery)}
        >
          <Search className="size-3.5" /> {tr("Discover Pages & IG")}
        </Button>
        {st?.tokenEncryption !== "NONE" && (
          <Button
            variant="ghost"
            size="sm"
            disabled={!canManage}
            loading={disconnect.isPending}
            onClick={() => {
              if (window.confirm(tr("Disconnect Facebook & Instagram from this workspace?"))) {
                disconnect.mutate();
              }
            }}
          >
            <Unplug className="size-3.5" /> {tr("Disconnect")}
          </Button>
        )}
      </div>

      {showPicker && discoveredPages && (
        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/40">
          <div className="flex items-center gap-2">
            <Input
              value={pageQuery}
              onChange={(e) => setPageQuery(e.target.value)}
              placeholder={tr("Filter pages or Instagram handles...")}
              className="h-8 text-xs"
            />
            <Button size="sm" variant="secondary" loading={loadPages.isPending} onClick={() => loadPages.mutate(pageQuery)}>
              {tr("Search")}
            </Button>
          </div>
          {discoveredPages.length === 0 ? (
            <p className="text-xs text-slate-500">{tr("No Facebook Pages found for this token.")}</p>
          ) : (
            <div className="max-h-48 space-y-1.5 overflow-y-auto">
              {discoveredPages.map((p) => (
                <div
                  key={p.pageId}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium">{p.pageName}</div>
                    <div className="truncate text-slate-500">
                      FB #{p.pageId} · {p.category}
                      {p.igUsername ? ` · IG @${p.igUsername}` : " · No IG linked"}
                    </div>
                  </div>
                  <Button size="sm" loading={selectPage.isPending} onClick={() => selectPage.mutate(p)}>
                    <CheckCircle2 className="size-3.5" /> {tr("Link")}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
        <p className="text-xs text-slate-500">
          {tr(
            "Paste a Meta Page Access Token (encrypted at rest with AES-256-GCM) with pages_manage_posts, instagram_basic, and instagram_content_publish scopes.",
          )}
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Facebook Page ID">
            <div className="relative">
              <FacebookIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <Input
                disabled={!canManage}
                value={meta.metaPageId}
                onChange={(e) => setMeta({ ...meta, metaPageId: e.target.value.replace(/\D/g, "") })}
                className="pl-9"
                placeholder="1234567890"
              />
            </div>
          </Field>
          <Field label="Instagram Business Account ID">
            <div className="relative">
              <InstagramIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <Input
                disabled={!canManage}
                value={meta.metaIgUserId}
                onChange={(e) => setMeta({ ...meta, metaIgUserId: e.target.value.replace(/\D/g, "") })}
                className="pl-9"
                placeholder="17841400000000000"
              />
            </div>
          </Field>
        </div>
        <Field
          label="Page access token"
          hint={
            st?.tokenEncryption !== "NONE"
              ? tr("Encrypted token saved on server. Paste a new one only to rotate it.")
              : tr("Encrypted with AES-256-GCM before storage and never returned by the API.")
          }
        >
          <Input
            type="password"
            autoComplete="off"
            disabled={!canManage}
            value={meta.metaAccessToken}
            onChange={(e) => setMeta({ ...meta, metaAccessToken: e.target.value.trim() })}
            placeholder="EAAG…"
          />
        </Field>
        {st?.connectionState === "TOKEN_EXPIRED" && (
          <div className="flex items-center gap-1.5 text-xs text-red-600">
            <AlertTriangle className="size-3.5" />
            <span>{tr("Your Meta token has expired. Reconnect or paste a fresh Page token.")}</span>
          </div>
        )}
        <Button
          disabled={!canManage}
          onClick={() =>
            saveManual.mutate({
              metaPageId: meta.metaPageId,
              metaIgUserId: meta.metaIgUserId,
              ...(meta.metaAccessToken ? { metaAccessToken: meta.metaAccessToken } : {}),
            })
          }
          loading={saveManual.isPending}
        >
          {tr("Save encrypted connection")}
        </Button>
      </div>
    </Card>
  );
}
