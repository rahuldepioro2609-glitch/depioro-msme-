import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Download,
  FileText,
  Mail,
  MessageCircle,
  Printer,
  Send,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Button, Card, Spinner, errorText, useToast } from "./ui";
import { api, post, put, downloadFromApi, openHtmlFromApi } from "../lib/api";

interface ExecReportDeliveryRecord {
  id: string;
  sentAt: string;
  cadence: "WEEKLY" | "MONTHLY";
  windowDays: 7 | 30 | 90;
  overallScore: number;
  grade: string;
  channels: string[];
  emailsSent: number;
  whatsappsSent: number;
  triggeredBy: "MANUAL" | "SCHEDULED";
}

interface ExecReportsResponse {
  config: {
    enabled: boolean;
    cadence: "WEEKLY" | "MONTHLY";
    weeklyDay: "MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN";
    monthlyDay: number;
    language: "ENGLISH" | "HINGLISH";
    emailRecipients: string[];
    whatsappRecipients: string[];
    whiteLabelName: string;
    accentHex: string;
    hideDepioroBranding: boolean;
    lastSentAt: string | null;
  };
  whatsappPreview: string;
  history: ExecReportDeliveryRecord[];
}

export function ExecutiveReportsCard() {
  const qc = useQueryClient();
  const toast = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ["agent-exec-reports"],
    queryFn: () => api<ExecReportsResponse>("/agents/reports/config"),
  });

  const [enabled, setEnabled] = useState(true);
  const [cadence, setCadence] = useState<"WEEKLY" | "MONTHLY">("WEEKLY");
  const [weeklyDay, setWeeklyDay] = useState<"MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN">("MON");
  const [monthlyDay, setMonthlyDay] = useState(1);
  const [language, setLanguage] = useState<"ENGLISH" | "HINGLISH">("HINGLISH");
  const [emailsInput, setEmailsInput] = useState("");
  const [phonesInput, setPhonesInput] = useState("");
  const [whiteLabelName, setWhiteLabelName] = useState("");
  const [accentHex, setAccentHex] = useState("#7657F6");
  const [hideDepioroBranding, setHideDepioroBranding] = useState(false);

  useEffect(() => {
    if (!data) return;
    setEnabled(data.config.enabled);
    setCadence(data.config.cadence);
    setWeeklyDay(data.config.weeklyDay);
    setMonthlyDay(data.config.monthlyDay);
    setLanguage(data.config.language);
    setEmailsInput(data.config.emailRecipients.join(", "));
    setPhonesInput(data.config.whatsappRecipients.join(", "));
    setWhiteLabelName(data.config.whiteLabelName);
    setAccentHex(data.config.accentHex);
    setHideDepioroBranding(data.config.hideDepioroBranding);
  }, [data]);

  const saveConfig = useMutation({
    mutationFn: () =>
      put("/agents/reports/config", {
        enabled,
        cadence,
        weeklyDay,
        monthlyDay,
        language,
        emailRecipients: emailsInput
          .split(/[,\n]/)
          .map((s) => s.trim())
          .filter(Boolean),
        whatsappRecipients: phonesInput
          .split(/[,\n]/)
          .map((s) => s.trim())
          .filter(Boolean),
        whiteLabelName,
        accentHex,
        hideDepioroBranding,
      }),
    onSuccess: () => {
      toast("Executive report schedule & white-label settings saved.");
      qc.invalidateQueries({ queryKey: ["agent-exec-reports"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const sendNow = useMutation({
    mutationFn: () =>
      post<{ emailsSent: number; whatsappsSent: number }>("/agents/reports/send-now", {
        windowDays: cadence === "WEEKLY" ? 7 : 30,
      }),
    onSuccess: (res) => {
      toast(`Executive brief dispatched: ${res.emailsSent} email(s), ${res.whatsappsSent} WhatsApp(s).`);
      qc.invalidateQueries({ queryKey: ["agent-exec-reports"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (isLoading || !data) {
    return (
      <Card className="flex min-h-[260px] items-center justify-center p-6">
        <Spinner />
      </Card>
    );
  }

  const windowDays = cadence === "WEEKLY" ? 7 : 30;

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <FileText className="size-4 text-brand-600" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Automated Weekly / Monthly Executive Reports (PDF, Email &amp; WhatsApp)
              </h3>
              <p className="text-xs text-slate-500">
                Schedule white-label executive digests to owners, partners, or agency clients.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void openHtmlFromApi(`/api/agents/reports/pdf-html?days=${windowDays}`)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
              <Printer className="size-3.5" /> Print / Save PDF
            </button>
            <Button size="sm" variant="secondary" onClick={() => saveConfig.mutate()} loading={saveConfig.isPending}>
              <ShieldCheck className="size-3.5" /> Save Schedule
            </Button>
            <Button size="sm" onClick={() => sendNow.mutate()} loading={sendNow.isPending}>
              <Send className="size-3.5" /> Dispatch Now
            </Button>
          </div>
        </div>

        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <div>
            <label className="text-xs font-medium text-slate-700">Cadence</label>
            <select
              value={cadence}
              onChange={(e) => setCadence(e.target.value as "WEEKLY" | "MONTHLY")}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            >
              <option value="WEEKLY">Weekly (7-Day Brief)</option>
              <option value="MONTHLY">Monthly (30-Day Brief)</option>
            </select>
          </div>

          {cadence === "WEEKLY" ? (
            <div>
              <label className="text-xs font-medium text-slate-700">Delivery Day</label>
              <select
                value={weeklyDay}
                onChange={(e) =>
                  setWeeklyDay(e.target.value as "MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN")
                }
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              >
                {["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="text-xs font-medium text-slate-700">Day of Month (1–28)</label>
              <input
                type="number"
                min={1}
                max={28}
                value={monthlyDay}
                onChange={(e) => setMonthlyDay(Math.max(1, Math.min(28, Number(e.target.value) || 1)))}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
          )}

          <div>
            <label className="text-xs font-medium text-slate-700">Digest Language</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as "ENGLISH" | "HINGLISH")}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            >
              <option value="HINGLISH">Hinglish</option>
              <option value="ENGLISH">English</option>
            </select>
          </div>

          <div>
            <label className="flex items-center gap-1 text-xs font-medium text-slate-700">
              <Mail className="size-3.5 text-slate-400" /> Email Recipients (comma-separated, max 5)
            </label>
            <input
              value={emailsInput}
              onChange={(e) => setEmailsInput(e.target.value)}
              placeholder="owner@shop.in, partner@shop.in"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="flex items-center gap-1 text-xs font-medium text-slate-700">
              <MessageCircle className="size-3.5 text-slate-400" /> WhatsApp Recipients (10-digit or +91, max 5)
            </label>
            <input
              value={phonesInput}
              onChange={(e) => setPhonesInput(e.target.value)}
              placeholder="9876543210, +919826012345"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-slate-700">White-Label Header Name</label>
            <input
              value={whiteLabelName}
              onChange={(e) => setWhiteLabelName(e.target.value)}
              placeholder="DEPIORO AI Executive Brief"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-4 rounded-lg bg-slate-50 px-3 py-2 text-xs">
          <label className="flex items-center gap-2 font-medium text-slate-700">
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            Auto-Schedule Enabled
          </label>
          <label className="flex items-center gap-2 font-medium text-slate-700">
            <input
              type="checkbox"
              checked={hideDepioroBranding}
              onChange={(e) => setHideDepioroBranding(e.target.checked)}
            />
            Hide DEPIORO Footer Branding
          </label>
          <label className="flex items-center gap-2 font-medium text-slate-700">
            Accent Color:
            <input
              type="color"
              value={accentHex}
              onChange={(e) => setAccentHex(e.target.value)}
              className="h-6 w-8 cursor-pointer rounded border border-slate-200"
            />
          </label>
        </div>
      </Card>

      {/* Live WhatsApp Digest Preview + Delivery History */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h4 className="text-sm font-semibold text-slate-900">WhatsApp Executive Digest Preview</h4>
          <p className="text-xs text-slate-500">Live message formatted from your current Executive BI metrics</p>
          <pre className="mt-3 whitespace-pre-wrap rounded-xl bg-emerald-50/70 p-3 text-xs font-sans text-slate-800">
            {data.whatsappPreview}
          </pre>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">Delivery History</h4>
              <p className="text-xs text-slate-500">Recent executive report dispatches</p>
            </div>
            <button type="button" onClick={() => void downloadFromApi("/api/agents/reports/export")} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50">
              <Download className="size-3.5" /> CSV
            </button>
          </div>
          {data.history.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">
              No executive reports dispatched yet. Click &quot;Dispatch Now&quot; above to send your first brief.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {data.history.slice(0, 8).map((h) => (
                <div key={h.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {h.cadence} ({h.windowDays}d) · {h.overallScore}/100 ({h.grade})
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {h.emailsSent} email(s), {h.whatsappsSent} WhatsApp(s) · {new Date(h.sentAt).toLocaleString("en-IN")}
                    </p>
                  </div>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                    {h.triggeredBy}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
