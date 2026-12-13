import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  Megaphone,
  MessageSquareReply,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Users,
  Wand2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useBusiness } from "../lib/auth";
import { timeAgo } from "../lib/format";
import { Badge, Button, Drawer, EmptyState, Skeleton, Tabs, type TabItem } from "./ui";

type ActivityCategory = "ORDER" | "CUSTOMER" | "POST" | "CAMPAIGN" | "REVIEW" | "CREDIT";

interface ActivityEvent {
  id: string;
  category: ActivityCategory;
  title: string;
  subtitle: string;
  badge?: string;
  tone?: "gray" | "green" | "red" | "amber" | "blue" | "brand";
  href: string;
  timestamp: string;
}

const ICONS: Record<ActivityCategory, React.ElementType> = {
  ORDER: ShoppingBag,
  CUSTOMER: Users,
  POST: Wand2,
  CAMPAIGN: Megaphone,
  REVIEW: MessageSquareReply,
  CREDIT: Sparkles,
};

export function ActivityDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const business = useBusiness();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<"ALL" | ActivityCategory>("ALL");

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["business-activity", business.id],
    queryFn: () => api<{ events: ActivityEvent[] }>("/business/activity?limit=35"),
    enabled: open,
    staleTime: 15_000,
  });

  // Allow Command Palette or other triggers to open/refresh smoothly
  useEffect(() => {
    if (open) void refetch();
  }, [open, refetch]);

  const allEvents = data?.events ?? [];
  const visible = filter === "ALL" ? allEvents : allEvents.filter((e) => e.category === filter);

  const tabs: TabItem<"ALL" | ActivityCategory>[] = [
    { id: "ALL", label: "All", count: allEvents.length },
    { id: "ORDER", label: "Orders", count: allEvents.filter((e) => e.category === "ORDER").length },
    { id: "CUSTOMER", label: "Customers", count: allEvents.filter((e) => e.category === "CUSTOMER").length },
    { id: "POST", label: "AI Posts", count: allEvents.filter((e) => e.category === "POST").length },
    { id: "REVIEW", label: "Reviews", count: allEvents.filter((e) => e.category === "REVIEW").length },
    { id: "CREDIT", label: "Credits", count: allEvents.filter((e) => e.category === "CREDIT").length },
  ];

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Workspace Activity"
      subtitle={`Live timeline for ${business.name}`}
      footer={
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>Showing {visible.length} recent events</span>
          <Button type="button" variant="secondary" size="sm" loading={isFetching} onClick={() => void refetch()}>
            <RefreshCw className="size-3.5" /> Refresh
          </Button>
        </div>
      }
    >
      <Tabs items={tabs} value={filter} onChange={setFilter} variant="pills" className="mb-4" />

      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<Activity className="size-6" />}
          title="No activity yet"
          text="Orders, new customers, AI posts, Google reviews, and credit updates will appear here in real time."
        />
      ) : (
        <ul className="space-y-2">
          {visible.map((ev) => {
            const Icon = ICONS[ev.category] ?? Activity;
            return (
              <li key={ev.id}>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate(ev.href);
                  }}
                  className="flex w-full items-start gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 text-left transition hover:border-brand-200 hover:bg-slate-50/70 cursor-pointer"
                >
                  <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-semibold text-slate-900">{ev.title}</p>
                      {ev.badge && <Badge color={ev.tone ?? "gray"}>{ev.badge}</Badge>}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500">{ev.subtitle}</p>
                    <p className="mt-1 text-[11px] text-slate-400">{timeAgo(ev.timestamp)}</p>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Drawer>
  );
}
