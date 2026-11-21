import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Plus, Search, UserPlus } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button, Card, EmptyState, Field, Input, Modal, MoneyInput, PageHeader, Spinner, StatCard, cx, errorText, useToast } from "../components/ui";
import { api, post } from "../lib/api";
import { initials, prettyPhone, rupees, timeAgo, toPaise } from "../lib/format";
import type { Customer } from "../lib/types";

type Filter = "all" | "due" | "advance";

export function KhataPage() {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState("recent");
  const [adding, setAdding] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ["customers", q, filter, sort],
    queryFn: () => api<{ customers: Customer[]; summary: { toCollect: number; toPay: number } }>(`/customers?q=${encodeURIComponent(q)}&filter=${filter}&sort=${sort}`),
    placeholderData: (prev) => prev,
  });

  return (
    <>
      <PageHeader
        title="Khata"
        subtitle="Customers ka udhaar aur jama, ek jagah"
        actions={
          <Button onClick={() => setAdding(true)}>
            <UserPlus className="size-4" /> Add customer
          </Button>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 sm:gap-4">
        <StatCard label="You'll get (Lena hai)" value={rupees(data?.summary.toCollect ?? 0)} tone="got" />
        <StatCard label="You'll give (Dena hai)" value={rupees(data?.summary.toPay ?? 0)} tone="gave" />
      </div>

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input placeholder="Search name or mobile" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
          </div>
          <div className="flex gap-1 rounded-xl bg-slate-100 p-1 text-sm font-medium">
            {(
              [
                ["all", "All"],
                ["due", "Lena hai"],
                ["advance", "Dena hai"],
              ] as [Filter, string][]
            ).map(([k, label]) => (
              <button key={k} onClick={() => setFilter(k)} className={cx("rounded-lg px-3 py-1.5", filter === k ? "bg-white shadow-sm" : "text-slate-600")}>
                {label}
              </button>
            ))}
          </div>
          <select value={sort} onChange={(e) => setSort(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm">
            <option value="recent">Recent</option>
            <option value="amount">Highest due</option>
            <option value="name">Name A-Z</option>
          </select>
        </div>

        {isLoading ? (
          <Spinner />
        ) : !data?.customers.length ? (
          <EmptyState
            icon={<BookOpen className="size-6" />}
            title={q ? "No customer found" : "Add your first customer"}
            text="Udhaar diya ya payment mila, sab yahan likhein. Reminders WhatsApp par automatic jayenge."
            action={
              <Button onClick={() => setAdding(true)}>
                <Plus className="size-4" /> Add customer
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.customers.map((c) => (
              <li key={c.id}>
                <Link to={`/khata/${c.id}`} className="flex items-center gap-3 px-4 py-3 transition hover:bg-slate-50">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">{initials(c.name)}</div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{c.name}</p>
                    <p className="truncate text-xs text-slate-500">
                      {c.phone ? prettyPhone(c.phone) : "No mobile"} · {timeAgo(c.updatedAt)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className={cx("font-semibold", c.balance > 0 ? "text-got" : c.balance < 0 ? "text-gave" : "text-slate-400")}>{rupees(Math.abs(c.balance))}</p>
                    <p className="text-[11px] text-slate-500">{c.balance > 0 ? "Lena hai" : c.balance < 0 ? "Dena hai" : "Settled"}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <AddCustomerModal open={adding} onClose={() => setAdding(false)} />
    </>
  );
}

export function AddCustomerModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated?: (c: Customer) => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", phone: "", address: "", gstin: "", tags: "", opening: "", openingType: "GAVE" as "GAVE" | "GOT" });
  const create = useMutation({
    mutationFn: () =>
      post<Customer>("/customers", {
        name: form.name,
        phone: form.phone,
        address: form.address,
        gstin: form.gstin,
        tags: form.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        openingBalance: form.opening ? toPaise(form.opening) : undefined,
        openingType: form.openingType,
      }),
    onSuccess: (c) => {
      qc.invalidateQueries({ queryKey: ["customers"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      toast(`${c.name} added`);
      setForm({ name: "", phone: "", address: "", gstin: "", tags: "", opening: "", openingType: "GAVE" });
      onClose();
      if (onCreated) onCreated(c);
      else navigate(`/khata/${c.id}`);
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  return (
    <Modal open={open} onClose={onClose} title="Add customer">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
        className="space-y-4"
      >
        <Field label="Name *">
          <Input required autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Customer name" />
        </Field>
        <Field label="Mobile number" hint="Needed for WhatsApp reminders and calls">
          <Input inputMode="numeric" maxLength={10} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, "") })} placeholder="10-digit mobile" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Opening balance">
            <MoneyInput value={form.opening} onChange={(v) => setForm({ ...form, opening: v })} placeholder="0" />
          </Field>
          <Field label="Type">
            <select
              value={form.openingType}
              onChange={(e) => setForm({ ...form, openingType: e.target.value as "GAVE" | "GOT" })}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
            >
              <option value="GAVE">Lena hai (they owe)</option>
              <option value="GOT">Dena hai (advance)</option>
            </select>
          </Field>
        </div>
        <Field label="Tags" hint="Comma separated, e.g. regular, wholesale. Use for targeted offers.">
          <Input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="regular" />
        </Field>
        <details className="text-sm">
          <summary className="cursor-pointer font-medium text-slate-600">Address & GSTIN (for B2B bills)</summary>
          <div className="mt-3 space-y-3">
            <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Address" />
            <Input value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} placeholder="Customer GSTIN" maxLength={15} />
          </div>
        </details>
        <Button type="submit" className="w-full" loading={create.isPending}>
          Save customer
        </Button>
      </form>
    </Modal>
  );
}
