import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Link2, Recycle, Save, Sparkles } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Badge, Button, Card, Input, useToast } from "./ui";

interface EvergreenCandidate {
  id: string;
  headline: string;
  kind: string;
  hasImage: boolean;
  daysSincePublished: number;
  recycleCount: number;
  reach: number;
  engagementRatePct: number;
  evergreenScore: number;
  nextSuggestedSlotUtc: string;
}

interface EvergreenPolicy {
  enabled: boolean;
  cooldownDays: number;
  minEngagementRatePct: number;
  maxRecyclesPerPost: number;
  allowedKinds: string[];
  preferredHourIst: number;
  channels: ("FACEBOOK" | "INSTAGRAM")[];
  bioHeadline: string;
  bioLinks: Array<{ label: string; url: string }>;
}

interface EvergreenResponse {
  policy: EvergreenPolicy;
  kpis: {
    eligibleCount: number;
    totalRecycled: number;
    cooldownBlocked: number;
    maxedOut: number;
  };
  candidates: EvergreenCandidate[];
  linkInBio: {
    slug: string;
    businessName: string;
    headline: string;
    links: Array<{ kind: string; label: string; url: string }>;
  };
  bioFeedUrl: string;
}

export function SocialEvergreenCard() {
  const { can } = useAuth();
  const canManage = can("workspace.marketing.manage");
  const toast = useToast();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["meta-social-evergreen"],
    queryFn: () => api<EvergreenResponse>("/meta-social/evergreen"),
  });

  const [enabled, setEnabled] = useState(true);
  const [cooldownDays, setCooldownDays] = useState(30);
  const [maxRecycles, setMaxRecycles] = useState(3);
  const [preferredHourIst, setPreferredHourIst] = useState(11);
  const [bioHeadline, setBioHeadline] = useState("");

  useEffect(() => {
    if (!data?.policy) return;
    setEnabled(data.policy.enabled);
    setCooldownDays(data.policy.cooldownDays);
    setMaxRecycles(data.policy.maxRecyclesPerPost);
    setPreferredHourIst(data.policy.preferredHourIst);
    setBioHeadline(data.policy.bioHeadline);
  }, [data?.policy]);

  const savePolicyMut = useMutation({
    mutationFn: () =>
      api<{ ok: boolean }>("/meta-social/evergreen/policy", {
        method: "PUT",
        body: JSON.stringify({
          ...(data?.policy ?? {}),
          enabled,
          cooldownDays: Number(cooldownDays) || 30,
          maxRecyclesPerPost: Number(maxRecycles) || 3,
          preferredHourIst: Number(preferredHourIst) || 11,
          bioHeadline: bioHeadline.trim(),
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["meta-social-evergreen"] });
      toast("Evergreen & Link-in-Bio policy saved", "success");
    },
    onError: (err: Error) => toast(err.message, "error"),
  });

  const recycleMut = useMutation({
    mutationFn: (postIds: string[]) =>
      api<{ ok: boolean; recycledCount: number }>("/meta-social/evergreen/recycle", {
        method: "POST",
        body: JSON.stringify({ postIds }),
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["meta-social-evergreen"] });
      qc.invalidateQueries({ queryKey: ["meta-social-calendar"] });
      qc.invalidateQueries({ queryKey: ["meta-social-queue"] });
      toast(
        `Scheduled ${res.recycledCount} recycled evergreen post${res.recycledCount > 1 ? "s" : ""}`,
        "success",
      );
    },
    onError: (err: Error) => toast(err.message, "error"),
  });

  const storeBioUrl = data?.linkInBio.links.find((l) => l.kind === "STORE")?.url ?? "";

  const copyLink = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${label} copied`, "success");
    } catch {
      toast("Copy failed", "error");
    }
  };

  const kpis = data?.kpis ?? { eligibleCount: 0, totalRecycled: 0, cooldownBlocked: 0, maxedOut: 0 };

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Recycle className="w-5 h-5 text-brand-600" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Evergreen Recycling & Link-in-Bio Sync
            </h3>
            <Badge color={enabled ? "green" : "slate"}>{enabled ? "Active" : "Paused"}</Badge>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Automatically re-queue top-performing non-seasonal posts with fresh caption hooks after cooldown, and keep your Instagram/Facebook Link-in-Bio synced with your store.
          </p>
        </div>

        {data && data.candidates.length > 0 && (
          <Button
            size="sm"
            variant="brand"
            onClick={() => recycleMut.mutate(data.candidates.slice(0, 3).map((c) => c.id))}
            disabled={!canManage || recycleMut.isPending}
          >
            <Sparkles className="w-3.5 h-3.5 mr-1.5" />
            Recycle Top {Math.min(3, data.candidates.length)}
          </Button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="text-[11px] text-slate-500">Eligible to Recycle</div>
          <div className="text-lg font-bold text-emerald-600">{kpis.eligibleCount}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="text-[11px] text-slate-500">Recycled So Far</div>
          <div className="text-lg font-bold text-indigo-600">{kpis.totalRecycled}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="text-[11px] text-slate-500">In Cooldown</div>
          <div className="text-lg font-bold text-slate-700 dark:text-slate-200">{kpis.cooldownBlocked}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="text-[11px] text-slate-500">Bio Links Synced</div>
          <div className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {data?.linkInBio.links.length ?? 0}
          </div>
        </div>
      </div>

      {/* Policy + Link-in-Bio Settings */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Recycling Rules
            </span>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="rounded border-slate-300 text-brand-600"
              />
              Enabled
            </label>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Cooldown (days)</label>
              <Input
                type="number"
                min={7}
                max={180}
                value={String(cooldownDays)}
                onChange={(e) => setCooldownDays(Number(e.target.value))}
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Max Recycles</label>
              <Input
                type="number"
                min={1}
                max={10}
                value={String(maxRecycles)}
                onChange={(e) => setMaxRecycles(Number(e.target.value))}
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">IST Hour</label>
              <Input
                type="number"
                min={7}
                max={21}
                value={String(preferredHourIst)}
                onChange={(e) => setPreferredHourIst(Number(e.target.value))}
              />
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5 text-brand-600" /> Instagram / FB Link-in-Bio
            </span>
            {storeBioUrl && (
              <Button size="sm" variant="secondary" onClick={() => copyLink(storeBioUrl, "Bio store link")}>
                <Copy className="w-3 h-3 mr-1" /> Copy Bio URL
              </Button>
            )}
          </div>
          <Input
            placeholder="Bio headline (e.g. Shop offers & order on WhatsApp)"
            value={bioHeadline}
            onChange={(e) => setBioHeadline(e.target.value)}
          />
          <div className="flex flex-wrap gap-1.5">
            {(data?.linkInBio.links ?? []).map((l, i) => (
              <Badge key={i} color="indigo">
                {l.label}
              </Badge>
            ))}
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => savePolicyMut.mutate()}
          disabled={!canManage || savePolicyMut.isPending}
        >
          <Save className="w-3.5 h-3.5 mr-1.5" />
          {savePolicyMut.isPending ? "Saving…" : "Save Rules & Bio"}
        </Button>
      </div>

      {/* Eligible Candidates */}
      {isLoading ? (
        <div className="text-xs text-slate-500">Scanning evergreen posts…</div>
      ) : data?.candidates.length ? (
        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Top Evergreen Candidates (Festivals & Recent Posts Auto-Excluded)
          </div>
          {data.candidates.slice(0, 5).map((c) => (
            <div
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2.5 text-xs"
            >
              <div>
                <div className="font-medium text-slate-900 dark:text-slate-100">{c.headline}</div>
                <div className="text-[11px] text-slate-500">
                  {c.kind} · {c.daysSincePublished}d ago · Recycled {c.recycleCount}x · Score {c.evergreenScore}/100
                </div>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => recycleMut.mutate([c.id])}
                disabled={!canManage || recycleMut.isPending}
              >
                <Recycle className="w-3.5 h-3.5 mr-1" /> Recycle
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-3 text-xs text-slate-500">
          No published non-seasonal posts are past the {cooldownDays}-day cooldown yet. Lower cooldown or publish evergreen product/tip posts to unlock recycling.
        </div>
      )}
    </Card>
  );
}
