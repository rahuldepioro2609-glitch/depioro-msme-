import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  Layers,
  Play,
  RefreshCw,
  Sparkles,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, tokenStore, apiFetch } from "../lib/api";
import { Badge, Button, Card, Input, cx } from "./ui";

type BulkActionType =
  | "GBP_POST_BROADCAST"
  | "SOCIAL_POST_BROADCAST"
  | "HOURS_SYNC"
  | "REVIEW_AUTO_REPLY_SYNC"
  | "STORE_BANNER_NOTE_SYNC";

interface BulkActionCatalogItem {
  type: BulkActionType;
  label: string;
  description: string;
  supportsTokens: boolean;
  requiresGbpConnected: boolean;
}

interface BulkLocationTarget {
  businessId: string;
  name: string;
  city: string | null;
  branchLabel: string | null;
  phone: string;
  groupName?: string;
  gbpConnected: boolean;
}

interface BulkActionPreviewItem {
  businessId: string;
  businessName: string;
  city: string | null;
  renderedTitle: string;
  renderedBody: string;
  willExecute: boolean;
  warning: string | null;
}

interface BulkActionLocationResult {
  businessId: string;
  businessName: string;
  status: "SUCCESS" | "FAILED" | "SKIPPED";
  detail: string;
}

interface BulkActionRunRecord {
  id: string;
  timestamp: string;
  actionType: BulkActionType;
  actorName: string;
  totalTargets: number;
  succeeded: number;
  failed: number;
  skipped: number;
  summary: string;
  results: BulkActionLocationResult[];
}

interface BulkActionSummary {
  totalRuns: number;
  totalLocationsTargeted: number;
  totalLocationsSucceeded: number;
  totalLocationsFailed: number;
  successRatePct: number;
  byActionType: Record<BulkActionType, number>;
}

interface BulkActionsResponse {
  ok: boolean;
  catalog: BulkActionCatalogItem[];
  locations: BulkLocationTarget[];
  store: { runs: BulkActionRunRecord[]; updatedAt: string };
  summary: BulkActionSummary;
}

const TEMPLATE_TOKENS = ["{{businessName}}", "{{city}}", "{{branchLabel}}", "{{phone}}"];
const WEEKDAY_OPTIONS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export function AgencyBulkActionsCard() {
  const [data, setData] = useState<BulkActionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [groupFilter, setGroupFilter] = useState<string>("ALL");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [actionType, setActionType] = useState<BulkActionType>("GBP_POST_BROADCAST");

  // Dynamic payload state
  const [title, setTitle] = useState("Festive Special at {{businessName}}");
  const [body, setBody] = useState(
    "Visit {{businessName}} in {{city}} ({{branchLabel}}) this week for exclusive local offers! Call {{phone}} for quick booking.",
  );
  const [ctaType, setCtaType] = useState("CALL");
  const [offerCoupon, setOfferCoupon] = useState("");
  const [channels, setChannels] = useState<string[]>(["FACEBOOK", "INSTAGRAM"]);
  const [openTime, setOpenTime] = useState("09:30");
  const [closeTime, setCloseTime] = useState("20:30");
  const [closedDays, setClosedDays] = useState<string[]>(["sun"]);
  const [hoursNote, setHoursNote] = useState("Standardized branch hours");
  const [autoReplyEnabled, setAutoReplyEnabled] = useState(true);
  const [minAutoReplyStars, setMinAutoReplyStars] = useState(4);

  const [previewItems, setPreviewItems] = useState<BulkActionPreviewItem[] | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [lastRun, setLastRun] = useState<BulkActionRunRecord | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<BulkActionsResponse>("/agency/bulk-actions");
      setData(res);
      setSelectedIds((prev) => {
        if (prev.length > 0) {
          const valid = new Set(res.locations.map((l) => l.businessId));
          return prev.filter((id) => valid.has(id));
        }
        return res.locations.map((l) => l.businessId);
      });
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load bulk actions.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const groups = useMemo(() => {
    if (!data) return [];
    return Array.from(new Set(data.locations.map((l) => l.groupName || "Unassigned"))).sort();
  }, [data]);

  const filteredLocations = useMemo(() => {
    if (!data) return [];
    if (groupFilter === "ALL") return data.locations;
    return data.locations.filter((l) => (l.groupName || "Unassigned") === groupFilter);
  }, [data, groupFilter]);

  const activeCatalog = useMemo(
    () => data?.catalog.find((c) => c.type === actionType) ?? null,
    [data, actionType],
  );

  const buildPayload = () => {
    if (actionType === "GBP_POST_BROADCAST") {
      return { title, body, ctaType, offerCoupon: offerCoupon.trim() || undefined };
    }
    if (actionType === "SOCIAL_POST_BROADCAST") {
      return { title, body, channels: channels.length ? channels : ["FACEBOOK", "INSTAGRAM"] };
    }
    if (actionType === "HOURS_SYNC") {
      return { openTime, closeTime, closedDays, hoursNote };
    }
    if (actionType === "REVIEW_AUTO_REPLY_SYNC") {
      return { autoReplyEnabled, minAutoReplyStars };
    }
    return { body };
  };

  const toggleLocation = (id: string) => {
    setPreviewItems(null);
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const selectAllFiltered = () => {
    setPreviewItems(null);
    const ids = filteredLocations.map((l) => l.businessId);
    setSelectedIds((prev) => Array.from(new Set([...prev, ...ids])));
  };

  const clearSelection = () => {
    setPreviewItems(null);
    setSelectedIds([]);
  };

  const insertToken = (token: string) => {
    setPreviewItems(null);
    setBody((prev) => (prev.endsWith(" ") || prev.length === 0 ? `${prev}${token}` : `${prev} ${token}`));
  };

  const toggleClosedDay = (day: string) => {
    setPreviewItems(null);
    setClosedDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
  };

  const toggleChannel = (ch: string) => {
    setPreviewItems(null);
    setChannels((prev) => (prev.includes(ch) ? prev.filter((c) => c !== ch) : [...prev, ch]));
  };

  const runPreview = async () => {
    setError(null);
    setNotice(null);
    setPreviewing(true);
    try {
      const res = await api<{ ok: boolean; preview: BulkActionPreviewItem[] }>("/agency/bulk-actions/preview", {
        method: "POST",
        body: {
          actionType,
          businessIds: selectedIds,
          payload: buildPayload(),
        },
      });
      setPreviewItems(res.preview);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Dry-run preview failed.");
    } finally {
      setPreviewing(false);
    }
  };

  const runExecute = async () => {
    setError(null);
    setNotice(null);
    setExecuting(true);
    try {
      const res = await api<{
        ok: boolean;
        run: BulkActionRunRecord;
        store: { runs: BulkActionRunRecord[]; updatedAt: string };
        summary: BulkActionSummary;
      }>("/agency/bulk-actions/execute", {
        method: "POST",
        body: {
          actionType,
          businessIds: selectedIds,
          payload: buildPayload(),
        },
      });
      setLastRun(res.run);
      setPreviewItems(null);
      setData((prev) => (prev ? { ...prev, store: res.store, summary: res.summary } : prev));
      setNotice(
        `Executed ${res.run.actionType.replace(/_/g, " ")}: ${res.run.succeeded}/${res.run.totalTargets} succeeded` +
          (res.run.failed > 0 ? `, ${res.run.failed} failed` : "") +
          ".",
      );
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Bulk execution failed.");
    } finally {
      setExecuting(false);
    }
  };

  const exportCsv = async () => {
    try {
      const token = tokenStore.get();
      const res = await apiFetch("/api/agency/bulk-actions/export", {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const text = await res.text();
      const blob = new Blob([text], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-agency-bulk-actions.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to export bulk actions CSV.");
    }
  };

  if (loading && !data) {
    return (
      <Card className="p-6 text-sm text-slate-500">
        Loading Bulk Multi-Location Actions engine…
      </Card>
    );
  }

  const summary = data?.summary;

  return (
    <div className="space-y-6">
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertTriangle className="size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          <CheckCircle2 className="size-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Accessible Locations</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{data?.locations.length ?? 0}</p>
          <p className="mt-0.5 text-xs text-slate-500">{selectedIds.length} selected for batch</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Total Bulk Runs</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{summary?.totalRuns ?? 0}</p>
          <p className="mt-0.5 text-xs text-slate-500">Cap: 50 locations / run</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Locations Updated</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">
            {summary?.totalLocationsSucceeded ?? 0}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            of {summary?.totalLocationsTargeted ?? 0} targeted
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Batch Success Rate</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{summary?.successRatePct ?? 0}%</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {summary?.totalLocationsFailed ?? 0} failed writes
          </p>
        </Card>
      </div>

      {/* Main Composer Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Target Location Picker */}
        <Card className="space-y-4 p-5 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">1. Select Target Locations</h3>
              <p className="text-xs text-slate-500">
                Strict tenant isolation — only your accessible workspaces appear.
              </p>
            </div>
            <Badge color="brand">{selectedIds.length} selected</Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value="ALL">All Groups ({data?.locations.length ?? 0})</option>
              {groups.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
            <Button size="sm" variant="secondary" onClick={selectAllFiltered}>
              Select All
            </Button>
            <Button size="sm" variant="ghost" onClick={clearSelection}>
              Clear
            </Button>
          </div>

          <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
            {filteredLocations.map((loc) => {
              const checked = selectedIds.includes(loc.businessId);
              return (
                <label
                  key={loc.businessId}
                  className={cx(
                    "flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition",
                    checked ? "border-brand-400 bg-brand-50/40" : "border-slate-200 hover:bg-slate-50",
                  )}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleLocation(loc.businessId)}
                    className="mt-1 size-4 rounded border-slate-300 text-brand-600"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900">{loc.name}</span>
                      <Badge color={loc.gbpConnected ? "green" : "gray"}>
                        {loc.gbpConnected ? "GBP Live" : "Local Queue"}
                      </Badge>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {[loc.city, loc.branchLabel, loc.groupName].filter(Boolean).join(" · ") || "Primary workspace"}
                    </p>
                  </div>
                </label>
              );
            })}
            {filteredLocations.length === 0 && (
              <p className="py-6 text-center text-xs text-slate-500">No locations match this group filter.</p>
            )}
          </div>
        </Card>

        {/* Right: Action Selector & Dynamic Payload */}
        <Card className="space-y-4 p-5 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">2. Configure Bulk Action</h3>
              <p className="text-xs text-slate-500">
                Choose an operation, personalize with per-location tokens, and dry-run before executing.
              </p>
            </div>
            <Layers className="size-4 text-brand-600" />
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {(data?.catalog ?? []).map((item) => (
              <button
                key={item.type}
                type="button"
                onClick={() => {
                  setActionType(item.type);
                  setPreviewItems(null);
                }}
                className={cx(
                  "rounded-xl border p-3 text-left transition",
                  actionType === item.type
                    ? "border-night bg-night text-white"
                    : "border-slate-200 bg-white text-slate-800 hover:border-slate-300",
                )}
              >
                <p className="text-xs font-semibold">{item.label}</p>
                <p
                  className={cx(
                    "mt-0.5 text-[11px] leading-snug",
                    actionType === item.type ? "text-slate-200" : "text-slate-500",
                  )}
                >
                  {item.description}
                </p>
              </button>
            ))}
          </div>

          {/* Dynamic Fields */}
          {(actionType === "GBP_POST_BROADCAST" || actionType === "SOCIAL_POST_BROADCAST") && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Headline / Offer Title</label>
                <Input
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setPreviewItems(null);
                  }}
                  placeholder="Special Offer at {{businessName}}"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Post Body / Caption</label>
                <textarea
                  rows={3}
                  value={body}
                  onChange={(e) => {
                    setBody(e.target.value);
                    setPreviewItems(null);
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-500 focus:outline-none"
                />
                {activeCatalog?.supportsTokens && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                      <Sparkles className="size-3" /> Insert token:
                    </span>
                    {TEMPLATE_TOKENS.map((tok) => (
                      <button
                        key={tok}
                        type="button"
                        onClick={() => insertToken(tok)}
                        className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-700 hover:border-brand-400 hover:text-brand-700"
                      >
                        {tok}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {actionType === "GBP_POST_BROADCAST" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">CTA Button</label>
                    <select
                      value={ctaType}
                      onChange={(e) => setCtaType(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                    >
                      <option value="CALL">Call Now</option>
                      <option value="LEARN_MORE">Learn More</option>
                      <option value="ORDER">Order Online</option>
                      <option value="BOOK">Book Appointment</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      Optional Offer Coupon Code
                    </label>
                    <Input
                      value={offerCoupon}
                      onChange={(e) => setOfferCoupon(e.target.value)}
                      placeholder="e.g. FESTIVE15"
                    />
                  </div>
                </div>
              )}

              {actionType === "SOCIAL_POST_BROADCAST" && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Target Channels</label>
                  <div className="flex flex-wrap gap-2">
                    {["FACEBOOK", "INSTAGRAM"].map((ch) => (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => toggleChannel(ch)}
                        className={cx(
                          "rounded-lg border px-3 py-1.5 text-xs font-semibold",
                          channels.includes(ch)
                            ? "border-brand-500 bg-brand-50 text-brand-700"
                            : "border-slate-200 bg-white text-slate-600",
                        )}
                      >
                        {ch}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {actionType === "HOURS_SYNC" && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Opening Time (24h HH:MM)</label>
                  <Input
                    value={openTime}
                    onChange={(e) => {
                      setOpenTime(e.target.value);
                      setPreviewItems(null);
                    }}
                    placeholder="09:30"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Closing Time (24h HH:MM)</label>
                  <Input
                    value={closeTime}
                    onChange={(e) => {
                      setCloseTime(e.target.value);
                      setPreviewItems(null);
                    }}
                    placeholder="20:30"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Weekly Closed Days</label>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAY_OPTIONS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => toggleClosedDay(d)}
                      className={cx(
                        "rounded-lg border px-2.5 py-1 text-xs font-semibold uppercase",
                        closedDays.includes(d)
                          ? "border-rose-400 bg-rose-50 text-rose-700"
                          : "border-slate-200 bg-white text-slate-600",
                      )}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Schedule Note</label>
                <Input
                  value={hoursNote}
                  onChange={(e) => {
                    setHoursNote(e.target.value);
                    setPreviewItems(null);
                  }}
                  placeholder="e.g. Diwali Extended Hours"
                />
              </div>
            </div>
          )}

          {actionType === "REVIEW_AUTO_REPLY_SYNC" && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={autoReplyEnabled}
                  onChange={(e) => {
                    setAutoReplyEnabled(e.target.checked);
                    setPreviewItems(null);
                  }}
                  className="size-4 rounded border-slate-300"
                />
                Enable Automated Google Review Replies across selected branches
              </label>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Minimum Star Rating for Auto-Reply
                </label>
                <select
                  value={minAutoReplyStars}
                  onChange={(e) => {
                    setMinAutoReplyStars(Number(e.target.value));
                    setPreviewItems(null);
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value={5}>5★ Only</option>
                  <option value={4}>4★ and 5★ (Recommended)</option>
                  <option value={3}>3★ and above</option>
                </select>
              </div>
            </div>
          )}

          {actionType === "STORE_BANNER_NOTE_SYNC" && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Storefront Announcement / Delivery Note
                </label>
                <textarea
                  rows={3}
                  value={body}
                  onChange={(e) => {
                    setBody(e.target.value);
                    setPreviewItems(null);
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-500 focus:outline-none"
                />
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                    <Sparkles className="size-3" /> Insert token:
                  </span>
                  {TEMPLATE_TOKENS.map((tok) => (
                    <button
                      key={tok}
                      type="button"
                      onClick={() => insertToken(tok)}
                      className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-700 hover:border-brand-400 hover:text-brand-700"
                    >
                      {tok}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 2-Step Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <Button
              variant="secondary"
              disabled={selectedIds.length === 0 || previewing}
              onClick={runPreview}
            >
              <Eye className="size-4" />
              {previewing ? "Generating Dry-Run…" : `Step 1: Dry-Run Preview (${selectedIds.length})`}
            </Button>

            <Button
              disabled={!previewItems || selectedIds.length === 0 || executing}
              onClick={runExecute}
            >
              <Play className="size-4" />
              {executing ? "Executing Batch…" : `Step 2: Execute Across ${selectedIds.length} Location(s)`}
            </Button>
          </div>
        </Card>
      </div>

      {/* Dry-Run Preview Panel */}
      {previewItems && (
        <Card className="space-y-3 border-brand-200 bg-brand-50/20 p-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Dry-Run Preview ({previewItems.length} locations — zero writes performed)
              </h3>
              <p className="text-xs text-slate-500">
                Review the localized output for each branch before clicking Step 2: Execute.
              </p>
            </div>
            <Badge color="brand">Ready to Execute</Badge>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {previewItems.map((item) => (
              <div key={item.businessId} className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">{item.businessName}</span>
                  {item.city && <Badge color="gray">{item.city}</Badge>}
                </div>
                <p className="mt-1 text-xs font-medium text-brand-700">{item.renderedTitle}</p>
                <p className="mt-1 whitespace-pre-wrap text-xs text-slate-600">{item.renderedBody}</p>
                {item.warning && (
                  <p className="mt-1.5 text-[11px] text-amber-700">Note: {item.warning}</p>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Latest Execution Result */}
      {lastRun && (
        <Card className="space-y-3 border-emerald-200 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Latest Execution Outcome — {lastRun.actionType.replace(/_/g, " ")}
              </h3>
              <p className="text-xs text-slate-500">{lastRun.summary}</p>
            </div>
            <div className="flex items-center gap-2">
              <Badge color="green">{lastRun.succeeded} Succeeded</Badge>
              {lastRun.failed > 0 && <Badge color="red">{lastRun.failed} Failed</Badge>}
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {lastRun.results.map((r) => (
              <div
                key={r.businessId}
                className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-xs"
              >
                {r.status === "SUCCESS" ? (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                ) : (
                  <XCircle className="mt-0.5 size-4 shrink-0 text-rose-600" />
                )}
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900">{r.businessName}</p>
                  <p className="text-slate-600">{r.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Bulk Execution History */}
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Bulk Execution Audit History</h3>
            <p className="text-xs text-slate-500">
              Immutable log of multi-location broadcasts and policy syncs across your agency portfolio.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={load}>
              <RefreshCw className="size-3.5" /> Refresh
            </Button>
            <Button size="sm" variant="secondary" onClick={exportCsv}>
              <Download className="size-3.5" /> Export CSV
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-3 font-semibold">Timestamp</th>
                <th className="py-2 pr-3 font-semibold">Action</th>
                <th className="py-2 pr-3 font-semibold">Actor</th>
                <th className="py-2 pr-3 font-semibold">Outcome</th>
                <th className="py-2 font-semibold">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.store.runs ?? []).map((run) => (
                <tr key={run.id}>
                  <td className="whitespace-nowrap py-2.5 pr-3 text-slate-600">
                    {new Date(run.timestamp).toLocaleString("en-IN", {
                      dateStyle: "short",
                      timeStyle: "short",
                    })}
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-3 font-semibold text-slate-900">
                    {run.actionType.replace(/_/g, " ")}
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-3 text-slate-600">{run.actorName}</td>
                  <td className="whitespace-nowrap py-2.5 pr-3">
                    <Badge color={run.failed === 0 ? "green" : "amber"}>
                      {run.succeeded}/{run.totalTargets} OK
                    </Badge>
                  </td>
                  <td className="py-2.5 text-slate-600">{run.summary}</td>
                </tr>
              ))}
              {(data?.store.runs.length ?? 0) === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500">
                    No bulk multi-location runs yet. Select branches above and run a Dry-Run Preview.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
