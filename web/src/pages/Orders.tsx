import { tr } from "../lib/i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, MapPin, MessageCircle, ShoppingBag } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Badge, Button, Card, EmptyState, PageHeader, Spinner, cx, errorText, useToast } from "../components/ui";
import { api, post, put } from "../lib/api";
import { useBusiness } from "../lib/auth";
import { prettyPhone, rupees, timeAgo } from "../lib/format";
import type { Invoice, Order, OrderStatus } from "../lib/types";

const STATUS: Record<OrderStatus, { label: string; color: "amber" | "blue" | "brand" | "green" | "gray" }> = {
  NEW: { label: tr("New"), color: "amber" },
  ACCEPTED: { label: tr("Accepted"), color: "blue" },
  READY: { label: tr("Ready"), color: "brand" },
  DELIVERED: { label: tr("Delivered"), color: "green" },
  CANCELLED: { label: tr("Cancelled"), color: "gray" },
};
const NEXT: Partial<Record<OrderStatus, OrderStatus>> = { NEW: "ACCEPTED", ACCEPTED: "READY", READY: "DELIVERED" };

export function OrdersPage() {
  const business = useBusiness();
  const [filter, setFilter] = useState<OrderStatus | "">("");
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const { data, isLoading } = useQuery({ queryKey: ["orders", filter], queryFn: () => api<Order[]>(`/orders${filter ? `?status=${filter}` : ""}`), refetchInterval: 30_000 });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["orders"] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
  };
  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: OrderStatus }) => put(`/orders/${id}/status`, { status }),
    onSuccess: (_d, v) => {
      toast(tr("Order {s}, customer notified on WhatsApp", { s: STATUS[v.status].label.toLowerCase() }));
      refresh();
    },
    onError: (e) => toast(errorText(e), "error"),
  });
  const bill = useMutation({
    mutationFn: (id: string) => post<Invoice>(`/orders/${id}/invoice`, { paid: true }),
    onSuccess: (inv) => {
      toast(`Bill ${inv.number} created`);
      refresh();
      navigate(`/bills/${inv.id}`);
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  return (
    <>
      <PageHeader
        title={tr("Online orders")}
        subtitle={
          <>
            {tr("Orders from your store")}{" "}
            <a href={`/s/${business.storeSlug}`} target="_blank" rel="noreferrer" className="font-medium text-brand-600 hover:underline">
              /s/{business.storeSlug}
            </a>
          </>
        }
      />
      <div className="mb-4 flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 text-sm font-medium sm:inline-flex">
        {(["", "NEW", "ACCEPTED", "READY", "DELIVERED", "CANCELLED"] as const).map((s) => (
          <button key={s} onClick={() => setFilter(s)} className={cx("rounded-lg px-3 py-1.5 whitespace-nowrap", filter === s ? "bg-white shadow-sm" : "text-slate-600")}>
            {s ? STATUS[s].label : tr("All")}
          </button>
        ))}
      </div>

      {isLoading ? (
        <Spinner />
      ) : !data?.length ? (
        <Card>
          <EmptyState
            icon={<ShoppingBag className="size-6" />}
            title={tr("No orders here")}
            text={tr("Apna store link WhatsApp par share karein. Naye orders yahan aayenge aur aapko WhatsApp alert milega.")}
            action={
              <Link to="/store">
                <Button>{tr("Share my store")}</Button>
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {data.map((o) => {
            const next = NEXT[o.status];
            return (
              <Card key={o.id} className="p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold">#{o.number}</h3>
                      <Badge color={STATUS[o.status].color}>{STATUS[o.status].label}</Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">{timeAgo(o.createdAt)}</p>
                  </div>
                  <p className="text-lg font-bold">{rupees(o.total)}</p>
                </div>
                <div className="mt-3 text-sm">
                  <p className="font-medium">{o.customerName}</p>
                  <p className="text-slate-500">{prettyPhone(o.customerPhone)}</p>
                  {o.address && (
                    <p className="mt-1 flex items-start gap-1 text-slate-500">
                      <MapPin className="mt-0.5 size-3.5 shrink-0" /> {o.address}
                    </p>
                  )}
                  {o.note && <p className="mt-1 rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-800">{tr("Note:")} {o.note}</p>}
                </div>
                <ul className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-sm">
                  {o.items.map((it) => (
                    <li key={it.id} className="flex justify-between">
                      <span>
                        {it.qty} × {it.name}
                      </span>
                      <span className="text-slate-600">{rupees(it.total)}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-4 flex flex-wrap gap-2">
                  {next && (
                    <Button size="sm" onClick={() => setStatus.mutate({ id: o.id, status: next })} loading={setStatus.isPending && setStatus.variables?.id === o.id}>
                      {tr("Mark")} {STATUS[next].label.toLowerCase()}
                    </Button>
                  )}
                  {o.invoice ? (
                    <Link to={`/bills/${o.invoice.id}`}>
                      <Button size="sm" variant="secondary">
                        <FileText className="size-4" /> {o.invoice.number}
                      </Button>
                    </Link>
                  ) : (
                    o.status !== "CANCELLED" && (
                      <Button size="sm" variant="secondary" onClick={() => bill.mutate(o.id)} loading={bill.isPending && bill.variables === o.id}>
                        <FileText className="size-4" /> {tr("Create bill")}
                      </Button>
                    )
                  )}
                  <a href={`https://wa.me/${o.customerPhone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer">
                    <Button size="sm" variant="ghost">
                      <MessageCircle className="size-4" /> {tr("Chat")}
                    </Button>
                  </a>
                  {o.status !== "CANCELLED" && o.status !== "DELIVERED" && (
                    <Button size="sm" variant="ghost" className="text-red-600" onClick={() => confirm(tr("Cancel this order?")) && setStatus.mutate({ id: o.id, status: "CANCELLED" })}>
                      {tr("Cancel")}
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
