import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FileBarChart2, MessageSquareWarning, Star, ThumbsUp } from "lucide-react";
import { useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Badge, Button, Card, Input, Spinner, StatCard, cx, errorText, useToast } from "../components/ui";
import { api } from "../lib/api";
import { rupees } from "../lib/format";

interface PublicPortalPayload {
  ok: boolean;
  welcomeMessage: string;
  branding: {
    brandName: string;
    tagline: string;
    logoUrl: string;
    primaryColor: string;
    secondaryColor: string;
    accentColor: string;
    hideDepioroBranding: boolean;
  };
  workspace: {
    name: string;
    city: string | null;
    category: string | null;
  };
  permissions: {
    allowReports: boolean;
    allowApprovals: boolean;
    allowReviews: boolean;
  };
  report: {
    revenuePaise30d: number;
    ordersCount30d: number;
    openLeads: number;
    wonLeads30d: number;
    avgRating: number | null;
    totalReviews: number;
  } | null;
  approvals: Array<{
    id: string;
    headline: string | null;
    caption: string;
    status: string;
    scheduledAt: string | null;
    latestDecision: { decision: string; clientName: string; comment: string; timestamp: string } | null;
  }>;
  reviews: Array<{
    id: string;
    author: string;
    rating: number;
    text: string | null;
    replyStatus: string;
    reply: string | null;
    createdAt: string;
  }>;
}

export function PublicClientPortalPage() {
  const { slug = "" } = useParams();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const qc = useQueryClient();
  const toast = useToast();

  const [tab, setTab] = useState<"reports" | "approvals" | "reviews">("reports");
  const [clientName, setClientName] = useState("");
  const [commentByPost, setCommentByPost] = useState<Record<string, string>>({});

  const portalQ = useQuery({
    queryKey: ["public-client-portal", slug, token],
    queryFn: () =>
      api<PublicPortalPayload>(`/public/portal/${encodeURIComponent(slug)}?token=${encodeURIComponent(token)}`),
    enabled: Boolean(slug && token),
    retry: false,
  });

  const decideM = useMutation({
    mutationFn: (p: { postId: string; decision: "APPROVED" | "CHANGES_REQUESTED" }) =>
      api(`/public/portal/${encodeURIComponent(slug)}/approvals/${p.postId}?token=${encodeURIComponent(token)}`, {
        method: "POST",
        body: {
          decision: p.decision,
          clientName: clientName.trim() || "Client Stakeholder",
          comment: commentByPost[p.postId] ?? "",
        },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["public-client-portal", slug, token] });
      toast("Your review decision has been sent to the agency team");
    },
    onError: (err) => toast(errorText(err), "error"),
  });

  if (!token) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <Card className="p-8 space-y-2">
          <h1 className="text-lg font-bold text-slate-900">Portal Access Token Required</h1>
          <p className="text-sm text-slate-600">
            Please open the full white-label portal link shared by your agency account manager.
          </p>
        </Card>
      </div>
    );
  }

  if (portalQ.isLoading) {
    return (
      <div className="py-16">
        <Spinner />
      </div>
    );
  }

  if (portalQ.isError || !portalQ.data) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <Card className="p-8 space-y-2">
          <h1 className="text-lg font-bold text-slate-900">Portal Link Unavailable</h1>
          <p className="text-sm text-slate-600">{errorText(portalQ.error)}</p>
        </Card>
      </div>
    );
  }

  const data = portalQ.data;
  const { branding, workspace, permissions, report, approvals, reviews } = data;

  return (
    <div className="min-h-screen bg-slate-50">
      {/* White-Label Header */}
      <header style={{ backgroundColor: branding.primaryColor }} className="text-white shadow-sm">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-5">
          <div className="flex items-center gap-3">
            {branding.logoUrl ? (
              <img src={branding.logoUrl} alt={branding.brandName} className="h-9 max-w-[160px] object-contain" />
            ) : (
              <span className="text-lg font-extrabold tracking-tight">{branding.brandName}</span>
            )}
            <div className="border-l border-white/30 pl-3">
              <p className="text-sm font-bold">{workspace.name}</p>
              <p className="text-xs opacity-85">
                {workspace.city || "Client Growth Portal"} · {branding.tagline}
              </p>
            </div>
          </div>
          <Badge color="slate">Client Portal</Badge>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
        <p className="text-sm text-slate-600">{data.welcomeMessage}</p>

        {/* Stakeholder Tabs */}
        <div className="inline-flex flex-wrap rounded-full border border-slate-200 bg-white p-1 shadow-sm">
          {permissions.allowReports && (
            <button
              type="button"
              onClick={() => setTab("reports")}
              className={cx(
                "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition",
                tab === "reports" ? "bg-night text-white" : "text-slate-600 hover:text-slate-900",
              )}
            >
              <FileBarChart2 className="size-3.5" /> Performance Report
            </button>
          )}
          {permissions.allowApprovals && (
            <button
              type="button"
              onClick={() => setTab("approvals")}
              className={cx(
                "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition",
                tab === "approvals" ? "bg-night text-white" : "text-slate-600 hover:text-slate-900",
              )}
            >
              <CheckCircle2 className="size-3.5" /> Content Approvals ({approvals.length})
            </button>
          )}
          {permissions.allowReviews && (
            <button
              type="button"
              onClick={() => setTab("reviews")}
              className={cx(
                "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition",
                tab === "reviews" ? "bg-night text-white" : "text-slate-600 hover:text-slate-900",
              )}
            >
              <Star className="size-3.5" /> Reviews ({reviews.length})
            </button>
          )}
        </div>

        {/* Reports Tab */}
        {tab === "reports" && report && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Tracked Revenue (30d)"
              value={rupees(report.revenuePaise30d, { decimals: false })}
              hint={`${report.ordersCount30d} orders`}
              tone="brand"
            />
            <StatCard label="Open Leads" value={String(report.openLeads)} hint={`${report.wonLeads30d} won (30d)`} />
            <StatCard
              label="Average Rating"
              value={report.avgRating !== null ? `${report.avgRating.toFixed(1)}★` : "—"}
              hint={`${report.totalReviews} total reviews`}
            />
            <StatCard label="Pending Approvals" value={String(approvals.length)} hint="Ready for your review" />
          </div>
        )}

        {/* Approvals Tab */}
        {tab === "approvals" && (
          <div className="space-y-4">
            <Card className="p-4">
              <label className="mb-1 block text-xs font-medium text-slate-600">Your Name (for approval audit trail)</label>
              <Input
                placeholder="e.g. Rohan Sharma"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
              />
            </Card>
            {approvals.length === 0 ? (
              <Card className="p-6 text-center text-sm text-slate-500">
                No pending content items awaiting approval right now.
              </Card>
            ) : (
              approvals.map((post) => (
                <Card key={post.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-slate-900">{post.headline || "Upcoming Social Post"}</h3>
                    <div className="flex items-center gap-2">
                      <Badge color="brand">{post.status}</Badge>
                      {post.latestDecision && (
                        <Badge color={post.latestDecision.decision === "APPROVED" ? "green" : "amber"}>
                          {post.latestDecision.decision}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <p className="whitespace-pre-line text-sm text-slate-700">{post.caption}</p>
                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <Input
                      className="flex-1 min-w-[200px]"
                      placeholder="Optional note or revision request..."
                      value={commentByPost[post.id] ?? ""}
                      onChange={(e) => setCommentByPost({ ...commentByPost, [post.id]: e.target.value })}
                    />
                    <Button
                      size="sm"
                      variant="brand"
                      loading={decideM.isPending}
                      onClick={() => decideM.mutate({ postId: post.id, decision: "APPROVED" })}
                    >
                      <ThumbsUp className="size-3.5" /> Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={decideM.isPending}
                      onClick={() => decideM.mutate({ postId: post.id, decision: "CHANGES_REQUESTED" })}
                    >
                      <MessageSquareWarning className="size-3.5" /> Request Changes
                    </Button>
                  </div>
                </Card>
              ))
            )}
          </div>
        )}

        {/* Reviews Tab */}
        {tab === "reviews" && (
          <div className="space-y-3">
            {reviews.length === 0 ? (
              <Card className="p-6 text-center text-sm text-slate-500">No reviews synced yet.</Card>
            ) : (
              reviews.map((rev) => (
                <Card key={rev.id} className="p-4 space-y-1.5 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">
                      {rev.author} · {rev.rating}★
                    </span>
                    <Badge color={rev.replyStatus === "REPLIED" ? "green" : "amber"}>{rev.replyStatus}</Badge>
                  </div>
                  {rev.text && <p className="text-slate-700">{rev.text}</p>}
                  {rev.reply && (
                    <p className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600">
                      <strong>Agency Reply:</strong> {rev.reply}
                    </p>
                  )}
                </Card>
              ))
            )}
          </div>
        )}

        <footer className="border-t border-slate-200 pt-4 text-center text-xs text-slate-400">
          {branding.brandName}
          {!branding.hideDepioroBranding && " · Powered by DEPIORO AI"}
        </footer>
      </main>
    </div>
  );
}
