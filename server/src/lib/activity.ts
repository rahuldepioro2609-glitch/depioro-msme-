export type ActivityCategory = "ORDER" | "CUSTOMER" | "POST" | "CAMPAIGN" | "REVIEW" | "CREDIT";

export interface ActivityEvent {
  id: string;
  category: ActivityCategory;
  title: string;
  subtitle: string;
  badge?: string;
  tone?: "gray" | "green" | "red" | "amber" | "blue" | "brand";
  href: string;
  timestamp: string;
}

export interface ActivitySources {
  orders: Array<{ id: string; number: number; customerName: string; total: number; status: string; createdAt: Date }>;
  customers: Array<{ id: string; name: string; phone: string | null; createdAt: Date }>;
  posts: Array<{ id: string; headline: string; kind: string; status: string; createdAt: Date }>;
  campaigns: Array<{ id: string; name: string; status: string; sentCount: number; createdAt: Date }>;
  reviews: Array<{ id: string; author: string; rating: number; replyStatus: string; createdAt: Date }>;
  credits: Array<{ id: string; delta: number; balanceAfter: number; reason: string; createdAt: Date }>;
}

const formatInr = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

export function mergeActivityEvents(
  sources: ActivitySources,
  opts?: { category?: ActivityCategory | "ALL"; limit?: number },
): ActivityEvent[] {
  const events: ActivityEvent[] = [];

  for (const o of sources.orders) {
    events.push({
      id: `order:${o.id}`,
      category: "ORDER",
      title: `Order #${o.number} from ${o.customerName}`,
      subtitle: `${formatInr(o.total)} · Status: ${o.status}`,
      badge: o.status,
      tone: o.status === "NEW" ? "amber" : o.status === "DELIVERED" ? "green" : o.status === "CANCELLED" ? "red" : "blue",
      href: "/orders",
      timestamp: o.createdAt.toISOString(),
    });
  }

  for (const c of sources.customers) {
    events.push({
      id: `customer:${c.id}`,
      category: "CUSTOMER",
      title: `New customer: ${c.name}`,
      subtitle: c.phone ? `WhatsApp / Mobile: ${c.phone}` : "Added to CRM directory",
      badge: "CRM",
      tone: "brand",
      href: "/customers",
      timestamp: c.createdAt.toISOString(),
    });
  }

  for (const p of sources.posts) {
    events.push({
      id: `post:${p.id}`,
      category: "POST",
      title: p.headline || `AI ${p.kind} post`,
      subtitle: `${p.kind} creative · ${p.status}`,
      badge: p.status,
      tone: p.status === "PUBLISHED" ? "green" : p.status === "FAILED" ? "red" : "brand",
      href: "/?tab=posts",
      timestamp: p.createdAt.toISOString(),
    });
  }

  for (const camp of sources.campaigns) {
    events.push({
      id: `campaign:${camp.id}`,
      category: "CAMPAIGN",
      title: `Campaign: ${camp.name}`,
      subtitle: camp.sentCount > 0 ? `Delivered to ${camp.sentCount} contacts` : `Status: ${camp.status}`,
      badge: camp.status,
      tone: camp.status === "SENT" ? "green" : camp.status === "FAILED" ? "red" : "blue",
      href: "/marketing",
      timestamp: camp.createdAt.toISOString(),
    });
  }

  for (const r of sources.reviews) {
    events.push({
      id: `review:${r.id}`,
      category: "REVIEW",
      title: `${r.rating}★ Google review by ${r.author}`,
      subtitle: r.replyStatus === "REPLIED" ? "Replied on Google" : "Awaiting owner reply",
      badge: `${r.rating}★`,
      tone: r.rating >= 4 ? "green" : r.rating === 3 ? "amber" : "red",
      href: "/?tab=reviews",
      timestamp: r.createdAt.toISOString(),
    });
  }

  for (const cr of sources.credits) {
    const sign = cr.delta >= 0 ? "+" : "";
    events.push({
      id: `credit:${cr.id}`,
      category: "CREDIT",
      title: `AI Credits ${sign}${cr.delta} (${cr.reason.replace(/_/g, " ")})`,
      subtitle: `Balance after: ${cr.balanceAfter} credits`,
      badge: `${sign}${cr.delta}`,
      tone: cr.delta >= 0 ? "green" : "gray",
      href: "/billing",
      timestamp: cr.createdAt.toISOString(),
    });
  }

  const filtered =
    opts?.category && opts.category !== "ALL"
      ? events.filter((e) => e.category === opts.category)
      : events;

  filtered.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const limit = Math.min(Math.max(opts?.limit ?? 25, 1), 50);
  return filtered.slice(0, limit);
}
