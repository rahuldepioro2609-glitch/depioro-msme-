import { dateLocale, tr } from "../lib/i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Megaphone, MessageCircle, PhoneCall, Plus, Send, Trash2, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { PosterMaker } from "../components/PosterMaker";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Spinner, Textarea, cx, errorText, useToast } from "../components/ui";
import { api, del, post } from "../lib/api";
import { BUSINESS_TOOLS } from "../lib/features";
import { dateIN } from "../lib/format";
import type { Campaign } from "../lib/types";

const STATUS_COLOR = { DRAFT: "gray", SCHEDULED: "blue", SENDING: "amber", SENT: "green", FAILED: "red" } as const;
const AUDIENCE_LABEL = { ALL: tr("All customers"), DUE: tr("Customers with dues"), TAG: tr("Tag"), SELECTED: tr("Selected") };

export function MarketingPage() {
  const [tab, setTab] = useState<"campaigns" | "poster">("campaigns");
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
          tab === "campaigns" && (
            <Button onClick={() => setCreating(true)}>
              <Plus className="size-4" /> {tr("New campaign")}
            </Button>
          )
        }
      />
      <div className="mb-4 inline-flex gap-1 rounded-xl bg-slate-100 p-1 text-sm font-medium">
        <button onClick={() => setTab("campaigns")} className={cx("rounded-lg px-4 py-1.5", tab === "campaigns" ? "bg-white shadow-sm" : "text-slate-600")}>
          {tr("Campaigns")}
        </button>
        <button onClick={() => setTab("poster")} className={cx("rounded-lg px-4 py-1.5", tab === "poster" ? "bg-white shadow-sm" : "text-slate-600")}>
          {tr("Poster maker")}
        </button>
      </div>

      {tab === "poster" ? (
        <PosterMaker />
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
  const [f, setF] = useState({ name: "", channel: "WHATSAPP" as "WHATSAPP" | "CALL", message: "", audience: "ALL" as Campaign["audience"], tag: "", scheduledAt: "" });
  const [preview, setPreview] = useState<Preview | null>(null);
  const [showManual, setShowManual] = useState(false);

  useEffect(() => {
    if (f.message.length < 5) return setPreview(null);
    const t = setTimeout(() => {
      post<Preview>("/campaigns/preview", { message: f.message, audience: f.audience, tag: f.tag || null, channel: f.channel })
        .then(setPreview)
        .catch(() => setPreview(null));
    }, 400);
    return () => clearTimeout(t);
  }, [f.message, f.audience, f.tag, f.channel]);

  const create = useMutation({
    mutationFn: (sendNow: boolean) =>
      post<Campaign>("/campaigns", {
        ...f,
        name: f.name || "Campaign " + new Date().toLocaleDateString(dateLocale),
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

  return (
    <Modal open onClose={onClose} title={tr("New campaign")} wide>
      <div className="space-y-4">
        <div>
          <p className="mb-2 text-sm font-medium text-slate-700">{tr("Start from a template")}</p>
          <div className="flex flex-wrap gap-2">
            {templates?.map((t) => (
              <button key={t.id} onClick={() => setF({ ...f, name: f.name || t.title, message: t.message })} className="rounded-full border border-slate-200 px-3 py-1 text-sm hover:border-brand-500 hover:bg-brand-50">
                {t.title}
              </button>
            ))}
          </div>
        </div>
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
          <div className="mt-2 flex flex-wrap gap-1.5">
            {["{name}", "{business}", "{balance}", "{store}", "{phone}"].map((t) => (
              <button key={t} type="button" onClick={() => insert(t)} className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-600 hover:bg-slate-200">
                {t}
              </button>
            ))}
          </div>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tr("Send to")}>
            <Select value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value as Campaign["audience"] })}>
              <option value="ALL">{tr("All customers")}</option>
              {BUSINESS_TOOLS && <option value="DUE">{tr("Customers with dues")}</option>}
              <option value="TAG">{tr("Customers with tag…")}</option>
            </Select>
          </Field>
          {f.audience === "TAG" ? (
            <Field label={tr("Tag")}>
              <Select value={f.tag} onChange={(e) => setF({ ...f, tag: e.target.value })}>
                <option value="">{tr("Pick a tag")}</option>
                {tags?.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </Select>
            </Field>
          ) : (
            <Field label={tr("Schedule (optional)")}>
              <Input type="datetime-local" value={f.scheduledAt} onChange={(e) => setF({ ...f, scheduledAt: e.target.value })} />
            </Field>
          )}
        </div>

        {preview && (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <p className="flex items-center gap-1.5 text-sm font-medium">
              <Users className="size-4" /> {preview.count} {tr("customers will receive this")}
            </p>
            {preview.sample && <p className="mt-2 whitespace-pre-line rounded-xl bg-[#e7fbe9] p-3 text-sm text-slate-700">{preview.sample}</p>}
            {f.channel === "WHATSAPP" && preview.count > 0 && (
              <button onClick={() => setShowManual(!showManual)} className="mt-2 text-xs font-medium text-brand-600 hover:underline">
                {showManual ? tr("Hide") : tr("No WhatsApp API? Send one by one from your own WhatsApp")}
              </button>
            )}
            {showManual && (
              <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto">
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
        )}

        <div className="flex flex-col gap-2 sm:flex-row">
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
    </Modal>
  );
}
