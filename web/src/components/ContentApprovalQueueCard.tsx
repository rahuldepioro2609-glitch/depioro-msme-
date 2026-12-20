import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ClipboardCheck, Clock, Download, History, RotateCcw, Send, Settings2, XCircle } from "lucide-react";
import { useState } from "react";
import { api, csrfStore, post, put, tokenStore, apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth";
import { dateIN } from "../lib/format";
import { tr } from "../lib/i18n";
import { Badge, Button, Card, Field, Input, Select, cx, errorText, useToast } from "./ui";

type ApprovalStage = "DRAFT" | "IN_REVIEW" | "CHANGES_REQUESTED" | "APPROVED" | "SCHEDULED" | "PUBLISHED";
type ApproverMinRole = "MANAGER" | "ADMIN" | "OWNER";

interface ApprovalPolicy {
  enabled: boolean;
  requireApprovalBeforePublish: boolean;
  approverMinRole: ApproverMinRole;
  slaHours: number;
}

interface ContentVersion {
  version: number;
  headline: string;
  subtext: string;
  caption: string;
  hashtags: string[];
  savedAt: string;
  savedBy: string;
  note: string;
}

interface ApprovalComment {
  id: string;
  author: string;
  stage: ApprovalStage;
  message: string;
  createdAt: string;
}

interface ApprovalItem {
  postId: string;
  title: string;
  headline: string;
  subtext: string;
  caption: string;
  hashtags: string[];
  postStatus: string;
  stage: ApprovalStage;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  slaBreached: boolean;
  hoursInReview: number | null;
  versionCount: number;
  latestDiff: string[];
  comments: ApprovalComment[];
  versions: ContentVersion[];
  createdAt: string;
}

interface ApprovalQueueResponse {
  policy: ApprovalPolicy;
  summary: {
    total: number;
    counts: Record<ApprovalStage, number>;
    overdueReviewCount: number;
    approvalRatePct: number;
    items: ApprovalItem[];
  };
}

const STAGE_BADGE: Record<ApprovalStage, "gray" | "blue" | "amber" | "green" | "brand"> = {
  DRAFT: "gray",
  IN_REVIEW: "blue",
  CHANGES_REQUESTED: "amber",
  APPROVED: "green",
  SCHEDULED: "brand",
  PUBLISHED: "green",
};

const STAGE_LABELS: Record<ApprovalStage, string> = {
  DRAFT: "Draft",
  IN_REVIEW: "In Review",
  CHANGES_REQUESTED: "Changes Requested",
  APPROVED: "Approved",
  SCHEDULED: "Scheduled",
  PUBLISHED: "Published",
};

export function ContentApprovalQueueCard() {
  const toast = useToast();
  const qc = useQueryClient();
  const { can } = useAuth();
  const canManage = can("workspace.marketing.manage");

  const [filter, setFilter] = useState<"ALL" | ApprovalStage>("ALL");
  const [showPolicy, setShowPolicy] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [expandedVersions, setExpandedVersions] = useState<Record<string, boolean>>({});
  const [policyDraft, setPolicyDraft] = useState<ApprovalPolicy | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["content-approval-queue"],
    queryFn: () => api<ApprovalQueueResponse>("/ai/approval-queue"),
    staleTime: 30_000,
  });

  const activePolicy = policyDraft ?? data?.policy ?? {
    enabled: true,
    requireApprovalBeforePublish: false,
    approverMinRole: "MANAGER" as ApproverMinRole,
    slaHours: 24,
  };

  const savePolicy = useMutation({
    mutationFn: (p: ApprovalPolicy) => put<{ policy: ApprovalPolicy }>("/ai/approval-queue/policy", p),
    onSuccess: (res) => {
      setPolicyDraft(res.policy);
      setShowPolicy(false);
      qc.invalidateQueries({ queryKey: ["content-approval-queue"] });
      toast(tr("Approval policy updated"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const transition = useMutation({
    mutationFn: ({ postId, stage, comment }: { postId: string; stage: ApprovalStage; comment?: string }) =>
      post(`/ai/approval-queue/${postId}/transition`, { stage, comment: comment?.trim() || undefined }),
    onSuccess: (_res, vars) => {
      setNotes((prev) => ({ ...prev, [vars.postId]: "" }));
      qc.invalidateQueries({ queryKey: ["content-approval-queue"] });
      qc.invalidateQueries({ queryKey: ["ai-posts"] });
      toast(tr("Moved to {s}", { s: STAGE_LABELS[vars.stage] }));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const restoreVersion = useMutation({
    mutationFn: ({ postId, version }: { postId: string; version: number }) =>
      post(`/ai/approval-queue/${postId}/restore/${version}`, {}),
    onSuccess: (_res, vars) => {
      qc.invalidateQueries({ queryKey: ["content-approval-queue"] });
      qc.invalidateQueries({ queryKey: ["ai-posts"] });
      toast(tr("Restored version v{v}", { v: vars.version }));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const exportCsv = async () => {
    try {
      const token = tokenStore.get();
      const csrf = csrfStore.get();
      const res = await apiFetch("/api/ai/approval-queue/export", {
        credentials: "include",
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(csrf ? { "X-CSRF-Token": csrf } : {}),
        },
      });
      if (!res.ok) throw new Error("Export failed");
      const csv = await res.text();
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-content-approval-queue.csv";
      a.click();
      URL.revokeObjectURL(url);
      toast(tr("Approval queue exported"));
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  const summary = data?.summary;
  const items = (summary?.items ?? []).filter((i) => filter === "ALL" || i.stage === filter);

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ClipboardCheck className="size-4 text-brand-600" />
            <h2 className="font-semibold">{tr("Content Approval Workflow & Version History")}</h2>
            <Badge color="brand">{tr("Team Collaboration")}</Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {tr("Review drafts with role-based approvals, track SLA turnaround times, leave feedback comments, and roll back any post to a previous version.")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setPolicyDraft(activePolicy);
                setShowPolicy((v) => !v);
              }}
            >
              <Settings2 className="size-3.5" /> {tr("Policy")}
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={exportCsv}>
            <Download className="size-3.5" /> {tr("CSV")}
          </Button>
        </div>
      </div>

      {/* Policy Settings Drawer */}
      {showPolicy && (
        <div className="mb-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 md:grid-cols-3">
          <Field label={tr("Min Approver Role")}>
            <Select
              value={activePolicy.approverMinRole}
              onChange={(e) => setPolicyDraft({ ...activePolicy, approverMinRole: e.target.value as ApproverMinRole })}
            >
              <option value="MANAGER">Manager & above</option>
              <option value="ADMIN">Admin & Owner</option>
              <option value="OWNER">Owner only</option>
            </Select>
          </Field>
          <Field label={tr("Review SLA (hours)")}>
            <Input
              type="number"
              min={4}
              max={168}
              value={activePolicy.slaHours}
              onChange={(e) => setPolicyDraft({ ...activePolicy, slaHours: Number(e.target.value) || 24 })}
            />
          </Field>
          <div className="flex items-end gap-2">
            <Button size="sm" loading={savePolicy.isPending} onClick={() => savePolicy.mutate(activePolicy)}>
              {tr("Save Policy")}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setShowPolicy(false)}>
              {tr("Cancel")}
            </Button>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      {summary && (
        <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <p className="text-[11px] font-medium text-slate-500">{tr("In Review")}</p>
            <p className="mt-0.5 text-lg font-bold text-slate-900">{summary.counts.IN_REVIEW}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <p className="text-[11px] font-medium text-slate-500">{tr("Changes Requested")}</p>
            <p className="mt-0.5 text-lg font-bold text-amber-600">{summary.counts.CHANGES_REQUESTED}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <p className="text-[11px] font-medium text-slate-500">{tr("Approved")}</p>
            <p className="mt-0.5 text-lg font-bold text-emerald-600">{summary.counts.APPROVED}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <p className="text-[11px] font-medium text-slate-500">{tr("Overdue SLA")} ({activePolicy.slaHours}h)</p>
            <p className={cx("mt-0.5 text-lg font-bold", summary.overdueReviewCount > 0 ? "text-red-600" : "text-slate-900")}>
              {summary.overdueReviewCount}
            </p>
          </div>
        </div>
      )}

      {/* Stage Filter Pills */}
      <div className="mb-3 flex flex-wrap gap-1.5">
        {(["ALL", "DRAFT", "IN_REVIEW", "CHANGES_REQUESTED", "APPROVED", "SCHEDULED"] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setFilter(st)}
            className={cx(
              "rounded-full border px-2.5 py-1 text-xs font-medium transition",
              filter === st ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-brand-400",
            )}
          >
            {st === "ALL" ? tr("All") : STAGE_LABELS[st]}
            {summary && st !== "ALL" ? ` (${summary.counts[st]})` : ""}
          </button>
        ))}
      </div>

      {isLoading ? (
        <p className="py-4 text-center text-xs text-slate-500">{tr("Loading approval queue...")}</p>
      ) : items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500">
          {tr("No posts in this stage yet. Save a draft from the studio above to start an approval review.")}
        </p>
      ) : (
        <div className="space-y-2.5">
          {items.slice(0, 8).map((item) => {
            const note = notes[item.postId] ?? "";
            const showVersions = Boolean(expandedVersions[item.postId]);
            return (
              <div key={item.postId} className="rounded-xl border border-slate-200 bg-white p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">{item.title}</span>
                      <Badge color={STAGE_BADGE[item.stage]}>{STAGE_LABELS[item.stage]}</Badge>
                      {item.slaBreached && (
                        <Badge color="red">
                          <AlertTriangle className="mr-1 inline size-3" /> SLA {item.hoursInReview}h
                        </Badge>
                      )}
                      {item.versionCount > 0 && (
                        <Badge color="gray">v{item.versionCount}</Badge>
                      )}
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-600">{item.caption}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExpandedVersions((prev) => ({ ...prev, [item.postId]: !prev[item.postId] }))}
                    className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:border-brand-400"
                  >
                    <History className="size-3.5" /> {tr("Versions")} ({item.versionCount})
                  </button>
                </div>

                {/* Latest comment */}
                {item.comments.length > 0 && (
                  <p className="mt-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700">
                    <strong>{item.comments[item.comments.length - 1].author}:</strong> {item.comments[item.comments.length - 1].message}
                  </p>
                )}

                {/* Actions */}
                {canManage && item.stage !== "PUBLISHED" && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <Input
                      value={note}
                      onChange={(e) => setNotes((prev) => ({ ...prev, [item.postId]: e.target.value }))}
                      placeholder={tr("Add reviewer note or revision summary (optional)...")}
                      className="h-8 flex-1 text-xs"
                    />
                    {(item.stage === "DRAFT" || item.stage === "CHANGES_REQUESTED") && (
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={transition.isPending}
                        onClick={() => transition.mutate({ postId: item.postId, stage: "IN_REVIEW", comment: note })}
                      >
                        <Send className="size-3.5" /> {tr("Submit for Review")}
                      </Button>
                    )}
                    {item.stage === "IN_REVIEW" && (
                      <>
                        <Button
                          size="sm"
                          loading={transition.isPending}
                          onClick={() => transition.mutate({ postId: item.postId, stage: "APPROVED", comment: note })}
                        >
                          <CheckCircle2 className="size-3.5" /> {tr("Approve")}
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={transition.isPending}
                          onClick={() => transition.mutate({ postId: item.postId, stage: "CHANGES_REQUESTED", comment: note })}
                        >
                          <XCircle className="size-3.5" /> {tr("Request Changes")}
                        </Button>
                      </>
                    )}
                    {item.stage === "APPROVED" && (
                      <span className="flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                        <Clock className="size-3.5" /> {tr("Ready to publish below")}
                      </span>
                    )}
                  </div>
                )}

                {/* Version History Drawer */}
                {showVersions && (
                  <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-2.5">
                    {item.versions.length === 0 ? (
                      <p className="text-[11px] text-slate-500">{tr("No saved revision snapshots yet — snapshots are captured automatically on every review transition.")}</p>
                    ) : (
                      [...item.versions].reverse().map((v) => (
                        <div key={v.version} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-2 text-[11px]">
                          <div>
                            <span className="font-semibold text-slate-900">v{v.version}</span> · {v.headline}
                            <span className="ml-2 text-slate-500">({v.savedBy} · {dateIN(v.savedAt, true)})</span>
                            {v.note && <p className="text-slate-600">{v.note}</p>}
                          </div>
                          {canManage && (
                            <Button
                              size="sm"
                              variant="secondary"
                              loading={restoreVersion.isPending}
                              onClick={() => restoreVersion.mutate({ postId: item.postId, version: v.version })}
                            >
                              <RotateCcw className="size-3" /> {tr("Restore")}
                            </Button>
                          )}
                        </div>
                      ))
                    )}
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
