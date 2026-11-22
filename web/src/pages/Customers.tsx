import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageCircle, Megaphone, Pencil, Search, Trash2, Upload, UserPlus, Users } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Spinner, Textarea, cx, errorText, useToast } from "../components/ui";
import { api, del, post, put } from "../lib/api";
import { aiHref } from "../lib/features";
import { initials, prettyPhone, timeAgo } from "../lib/format";
import type { Customer } from "../lib/types";

/** Contact list for WhatsApp marketing and review requests (no udhaar / khata). */
export function CustomersPage() {
  const [q, setQ] = useState("");
  const [tag, setTag] = useState("");
  const [editing, setEditing] = useState<Customer | "new" | null>(null);
  const [importing, setImporting] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ["customers", q, "all", "recent"],
    queryFn: () => api<{ customers: Customer[] }>(`/customers?q=${encodeURIComponent(q)}&sort=recent`),
    placeholderData: (p) => p,
  });
  const { data: tags } = useQuery({ queryKey: ["tags"], queryFn: () => api<string[]>("/customers/tags") });
  const list = (data?.customers ?? []).filter((c) => !tag || c.tags.includes(tag));
  const withPhone = (data?.customers ?? []).filter((c) => c.phone).length;

  return (
    <>
      <PageHeader
        title="Customers"
        subtitle={`${data?.customers.length ?? 0} contacts · ${withPhone} on WhatsApp. Use them for offers, festival wishes and review requests.`}
        actions={
          <>
            <Button variant="secondary" onClick={() => setImporting(true)}>
              <Upload className="size-4" /> Import
            </Button>
            <Button onClick={() => setEditing("new")}>
              <UserPlus className="size-4" /> Add customer
            </Button>
          </>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <Link to="/marketing" className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-brand-200">
          <span className="flex size-10 items-center justify-center rounded-xl bg-[#25D366]/15 text-[#128C7E]">
            <Megaphone className="size-5" />
          </span>
          <span>
            <span className="block text-sm font-semibold">Send a WhatsApp offer</span>
            <span className="block text-xs text-slate-500">To all customers or a tag, with AI-written messages</span>
          </span>
        </Link>
        <Link to={aiHref("reviews")} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-brand-200">
          <span className="flex size-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <MessageCircle className="size-5" />
          </span>
          <span>
            <span className="block text-sm font-semibold">Ask for Google reviews</span>
            <span className="block text-xs text-slate-500">WhatsApp your recent customers a review link</span>
          </span>
        </Link>
      </div>

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input placeholder="Search name or mobile" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
          </div>
          {tags && tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {["", ...tags].map((t) => (
                <button
                  key={t || "all"}
                  onClick={() => setTag(t)}
                  className={cx("rounded-full border px-3 py-1 text-xs font-semibold", tag === t ? "border-ink-900 bg-ink-900 text-white" : "border-slate-200 text-slate-600")}
                >
                  {t || "All"}
                </button>
              ))}
            </div>
          )}
        </div>
        {isLoading ? (
          <Spinner />
        ) : list.length === 0 ? (
          <EmptyState
            icon={<Users className="size-6" />}
            title={q || tag ? "No customer found" : "Add your customers"}
            text="Add customers with their WhatsApp number to send them offers, festival wishes and review requests."
            action={<Button onClick={() => setImporting(true)}>Import contacts</Button>}
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {list.map((c) => (
              <li key={c.id} className="group flex items-center gap-3 px-4 py-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">{initials(c.name)}</div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{c.name}</p>
                  <p className="truncate text-xs text-slate-500">
                    {c.phone ? prettyPhone(c.phone) : "No mobile"} · added {timeAgo(c.createdAt)}
                  </p>
                  {c.tags.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {c.tags.map((t) => (
                        <Badge key={t} color="brand">
                          {t}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
                {c.phone && (
                  <a href={`https://wa.me/${c.phone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer" className="rounded-lg p-2 text-[#128C7E] hover:bg-slate-100" title="Chat on WhatsApp">
                    <MessageCircle className="size-4" />
                  </a>
                )}
                <button onClick={() => setEditing(c)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="Edit">
                  <Pencil className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {editing && <ContactModal customer={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {importing && <ImportModal onClose={() => setImporting(false)} />}
    </>
  );
}

function ContactModal({ customer, onClose }: { customer: Customer | null; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [f, setF] = useState({ name: customer?.name ?? "", phone: customer?.phone?.replace(/^\+91/, "") ?? "", tags: customer?.tags.join(", ") ?? "" });
  const body = () => ({
    name: f.name,
    phone: f.phone,
    tags: f.tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean),
  });
  const done = (msg: string) => {
    ["customers", "tags"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    toast(msg);
    onClose();
  };
  const save = useMutation({
    mutationFn: () => (customer ? put(`/customers/${customer.id}`, body()) : post("/customers", body())),
    onSuccess: () => done(customer ? "Customer updated" : "Customer added"),
    onError: (e) => toast(errorText(e), "error"),
  });
  const remove = useMutation({ mutationFn: () => del(`/customers/${customer!.id}`), onSuccess: () => done("Customer removed") });
  return (
    <Modal open onClose={onClose} title={customer ? "Edit customer" : "Add customer"}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
        className="space-y-4"
      >
        <Field label="Name">
          <Input required autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label="WhatsApp number">
          <Input inputMode="numeric" maxLength={13} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/[^\d+]/g, "") })} placeholder="10-digit mobile" />
        </Field>
        <Field label="Tags" hint="Comma separated, e.g. regular, wholesale, vip. Send offers to a tag.">
          <Input value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} />
        </Field>
        <div className="flex gap-2">
          {customer && (
            <Button type="button" variant="ghost" className="text-red-600" onClick={() => confirm(`Remove ${customer.name}?`) && remove.mutate()}>
              <Trash2 className="size-4" /> Remove
            </Button>
          )}
          <Button type="submit" className="flex-1" loading={save.isPending}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Paste "Name, phone" lines (e.g. exported from WhatsApp or Excel) to add many customers at once. */
function ImportModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [text, setText] = useState("");
  const [tag, setTag] = useState("");
  const rows = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const raw = l.match(/(\+?\d[\d\s-]{8,}\d)/)?.[1] ?? ""; // the number as typed
      const phone = raw.replace(/[\s-]/g, "");
      const name = (raw ? l.replace(raw, "") : l)
        .replace(/[,;\t|]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      return { name: name || phone, phone };
    })
    .filter((r) => r.phone.replace(/\D/g, "").length >= 10);
  const run = useMutation({
    mutationFn: async () => {
      let added = 0;
      let skipped = 0;
      for (const r of rows.slice(0, 500)) {
        try {
          await post("/customers", { name: r.name.slice(0, 80), phone: r.phone, tags: tag ? [tag] : [] });
          added++;
        } catch {
          skipped++;
        }
      }
      return { added, skipped };
    },
    onSuccess: (r) => {
      ["customers", "tags"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      toast(`${r.added} customers added${r.skipped ? `, ${r.skipped} skipped (duplicate or invalid)` : ""}`);
      onClose();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  return (
    <Modal open onClose={onClose} title="Import customers">
      <div className="space-y-4">
        <Field label="One customer per line: name and mobile" hint="Example: Ramesh Kumar, 9876543210">
          <Textarea value={text} onChange={(e) => setText(e.target.value)} className="min-h-40 font-mono text-xs" placeholder={"Ramesh Kumar, 9876543210\nSunita Devi 9123456780"} />
        </Field>
        <Field label="Tag for these customers (optional)">
          <Input value={tag} onChange={(e) => setTag(e.target.value.trim())} placeholder="e.g. regular" />
        </Field>
        <Button className="w-full" onClick={() => run.mutate()} loading={run.isPending} disabled={!rows.length}>
          Add {rows.length} customer{rows.length === 1 ? "" : "s"}
        </Button>
      </div>
    </Modal>
  );
}
