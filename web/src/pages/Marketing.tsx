import { dateLocale, tr } from "../lib/i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Megaphone, MessageCircle, PhoneCall, Plus, Send, Trash2, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { PosterMaker } from "../components/PosterMaker";
import { WhatsAppChatbotCard } from "../components/WhatsAppChatbotCard";
import { WhatsAppCloudCard } from "../components/WhatsAppCloudCard";
import { WhatsAppComplianceCard } from "../components/WhatsAppComplianceCard";
import { WhatsAppInboxCard } from "../components/WhatsAppInboxCard";
import { WhatsAppAnalyticsCard } from "../components/WhatsAppAnalyticsCard";
import { WhatsAppCommerceCard } from "../components/WhatsAppCommerceCard";
import { WhatsAppExecutiveReportCard } from "../components/WhatsAppExecutiveReportCard";
import { WhatsAppFallbackCard } from "../components/WhatsAppFallbackCard";
import { WhatsAppTriggersCard } from "../components/WhatsAppTriggersCard";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Spinner, Textarea, cx, errorText, useToast } from "../components/ui";
import { api, del, post } from "../lib/api";
import { BUSINESS_TOOLS } from "../lib/features";
import { dateIN } from "../lib/format";
import type { Campaign } from "../lib/types";

const STATUS_COLOR = { DRAFT: "gray", SCHEDULED: "blue", SENDING: "amber", SENT: "green", FAILED: "red" } as const;
const AUDIENCE_LABEL = { ALL: tr("All customers"), DUE: tr("Customers with dues"), TAG: tr("Tag"), SELECTED: tr("Selected") };

export function MarketingPage() {
  const [section, setSection] = useState<"campaigns" | "inbox" | "creative" | "ops">("campaigns");
  const [inboxTool, setInboxTool] = useState<"inbox" | "chatbot" | "triggers" | "fallback">("inbox");
  const [creativeTool, setCreativeTool] = useState<"poster" | "commerce">("poster");
  const [opsTool, setOpsTool] = useState<"analytics" | "executive" | "compliance" | "cloud">("analytics");
  const [creating, setCreating] = useState(false);
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ["campaigns"], queryFn: () => api<Campaign[]>("/campaigns") });
  const send = useMutation({
    mutationFn: (id: string) => post<Campaign>(`/campaigns/${id}/send`),
    onSuccess: (c) => {
      toast(`Sent to ${c.sentCount} customers${c.failedCount ? `, ${c.failedCount} failed` : ""}`);
      qc.invalidateQueries({ queryKey: ["campaigns"] });
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  const remove = useMutation({
    mutationFn: (id: string) => del(`/campaigns/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["campaigns"] }),
  });

  return (
    <>
      <PageHeader
        title={tr("WhatsApp Marketing")}
        subtitle={tr("Offers, festival wishes and announcements to your customers on WhatsApp, plus a poster maker")}
        actions={
          section === "campaigns" && (
            <Button onClick={() => setCreating(true)}>
              <Plus className="size-4" /> {tr("New campaign")}
            </Button>
          )
        }
      />

      <div className="mb-4 flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm">
        {(
          [
            ["campaigns", tr("Campaigns")],
            ["inbox", tr("Inbox & Chat")],
            ["creative", tr("Posters & Catalog")],
            ["ops", tr("Analytics & Setup")],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={cx(
              "shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition sm:flex-1 sm:text-sm",
              section === id ? "bg-[#7657F6] text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {section === "inbox" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/90 p-2">
            {(
              [
                ["inbox", tr("2-Way Inbox")],
                ["chatbot", tr("Chatbot & Auto-Replies")],
                ["triggers", tr("Auto-Alerts")],
                ["fallback", tr("Failover & Routing")],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setInboxTool(id)}
                className={cx(
                  "rounded-xl px-3 py-1.5 text-xs font-semibold transition",
                  inboxTool === id ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/60 hover:text-slate-900",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {inboxTool === "inbox" && <WhatsAppInboxCard />}
          {inboxTool === "chatbot" && <WhatsAppChatbotCard />}
          {inboxTool === "triggers" && <WhatsAppTriggersCard />}
          {inboxTool === "fallback" && <WhatsAppFallbackCard />}
        </div>
      ) : section === "creative" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/90 p-2">
            {(
              [
                ["poster", tr("Poster maker")],
                ["commerce", tr("Catalog & Carts")],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setCreativeTool(id)}
                className={cx(
                  "rounded-xl px-3 py-1.5 text-xs font-semibold transition",
                  creativeTool === id ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/60 hover:text-slate-900",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {creativeTool === "poster" ? <PosterMaker /> : <WhatsAppCommerceCard />}
        </div>
      ) : section === "ops" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/90 p-2">
            {(
              [
                ["analytics", tr("Analytics & ROI")],
                ["executive", tr("Executive Report")],
                ["compliance", tr("Segments & Compliance")],
                ["cloud", tr("Cloud API & Templates")],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setOpsTool(id)}
                className={cx(
                  "rounded-xl px-3 py-1.5 text-xs font-semibold transition",
                  opsTool === id ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/60 hover:text-slate-900",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {opsTool === "analytics" && <WhatsAppAnalyticsCard />}
          {opsTool === "executive" && <WhatsAppExecutiveReportCard />}
          {opsTool === "compliance" && <WhatsAppComplianceCard />}
          {opsTool === "cloud" && <WhatsAppCloudCard />}
        </div>
      ) : isLoading ? (
        <Spinner />
      ) : !data?.length ? (
        <Card>
          <EmptyState
            icon={<Megaphone className="size-6" />}
            title={tr("Reach all your customers at once")}
            text={tr("Festival wishes, new stock, offers: ek click mein sabko WhatsApp ya call.")}
            action={<Button onClick={() => setCreating(true)}>{tr("Create campaign")}</Button>}
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {data.map((c) => (
            <Card key={c.id} className="flex flex-col p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold">{c.name}</h3>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                    {c.channel === "CALL" ? <PhoneCall className="size-3.5" /> : <MessageCircle className="size-3.5" />}
                    {c.channel === "CALL" ? tr("Voice call") : "WhatsApp"} · {AUDIENCE_LABEL[c.audience]}
                    {c.tag ? `: ${c.tag}` : ""}
                  </p>
                </div>
                <Badge color={STATUS_COLOR[c.status]}>{tr(c.status.toLowerCase())}</Badge>
              </div>
              <p className="mt-3 line-clamp-4 flex-1 whitespace-pre-line rounded-xl bg-[#e7fbe9] p-3 text-sm text-slate-700">{c.message}</p>
              <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                <span>
                  {c.status === "SENT"
                    ? `Sent to ${c.sentCount}${c.failedCount ? ` · ${c.failedCount} failed` : ""} · ${dateIN(c.sentAt!, true)}`
                    : c.scheduledAt
                      ? tr("Scheduled for {d}", { d: dateIN(c.scheduledAt, true) })
                      : tr("Created {d}", { d: dateIN(c.createdAt) })}
                </span>
                <div className="flex gap-1">
                  <Button size="sm" variant={c.status === "SENT" ? "secondary" : "primary"} onClick={() => confirm(`Send "${c.name}" now?`) && send.mutate(c.id)} loading={send.isPending && send.variables === c.id}>
                    <Send className="size-3.5" /> {c.status === "SENT" ? tr("Resend") : tr("Send now")}
                  </Button>
                  <button onClick={() => confirm(tr("Delete campaign?")) && remove.mutate(c.id)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-red-600" title={tr("Delete")}>
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
      {creating && <CampaignModal onClose={() => setCreating(false)} />}
    </>
  );
}

interface Preview {
  count: number;
  sample: string | null;
  recipients: { id: string; name: string; phone: string; waLink: string }[];
}

function CampaignModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { data: templates } = useQuery({ queryKey: ["campaign-templates"], queryFn: () => api<{ id: string; title: string; message: string }[]>("/campaigns/templates") });
  const { data: tags } = useQuery({ queryKey: ["tags"], queryFn: () => api<string[]>("/customers/tags") });
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [objective, setObjective] = useState("");
  const [f, setF] = useState({ name: "", channel: "WHATSAPP" as "WHATSAPP" | "CALL", message: "", audience: "ALL" as Campaign["audience"], tag: "", scheduledAt: "" });
  const [preview, setPreview] = useState<Preview | null>(null);
  const [showManual, setShowManual] = useState(false);

  useEffect(() => {
    const msgForCount = f.message.trim().length >= 5 ? f.message : "Namaste {name} ji";
    const t = setTimeout(() => {
      post<Preview>("/campaigns/preview", { message: msgForCount, audience: f.audience, tag: f.tag || null, channel: f.channel })
        .then(setPreview)
        .catch(() => setPreview(null));
    }, 300);
    return () => clearTimeout(t);
  }, [f.message, f.audience, f.tag, f.channel]);

  const improveAi = useMutation({
    mutationFn: () =>
      post<{ idea: { caption: string } }>("/ai/posts/rewrite", {
        caption: f.message || "Special offer for our valued customers at {business}. Visit {store} today!",
        headline: f.name || objective || "Customer Update",
        subtext: "",
        hashtags: [],
        instruction: "Rewrite as a warm, concise WhatsApp message for small shop customers. Keep {name}, {business}, {store} placeholders if present. No hashtags.",
        language: "hinglish",
      }),
    onSuccess: (r) => {
      setF((s) => ({ ...s, message: r.idea.caption }));
      toast(tr("Message improved with AI"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const create = useMutation({
    mutationFn: (sendNow: boolean) =>
      post<Campaign>("/campaigns", {
        ...f,
        name: f.name || objective || "Campaign " + new Date().toLocaleDateString(dateLocale),
        tag: f.audience === "TAG" ? f.tag : null,
        scheduledAt: f.scheduledAt ? new Date(f.scheduledAt).toISOString() : null,
        sendNow,
      }),
    onSuccess: (c) => {
      qc.invalidateQueries({ queryKey: ["campaigns"] });
      toast(c.status === "SENT" ? tr("Sent to {n} customers ✅", { n: c.sentCount }) : c.status === "SCHEDULED" ? tr("Campaign scheduled") : tr("Saved as draft"));
      onClose();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const insert = (token: string) => setF((s) => ({ ...s, message: `${s.message}${s.message && !s.message.endsWith(" ") ? " " : ""}${token}` }));

  const OBJECTIVES = [
    { id: "festival", label: tr("Festival Wish"), desc: tr("Warm greetings for Diwali, Holi, Eid & more"), starter: "Namaste {name} ji! Wishing you and your family a very happy festival from {business}. Visit us or order online: {store}" },
    { id: "offer", label: tr("Special Offer"), desc: tr("Share a discount or weekend sale"), starter: "Namaste {name} ji! Special offer at {business} this week. Check our latest deals at {store} or call {phone}." },
    { id: "new", label: tr("New Arrivals"), desc: tr("Announce fresh stock in your shop"), starter: "Namaste {name} ji! Fresh new stock has arrived at {business}. See all items here: {store}" },
    ...(BUSINESS_TOOLS ? [{ id: "due", label: tr("Payment Reminder"), desc: tr("Polite reminder for pending balance"), starter: "Namaste {name} ji, a gentle reminder from {business} regarding your pending balance of {balance}. Thank you!" }] : []),
    { id: "custom", label: tr("Custom Message"), desc: tr("Write your own message from scratch"), starter: "" },
  ];

  const STEPS = [tr("Objective"), tr("Audience"), tr("Message"), tr("Preview"), tr("Send")];

  return (
    <Modal open onClose={onClose} title={tr("Create WhatsApp Campaign")} wide>
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-1 rounded-xl bg-slate-100 p-1.5">
          {STEPS.map((label, idx) => {
            const num = (idx + 1) as 1 | 2 | 3 | 4 | 5;
            const active = step === num;
            const done = step > num;
            return (
              <button
                key={label}
                type="button"
                onClick={() => setStep(num)}
                className={cx("flex-1 rounded-lg px-2 py-1.5 text-center text-xs font-semibold transition", active ? "bg-white text-[#7657F6] shadow-sm" : done ? "text-emerald-700" : "text-slate-500")}
              >
                {num}. {label}
              </button>
            );
          })}
        </div>

        {step === 1 && (
          <div className="space-y-3">
            <p className="text-sm font-semibold text-[#10172D]">{tr("Step 1: What is the goal of this campaign?")}</p>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {OBJECTIVES.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => {
                    setObjective(o.label);
                    setF((s) => ({
                      ...s,
                      name: s.name || o.label,
                      audience: o.id === "due" ? "DUE" : s.audience,
                      message: s.message || o.starter,
                    }));
                    setStep(2);
                  }}
                  className={cx("rounded-xl border p-3.5 text-left transition hover:border-[#7657F6] hover:bg-[#7657F6]/5", objective === o.label ? "border-[#7657F6] bg-[#7657F6]/5" : "border-slate-200")}
                >
                  <p className="text-sm font-bold text-[#10172D]">{o.label}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{o.desc}</p>
                </button>
              ))}
            </div>
            {templates && templates.length > 0 && (
              <div className="pt-1">
                <p className="mb-1.5 text-xs font-medium text-slate-500">{tr("Or pick a ready template:")}</p>
                <div className="flex flex-wrap gap-1.5">
                  {templates.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setObjective(t.title);
                        setF({ ...f, name: f.name || t.title, message: t.message });
                        setStep(2);
                      }}
                      className="rounded-full border border-slate-200 px-3 py-1 text-xs hover:border-[#7657F6] hover:bg-[#7657F6]/5"
                    >
                      {t.title}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <p className="text-sm font-semibold text-[#10172D]">{tr("Step 2: Who should receive this message?")}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={tr("Select audience")}>
                <Select value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value as Campaign["audience"] })}>
                  <option value="ALL">{tr("All customers")}</option>
                  {BUSINESS_TOOLS && <option value="DUE">{tr("Customers with dues")}</option>}
                  <option value="TAG">{tr("Customers with a tag…")}</option>
                </Select>
              </Field>
              {f.audience === "TAG" && (
                <Field label={tr("Pick a tag")}>
                  <Select value={f.tag} onChange={(e) => setF({ ...f, tag: e.target.value })}>
                    <option value="">{tr("Select tag")}</option>
                    {tags?.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </Select>
                </Field>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm">
              <p className="flex items-center gap-2 font-semibold text-[#10172D]">
                <Users className="size-4 text-[#7657F6]" />
                {preview ? tr("{n} eligible customers found", { n: preview.count }) : tr("Checking eligible customers...")}
              </p>
              <p className="mt-1 text-xs text-slate-500">{tr("Only customers with a saved phone number are included.")}</p>
            </div>
            <div className="flex justify-between pt-2">
              <Button type="button" variant="secondary" onClick={() => setStep(1)}>{tr("Back")}</Button>
              <Button type="button" onClick={() => setStep(3)}>{tr("Next: Write message")}</Button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <p className="text-sm font-semibold text-[#10172D]">{tr("Step 3: Write or refine your message")}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={tr("Campaign name")}>
                <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={tr("e.g. Diwali offer")} />
              </Field>
              <Field label={tr("Send via")}>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 text-sm font-medium">
                  {(
                    [
                      ["WHATSAPP", "WhatsApp", MessageCircle],
                      ["CALL", tr("Voice call"), PhoneCall],
                    ] as const
                  ).map(([k, label, Icon]) => (
                    <button key={k} type="button" onClick={() => setF({ ...f, channel: k })} className={cx("flex items-center justify-center gap-1.5 rounded-lg py-1.5", f.channel === k ? "bg-white shadow-sm" : "text-slate-600")}>
                      <Icon className="size-4" /> {label}
                    </button>
                  ))}
                </div>
              </Field>
            </div>
            <Field label={f.channel === "CALL" ? tr("Call script (read aloud in Hindi voice)") : tr("Message")}>
              <Textarea value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} className="min-h-32" placeholder="Namaste {name} ji…" />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {["{name}", "{business}", "{balance}", "{store}", "{phone}"].map((t) => (
                    <button key={t} type="button" onClick={() => insert(t)} className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-600 hover:bg-slate-200">
                      {t}
                    </button>
                  ))}
                </div>
                <Button type="button" size="sm" variant="secondary" onClick={() => improveAi.mutate()} loading={improveAi.isPending}>
                  {tr("Improve with AI")}
                </Button>
              </div>
            </Field>
            <div className="flex justify-between pt-2">
              <Button type="button" variant="secondary" onClick={() => setStep(2)}>{tr("Back")}</Button>
              <Button type="button" onClick={() => setStep(4)} disabled={f.message.trim().length < 5}>{tr("Next: Preview")}</Button>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4">
            <p className="text-sm font-semibold text-[#10172D]">{tr("Step 4: Preview before sending")}</p>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <p className="flex items-center gap-1.5 text-sm font-medium">
                <Users className="size-4 text-[#7657F6]" /> {preview?.count ?? 0} {tr("customers will receive this")}
              </p>
              {preview?.sample ? (
                <p className="mt-2 whitespace-pre-line rounded-xl bg-[#e7fbe9] p-3.5 text-sm text-slate-800">{preview.sample}</p>
              ) : (
                <p className="mt-2 text-xs text-slate-500">{f.message}</p>
              )}
              {f.channel === "WHATSAPP" && (preview?.count ?? 0) > 0 && (
                <button type="button" onClick={() => setShowManual(!showManual)} className="mt-2.5 text-xs font-medium text-[#7657F6] hover:underline">
                  {showManual ? tr("Hide manual links") : tr("No WhatsApp API? Send one by one from your own WhatsApp")}
                </button>
              )}
              {showManual && preview && (
                <ul className="mt-2 max-h-44 space-y-1 overflow-y-auto">
                  {preview.recipients.map((r) => (
                    <li key={r.id} className="flex items-center justify-between rounded-lg bg-white px-3 py-1.5 text-sm">
                      <span>{r.name}</span>
                      <a href={r.waLink} target="_blank" rel="noreferrer" className="text-xs font-semibold text-[#128C7E] hover:underline">
                        {tr("Open WhatsApp →")}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="flex justify-between pt-2">
              <Button type="button" variant="secondary" onClick={() => setStep(3)}>{tr("Back")}</Button>
              <Button type="button" onClick={() => setStep(5)}>{tr("Next: Save or Send")}</Button>
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-4">
            <p className="text-sm font-semibold text-[#10172D]">{tr("Step 5: Save, schedule, or send now")}</p>
            <Field label={tr("Schedule for later (optional)")} hint={tr("Leave empty to save as draft or send immediately")}>
              <Input type="datetime-local" value={f.scheduledAt} onChange={(e) => setF({ ...f, scheduledAt: e.target.value })} />
            </Field>
            <div className="flex flex-col gap-2 pt-2 sm:flex-row">
              <Button type="button" variant="secondary" onClick={() => setStep(4)}>{tr("Back")}</Button>
              <Button variant="secondary" className="flex-1" onClick={() => create.mutate(false)} loading={create.isPending && create.variables === false} disabled={f.message.length < 5}>
                {f.scheduledAt ? (
                  <>
                    <CalendarClock className="size-4" /> {tr("Schedule")}
                  </>
                ) : (
                  tr("Save draft")
                )}
              </Button>
              <Button className="flex-1" onClick={() => create.mutate(true)} loading={create.isPending && create.variables === true} disabled={f.message.length < 5 || !preview?.count}>
                <Send className="size-4" /> {tr("Send now to")} {preview?.count ?? 0}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
