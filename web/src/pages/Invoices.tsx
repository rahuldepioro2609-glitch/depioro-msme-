import { useQuery } from "@tanstack/react-query";
import { FilePlus2, FileText, Search } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Button, Card, EmptyState, ErrorState, Input, PageHeader, Spinner, cx } from "../components/ui";
import { api } from "../lib/api";
import { dateIN, rupees } from "../lib/format";
import type { Invoice, InvoiceStatus } from "../lib/types";
import { StatusBadge } from "./Dashboard";

const FILTERS: [InvoiceStatus | "", string][] = [
  ["", "All"],
  ["UNPAID", "Unpaid"],
  ["PARTIAL", "Partial"],
  ["PAID", "Paid"],
  ["CANCELLED", "Cancelled"],
];

export function InvoicesPage() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<InvoiceStatus | "">("");
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["invoices", q, status],
    queryFn: () => api<Invoice[]>(`/invoices?q=${encodeURIComponent(q)}${status ? `&status=${status}` : ""}`),
    placeholderData: (p) => p,
  });
  const total = data?.filter((i) => i.status !== "CANCELLED").reduce((s, i) => s + i.total, 0) ?? 0;
  const due = data?.filter((i) => i.status !== "CANCELLED").reduce((s, i) => s + i.total - i.paidAmount, 0) ?? 0;

  return (
    <>
      <PageHeader
        title="Bills"
        subtitle={`${data?.length ?? 0} bills · ${rupees(total)} total · ${rupees(due)} pending`}
        actions={
          <Link to="/bills/new">
            <Button>
              <FilePlus2 className="size-4" /> New GST bill
            </Button>
          </Link>
        }
      />
      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input placeholder="Search bill no. or customer" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
          </div>
          <div className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 text-sm font-medium">
            {FILTERS.map(([k, label]) => (
              <button key={k} onClick={() => setStatus(k)} className={cx("rounded-lg px-3 py-1.5", status === k ? "bg-white shadow-sm" : "text-slate-600")}>
                {label}
              </button>
            ))}
          </div>
        </div>
        {isError ? (
          <div className="p-4"><ErrorState onRetry={() => refetch()} /></div>
        ) : isLoading ? (
          <Spinner />
        ) : !data?.length ? (
          <EmptyState
            icon={<FileText className="size-6" />}
            title="No bills yet"
            text="GST bill banaiye aur customer ko WhatsApp par bhejiye."
            action={
              <Link to="/bills/new">
                <Button>Create bill</Button>
              </Link>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                <tr className="border-b border-slate-100">
                  <th className="px-4 py-3 font-medium">Bill</th>
                  <th className="px-4 py-3 font-medium">Customer</th>
                  <th className="hidden px-4 py-3 font-medium sm:table-cell">Date</th>
                  <th className="px-4 py-3 text-right font-medium">Amount</th>
                  <th className="hidden px-4 py-3 text-right font-medium sm:table-cell">Due</th>
                  <th className="px-4 py-3 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.map((inv) => (
                  <tr key={inv.id} className="cursor-pointer hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold text-brand-700">
                      <Link to={`/bills/${inv.id}`}>{inv.number}</Link>
                    </td>
                    <td className="px-4 py-3">
                      <Link to={`/bills/${inv.id}`} className="block">
                        {inv.customerName}
                        {inv.customerGstin && <span className="ml-1 text-xs text-slate-400">B2B</span>}
                      </Link>
                    </td>
                    <td className="hidden px-4 py-3 text-slate-500 sm:table-cell">{dateIN(inv.date)}</td>
                    <td className="px-4 py-3 text-right font-semibold">{rupees(inv.total)}</td>
                    <td className="hidden px-4 py-3 text-right text-slate-600 sm:table-cell">{inv.status === "CANCELLED" ? "-" : rupees(inv.total - inv.paidAmount)}</td>
                    <td className="px-4 py-3 text-right">
                      <StatusBadge status={inv.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
