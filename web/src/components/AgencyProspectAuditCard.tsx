import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Printer,
  RefreshCw,
  SearchCheck,
  Trash2,
  TrendingUp,
  UserPlus,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api, tokenStore, apiFetch } from "../lib/api";
import { Badge, Button, Card, Input } from "./ui";

type ProspectAuditStatus = "DRAFT" | "SHARED" | "PROPOSAL_SENT" | "CONVERTED" | "ARCHIVED";

interface ProspectAuditPillar {
  key: string;
  label: string;
  score: number;
  maxScore: number;
  status: "STRONG" | "AVERAGE" | "WEAK";
  finding: string;
}

interface ProspectAuditEvaluation {
  overallScore: number;
  grade: string;
  opportunityLevel: "HIGH" | "MEDIUM" | "LOW";
  pillars: ProspectAuditPillar[];
  criticalGaps: string[];
  quickWins: string[];
  estimatedMonthlyRevenueLiftPaise: number;
  recommendedRetainerPaise: number;
}

interface ProspectAuditItem {
  id: string;
  slug: string;
  businessName: string;
  category: string;
  city: string;
  phone: string;
  status: ProspectAuditStatus;
  evaluation: ProspectAuditEvaluation;
  tokenPrefix: string;
  expiresAt: string;
  viewCount: number;
  lastViewedAt: string | null;
  convertedLeadId: string | null;
  createdByName: string;
  createdAt: string;
}

interface ProspectAuditSummary {
  totalAudits: number;
  avgScore: number;
  highOpportunityCount: number;
  sharedCount: number;
  totalViews: number;
  convertedCount: number;
  pipelineRetainerPaise: number;
}

interface ProspectAuditsResponse {
  ok: boolean;
  store: { audits: ProspectAuditItem[]; updatedAt: string };
  summary: ProspectAuditSummary;
}

function fmtInr(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;
}

export function AgencyProspectAuditCard() {
  const [data, setData] = useState<ProspectAuditsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [latestShareUrl, setLatestShareUrl] = useState<string | null>(null);
  const [latestShareBiz, setLatestShareBiz] = useState<string>("");

  // Generator form
  const [businessName, setBusinessName] = useState("");
  const [category, setCategory] = useState("Dental Clinic");
  const [city, setCity] = useState("Indore");
  const [phone, setPhone] = useState("");
  const [gbpClaimed, setGbpClaimed] = useState(true);
  const [googleRating, setGoogleRating] = useState("4.0");
  const [reviewCount, setReviewCount] = useState("18");
  const [repliedReviewPct, setRepliedReviewPct] = useState("15");
  const [photoCount, setPhotoCount] = useState("6");
  const [postsLast30Days, setPostsLast30Days] = useState("0");
  const [hasWebsite, setHasWebsite] = useState(false);
  const [hasWhatsappBooking, setHasWhatsappBooking] = useState(false);
  const [hasSocialPresence, setHasSocialPresence] = useState(false);
  const [topCompetitorRating, setTopCompetitorRating] = useState("4.7");
  const [topCompetitorReviews, setTopCompetitorReviews] = useState("180");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<ProspectAuditsResponse>("/agency/prospect-audits");
      setData(res);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load prospecting audits.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleGenerate = async () => {
    if (businessName.trim().length < 2) {
      setError("Enter the prospect business name (at least 2 characters).");
      return;
    }
    setError(null);
    setNotice(null);
    setCreating(true);
    try {
      const res = await api<ProspectAuditsResponse & { audit: ProspectAuditItem; auditPath: string }>(
        "/agency/prospect-audits",
        {
          method: "POST",
          body: {
            businessName: businessName.trim(),
            category: category.trim() || "Local Business",
            city: city.trim() || "Indore",
            phone: phone.trim(),
            gbpClaimed,
            googleRating: Number(googleRating) || 0,
            reviewCount: Math.max(0, Math.round(Number(reviewCount) || 0)),
            repliedReviewPct: Math.max(0, Math.min(100, Math.round(Number(repliedReviewPct) || 0))),
            photoCount: Math.max(0, Math.round(Number(photoCount) || 0)),
            postsLast30Days: Math.max(0, Math.round(Number(postsLast30Days) || 0)),
            hasWebsite,
            hasWhatsappBooking,
            hasSocialPresence,
            topCompetitorRating: Number(topCompetitorRating) || 4.6,
            topCompetitorReviews: Math.max(10, Math.round(Number(topCompetitorReviews) || 120)),
          },
        },
      );
      setData(res);
      const fullUrl = `${window.location.origin}${res.auditPath}`;
      setLatestShareUrl(fullUrl);
      setLatestShareBiz(res.audit.businessName);
      setBusinessName("");
      setPhone("");
      setNotice(
        `Generated audit for ${res.audit.businessName} (Score: ${res.audit.evaluation.overallScore}/100, Grade ${res.audit.evaluation.grade}).`,
      );
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to generate prospect audit.");
    } finally {
      setCreating(false);
    }
  };

  const handleStatusChange = async (auditId: string, status: ProspectAuditStatus) => {
    setError(null);
    try {
      const res = await api<ProspectAuditsResponse>(`/agency/prospect-audits/${auditId}`, {
        method: "PATCH",
        body: { status },
      });
      setData(res);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to update status.");
    }
  };

  const handleConvertLead = async (auditId: string, name: string) => {
    setError(null);
    setNotice(null);
    try {
      const res = await api<ProspectAuditsResponse & { leadId: string }>(
        `/agency/prospect-audits/${auditId}/convert-lead`,
        { method: "POST" },
      );
      setData(res);
      setNotice(`Converted "${name}" into an active CRM Pipeline lead.`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to convert prospect to CRM lead.");
    }
  };

  const handleDelete = async (auditId: string) => {
    setError(null);
    try {
      const res = await api<ProspectAuditsResponse>(`/agency/prospect-audits/${auditId}`, {
        method: "DELETE",
      });
      setData(res);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to delete audit.");
    }
  };

  const handlePrintPdf = async (auditId: string) => {
    try {
      const token = tokenStore.get();
      const res = await apiFetch(`/api/agency/prospect-audits/${auditId}/pdf-html`, {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new Error(`PDF render failed (${res.status})`);
      const html = await res.text();
      const w = window.open("", "_blank", "noopener,noreferrer");
      if (w) {
        w.document.open();
        w.document.write(html);
        w.document.close();
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not open printable PDF report.");
    }
  };

  const exportCsv = async () => {
    try {
      const token = tokenStore.get();
      const res = await apiFetch("/api/agency/prospect-audits/export", {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const text = await res.text();
      const blob = new Blob([text], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-agency-prospect-audits.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "CSV export failed.");
    }
  };

  const copyShareUrl = async () => {
    if (!latestShareUrl) return;
    try {
      await navigator.clipboard.writeText(latestShareUrl);
      setNotice("Shareable prospect audit URL copied to clipboard.");
    } catch {
      setError("Could not copy URL automatically — please select and copy it.");
    }
  };

  if (loading && !data) {
    return <Card className="p-6 text-sm text-slate-500">Loading prospecting audit studio…</Card>;
  }

  const summary = data?.summary;
  const audits = data?.store.audits ?? [];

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

      {latestShareUrl && (
        <Card className="border-brand-200 bg-brand-50/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-brand-900">
                Instant White-Label Share Link Ready — {latestShareBiz}
              </p>
              <p className="mt-1 truncate font-mono text-xs text-slate-700">{latestShareUrl}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={copyShareUrl}>
                <Copy className="size-3.5" /> Copy Link
              </Button>
              <a
                href={latestShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ExternalLink className="size-3.5" /> Preview Report
              </a>
            </div>
          </div>
        </Card>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Prospect Audits</span>
            <SearchCheck className="size-4 text-brand-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">{summary?.totalAudits ?? 0}</p>
          <p className="mt-0.5 text-xs text-slate-500">{summary?.totalViews ?? 0} live prospect views</p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Avg Prospect Score</span>
            <FileText className="size-4 text-slate-500" />
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">{summary?.avgScore ?? 0}/100</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {summary?.highOpportunityCount ?? 0} high-opportunity pitches
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Retainer Pipeline</span>
            <TrendingUp className="size-4 text-emerald-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-emerald-700">
            {fmtInr(summary?.pipelineRetainerPaise ?? 0)}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Estimated monthly recurring value</p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Converted to CRM</span>
            <Badge color="green">{summary?.convertedCount ?? 0} Won/CRM</Badge>
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">{summary?.sharedCount ?? 0}</p>
          <p className="mt-0.5 text-xs text-slate-500">Shared or proposal sent</p>
        </Card>
      </div>

      {/* Instant Audit Generator */}
      <Card className="space-y-4 p-5">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Generate Instant White-Label Prospect Audit</h3>
          <p className="text-xs text-slate-500">
            Score any local business across 5 Local Growth pillars, size their monthly revenue lift, and generate a tokenized shareable report link in seconds.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Prospect Business Name *</label>
            <Input
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="e.g. Sharma Dental Clinic"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Category / Vertical</label>
            <Input value={category} onChange={(e) => setCategory(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">City / Area</label>
            <Input value={city} onChange={(e) => setCity(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">WhatsApp / Phone (Optional)</label>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Google Rating</label>
            <Input type="number" step="0.1" min={0} max={5} value={googleRating} onChange={(e) => setGoogleRating(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Reviews Count</label>
            <Input type="number" min={0} value={reviewCount} onChange={(e) => setReviewCount(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Reply Rate %</label>
            <Input type="number" min={0} max={100} value={repliedReviewPct} onChange={(e) => setRepliedReviewPct(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">GBP Photos</label>
            <Input type="number" min={0} value={photoCount} onChange={(e) => setPhotoCount(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Top Rival Rating</label>
            <Input type="number" step="0.1" min={0} max={5} value={topCompetitorRating} onChange={(e) => setTopCompetitorRating(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Top Rival Reviews</label>
            <Input type="number" min={10} value={topCompetitorReviews} onChange={(e) => setTopCompetitorReviews(e.target.value)} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs text-slate-700">
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={gbpClaimed} onChange={(e) => setGbpClaimed(e.target.checked)} />
            GBP Claimed
          </label>
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={hasWebsite} onChange={(e) => setHasWebsite(e.target.checked)} />
            Website / Microsite Live
          </label>
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={hasWhatsappBooking} onChange={(e) => setHasWhatsappBooking(e.target.checked)} />
            WhatsApp Instant Booking
          </label>
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={hasSocialPresence} onChange={(e) => setHasSocialPresence(e.target.checked)} />
            Active Social Channels
          </label>
          <div className="ml-auto flex items-center gap-2">
            <label className="text-xs font-medium text-slate-600">GBP Posts (30d):</label>
            <Input
              type="number"
              min={0}
              max={100}
              className="w-20"
              value={postsLast30Days}
              onChange={(e) => setPostsLast30Days(e.target.value)}
            />
          </div>
        </div>

        <div className="flex justify-end">
          <Button loading={creating} onClick={handleGenerate}>
            <SearchCheck className="size-4" /> Generate Shareable Audit Report
          </Button>
        </div>
      </Card>

      {/* Audits Table */}
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Saved Prospect Audits & Sales Pipeline</h3>
            <p className="text-xs text-slate-500">
              Track live prospect opens, print white-label A4 PDFs, and push warm prospects into your CRM pipeline.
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
                <th className="py-2 pr-3 font-semibold">Prospect</th>
                <th className="py-2 pr-3 font-semibold">Score / Grade</th>
                <th className="py-2 pr-3 font-semibold">Suggested Retainer</th>
                <th className="py-2 pr-3 font-semibold">Views</th>
                <th className="py-2 pr-3 font-semibold">Status</th>
                <th className="py-2 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {audits.map((a) => (
                <tr key={a.id}>
                  <td className="py-2.5 pr-3">
                    <p className="font-semibold text-slate-900">{a.businessName}</p>
                    <p className="text-[11px] text-slate-500">
                      {a.category} · {a.city}
                    </p>
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-3">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-slate-900">{a.evaluation.overallScore}/100</span>
                      <Badge
                        color={
                          a.evaluation.opportunityLevel === "HIGH"
                            ? "red"
                            : a.evaluation.opportunityLevel === "MEDIUM"
                              ? "amber"
                              : "green"
                        }
                      >
                        {a.evaluation.grade} · {a.evaluation.opportunityLevel}
                      </Badge>
                    </div>
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-3 font-semibold text-emerald-700">
                    {fmtInr(a.evaluation.recommendedRetainerPaise)}/mo
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-slate-700">{a.viewCount}</td>
                  <td className="whitespace-nowrap py-2.5 pr-3">
                    <select
                      value={a.status}
                      onChange={(e) => handleStatusChange(a.id, e.target.value as ProspectAuditStatus)}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800"
                    >
                      <option value="DRAFT">Draft</option>
                      <option value="SHARED">Shared</option>
                      <option value="PROPOSAL_SENT">Proposal Sent</option>
                      <option value="CONVERTED">Converted</option>
                      <option value="ARCHIVED">Archived</option>
                    </select>
                  </td>
                  <td className="whitespace-nowrap py-2.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Button size="sm" variant="secondary" onClick={() => handlePrintPdf(a.id)}>
                        <Printer className="size-3.5" /> PDF
                      </Button>
                      {!a.convertedLeadId && (
                        <Button size="sm" variant="secondary" onClick={() => handleConvertLead(a.id, a.businessName)}>
                          <UserPlus className="size-3.5" /> CRM
                        </Button>
                      )}
                      <Button size="sm" variant="secondary" onClick={() => handleDelete(a.id)}>
                        <Trash2 className="size-3.5 text-rose-600" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {audits.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    No prospecting audits generated yet. Use the form above to pitch your next local business client.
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
