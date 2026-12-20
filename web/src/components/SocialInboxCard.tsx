import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Download,
  EyeOff,
  Flame,
  MessageCircle,
  RefreshCw,
  Send,
  Sparkles,
} from "lucide-react";
import { api, tokenStore, apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Badge, Button, Card, useToast } from "./ui";

type SocialChannel = "FACEBOOK" | "INSTAGRAM";
type CommentSentiment = "POSITIVE" | "NEUTRAL" | "NEGATIVE";
type CommentIntent =
  | "LEAD_INQUIRY"
  | "PRICE_REQUEST"
  | "COMPLAINT"
  | "PRAISE"
  | "SPAM"
  | "GENERAL";
type CommentStatus = "OPEN" | "DRAFTED" | "REPLIED" | "HIDDEN";

interface SocialInboxComment {
  id: string;
  externalId: string;
  postId: string | null;
  postHeadline: string;
  channel: SocialChannel;
  authorName: string;
  text: string;
  createdAt: string;
  sentiment: CommentSentiment;
  intent: CommentIntent;
  priority: "URGENT" | "HIGH" | "NORMAL" | "LOW";
  isHighIntentLead: boolean;
  status: CommentStatus;
  replyDraft?: string | null;
  replyText?: string | null;
  repliedAt?: string | null;
}

interface SocialInboxResponse {
  provider: string;
  lastSyncedAt: string | null;
  kpis: {
    total: number;
    open: number;
    replied: number;
    hidden: number;
    highIntentLeads: number;
    urgentComplaints: number;
    responseRatePct: number;
    positiveCount: number;
    negativeCount: number;
  };
  comments: SocialInboxComment[];
}

const INTENT_LABELS: Record<CommentIntent, { label: string; color: string }> = {
  PRICE_REQUEST: { label: "Price Request", color: "amber" },
  LEAD_INQUIRY: { label: "Lead Inquiry", color: "indigo" },
  COMPLAINT: { label: "Complaint", color: "red" },
  PRAISE: { label: "Praise", color: "green" },
  SPAM: { label: "Spam", color: "slate" },
  GENERAL: { label: "General", color: "slate" },
};

export function SocialInboxCard() {
  const { can } = useAuth();
  const canManage = can("workspace.marketing.manage");
  const toast = useToast();
  const qc = useQueryClient();

  const [channelFilter, setChannelFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("UNREPLIED");
  const [language, setLanguage] = useState<"hinglish" | "hindi" | "english">("hinglish");
  const [replyBoxes, setReplyBoxes] = useState<Record<string, string>>({});

  const qs = new URLSearchParams();
  if (channelFilter !== "ALL") qs.set("channel", channelFilter);
  if (statusFilter !== "ALL") qs.set("status", statusFilter);

  const { data, isLoading } = useQuery({
    queryKey: ["meta-social-inbox", channelFilter, statusFilter],
    queryFn: () => api<SocialInboxResponse>(`/meta-social/inbox?${qs.toString()}`),
  });

  const syncMut = useMutation({
    mutationFn: () =>
      api<{ ok: boolean; addedCount: number }>("/meta-social/inbox/sync", {
        method: "POST",
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["meta-social-inbox"] });
      toast(
        res.addedCount > 0
          ? `Synced ${res.addedCount} new comment${res.addedCount > 1 ? "s" : ""}`
          : "Inbox is up to date",
        "success",
      );
    },
    onError: (err: Error) => toast(err.message, "error"),
  });

  const draftMut = useMutation({
    mutationFn: (commentId: string) =>
      api<{ ok: boolean; draft: string }>(`/meta-social/inbox/${commentId}/draft`, {
        method: "POST",
        body: JSON.stringify({ language }),
      }),
    onSuccess: (res, commentId) => {
      setReplyBoxes((prev) => ({ ...prev, [commentId]: res.draft }));
      qc.invalidateQueries({ queryKey: ["meta-social-inbox"] });
      toast("AI reply draft generated", "success");
    },
    onError: (err: Error) => toast(err.message, "error"),
  });

  const replyMut = useMutation({
    mutationFn: ({ commentId, replyText }: { commentId: string; replyText: string }) =>
      api<{ ok: boolean }>(`/meta-social/inbox/${commentId}/reply`, {
        method: "POST",
        body: JSON.stringify({ replyText }),
      }),
    onSuccess: (_, vars) => {
      setReplyBoxes((prev) => {
        const next = { ...prev };
        delete next[vars.commentId];
        return next;
      });
      qc.invalidateQueries({ queryKey: ["meta-social-inbox"] });
      toast("Reply posted to social comment", "success");
    },
    onError: (err: Error) => toast(err.message, "error"),
  });

  const statusMut = useMutation({
    mutationFn: ({ commentId, status }: { commentId: string; status: "OPEN" | "HIDDEN" | "REPLIED" }) =>
      api<{ ok: boolean }>(`/meta-social/inbox/${commentId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["meta-social-inbox"] });
      toast("Comment status updated", "success");
    },
    onError: (err: Error) => toast(err.message, "error"),
  });

  const handleExportCsv = async () => {
    try {
      const token = tokenStore.get();
      const res = await apiFetch("/api/meta-social/inbox/export", {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-social-inbox.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Export failed", "error");
    }
  };

  const kpis = data?.kpis ?? {
    total: 0,
    open: 0,
    replied: 0,
    hidden: 0,
    highIntentLeads: 0,
    urgentComplaints: 0,
    responseRatePct: 100,
    positiveCount: 0,
    negativeCount: 0,
  };

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <MessageCircle className="w-5 h-5 text-brand-600" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Social Engagement Inbox (FB & IG Comments)
            </h3>
            {kpis.highIntentLeads > 0 && (
              <Badge color="amber">{kpis.highIntentLeads} High-Intent Leads</Badge>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Sync Facebook & Instagram post comments, auto-triage buyer inquiries & complaints, and send grounded Hinglish/Hindi/English replies.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as "hinglish" | "hindi" | "english")}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200"
            title="Reply draft language"
          >
            <option value="hinglish">Hinglish</option>
            <option value="hindi">Hindi</option>
            <option value="english">English</option>
          </select>
          <Button size="sm" variant="secondary" onClick={handleExportCsv}>
            <Download className="w-3.5 h-3.5 mr-1" /> CSV
          </Button>
          <Button
            size="sm"
            variant="brand"
            onClick={() => syncMut.mutate()}
            disabled={!canManage || syncMut.isPending}
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${syncMut.isPending ? "animate-spin" : ""}`} />
            {syncMut.isPending ? "Syncing…" : "Sync Comments"}
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="text-[11px] text-slate-500">Unreplied</div>
          <div className="text-lg font-bold text-slate-900 dark:text-slate-100">{kpis.open}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="text-[11px] text-slate-500">High-Intent Leads</div>
          <div className="text-lg font-bold text-amber-600">{kpis.highIntentLeads}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="text-[11px] text-slate-500">Urgent Complaints</div>
          <div className="text-lg font-bold text-red-600">{kpis.urgentComplaints}</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-900/40">
          <div className="text-[11px] text-slate-500">Response Rate</div>
          <div className="text-lg font-bold text-emerald-600">{kpis.responseRatePct}%</div>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "UNREPLIED", label: `Unreplied (${kpis.open})` },
            { id: "REPLIED", label: `Replied (${kpis.replied})` },
            { id: "ALL", label: `All (${kpis.total})` },
            { id: "HIDDEN", label: `Hidden (${kpis.hidden})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-2.5 py-1 rounded-full border transition ${
                statusFilter === tab.id
                  ? "bg-brand-600 text-white border-brand-600"
                  : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-brand-400"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {(["ALL", "INSTAGRAM", "FACEBOOK"] as const).map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => setChannelFilter(ch)}
              className={`px-2.5 py-1 rounded-full border transition ${
                channelFilter === ch
                  ? "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900"
                  : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
              }`}
            >
              {ch === "ALL" ? "All Channels" : ch === "INSTAGRAM" ? "Instagram" : "Facebook"}
            </button>
          ))}
        </div>
      </div>

      {/* Comments Feed */}
      {isLoading ? (
        <div className="text-xs text-slate-500 py-4">Loading social comments…</div>
      ) : !data?.comments.length ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-4 text-xs text-slate-500 flex items-center justify-between gap-3">
          <span>No comments in this view yet. Click Sync Comments to pull recent Facebook & Instagram comments.</span>
        </div>
      ) : (
        <div className="space-y-3">
          {data.comments.map((c) => {
            const intentMeta = INTENT_LABELS[c.intent] ?? INTENT_LABELS.GENERAL;
            const boxValue = replyBoxes[c.id] ?? c.replyDraft ?? "";
            return (
              <div
                key={c.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5 bg-white dark:bg-slate-900/50"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge color={c.channel === "INSTAGRAM" ? "pink" : "blue"}>
                      {c.channel === "INSTAGRAM" ? "Instagram" : "Facebook"}
                    </Badge>
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {c.authorName}
                    </span>
                    <Badge color={intentMeta.color}>{intentMeta.label}</Badge>
                    {c.isHighIntentLead && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600">
                        <Flame className="w-3 h-3" /> Buyer Lead
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400">
                    On: {c.postHeadline.slice(0, 36)}
                  </span>
                </div>

                <p className="text-sm text-slate-800 dark:text-slate-200">{c.text}</p>

                {c.status === "REPLIED" && c.replyText ? (
                  <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200">
                    <span className="font-semibold">Replied:</span> {c.replyText}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <textarea
                      rows={2}
                      value={boxValue}
                      onChange={(e) => setReplyBoxes((prev) => ({ ...prev, [c.id]: e.target.value }))}
                      placeholder="Write a reply or click AI Draft…"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => draftMut.mutate(c.id)}
                          disabled={!canManage || draftMut.isPending}
                        >
                          <Sparkles className="w-3.5 h-3.5 mr-1" /> AI Draft
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            statusMut.mutate({
                              commentId: c.id,
                              status: c.status === "HIDDEN" ? "OPEN" : "HIDDEN",
                            })
                          }
                          disabled={!canManage || statusMut.isPending}
                        >
                          <EyeOff className="w-3.5 h-3.5 mr-1" />
                          {c.status === "HIDDEN" ? "Unhide" : "Hide"}
                        </Button>
                      </div>
                      <Button
                        size="sm"
                        variant="brand"
                        onClick={() => replyMut.mutate({ commentId: c.id, replyText: boxValue.trim() })}
                        disabled={!canManage || !boxValue.trim() || replyMut.isPending}
                      >
                        <Send className="w-3.5 h-3.5 mr-1" /> Send Reply
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
