import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, KeyRound, Plus, RefreshCw, ShieldAlert, Trash2 } from "lucide-react";
import { useState } from "react";
import { api, del, post } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { Button, Card, Field, Input, Select, errorText, useToast } from "./ui";

interface ScopeMeta {
  scope: string;
  label: string;
  description: string;
}

interface ApiKeyRow {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  status: "ACTIVE" | "EXPIRED" | "REVOKED";
  lastUsedAt: string | null;
  lastUsedIp: string | null;
  expiresAt: string | null;
  createdAt: string;
}

interface ApiKeysResponse {
  scopes: ScopeMeta[];
  apiKeys: ApiKeyRow[];
}

const STATUS_BADGE: Record<ApiKeyRow["status"], string> = {
  ACTIVE: "bg-emerald-100 text-emerald-700",
  EXPIRED: "bg-amber-100 text-amber-800",
  REVOKED: "bg-red-100 text-red-700",
};

export function WorkspaceApiKeysCard() {
  const business = useBusiness();
  const { can } = useAuth();
  const canView = can("workspace.team.view");
  const canManage = can("workspace.team.manage");
  const qc = useQueryClient();
  const toast = useToast();

  const [name, setName] = useState("");
  const [expiresInDays, setExpiresInDays] = useState<string>("90");
  const [selectedScopes, setSelectedScopes] = useState<string[]>(["customers:read", "orders:read"]);
  const [revealedKey, setRevealedKey] = useState<{ name: string; rawKey: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const query = useQuery({
    queryKey: ["workspace-api-keys", business.id],
    queryFn: () => api<ApiKeysResponse>("/business/api-keys"),
    enabled: canView,
  });

  const createKey = useMutation({
    mutationFn: () =>
      post<{ apiKey: ApiKeyRow; rawKey: string }>("/business/api-keys", {
        name: name.trim(),
        scopes: selectedScopes,
        expiresInDays: expiresInDays === "never" ? null : Number(expiresInDays),
      }),
    onSuccess: (res) => {
      setName("");
      setRevealedKey({ name: res.apiKey.name, rawKey: res.rawKey });
      setCopied(false);
      qc.invalidateQueries({ queryKey: ["workspace-api-keys", business.id] });
      qc.invalidateQueries({ queryKey: ["workspace-audit-logs", business.id] });
      toast("API key created. Copy it now — it won't be shown again.");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const rotateKey = useMutation({
    mutationFn: (keyId: string) =>
      post<{ apiKey: ApiKeyRow; rawKey: string }>(`/business/api-keys/${keyId}/rotate`, {}),
    onSuccess: (res) => {
      setRevealedKey({ name: res.apiKey.name, rawKey: res.rawKey });
      setCopied(false);
      qc.invalidateQueries({ queryKey: ["workspace-api-keys", business.id] });
      qc.invalidateQueries({ queryKey: ["workspace-audit-logs", business.id] });
      toast("API key rotated. Copy the new secret now.");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const revokeKey = useMutation({
    mutationFn: (keyId: string) => del(`/business/api-keys/${keyId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["workspace-api-keys", business.id] });
      qc.invalidateQueries({ queryKey: ["workspace-audit-logs", business.id] });
      toast("API key revoked");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (!canView) return null;

  const scopes = query.data?.scopes ?? [];
  const apiKeys = query.data?.apiKeys ?? [];

  function toggleScope(scope: string) {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope],
    );
  }

  async function copySecret() {
    if (!revealedKey) return;
    await navigator.clipboard.writeText(revealedKey.rawKey);
    setCopied(true);
    toast("API key copied to clipboard");
  }

  return (
    <Card className="mt-5 p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
          <KeyRound className="size-5" />
        </div>
        <div>
          <h2 className="font-semibold text-gray-900">Workspace API Keys</h2>
          <p className="text-xs text-gray-500">
            Create scoped <code className="rounded bg-gray-100 px-1 py-0.5 text-[11px]">dp_live_*</code> tokens for POS, ERP, and webhook integrations. Pass via <code className="rounded bg-gray-100 px-1 py-0.5 text-[11px]">X-API-Key</code> or <code className="rounded bg-gray-100 px-1 py-0.5 text-[11px]">Authorization: Bearer</code>.
          </p>
        </div>
      </div>

      {revealedKey && (
        <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
            <ShieldAlert className="size-4 shrink-0 text-amber-600" />
            <span>New secret for "{revealedKey.name}" — shown only once</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="flex-1 break-all rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs text-gray-900">
              {revealedKey.rawKey}
            </code>
            <Button variant="secondary" onClick={() => void copySecret()}>
              {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </div>
      )}

      {canManage && (
        <div className="mt-4 rounded-xl border border-gray-200 bg-gray-50/70 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Key name">
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Tally ERP Sync, POS Counter 1"
                maxLength={60}
              />
            </Field>
            <Field label="Expiration">
              <Select value={expiresInDays} onChange={(e) => setExpiresInDays(e.target.value)}>
                <option value="30">30 days</option>
                <option value="90">90 days (Recommended)</option>
                <option value="365">1 year</option>
                <option value="never">Never expires</option>
              </Select>
            </Field>
          </div>
          <div className="mt-3">
            <p className="mb-1.5 text-xs font-medium text-gray-700">Permission Scopes</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {scopes.map((s) => (
                <label
                  key={s.scope}
                  className="flex cursor-pointer items-start gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs"
                >
                  <input
                    type="checkbox"
                    checked={selectedScopes.includes(s.scope)}
                    onChange={() => toggleScope(s.scope)}
                    className="mt-0.5 rounded border-gray-300 text-indigo-600"
                  />
                  <span>
                    <strong className="text-gray-900">{s.label}</strong>
                    <span className="block text-[11px] text-gray-500">{s.description}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
          <div className="mt-3">
            <Button
              disabled={name.trim().length < 2 || selectedScopes.length === 0}
              loading={createKey.isPending}
              onClick={() => createKey.mutate()}
            >
              <Plus className="size-4" /> Create API Key
            </Button>
          </div>
        </div>
      )}

      <div className="mt-4 divide-y divide-gray-100 rounded-xl border border-gray-200">
        {apiKeys.length === 0 ? (
          <div className="p-4 text-xs text-gray-500">No workspace API keys created yet.</div>
        ) : (
          apiKeys.map((k) => (
            <div key={k.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-gray-900">{k.name}</span>
                  <code className="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] text-gray-600">
                    {k.keyPrefix}••••••••
                  </code>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_BADGE[k.status]}`}>
                    {k.status}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {k.scopes.map((sc) => (
                    <span key={sc} className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
                      {sc}
                    </span>
                  ))}
                </div>
                <p className="mt-1 text-[11px] text-gray-400">
                  Created {new Date(k.createdAt).toLocaleDateString()}
                  {k.expiresAt ? ` · Expires ${new Date(k.expiresAt).toLocaleDateString()}` : " · No expiry"}
                  {k.lastUsedAt ? ` · Last used ${new Date(k.lastUsedAt).toLocaleString()}` : " · Never used"}
                </p>
              </div>
              {canManage && k.status === "ACTIVE" && (
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    loading={rotateKey.isPending}
                    onClick={() => rotateKey.mutate(k.id)}
                  >
                    <RefreshCw className="size-3.5" /> Rotate
                  </Button>
                  <Button
                    variant="secondary"
                    loading={revokeKey.isPending}
                    onClick={() => revokeKey.mutate(k.id)}
                  >
                    <Trash2 className="size-3.5 text-red-600" /> Revoke
                  </Button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </Card>
  );
}
