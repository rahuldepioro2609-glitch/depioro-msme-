import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Megaphone,
  MessageSquareWarning,
  Pause,
  Play,
  Plus,
  Send,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Field, Input, Modal, Select, Textarea, errorText, useToast } from "./ui";
import { api, del, patch, post } from "../lib/api";
import { useAuth } from "../lib/auth";
import { dateIN } from "../lib/format";
import { tr } from "../lib/i18n";

interface CampaignMetrics {
  totalResponses: number;
  clickThroughRatePct: number;
  completionRatePct: number;
  positiveSharePct: number;
  privateRecoveryPct: number;
}

interface ReviewCampaignItem {
  id: string;
  name: string;
  slug: string;
  channel: string;
  minHappyStars: number;
  status: "ACTIVE" | "PAUSED";
  customPrompt: string | null;
  thankYouMessage: string | null;
  sentCount: number;
  clicksCount: number;
  positiveCount: number;
  privateFeedbackCount: number;
  funnelUrl: string;
  metrics: CampaignMetrics;
  createdAt: string;
}

interface FunnelResponseItem {
  id: string;
  customerName: string | null;
  customerPhone: string | null;
  rating: number;
  routeTaken: "GOOGLE_REDIRECT" | "PRIVATE_FEEDBACK";
  feedbackText: string | null;
  resolved: boolean;
  createdAt: string;
  campaign: { id: string; name: string } | null;
}

interface CampaignsPayload {
  campaigns: ReviewCampaignItem[];
  responses: FunnelResponseItem[];
  summary: {
    totalCampaigns: number;
    activeCampaigns: number;
    totalSent: number;
    totalClicks: number;
    totalPositiveRedirects: number;
    totalPrivateFeedback: number;
    unresolvedFeedbackCount: number;
  };
  googleReviewLink: string | null;
}

export function ReviewCampaignsCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const { can } = useAuth();
  const canManage = can("workspace.marketing.manage");

  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [channel, setChannel] = useState("WHATSAPP");
  const [minHappyStars, setMinHappyStars] = useState(4);
  const [customPrompt, setCustomPrompt] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["ai-reviews-campaigns"],
    queryFn: () => api<CampaignsPayload>("/ai/reviews/campaigns"),
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["ai-reviews-campaigns"] });

  const create = useMutation({
    mutationFn: () =>
      post("/ai/reviews/campaigns", {
        name: name.trim(),
        channel,
        minHappyStars,
        customPrompt: customPrompt.trim() || null,
      }),
    onSuccess: () => {
      toast(tr("Review campaign created"));
      setCreating(false);
      setName("");
      setCustomPrompt("");
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const toggleStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "ACTIVE" | "PAUSED" }) =>
      patch(`/ai/reviews/campaigns/${id}`, { status }),
    onSuccess: refresh,
    onError: (e) => toast(errorText(e), "error"),
  });

  const dispatch = useMutation({
    mutationFn: (id: string) =>
      post<{ sent: number; attempted: number }>(`/ai/reviews/campaigns/${id}/dispatch`, { limit: 5 }),
    onSuccess: (r) => {
      toast(tr("Sent smart funnel invite to {n} customers on WhatsApp", { n: r.sent }));
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const remove = useMutation({
    mutationFn: (id: string) => del(`/ai/reviews/campaigns/${id}`),
    onSuccess: () => {
      toast(tr("Campaign deleted"));
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const resolveFeedback = useMutation({
    mutationFn: (id: string) => patch(`/ai/reviews/funnel-responses/${id}/resolve`, {}),
    onSuccess: () => {
      toast(tr("Private feedback marked resolved"));
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const privateItems = (data?.responses ?? []).filter((r) => r.routeTaken === "PRIVATE_FEEDBACK");

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
            <Megaphone className="size-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">{tr("Review Generation Campaigns & Smart Funnel")}</h2>
            <p className="text-xs text-slate-500">
              {tr("Route happy customers to Google and capture unhappy feedback privately before it goes public")}
            </p>
          </div>
        </div>
        {canManage && (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="size-3.5" /> {tr("New campaign")}
          </Button>
        )}
      </div>

      {data && (
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-[11px] font-medium text-slate-500">{tr("Campaigns")}</p>
            <p className="mt-0.5 text-lg font-extrabold text-slate-900">
              {data.summary.activeCampaigns}
              <span className="text-xs font-medium text-slate-400">/{data.summary.totalCampaigns}</span>
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-[11px] font-medium text-slate-500">{tr("Invites sent")}</p>
            <p className="mt-0.5 text-lg font-extrabold text-slate-900">{data.summary.totalSent}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-[11px] font-medium text-slate-500">{tr("Funnel clicks")}</p>
            <p className="mt-0.5 text-lg font-extrabold text-slate-900">{data.summary.totalClicks}</p>
          </div>
          <div className="rounded-xl bg-emerald-50 p-3">
            <p className="text-[11px] font-medium text-emerald-700">{tr("Google redirects")}</p>
            <p className="mt-0.5 text-lg font-extrabold text-emerald-700">{data.summary.totalPositiveRedirects}</p>
          </div>
          <div className="rounded-xl bg-amber-50 p-3">
            <p className="text-[11px] font-medium text-amber-700">{tr("Private recovery")}</p>
            <p className="mt-0.5 text-lg font-extrabold text-amber-700">
              {data.summary.unresolvedFeedbackCount}
              <span className="text-xs font-medium text-amber-600"> open</span>
            </p>
          </div>
        </div>
      )}

      {isLoading ? (
        <p className="mt-4 text-xs text-slate-500">{tr("Loading campaigns...")}</p>
      ) : !data?.campaigns.length ? (
        <div className="mt-4 rounded-2xl border border-dashed border-slate-200 p-5 text-center">
          <p className="text-sm font-semibold text-slate-700">{tr("No smart review campaigns yet")}</p>
          <p className="mt-1 text-xs text-slate-500">
            {tr("Create a campaign to get a shareable /r/ link and WhatsApp funnel for your counter or post-bill follow-ups.")}
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-2.5">
          {data.campaigns.map((c) => (
            <div key={c.id} className="flex flex-col gap-3 rounded-2xl border border-slate-200 p-3.5 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-900">{c.name}</span>
                  <Badge color={c.status === "ACTIVE" ? "green" : "slate"}>{c.status}</Badge>
                  <Badge color="brand">{c.channel}</Badge>
                  <span className="text-[11px] text-slate-500">{c.minHappyStars}★+ → Google</span>
                </div>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                  <span>{c.sentCount} sent</span>
                  <span>{c.clicksCount} clicks ({c.metrics.clickThroughRatePct}% CTR)</span>
                  <span className="text-emerald-700">{c.positiveCount} Google</span>
                  <span className="text-amber-700">{c.privateFeedbackCount} private</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    navigator.clipboard.writeText(c.funnelUrl);
                    toast(tr("Funnel link copied"));
                  }}
                >
                  <Copy className="size-3.5" /> {tr("Copy link")}
                </Button>
                <a href={`/r/${c.slug}`} target="_blank" rel="noreferrer">
                  <Button size="sm" variant="secondary" title={tr("Preview funnel")}>
                    <ExternalLink className="size-3.5" />
                  </Button>
                </a>
                {canManage && (
                  <>
                    <Button
                      size="sm"
                      variant="whatsapp"
                      disabled={c.status !== "ACTIVE"}
                      loading={dispatch.isPending}
                      onClick={() => dispatch.mutate(c.id)}
                      title={tr("WhatsApp 5 recent customers")}
                    >
                      <Send className="size-3.5" /> {tr("Send 5")}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => toggleStatus.mutate({ id: c.id, status: c.status === "ACTIVE" ? "PAUSED" : "ACTIVE" })}
                      title={c.status === "ACTIVE" ? tr("Pause") : tr("Resume")}
                    >
                      {c.status === "ACTIVE" ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                    </Button>
                    <button
                      onClick={() => remove.mutate(c.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                      title={tr("Delete campaign")}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {privateItems.length > 0 && (
        <div className="mt-5 border-t border-slate-100 pt-4">
          <div className="mb-2.5 flex items-center gap-2">
            <MessageSquareWarning className="size-4 text-amber-600" />
            <h3 className="text-sm font-bold text-slate-800">{tr("Private Recovery Feedback Inbox")}</h3>
          </div>
          <div className="space-y-2">
            {privateItems.slice(0, 6).map((item) => (
              <div key={item.id} className="flex flex-col gap-2 rounded-xl border border-amber-100 bg-amber-50/40 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-amber-700">{item.rating}★</span>
                    <span className="font-semibold text-slate-900">{item.customerName || tr("Anonymous customer")}</span>
                    {item.customerPhone && <span className="text-slate-500">{item.customerPhone}</span>}
                    <span className="text-slate-400">· {dateIN(item.createdAt)}</span>
                    {item.campaign && <Badge color="slate">{item.campaign.name}</Badge>}
                    {item.resolved && <Badge color="green">{tr("Resolved")}</Badge>}
                  </div>
                  {item.feedbackText && <p className="mt-1 text-xs text-slate-700">{item.feedbackText}</p>}
                </div>
                {canManage && !item.resolved && (
                  <Button size="sm" variant="secondary" loading={resolveFeedback.isPending} onClick={() => resolveFeedback.mutate(item.id)}>
                    <CheckCircle2 className="size-3.5" /> {tr("Mark resolved")}
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {creating && (
        <Modal open onClose={() => setCreating(false)} title={tr("New review generation campaign")}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate();
            }}
            className="space-y-4"
          >
            <Field label={tr("Campaign name")}>
              <Input
                required
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Billing Counter QR / Post-Order WhatsApp"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={tr("Primary channel")}>
                <Select value={channel} onChange={(e) => setChannel(e.target.value)}>
                  <option value="WHATSAPP">WhatsApp</option>
                  <option value="QR">Counter QR</option>
                  <option value="SMS">SMS</option>
                  <option value="LINK">Direct Link</option>
                </Select>
              </Field>
              <Field label={tr("Google redirect threshold")}>
                <Select value={String(minHappyStars)} onChange={(e) => setMinHappyStars(Number(e.target.value))}>
                  <option value="4">4★ & 5★ → Google</option>
                  <option value="5">5★ only → Google</option>
                  <option value="3">3★+ → Google</option>
                </Select>
              </Field>
            </div>
            <Field label={tr("Custom question prompt (optional)")}>
              <Textarea
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                placeholder="How was your visit today? Tap a star below."
              />
            </Field>
            <Button type="submit" className="w-full" loading={create.isPending}>
              {tr("Create smart funnel")}
            </Button>
          </form>
        </Modal>
      )}
    </Card>
  );
}
