import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Copy, FileText, MessageCircle, Pencil, PhoneCall, Send, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Contact360Panel } from "../components/Contact360Panel";
import { Badge, Button, Card, Field, Input, Modal, MoneyInput, Spinner, cx, errorText, useToast } from "../components/ui";
import { api, del, post, put } from "../lib/api";
import { dateIN, prettyPhone, rupees, timeAgo, toPaise, todayInput } from "../lib/format";
import type { Customer, Invoice, LedgerEntry, MessageLog } from "../lib/types";
import { StatusBadge } from "./Dashboard";

interface Detail {
  customer: Customer;
  entries: LedgerEntry[];
  invoices: Invoice[];
  messages: MessageLog[];
  payLink: string;
  reminder: { text: string; waLink: string } | null;
}

export function CustomerDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const [entryType, setEntryType] = useState<"GAVE" | "GOT" | null>(null);
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<"entries" | "bills" | "messages" | "360">("entries");
  const { data, isLoading } = useQuery({ queryKey: ["customer", id], queryFn: () => api<Detail>(`/customers/${id}`) });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["customer", id] });
    qc.invalidateQueries({ queryKey: ["customers"] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
  };

  const remind = useMutation({
    mutationFn: (channel: "WHATSAPP" | "CALL") => post<MessageLog>(`/customers/${id}/remind`, { channel }),
    onSuccess: (m) => {
      toast(m.channel === "CALL" ? "Reminder call placed ☎️" : "WhatsApp reminder sent ✅");
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  const deleteEntry = useMutation({
    mutationFn: (entryId: string) => del(`/customers/${id}/entries/${entryId}`),
    onSuccess: () => {
      toast("Entry deleted");
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  const deleteCustomer = useMutation({
    mutationFn: () => del(`/customers/${id}`),
    onSuccess: () => {
      toast("Customer deleted");
      qc.invalidateQueries({ queryKey: ["customers"] });
      navigate("/khata");
    },
  });

  if (isLoading || !data) return <Spinner />;
  const { customer: c, entries } = data;

  // running balance (entries are newest first)
  let running = c.balance;
  const withBalance = entries.map((e) => {
    const row = { ...e, after: running };
    running -= e.type === "GAVE" ? e.amount : -e.amount;
    return row;
  });

  return (
    <>
      <Link to="/khata" className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> Khata
      </Link>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold">{c.name}</h1>
              <button onClick={() => setEditing(true)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title="Edit">
                <Pencil className="size-4" />
              </button>
            </div>
            <p className="text-sm text-slate-500">{c.phone ? prettyPhone(c.phone) : "No mobile number"}</p>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {c.tags.map((t) => (
                <Badge key={t} color="brand">
                  {t}
                </Badge>
              ))}
            </div>
          </div>
          <div className="text-left sm:text-right">
            <p className={cx("text-3xl font-bold", c.balance > 0 ? "text-got" : c.balance < 0 ? "text-gave" : "text-slate-400")}>{rupees(Math.abs(c.balance))}</p>
            <p className="text-sm text-slate-500">{c.balance > 0 ? "You'll get (Lena hai)" : c.balance < 0 ? "You'll give (Dena hai)" : "All settled ✅"}</p>
            {c.lastReminderAt && <p className="mt-1 text-xs text-slate-400">Last reminder {timeAgo(c.lastReminderAt)}</p>}
          </div>
        </div>

        {c.balance > 0 && c.phone && (
          <div className="flex flex-wrap gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3">
            {data.reminder && (
              <a href={data.reminder.waLink} target="_blank" rel="noreferrer">
                <Button variant="whatsapp" size="sm">
                  <MessageCircle className="size-4" /> Remind via my WhatsApp
                </Button>
              </a>
            )}
            <Button variant="secondary" size="sm" loading={remind.isPending && remind.variables === "WHATSAPP"} onClick={() => remind.mutate("WHATSAPP")}>
              <Send className="size-4" /> Auto WhatsApp
            </Button>
            <Button variant="secondary" size="sm" loading={remind.isPending && remind.variables === "CALL"} onClick={() => remind.mutate("CALL")}>
              <PhoneCall className="size-4" /> Reminder call
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                navigator.clipboard.writeText(data.payLink);
                toast("Payment link copied");
              }}
            >
              <Copy className="size-4" /> Copy pay link
            </Button>
          </div>
        )}
      </Card>

      <div className="sticky bottom-16 z-20 mt-4 grid grid-cols-2 gap-3 lg:static">
        <Button size="lg" variant="danger" onClick={() => setEntryType("GAVE")}>
          You gave ₹ (Udhaar)
        </Button>
        <Button size="lg" variant="success" onClick={() => setEntryType("GOT")}>
          You got ₹ (Payment)
        </Button>
      </div>

      <div className="mt-6 flex gap-1 border-b border-slate-200 text-sm font-medium">
        {(
          [
            ["entries", `Entries (${entries.length})`],
            ["bills", `Bills (${data.invoices.length})`],
            ["messages", `Messages (${data.messages.length})`],
            ["360", "360° Profile"],
          ] as const
        ).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={cx("-mb-px border-b-2 px-3 py-2", tab === k ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500")}>
            {label}
          </button>
        ))}
      </div>

      {tab === "360" ? (
        <div className="mt-3">
          <Contact360Panel contactId={c.id} />
        </div>
      ) : (
      <Card className="mt-3">
        {tab === "entries" &&
          (withBalance.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">No entries yet</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                <tr className="border-b border-slate-100">
                  <th className="px-4 py-2.5 font-medium">Date / note</th>
                  <th className="px-4 py-2.5 text-right font-medium text-gave">Gave</th>
                  <th className="px-4 py-2.5 text-right font-medium text-got">Got</th>
                  <th className="hidden px-4 py-2.5 text-right font-medium sm:table-cell">Balance</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {withBalance.map((e) => (
                  <tr key={e.id} className="group">
                    <td className="px-4 py-3">
                      <p className="font-medium">{e.note || (e.type === "GAVE" ? "Udhaar" : "Payment")}</p>
                      <p className="text-xs text-slate-500">{dateIN(e.date)}</p>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-gave">{e.type === "GAVE" ? rupees(e.amount) : ""}</td>
                    <td className="px-4 py-3 text-right font-semibold text-got">{e.type === "GOT" ? rupees(e.amount) : ""}</td>
                    <td className="hidden px-4 py-3 text-right text-slate-600 sm:table-cell">{rupees(e.after)}</td>
                    <td className="pr-3 text-right">
                      {e.invoiceId ? (
                        <Link to={`/bills/${e.invoiceId}`} className="text-slate-400 hover:text-brand-600" title="Open bill">
                          <FileText className="size-4" />
                        </Link>
                      ) : (
                        <button
                          onClick={() => confirm("Delete this entry?") && deleteEntry.mutate(e.id)}
                          className="text-slate-300 opacity-100 hover:text-red-600 sm:opacity-0 sm:group-hover:opacity-100"
                          title="Delete entry"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        {tab === "bills" &&
          (data.invoices.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">No bills yet</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.invoices.map((inv) => (
                <li key={inv.id}>
                  <Link to={`/bills/${inv.id}`} className="flex items-center justify-between px-4 py-3 hover:bg-slate-50">
                    <div>
                      <p className="font-medium">{inv.number}</p>
                      <p className="text-xs text-slate-500">{dateIN(inv.date)}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold">{rupees(inv.total)}</p>
                      <StatusBadge status={inv.status} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          ))}
        {tab === "messages" &&
          (data.messages.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">No messages sent yet</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.messages.map((m) => (
                <li key={m.id} className="px-4 py-3">
                  <div className="mb-1 flex items-center gap-2 text-xs">
                    <Badge color={m.channel === "CALL" ? "blue" : "green"}>{m.channel === "CALL" ? "Call" : "WhatsApp"}</Badge>
                    <span className="font-medium text-slate-600">{m.kind.toLowerCase()}</span>
                    <span className="text-slate-400">· {timeAgo(m.createdAt)}</span>
                    {m.status === "FAILED" && <Badge color="red">Failed</Badge>}
                  </div>
                  <p className="whitespace-pre-line text-sm text-slate-600">{m.body}</p>
                </li>
              ))}
            </ul>
          ))}
      </Card>
      )}

      <EntryModal customer={c} type={entryType} onClose={() => setEntryType(null)} onSaved={refresh} />
      <EditCustomerModal customer={c} open={editing} onClose={() => setEditing(false)} onSaved={refresh} onDelete={() => confirm(`Delete ${c.name} and all entries?`) && deleteCustomer.mutate()} />
    </>
  );
}

function EntryModal({ customer, type, onClose, onSaved }: { customer: Customer; type: "GAVE" | "GOT" | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(todayInput());
  const save = useMutation({
    mutationFn: () => post(`/customers/${customer.id}/entries`, { type, amount: toPaise(amount), note, date }),
    onSuccess: () => {
      toast(type === "GAVE" ? "Udhaar entry saved" : "Payment saved, receipt sent on WhatsApp");
      setAmount("");
      setNote("");
      onSaved();
      onClose();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  return (
    <Modal open={type !== null} onClose={onClose} title={type === "GAVE" ? `You gave to ${customer.name}` : `You got from ${customer.name}`}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
        className="space-y-4"
      >
        <Field label="Amount">
          <MoneyInput autoFocus required value={amount} onChange={setAmount} placeholder="0" className="text-lg" />
        </Field>
        <Field label="Note (optional)">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={type === "GAVE" ? "e.g. Ration, doodh" : "e.g. Cash, UPI"} />
        </Field>
        <Field label="Date">
          <Input type="date" value={date} max={todayInput()} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Button type="submit" variant={type === "GAVE" ? "danger" : "success"} className="w-full" loading={save.isPending} disabled={!amount}>
          Save
        </Button>
      </form>
    </Modal>
  );
}

function EditCustomerModal({ customer, open, onClose, onSaved, onDelete }: { customer: Customer; open: boolean; onClose: () => void; onSaved: () => void; onDelete: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState({
    name: customer.name,
    phone: customer.phone?.replace(/^\+91/, "") ?? "",
    address: customer.address ?? "",
    gstin: customer.gstin ?? "",
    tags: customer.tags.join(", "),
  });
  const save = useMutation({
    mutationFn: () =>
      put(`/customers/${customer.id}`, {
        ...form,
        tags: form.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      }),
    onSuccess: () => {
      toast("Customer updated");
      onSaved();
      onClose();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  return (
    <Modal open={open} onClose={onClose} title="Edit customer">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
        className="space-y-4"
      >
        <Field label="Name">
          <Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="Mobile">
          <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        </Field>
        <Field label="Address">
          <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        </Field>
        <Field label="GSTIN">
          <Input value={form.gstin} maxLength={15} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} />
        </Field>
        <Field label="Tags">
          <Input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
        </Field>
        <div className="flex gap-2">
          <Button type="button" variant="ghost" className="text-red-600" onClick={onDelete}>
            <Trash2 className="size-4" /> Delete
          </Button>
          <Button type="submit" className="flex-1" loading={save.isPending}>
            Save changes
          </Button>
        </div>
      </form>
    </Modal>
  );
}
