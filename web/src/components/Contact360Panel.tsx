import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  Download,
  FileText,
  HeartHandshake,
  IndianRupee,
  Link2,
  MessageCircle,
  ShoppingBag,
  UserCheck,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api, post, apiFetch } from "../lib/api";
import { useAuth } from "../lib/auth";
import { tr } from "../lib/i18n";
import { Badge, Button, Card, Spinner, errorText, useToast } from "./ui";

interface Contact360TimelineEvent {
  id: string;
  category: "CRM" | "INVOICE" | "ORDER" | "KHATA" | "MESSAGE";
  type: string;
  title: string;
  subtitle: string | null;
  amountPaise: number | null;
  status: string | null;
  timestamp: string;
}

interface Contact360Profile {
  displayName: string;
  phone: string | null;
  email: string | null;
  company: string | null;
  address: string | null;
  gstin: string | null;
  isLinkedCustomer: boolean;
  customerId: string | null;
  tags: string[];
  tier: "CHAMPION" | "LOYAL" | "ACTIVE" | "AT_RISK" | "PROSPECT";
  healthScore: number;
  metrics: {
    lifetimeBilledPaise: number;
    paidBilledPaise: number;
    orderRevenuePaise: number;
    openPipelinePaise: number;
    wonDealsPaise: number;
    khataBalancePaise: number;
    totalDeals: number;
    openDeals: number;
    wonDeals: number;
    invoiceCount: number;
    orderCount: number;
    messageCount: number;
    activityCount: number;
  };
  lastInteractionAt: string | null;
  timeline: Contact360TimelineEvent[];
}

interface Contact360Response {
  profile: Contact360Profile;
  leads: Array<{
    id: string;
    name: string;
    status: string;
    estimatedValuePaise: number;
    stage: { name: string; color: string };
  }>;
}

function formatInr(paise: number): string {
  return `₹${Math.round((paise || 0) / 100).toLocaleString("en-IN")}`;
}

function tierColor(tier: Contact360Profile["tier"]): "green" | "brand" | "blue" | "red" | "amber" {
  if (tier === "CHAMPION") return "green";
  if (tier === "LOYAL") return "brand";
  if (tier === "ACTIVE") return "blue";
  if (tier === "AT_RISK") return "red";
  return "amber";
}

export function Contact360Panel({
  contactId,
  leadIdForLinking,
}: {
  contactId: string;
  leadIdForLinking?: string;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const { can } = useAuth();
  const canWrite = can("workspace.operations.write");
  const [catFilter, setCatFilter] = useState<string>("ALL");

  const { data, isLoading } = useQuery({
    queryKey: ["contact-360", contactId],
    queryFn: () => api<Contact360Response>(`/crm/contacts/${contactId}/360`),
    enabled: Boolean(contactId),
  });

  const linkCustomer = useMutation({
    mutationFn: (lid: string) => post<{ createdNew: boolean }>(`/crm/leads/${lid}/link-customer`, {}),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["contact-360", contactId] });
      qc.invalidateQueries({ queryKey: ["crm-bootstrap"] });
      qc.invalidateQueries({ queryKey: ["crm-board"] });
      qc.invalidateQueries({ queryKey: ["customers"] });
      toast(res.createdNew ? tr("Customer record created & linked") : tr("Linked to existing Customer"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const handleExport = async () => {
    try {
      const res = await apiFetch(`/api/crm/contacts/${contactId}/360/export`, { credentials: "include" });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-contact-360-timeline.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  if (isLoading || !data) return <Spinner />;

  const { profile, leads } = data;
  const filteredTimeline = profile.timeline.filter((e) => catFilter === "ALL" || e.category === catFilter);

  return (
    <div className="space-y-4">
      {/* Identity & Relationship Health Header */}
      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-slate-900">{profile.displayName}</h3>
              <Badge color={tierColor(profile.tier)}>{profile.tier}</Badge>
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                <HeartHandshake className="size-3.5 text-brand-600" /> {tr("Health")} {profile.healthScore}/100
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {profile.phone ?? tr("No mobile")}
              {profile.email ? ` · ${profile.email}` : ""}
              {profile.company ? ` · ${profile.company}` : ""}
              {profile.gstin ? ` · GSTIN ${profile.gstin}` : ""}
            </p>
            {profile.tags.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {profile.tags.map((t) => (
                  <Badge key={t} color="slate">
                    #{t}
                  </Badge>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {profile.phone && (
              <a
                href={`https://wa.me/${profile.phone.replace(/\D/g, "")}`}
                target="_blank"
                rel="noreferrer"
              >
                <Button variant="whatsapp" size="sm">
                  <MessageCircle className="size-3.5" /> WhatsApp
                </Button>
              </a>
            )}
            {profile.customerId ? (
              <Link to={`/khata/${profile.customerId}`}>
                <Button variant="secondary" size="sm">
                  <UserCheck className="size-3.5" /> {tr("Open Khata")}
                </Button>
              </Link>
            ) : (
              canWrite &&
              leadIdForLinking && (
                <Button
                  variant="secondary"
                  size="sm"
                  loading={linkCustomer.isPending}
                  onClick={() => linkCustomer.mutate(leadIdForLinking)}
                >
                  <Link2 className="size-3.5" /> {tr("Link / Create Customer")}
                </Button>
              )
            )}
            <Button variant="ghost" size="sm" onClick={handleExport}>
              <Download className="size-3.5" /> CSV
            </Button>
          </div>
        </div>
      </Card>

      {/* Financial & Pipeline 360 KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{tr("Lifetime Billed")}</span>
            <FileText className="size-4 text-brand-600" />
          </div>
          <p className="mt-1 text-lg font-bold text-slate-900">{formatInr(profile.metrics.lifetimeBilledPaise)}</p>
          <p className="text-[11px] text-slate-500">
            {profile.metrics.invoiceCount} {tr("invoices")} · {formatInr(profile.metrics.paidBilledPaise)} {tr("paid")}
          </p>
        </Card>

        <Card className="p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{tr("Store Orders")}</span>
            <ShoppingBag className="size-4 text-indigo-600" />
          </div>
          <p className="mt-1 text-lg font-bold text-slate-900">{formatInr(profile.metrics.orderRevenuePaise)}</p>
          <p className="text-[11px] text-slate-500">
            {profile.metrics.orderCount} {tr("orders placed")}
          </p>
        </Card>

        <Card className="p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{tr("CRM Pipeline")}</span>
            <Activity className="size-4 text-emerald-600" />
          </div>
          <p className="mt-1 text-lg font-bold text-slate-900">{formatInr(profile.metrics.openPipelinePaise)}</p>
          <p className="text-[11px] text-slate-500">
            {profile.metrics.openDeals} {tr("open")} · {profile.metrics.wonDeals} {tr("won")}
          </p>
        </Card>

        <Card className="p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{tr("Khata Balance")}</span>
            <IndianRupee className="size-4 text-amber-600" />
          </div>
          <p
            className={`mt-1 text-lg font-bold ${
              profile.metrics.khataBalancePaise > 0
                ? "text-emerald-700"
                : profile.metrics.khataBalancePaise < 0
                ? "text-rose-600"
                : "text-slate-900"
            }`}
          >
            {formatInr(Math.abs(profile.metrics.khataBalancePaise))}
          </p>
          <p className="text-[11px] text-slate-500">
            {profile.metrics.khataBalancePaise > 0
              ? tr("Receivable")
              : profile.metrics.khataBalancePaise < 0
              ? tr("Payable")
              : tr("Settled")}
          </p>
        </Card>
      </div>

      {/* Linked CRM Deals */}
      {leads.length > 0 && (
        <Card className="p-4">
          <p className="mb-2 text-xs font-semibold uppercase text-slate-500">{tr("CRM Deals")}</p>
          <div className="flex flex-wrap gap-2">
            {leads.map((l) => (
              <div
                key={l.id}
                className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
              >
                <span className="size-2 rounded-full" style={{ backgroundColor: l.stage.color }} />
                <span className="font-semibold text-slate-900">{l.name}</span>
                <span className="text-slate-500">{l.stage.name}</span>
                <span className="font-bold text-slate-800">{formatInr(l.estimatedValuePaise)}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Unified Chronological Timeline */}
      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase text-slate-500">
            {tr("Unified Timeline")} ({filteredTimeline.length})
          </p>
          <div className="flex flex-wrap gap-1">
            {(
              [
                ["ALL", tr("All")],
                ["CRM", tr("CRM")],
                ["INVOICE", tr("Bills")],
                ["ORDER", tr("Orders")],
                ["KHATA", tr("Khata")],
                ["MESSAGE", tr("Messages")],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setCatFilter(k)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                  catFilter === k
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredTimeline.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">{tr("No interactions recorded yet")}</p>
        ) : (
          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {filteredTimeline.map((ev) => (
              <div
                key={ev.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Badge color="brand">{ev.category}</Badge>
                    <span className="font-semibold text-slate-900">{ev.title}</span>
                  </div>
                  {ev.subtitle && <p className="mt-0.5 truncate text-slate-600">{ev.subtitle}</p>}
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {new Date(ev.timestamp).toLocaleString("en-IN")}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  {ev.amountPaise !== null && (
                    <p className="font-bold text-slate-900">{formatInr(ev.amountPaise)}</p>
                  )}
                  {ev.status && <span className="text-[11px] font-medium text-slate-500">{ev.status}</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
