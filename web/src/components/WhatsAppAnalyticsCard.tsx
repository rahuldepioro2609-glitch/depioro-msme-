import { useQuery } from "@tanstack/react-query";
import { BarChart3, Download, IndianRupee, MessageSquare, Sparkles, TrendingUp } from "lucide-react";
import { useState } from "react";
import { api, downloadFromApi } from "../lib/api";
import { dateIN } from "../lib/format";
import { tr } from "../lib/i18n";
import { Badge, Card, Spinner, cx } from "./ui";

interface AnalyticsReport {
  days: number;
  summary: {
    totalOutbound: number;
    deliveredCount: number;
    readCount: number;
    failedCount: number;
    inboundReplies: number;
    deliveryRatePct: number;
    readRatePct: number;
    replyRatePct: number;
    automatedSharePct: number;
    estimatedSpendPaise: number;
    attributedOrdersCount: number;
    attributedRevenuePaise: number;
    roiMultiple: number;
    outboundDeltaPct: number | null;
    revenueDeltaPct: number | null;
  };
  funnel: { stage: string; count: number; ratePct: number }[];
  byChannel: {
    channel: string;
    sent: number;
    delivered: number;
    read: number;
    failed: number;
    deliveryRatePct: number;
    estimatedSpendPaise: number;
  }[];
  byKind: { kind: string; total: number; sent: number; failed: number }[];
  campaignRoi: {
    id: string;
    name: string;
    channel: string;
    sentCount: number;
    failedCount: number;
    estimatedCostPaise: number;
    attributedOrders: number;
    attributedRevenuePaise: number;
    roiMultiple: number;
    sentAt: string | null;
  }[];
  dailySeries: { dateIst: string; outbound: number; inbound: number; failed: number }[];
  insights: string[];
}

function fmtInr(paise: number) {
  return `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;
}

export function WhatsAppAnalyticsCard() {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const { data, isLoading } = useQuery({
    queryKey: ["whatsapp-analytics", days],
    queryFn: () => api<AnalyticsReport>(`/whatsapp/analytics?days=${days}`),
  });

  if (isLoading) return <Spinner />;
  if (!data) return null;

  const maxDaily = Math.max(1, ...data.dailySeries.map((d) => d.outbound + d.inbound));

  return (
    <div className="space-y-4">
      {/* Window Selector & Export */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
          {([7, 30, 90] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={cx(
                "rounded-lg px-3 py-1.5 transition",
                days === d ? "bg-white text-[#7657F6] shadow-sm" : "text-slate-600",
              )}
            >
              {d} {tr("Days")}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => void downloadFromApi(`/api/whatsapp/analytics/export?days=${days}`)} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
          <Download className="size-3.5" /> {tr("Export Analytics CSV")}
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">{tr("Outbound Messages")}</p>
            <MessageSquare className="size-4 text-indigo-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-[#10172D]">{data.summary.totalOutbound}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {data.summary.deliveryRatePct}% {tr("delivered")} · {data.summary.automatedSharePct}% {tr("automated")}
          </p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">{tr("Read & Reply Rate")}</p>
            <BarChart3 className="size-4 text-emerald-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{data.summary.replyRatePct}%</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {data.summary.inboundReplies} {tr("replies")} · {data.summary.readRatePct}% {tr("read")}
          </p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">{tr("Attributed Revenue")}</p>
            <IndianRupee className="size-4 text-emerald-600" />
          </div>
          <p className="mt-1 text-2xl font-bold text-[#10172D]">{fmtInr(data.summary.attributedRevenuePaise)}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {data.summary.attributedOrdersCount} {tr("orders from contacted buyers")}
          </p>
        </Card>
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">{tr("Messaging ROI")}</p>
            <TrendingUp className="size-4 text-[#7657F6]" />
          </div>
          <p className="mt-1 text-2xl font-bold text-[#7657F6]">{data.summary.roiMultiple}x</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {tr("Est. spend")}: {fmtInr(data.summary.estimatedSpendPaise)}
          </p>
        </Card>
      </div>

      {/* Delivery Funnel + Daily IST Activity */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3 p-4">
          <h3 className="text-sm font-semibold text-[#10172D]">{tr("Delivery, Read & Conversion Funnel")}</h3>
          <div className="space-y-2.5">
            {data.funnel.map((step) => (
              <div key={step.stage} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">{step.stage}</span>
                  <span className="font-semibold text-[#10172D]">
                    {step.count} <span className="text-slate-400">({step.ratePct}%)</span>
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-[#7657F6]"
                    style={{ width: `${Math.max(4, Math.min(100, step.ratePct))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-xl bg-indigo-50/70 p-3 text-xs text-indigo-950">
            <p className="mb-1 flex items-center gap-1.5 font-semibold">
              <Sparkles className="size-3.5 text-[#7657F6]" /> {tr("Key Takeaways")}
            </p>
            <ul className="list-disc space-y-1 pl-4">
              {data.insights.map((ins, i) => (
                <li key={i}>{ins}</li>
              ))}
            </ul>
          </div>
        </Card>

        <Card className="space-y-3 p-4">
          <h3 className="text-sm font-semibold text-[#10172D]">{tr("Daily Messaging Volume (IST)")}</h3>
          {data.dailySeries.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500">
              {tr("No messaging activity recorded in the selected window.")}
            </p>
          ) : (
            <div className="flex h-44 items-end gap-1.5 overflow-x-auto pt-4">
              {data.dailySeries.slice(-14).map((d) => {
                const total = d.outbound + d.inbound;
                const heightPct = Math.max(8, Math.round((total / maxDaily) * 100));
                return (
                  <div key={d.dateIst} className="flex min-w-[26px] flex-1 flex-col items-center gap-1">
                    <span className="text-[10px] font-medium text-slate-500">{total}</span>
                    <div
                      className="w-full rounded-t-md bg-emerald-500/85"
                      style={{ height: `${heightPct}%` }}
                      title={`${d.dateIst}: ${d.outbound} outbound, ${d.inbound} inbound, ${d.failed} failed`}
                    />
                    <span className="text-[10px] text-slate-400">{d.dateIst.slice(5)}</span>
                  </div>
                );
              })}
            </div>
          )}

          <div className="grid gap-2 pt-2 sm:grid-cols-3">
            {data.byChannel.map((c) => (
              <div key={c.channel} className="rounded-xl border border-slate-200 p-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#10172D]">{c.channel}</span>
                  <Badge color={c.deliveryRatePct >= 90 ? "green" : "amber"}>{c.deliveryRatePct}%</Badge>
                </div>
                <p className="mt-1 text-slate-500">
                  {c.sent} {tr("sent")} · {c.failed} {tr("failed")}
                </p>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Campaign ROI Table */}
      <Card className="p-4">
        <h4 className="mb-3 text-sm font-semibold text-[#10172D]">{tr("Broadcast Campaign ROI Attribution")}</h4>
        {data.campaignRoi.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            {tr("Send a WhatsApp or Voice campaign to track attributed orders and revenue ROI.")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500">
                  <th className="py-2 pr-3 font-medium">{tr("Campaign")}</th>
                  <th className="py-2 pr-3 font-medium">{tr("Channel")}</th>
                  <th className="py-2 pr-3 font-medium">{tr("Sent")}</th>
                  <th className="py-2 pr-3 font-medium">{tr("Est. Cost")}</th>
                  <th className="py-2 pr-3 font-medium">{tr("Orders")}</th>
                  <th className="py-2 pr-3 font-medium">{tr("Revenue")}</th>
                  <th className="py-2 pr-3 font-medium">{tr("ROI")}</th>
                  <th className="py-2 font-medium">{tr("Sent On")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.campaignRoi.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2 pr-3 font-medium text-[#10172D]">{c.name}</td>
                    <td className="py-2 pr-3">
                      <Badge color="slate">{c.channel}</Badge>
                    </td>
                    <td className="py-2 pr-3 text-slate-700">{c.sentCount}</td>
                    <td className="py-2 pr-3 text-slate-600">{fmtInr(c.estimatedCostPaise)}</td>
                    <td className="py-2 pr-3 font-semibold text-slate-700">{c.attributedOrders}</td>
                    <td className="py-2 pr-3 font-semibold text-emerald-700">{fmtInr(c.attributedRevenuePaise)}</td>
                    <td className="py-2 pr-3">
                      <Badge color={c.roiMultiple >= 2 ? "green" : "gray"}>{c.roiMultiple}x</Badge>
                    </td>
                    <td className="whitespace-nowrap py-2 text-slate-500">
                      {c.sentAt ? dateIN(c.sentAt) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
