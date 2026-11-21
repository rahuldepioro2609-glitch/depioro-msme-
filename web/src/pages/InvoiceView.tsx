import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Ban, Copy, IndianRupee, MessageCircle, Printer, Send } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { InvoiceDoc } from "../components/InvoiceDoc";
import { Button, Field, Modal, MoneyInput, Select, Spinner, errorText, useToast } from "../components/ui";
import { api, post } from "../lib/api";
import { rupees, toPaise } from "../lib/format";
import type { Business, Invoice, InvoiceItem } from "../lib/types";
import { StatusBadge } from "./Dashboard";

interface Detail {
  invoice: Invoice & { items: InvoiceItem[] };
  business: Business;
  shareLink: string;
  waLink: string | null;
  shareText: string;
}

export function InvoiceViewPage() {
  const { id } = useParams();
  const qc = useQueryClient();
  const toast = useToast();
  const [paying, setPaying] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ["invoice", id], queryFn: () => api<Detail>(`/invoices/${id}`) });

  const refresh = () => ["invoice", "invoices", "dashboard", "customers", "customer"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const send = useMutation({
    mutationFn: () => post(`/invoices/${id}/send`),
    onSuccess: () => toast("Bill sent on WhatsApp ✅"),
    onError: (e) => toast(errorText(e), "error"),
  });
  const cancel = useMutation({
    mutationFn: () => post(`/invoices/${id}/cancel`),
    onSuccess: () => {
      toast("Bill cancelled");
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (isLoading || !data) return <Spinner />;
  const { invoice } = data;
  const due = invoice.total - invoice.paidAmount;

  return (
    <>
      <div className="no-print mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link to="/bills" className="mb-2 inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800">
            <ArrowLeft className="size-4" /> Bills
          </Link>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold">{invoice.number}</h1>
            <StatusBadge status={invoice.status} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {data.waLink && (
            <a href={data.waLink} target="_blank" rel="noreferrer">
              <Button variant="whatsapp" size="sm">
                <MessageCircle className="size-4" /> Share on WhatsApp
              </Button>
            </a>
          )}
          {invoice.customerPhone && invoice.status !== "CANCELLED" && (
            <Button variant="secondary" size="sm" onClick={() => send.mutate()} loading={send.isPending}>
              <Send className="size-4" /> Auto-send
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => window.print()}>
            <Printer className="size-4" /> Print / PDF
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              navigator.clipboard.writeText(data.shareLink);
              toast("Bill link copied");
            }}
          >
            <Copy className="size-4" /> Copy link
          </Button>
          {due > 0 && invoice.status !== "CANCELLED" && (
            <Button size="sm" variant="success" onClick={() => setPaying(true)}>
              <IndianRupee className="size-4" /> Record payment
            </Button>
          )}
          {invoice.status !== "CANCELLED" && (
            <Button size="sm" variant="ghost" className="text-red-600" onClick={() => confirm("Cancel this bill? Khata entries for it will be removed and stock restored.") && cancel.mutate()}>
              <Ban className="size-4" /> Cancel
            </Button>
          )}
        </div>
      </div>
      <InvoiceDoc invoice={invoice} items={invoice.items} business={data.business} />
      <PaymentModal open={paying} onClose={() => setPaying(false)} invoiceId={invoice.id} due={due} onSaved={refresh} />
    </>
  );
}

function PaymentModal({ open, onClose, invoiceId, due, onSaved }: { open: boolean; onClose: () => void; invoiceId: string; due: number; onSaved: () => void }) {
  const toast = useToast();
  const [amount, setAmount] = useState(String(due / 100));
  const [mode, setMode] = useState("UPI");
  const save = useMutation({
    mutationFn: () => post(`/invoices/${invoiceId}/payments`, { amount: toPaise(amount), mode }),
    onSuccess: () => {
      toast("Payment recorded");
      onSaved();
      onClose();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  return (
    <Modal open={open} onClose={onClose} title="Record payment">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
        className="space-y-4"
      >
        <Field label={`Amount (due ${rupees(due)})`}>
          <MoneyInput autoFocus value={amount} onChange={setAmount} />
        </Field>
        <Field label="Mode">
          <Select value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="UPI">UPI</option>
            <option value="CASH">Cash</option>
            <option value="CARD">Card</option>
            <option value="BANK">Bank transfer</option>
            <option value="CHEQUE">Cheque</option>
          </Select>
        </Field>
        <Button type="submit" variant="success" className="w-full" loading={save.isPending}>
          Save payment
        </Button>
      </form>
    </Modal>
  );
}
