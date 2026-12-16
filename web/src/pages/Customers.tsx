import { tr } from "../lib/i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageCircle, Megaphone, Pencil, Trash2, Upload, UserPlus, Users } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { CrmFoundationCard } from "../components/CrmFoundationCard";
import { DataTable, type DataTableColumn } from "../components/DataTable";
import { Badge, Button, Field, Input, Modal, PageHeader, Tabs, Textarea, errorText, useToast } from "../components/ui";
import { api, del, post, put } from "../lib/api";
import { aiHref } from "../lib/features";
import { initials, prettyPhone, timeAgo } from "../lib/format";
import type { Customer } from "../lib/types";

/** Contact list for WhatsApp marketing and review requests (no udhaar / khata). */
export function CustomersPage() {
  const [tab, setTab] = useState<"customers" | "crm">("customers");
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

  const columns: DataTableColumn<Customer>[] = [
    {
      key: "name",
      header: tr("Customer"),
      sortBy: (c) => c.name,
      csvValue: (c) => c.name,
      render: (c) => (
        <div className="flex items-center gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">
            {initials(c.name)}
          </div>
          <div className="min-w-0">
            <p className="truncate font-semibold text-slate-900">{c.name}</p>
            <p className="truncate text-xs text-slate-500 sm:hidden">
              {c.phone ? prettyPhone(c.phone) : tr("No mobile")}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "phone",
      header: tr("WhatsApp / Mobile"),
      className: "hidden sm:table-cell",
      sortBy: (c) => c.phone ?? "",
      csvValue: (c) => c.phone ?? "",
      render: (c) => (
        <span className="text-slate-700">{c.phone ? prettyPhone(c.phone) : <span className="text-slate-400">{tr("No mobile")}</span>}</span>
      ),
    },
    {
      key: "tags",
      header: tr("Tags"),
      className: "hidden md:table-cell",
      csvValue: (c) => c.tags.join("; "),
      render: (c) =>
        c.tags.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {c.tags.map((t) => (
              <Badge key={t} color="brand">
                {t}
              </Badge>
            ))}
          </div>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        ),
    },
    {
      key: "createdAt",
      header: tr("Added"),
      className: "hidden lg:table-cell",
      sortBy: (c) => new Date(c.createdAt).getTime(),
      csvValue: (c) => c.createdAt,
      render: (c) => <span className="text-xs text-slate-500">{timeAgo(c.createdAt)}</span>,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (c) => (
        <div className="inline-flex items-center justify-end gap-1">
          {c.phone && (
            <a
              href={`https://wa.me/${c.phone.replace(/\D/g, "")}`}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="rounded-lg p-2 text-[#128C7E] hover:bg-slate-100"
              title={tr("Chat on WhatsApp")}
            >
              <MessageCircle className="size-4" />
            </a>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setEditing(c);
            }}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            title={tr("Edit")}
          >
            <Pencil className="size-4" />
          </button>
        </div>
      ),
    },
  ];

  const filterItems = tags && tags.length > 0 ? [{ id: "", label: tr("All") }, ...tags.map((t) => ({ id: t, label: t }))] : undefined;

  return (
    <>
      <PageHeader
        title={tab === "crm" ? tr("CRM & Lead Pipeline") : tr("Customers")}
        subtitle={
          tab === "crm"
            ? tr("Track inquiries, deal values, stages, tags, and follow-up activities across your MSME sales pipeline.")
            : tr("{n} contacts · {w} on WhatsApp. Use them for offers, festival wishes and review requests.", { n: data?.customers.length ?? 0, w: withPhone ?? 0 })
        }
        actions={
          tab === "customers" ? (
            <>
              <Button variant="secondary" onClick={() => setImporting(true)}>
                <Upload className="size-4" /> {tr("Import")}
              </Button>
              <Button onClick={() => setEditing("new")}>
                <UserPlus className="size-4" /> {tr("Add customer")}
              </Button>
            </>
          ) : undefined
        }
      />

      <div className="mb-4">
        <Tabs
          value={tab}
          onChange={(v) => setTab(v as "customers" | "crm")}
          items={[
            { id: "customers", label: tr("Customers") },
            { id: "crm", label: tr("CRM & Leads") },
          ]}
        />
      </div>

      {tab === "crm" ? (
        <CrmFoundationCard />
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <Link to="/marketing" className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-brand-200">
              <span className="flex size-10 items-center justify-center rounded-xl bg-[#25D366]/15 text-[#128C7E]">
                <Megaphone className="size-5" />
              </span>
              <span>
                <span className="block text-sm font-semibold">{tr("Send a WhatsApp offer")}</span>
                <span className="block text-xs text-slate-500">{tr("To all customers or a tag, with AI-written messages")}</span>
              </span>
            </Link>
            <Link to={aiHref("reviews")} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-brand-200">
              <span className="flex size-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                <MessageCircle className="size-5" />
              </span>
              <span>
                <span className="block text-sm font-semibold">{tr("Ask for Google reviews")}</span>
                <span className="block text-xs text-slate-500">{tr("WhatsApp your recent customers a review link")}</span>
              </span>
            </Link>
          </div>

          <DataTable
            rows={list}
            rowKey={(c) => c.id}
            columns={columns}
            loading={isLoading}
            searchValue={q}
            onSearchChange={setQ}
            searchPlaceholder={tr("Search name or mobile")}
            filters={filterItems}
            activeFilter={tag}
            onFilterChange={setTag}
            exportFilename="depioro-customers.csv"
            emptyIcon={<Users className="size-6" />}
            emptyTitle={q || tag ? tr("No customer found") : tr("Add your customers")}
            emptyText={tr("Add customers with their WhatsApp number to send them offers, festival wishes and review requests.")}
            emptyAction={<Button onClick={() => setImporting(true)}>{tr("Import contacts")}</Button>}
          />
          {editing && <ContactModal customer={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
          {importing && <ImportModal onClose={() => setImporting(false)} />}
        </>
      )}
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
    onSuccess: () => done(customer ? tr("Customer updated") : tr("Customer added")),
    onError: (e) => toast(errorText(e), "error"),
  });
  const remove = useMutation({ mutationFn: () => del(`/customers/${customer!.id}`), onSuccess: () => done(tr("Customer removed")) });
  return (
    <Modal open onClose={onClose} title={customer ? tr("Edit customer") : tr("Add customer")}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
        className="space-y-4"
      >
        <Field label={tr("Name")}>
          <Input required autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label={tr("WhatsApp number")}>
          <Input inputMode="numeric" maxLength={13} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/[^\d+]/g, "") })} placeholder={tr("10-digit mobile")} />
        </Field>
        <Field label={tr("Tags")} hint={tr("Comma separated, e.g. regular, wholesale, vip. Send offers to a tag.")}>
          <Input value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} />
        </Field>
        <div className="flex gap-2">
          {customer && (
            <Button type="button" variant="ghost" className="text-red-600" onClick={() => confirm(`Remove ${customer.name}?`) && remove.mutate()}>
              <Trash2 className="size-4" /> {tr("Remove")}
            </Button>
          )}
          <Button type="submit" className="flex-1" loading={save.isPending}>
            {tr("Save")}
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
    <Modal open onClose={onClose} title={tr("Import customers")}>
      <div className="space-y-4">
        <Field label={tr("One customer per line: name and mobile")} hint={tr("Example: Ramesh Kumar, 9876543210")}>
          <Textarea value={text} onChange={(e) => setText(e.target.value)} className="min-h-40 font-mono text-xs" placeholder={"Ramesh Kumar, 9876543210\nSunita Devi 9123456780"} />
        </Field>
        <Field label={tr("Tag for these customers (optional)")}>
          <Input value={tag} onChange={(e) => setTag(e.target.value.trim())} placeholder={tr("e.g. regular")} />
        </Field>
        <Button className="w-full" onClick={() => run.mutate()} loading={run.isPending} disabled={!rows.length}>
          {tr("Add")} {rows.length} {tr("customer")}{rows.length === 1 ? "" : "s"}
        </Button>
      </div>
    </Modal>
  );
}
