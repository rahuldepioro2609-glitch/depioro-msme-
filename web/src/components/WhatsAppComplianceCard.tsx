import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  Clock,
  Download,
  Filter,
  Plus,
  RotateCcw,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useState } from "react";
import { api, del, post, put, tokenStore, apiFetch } from "../lib/api";
import { Badge, Button, Card, Field, Input, Select, Spinner, errorText, useToast } from "./ui";

interface CompliancePayload {
  policy: {
    enforceOptOut: boolean;
    enforceQuietHoursIst: boolean;
    quietStartHourIst: number;
    quietEndHourIst: number;
    maxMessagesPerCustomerPerWeek: number;
    batchSize: number;
    batchDelaySeconds: number;
  };
  quietHours: {
    inQuietHours: boolean;
    currentIstHour: number;
    currentIstLabel: string;
    windowLabel: string;
    nextAllowedIso: string | null;
  };
  complianceScore: number;
  optOutCount: number;
  optOuts: Array<{
    phone: string;
    reason: string;
    source: string;
    optedOutAt: string;
  }>;
}

interface SegmentPreviewPayload {
  counts: {
    totalCustomers: number;
    matchedSegment: number;
    eligible: number;
    suppressedOptOut: number;
    suppressedFreqCap: number;
    missingPhone: number;
  };
  pacing: {
    batchSize: number;
    batchDelaySeconds: number;
    totalBatches: number;
    estimatedDurationSeconds: number;
    quietHours: CompliancePayload["quietHours"];
  };
  complianceScore: number;
  sampleRecipients: Array<{
    id: string;
    name: string;
    phone: string;
    balance: number;
    totalSpent: number;
    recentMessages7d: number;
  }>;
}

export function WhatsAppComplianceCard() {
  const qc = useQueryClient();
  const toast = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ["whatsapp-compliance"],
    queryFn: () => api<CompliancePayload>("/whatsapp/compliance"),
  });
  const { data: tags } = useQuery({
    queryKey: ["tags"],
    queryFn: () => api<string[]>("/customers/tags"),
  });

  const [segBase, setSegBase] = useState<"ALL" | "DUE" | "TAG" | "HIGH_VALUE" | "NEW_30D" | "INACTIVE_60D">("ALL");
  const [segTag, setSegTag] = useState("");
  const [minSpendRs, setMinSpendRs] = useState("2000");
  const [suppressPhone, setSuppressPhone] = useState("");
  const [preview, setPreview] = useState<SegmentPreviewPayload | null>(null);

  const [quietStart, setQuietStart] = useState<number | null>(null);
  const [quietEnd, setQuietEnd] = useState<number | null>(null);
  const [freqCap, setFreqCap] = useState<number | null>(null);
  const [batchSize, setBatchSize] = useState<number | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: ["whatsapp-compliance"] });

  const savePolicy = useMutation({
    mutationFn: (patchObj: Partial<CompliancePayload["policy"]>) => put("/whatsapp/compliance/policy", patchObj),
    onSuccess: () => {
      toast("Broadcast compliance policy saved", "success");
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const addOptOut = useMutation({
    mutationFn: () => post("/whatsapp/compliance/opt-outs", { phone: suppressPhone }),
    onSuccess: () => {
      toast("Number added to opt-out suppression list", "success");
      setSuppressPhone("");
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const removeOptOut = useMutation({
    mutationFn: (phone: string) => del(`/whatsapp/compliance/opt-outs/${encodeURIComponent(phone)}`),
    onSuccess: () => {
      toast("Number re-subscribed", "success");
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const runPreview = useMutation({
    mutationFn: () =>
      post<SegmentPreviewPayload>("/whatsapp/compliance/segment-preview", {
        base: segBase,
        ...(segBase === "TAG" ? { tag: segTag } : {}),
        ...(segBase === "HIGH_VALUE" ? { minSpendPaise: Math.max(0, Math.round(Number(minSpendRs || 0) * 100)) } : {}),
      }),
    onSuccess: (res) => setPreview(res),
    onError: (e) => toast(errorText(e), "error"),
  });

  const exportCsv = async () => {
    try {
      const token = tokenStore.get();
      const res = await apiFetch("/api/whatsapp/compliance/opt-outs/export", {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-whatsapp-opt-outs.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  if (isLoading) return <Spinner />;

  const policy = data?.policy;
  const qh = data?.quietHours;
  const effStart = quietStart ?? policy?.quietStartHourIst ?? 21;
  const effEnd = quietEnd ?? policy?.quietEndHourIst ?? 9;
  const effFreq = freqCap ?? policy?.maxMessagesPerCustomerPerWeek ?? 3;
  const effBatch = batchSize ?? policy?.batchSize ?? 50;

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-[#10172D]">Broadcast Compliance &amp; IST Quiet-Hours Pacing</h2>
              <Badge color={(data?.complianceScore ?? 0) >= 85 ? "green" : "amber"}>
                <ShieldCheck className="mr-1 inline size-3" /> Score: {data?.complianceScore ?? 0}/100
              </Badge>
              <Badge color={qh?.inQuietHours ? "amber" : "green"}>
                <Clock className="mr-1 inline size-3" /> {qh?.inQuietHours ? `Quiet Hours (${qh.currentIstLabel})` : `Active Window (${qh?.currentIstLabel ?? "IST"})`}
              </Badge>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Quiet window: {qh?.windowLabel} · Weekly cap: {policy?.maxMessagesPerCustomerPerWeek ?? 3} msgs/customer · Batch pacing: {policy?.batchSize ?? 50}/batch ({policy?.batchDelaySeconds ?? 15}s delay)
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => savePolicy.mutate({ enforceQuietHoursIst: !policy?.enforceQuietHoursIst })}
            >
              {policy?.enforceQuietHoursIst ? "Pause Quiet Hours" : "Enable Quiet Hours"}
            </Button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          <Field label="Quiet Start (IST Hour)">
            <Input
              type="number"
              min={0}
              max={23}
              value={effStart}
              onChange={(e) => setQuietStart(Number(e.target.value))}
            />
          </Field>
          <Field label="Quiet End (IST Hour)">
            <Input
              type="number"
              min={0}
              max={23}
              value={effEnd}
              onChange={(e) => setQuietEnd(Number(e.target.value))}
            />
          </Field>
          <Field label="Max Msgs / Customer / 7d">
            <Input
              type="number"
              min={1}
              max={20}
              value={effFreq}
              onChange={(e) => setFreqCap(Number(e.target.value))}
            />
          </Field>
          <Field label="Batch Size (10–500)">
            <Input
              type="number"
              min={10}
              max={500}
              value={effBatch}
              onChange={(e) => setBatchSize(Number(e.target.value))}
            />
          </Field>
        </div>
        <div className="mt-3 flex justify-end">
          <Button
            size="sm"
            onClick={() =>
              savePolicy.mutate({
                quietStartHourIst: effStart,
                quietEndHourIst: effEnd,
                maxMessagesPerCustomerPerWeek: effFreq,
                batchSize: effBatch,
              })
            }
            loading={savePolicy.isPending}
          >
            Save Compliance Rules
          </Button>
        </div>
      </Card>

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#10172D]">Smart Broadcast Segment Evaluator</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Preview exact eligible reach after automatic STOP opt-out exclusion and 7-day frequency capping.
            </p>
          </div>
          <Button size="sm" onClick={() => runPreview.mutate()} loading={runPreview.isPending}>
            <Filter className="size-3.5" /> Evaluate Segment
          </Button>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Field label="Audience Segment">
            <Select
              value={segBase}
              onChange={(e) =>
                setSegBase(e.target.value as "ALL" | "DUE" | "TAG" | "HIGH_VALUE" | "NEW_30D" | "INACTIVE_60D")
              }
            >
              <option value="ALL">All Customers</option>
              <option value="DUE">Customers with Pending Dues</option>
              <option value="HIGH_VALUE">High-Value Buyers (Min Spend)</option>
              <option value="NEW_30D">New Customers (Last 30 Days)</option>
              <option value="INACTIVE_60D">Win-Back Inactive (60+ Days)</option>
              <option value="TAG">Specific Customer Tag</option>
            </Select>
          </Field>
          {segBase === "TAG" && (
            <Field label="Customer Tag">
              <Select value={segTag} onChange={(e) => setSegTag(e.target.value)}>
                <option value="">Select tag</option>
                {(tags ?? []).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {segBase === "HIGH_VALUE" && (
            <Field label="Minimum Spend (₹)">
              <Input type="number" min={0} value={minSpendRs} onChange={(e) => setMinSpendRs(e.target.value)} />
            </Field>
          )}
        </div>

        {preview && (
          <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="grid gap-2.5 sm:grid-cols-4">
              <div className="rounded-lg bg-white p-2.5 ring-1 ring-slate-200">
                <p className="text-[11px] text-slate-500">Eligible to Send</p>
                <p className="text-lg font-bold text-emerald-700">{preview.counts.eligible}</p>
              </div>
              <div className="rounded-lg bg-white p-2.5 ring-1 ring-slate-200">
                <p className="text-[11px] text-slate-500">Suppressed (Opt-Out)</p>
                <p className="text-lg font-bold text-red-600">{preview.counts.suppressedOptOut}</p>
              </div>
              <div className="rounded-lg bg-white p-2.5 ring-1 ring-slate-200">
                <p className="text-[11px] text-slate-500">Frequency Capped (7d)</p>
                <p className="text-lg font-bold text-amber-700">{preview.counts.suppressedFreqCap}</p>
              </div>
              <div className="rounded-lg bg-white p-2.5 ring-1 ring-slate-200">
                <p className="text-[11px] text-slate-500">Pacing Plan</p>
                <p className="text-sm font-bold text-[#10172D]">
                  {preview.pacing.totalBatches} batch{preview.pacing.totalBatches === 1 ? "" : "es"} (~{Math.ceil(preview.pacing.estimatedDurationSeconds / 60)}m)
                </p>
              </div>
            </div>
            {preview.sampleRecipients.length > 0 && (
              <div className="space-y-1">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                  <Users className="size-3.5" /> Sample Eligible Recipients ({preview.sampleRecipients.length})
                </p>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {preview.sampleRecipients.slice(0, 6).map((r) => (
                    <div key={r.id} className="flex items-center justify-between rounded-lg bg-white px-3 py-1.5 text-xs ring-1 ring-slate-200">
                      <span className="font-medium text-[#10172D]">{r.name}</span>
                      <span className="text-slate-500">{r.phone}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Card>

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#10172D]">Opt-Out Suppression Registry (STOP / START)</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {data?.optOutCount ?? 0} suppressed contact{(data?.optOutCount ?? 0) === 1 ? "" : "s"} · Auto-updated when customers reply STOP or START
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={exportCsv}>
            <Download className="size-3.5" /> Export CSV
          </Button>
        </div>

        <div className="mt-3 flex gap-2">
          <Input
            value={suppressPhone}
            onChange={(e) => setSuppressPhone(e.target.value)}
            placeholder="Suppress 10-digit Indian phone number..."
            className="max-w-xs text-xs"
          />
          <Button
            size="sm"
            variant="secondary"
            onClick={() => addOptOut.mutate()}
            loading={addOptOut.isPending}
            disabled={suppressPhone.trim().length < 10}
          >
            <Plus className="size-3.5" /> Add Opt-Out
          </Button>
        </div>

        {!data?.optOuts.length ? (
          <p className="mt-3 text-xs text-slate-500">No opted-out contacts yet.</p>
        ) : (
          <div className="mt-3 space-y-1.5">
            {data.optOuts.map((o) => (
              <div key={o.phone} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs">
                <div className="flex items-center gap-2">
                  <Ban className="size-3.5 text-red-500" />
                  <span className="font-semibold text-[#10172D]">{o.phone}</span>
                  <Badge color="slate">{o.reason}</Badge>
                  <span className="text-slate-400">via {o.source}</span>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => removeOptOut.mutate(o.phone)}
                  loading={removeOptOut.isPending && removeOptOut.variables === o.phone}
                >
                  <RotateCcw className="size-3" /> Re-subscribe
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
