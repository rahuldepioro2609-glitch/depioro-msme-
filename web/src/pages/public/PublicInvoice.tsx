import { useQuery } from "@tanstack/react-query";
import { FileText, Printer, Smartphone } from "lucide-react";
import { useParams } from "react-router-dom";
import { InvoiceDoc } from "../../components/InvoiceDoc";
import { Button, Spinner } from "../../components/ui";
import { api } from "../../lib/api";
import { rupees, upiLink } from "../../lib/format";
import type { Business, Invoice, InvoiceItem } from "../../lib/types";

export function PublicInvoicePage() {
  const { publicId } = useParams();
  const { data, isLoading, error } = useQuery({
    queryKey: ["public-invoice", publicId],
    queryFn: () => api<Invoice & { items: InvoiceItem[]; business: Business }>(`/public/invoices/${publicId}`),
    retry: false,
  });
  if (isLoading) return <Spinner className="min-h-screen" />;
  if (error || !data)
    return (
      <div className="flex min-h-screen flex-col items-center justify-center text-center">
        <FileText className="size-10 text-slate-300" />
        <p className="mt-3 font-semibold">Bill not found</p>
      </div>
    );
  const due = data.total - data.paidAmount;
  return (
    <div className="min-h-screen px-3 py-6 sm:py-10">
      <div className="no-print mx-auto mb-4 flex max-w-3xl flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-500">
          Bill from <b className="text-slate-800">{data.business.name}</b>
        </p>
        <div className="flex gap-2">
          {due > 0 && data.status !== "CANCELLED" && data.business.upiId && (
            <a href={upiLink(data.business.upiId, data.business.name, due, `Bill ${data.number}`)}>
              <Button size="sm" variant="success">
                <Smartphone className="size-4" /> Pay {rupees(due)} via UPI
              </Button>
            </a>
          )}
          <Button size="sm" variant="secondary" onClick={() => window.print()}>
            <Printer className="size-4" /> Download PDF
          </Button>
        </div>
      </div>
      <InvoiceDoc invoice={data} items={data.items} business={data.business} />
    </div>
  );
}
