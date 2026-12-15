/**
 * Phase 98 — Communication Delivery Analytics, Read/Reply Funnel & Broadcast ROI Attribution
 *
 * Zero-dependency analytics engine synthesizing:
 * - Outbound MessageLog delivery funnel (Sent -> Delivered -> Read -> Replied)
 * - 7/30/90-day period-over-period deltas across WhatsApp, SMS, and Voice Call
 * - Campaign & Transactional ROI attribution against storefront/POS Orders
 * - IST daily activity buckets, kind/channel breakdowns, actionable insights & OWASP CSV export
 */

export interface AnalyticsMessageRow {
  channel: string;
  kind: string;
  status: string;
  to: string;
  campaignId: string | null;
  automated: boolean;
  createdAt: Date | string;
}

export interface AnalyticsCampaignRow {
  id: string;
  name: string;
  channel: string;
  status: string;
  sentCount: number;
  failedCount: number;
  sentAt: Date | string | null;
  createdAt: Date | string;
}

export interface AnalyticsOrderRow {
  id: string;
  customerPhone: string;
  total: number; // paise
  status: string;
  createdAt: Date | string;
}

export interface CommAnalyticsReport {
  days: number;
  summary: {
    totalOutbound: number;
    deliveredCount: number;
    readCount: number;
    failedCount: number;
    inboundReplies: number;
    deliveryRatePct: number;
    readRatePct: number;
    replyRatePct: number;
    automatedSharePct: number;
    estimatedSpendPaise: number;
    attributedOrdersCount: number;
    attributedRevenuePaise: number;
    roiMultiple: number;
    outboundDeltaPct: number | null;
    revenueDeltaPct: number | null;
  };
  funnel: {
    stage: string;
    count: number;
    ratePct: number;
  }[];
  byChannel: {
    channel: string;
    sent: number;
    delivered: number;
    read: number;
    failed: number;
    deliveryRatePct: number;
    estimatedSpendPaise: number;
  }[];
  byKind: {
    kind: string;
    total: number;
    sent: number;
    failed: number;
  }[];
  campaignRoi: {
    id: string;
    name: string;
    channel: string;
    sentCount: number;
    failedCount: number;
    estimatedCostPaise: number;
    attributedOrders: number;
    attributedRevenuePaise: number;
    roiMultiple: number;
    sentAt: string | null;
  }[];
  dailySeries: {
    dateIst: string;
    outbound: number;
    inbound: number;
    failed: number;
  }[];
  insights: string[];
}

const DEFAULT_COST_PAISE: Record<string, number> = {
  WHATSAPP: 45,
  SMS: 25,
  CALL: 120,
};

function toMs(d: Date | string): number {
  return d instanceof Date ? d.getTime() : Date.parse(String(d));
}

function toIstDateKey(ms: number): string {
  const istMs = ms + 19_800_000;
  return new Date(istMs).toISOString().slice(0, 10);
}

function pctDelta(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? 100 : null;
  return Math.round(((current - previous) / previous) * 100);
}

function normalizePhoneTail(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function buildCommunicationAnalyticsReport(args: {
  days: number;
  messages: AnalyticsMessageRow[];
  campaigns: AnalyticsCampaignRow[];
  orders: AnalyticsOrderRow[];
  costPaise?: Record<string, number>;
  now?: Date;
}): CommAnalyticsReport {
  const days = [7, 30, 90].includes(args.days) ? args.days : 30;
  const nowMs = (args.now ?? new Date()).getTime();
  const currentStartMs = nowMs - days * 86_400_000;
  const prevStartMs = currentStartMs - days * 86_400_000;
  const costs = { ...DEFAULT_COST_PAISE, ...(args.costPaise ?? {}) };

  const currentOutbound: AnalyticsMessageRow[] = [];
  const prevOutbound: AnalyticsMessageRow[] = [];
  const currentInbound: AnalyticsMessageRow[] = [];

  for (const m of args.messages) {
    const ms = toMs(m.createdAt);
    if (!Number.isFinite(ms)) continue;
    const isInbound = m.kind.toUpperCase() === "INBOUND";
    if (ms >= currentStartMs && ms <= nowMs) {
      if (isInbound) currentInbound.push(m);
      else currentOutbound.push(m);
    } else if (ms >= prevStartMs && ms < currentStartMs && !isInbound) {
      prevOutbound.push(m);
    }
  }

  let deliveredCount = 0;
  let readCount = 0;
  let failedCount = 0;
  let automatedCount = 0;
  let estimatedSpendPaise = 0;

  const channelMap = new Map<
    string,
    { channel: string; sent: number; delivered: number; read: number; failed: number; estimatedSpendPaise: number }
  >();
  const kindMap = new Map<string, { kind: string; total: number; sent: number; failed: number }>();
  const dailyMap = new Map<string, { dateIst: string; outbound: number; inbound: number; failed: number }>();
  const contactedPhoneLastMs = new Map<string, number>();

  for (const m of currentOutbound) {
    const ch = m.channel.toUpperCase();
    const st = m.status.toUpperCase();
    const ms = toMs(m.createdAt);
    const tail = normalizePhoneTail(m.to);
    const isFailed = st === "FAILED";
    const isRead = st === "READ";
    const isDelivered = st === "DELIVERED" || isRead || st === "SENT";

    if (isDelivered) deliveredCount++;
    if (isRead) readCount++;
    if (isFailed) failedCount++;
    if (m.automated) automatedCount++;

    const unitCost = costs[ch] ?? 45;
    if (!isFailed) {
      estimatedSpendPaise += unitCost;
      if (tail) {
        const prevT = contactedPhoneLastMs.get(tail) ?? 0;
        if (ms > prevT) contactedPhoneLastMs.set(tail, ms);
      }
    }

    const chEntry = channelMap.get(ch) ?? {
      channel: ch,
      sent: 0,
      delivered: 0,
      read: 0,
      failed: 0,
      estimatedSpendPaise: 0,
    };
    chEntry.sent++;
    if (isDelivered) chEntry.delivered++;
    if (isRead) chEntry.read++;
    if (isFailed) chEntry.failed++;
    if (!isFailed) chEntry.estimatedSpendPaise += unitCost;
    channelMap.set(ch, chEntry);

    const kEntry = kindMap.get(m.kind) ?? { kind: m.kind, total: 0, sent: 0, failed: 0 };
    kEntry.total++;
    if (isFailed) kEntry.failed++;
    else kEntry.sent++;
    kindMap.set(m.kind, kEntry);

    const dayKey = toIstDateKey(ms);
    const dEntry = dailyMap.get(dayKey) ?? { dateIst: dayKey, outbound: 0, inbound: 0, failed: 0 };
    dEntry.outbound++;
    if (isFailed) dEntry.failed++;
    dailyMap.set(dayKey, dEntry);
  }

  for (const m of currentInbound) {
    const dayKey = toIstDateKey(toMs(m.createdAt));
    const dEntry = dailyMap.get(dayKey) ?? { dateIst: dayKey, outbound: 0, inbound: 0, failed: 0 };
    dEntry.inbound++;
    dailyMap.set(dayKey, dEntry);
  }

  const totalOutbound = currentOutbound.length;
  const inboundReplies = currentInbound.length;
  const deliveryRatePct = totalOutbound > 0 ? Math.round((deliveredCount / totalOutbound) * 100) : 100;
  const readRatePct = deliveredCount > 0 ? Math.round((readCount / deliveredCount) * 100) : 0;
  const replyRatePct = deliveredCount > 0 ? Math.min(100, Math.round((inboundReplies / deliveredCount) * 100)) : 0;
  const automatedSharePct = totalOutbound > 0 ? Math.round((automatedCount / totalOutbound) * 100) : 0;

  // Attribute non-cancelled orders from contacted customers within 7 days of message
  let attributedOrdersCount = 0;
  let attributedRevenuePaise = 0;
  let prevAttributedRevenuePaise = 0;

  for (const ord of args.orders) {
    if (ord.status.toUpperCase() === "CANCELLED") continue;
    const oms = toMs(ord.createdAt);
    if (!Number.isFinite(oms)) continue;
    const tail = normalizePhoneTail(ord.customerPhone);
    const msgMs = tail ? contactedPhoneLastMs.get(tail) : undefined;

    if (oms >= currentStartMs && oms <= nowMs && msgMs && oms >= msgMs - 86_400_000) {
      attributedOrdersCount++;
      attributedRevenuePaise += Math.max(0, ord.total);
    } else if (oms >= prevStartMs && oms < currentStartMs) {
      prevAttributedRevenuePaise += Math.max(0, ord.total);
    }
  }

  const roiMultiple =
    estimatedSpendPaise > 0
      ? Number((attributedRevenuePaise / estimatedSpendPaise).toFixed(1))
      : 0;

  // Per-campaign ROI attribution (7-day window after campaign sentAt)
  const campaignRoi = args.campaigns
    .filter((c) => c.status === "SENT" || c.sentCount > 0)
    .slice(0, 15)
    .map((c) => {
      const unitCost = costs[c.channel.toUpperCase()] ?? 45;
      const estimatedCostPaise = Math.max(0, c.sentCount) * unitCost;
      const campPhones = new Set(
        currentOutbound
          .filter((m) => m.campaignId === c.id && m.status !== "FAILED")
          .map((m) => normalizePhoneTail(m.to))
          .filter(Boolean),
      );
      const sentMs = c.sentAt ? toMs(c.sentAt) : toMs(c.createdAt);
      const windowEnd = sentMs + 7 * 86_400_000;
      let campOrders = 0;
      let campRev = 0;

      if (campPhones.size > 0) {
        for (const ord of args.orders) {
          if (ord.status.toUpperCase() === "CANCELLED") continue;
          const oms = toMs(ord.createdAt);
          if (oms >= sentMs && oms <= windowEnd && campPhones.has(normalizePhoneTail(ord.customerPhone))) {
            campOrders++;
            campRev += Math.max(0, ord.total);
          }
        }
      }

      return {
        id: c.id,
        name: c.name,
        channel: c.channel,
        sentCount: c.sentCount,
        failedCount: c.failedCount,
        estimatedCostPaise,
        attributedOrders: campOrders,
        attributedRevenuePaise: campRev,
        roiMultiple: estimatedCostPaise > 0 ? Number((campRev / estimatedCostPaise).toFixed(1)) : 0,
        sentAt: c.sentAt ? new Date(toMs(c.sentAt)).toISOString() : null,
      };
    });

  const funnel = [
    { stage: "Outbound Sent", count: totalOutbound, ratePct: totalOutbound > 0 ? 100 : 0 },
    { stage: "Delivered", count: deliveredCount, ratePct: deliveryRatePct },
    { stage: "Read Receipts", count: readCount, ratePct: totalOutbound > 0 ? Math.round((readCount / totalOutbound) * 100) : 0 },
    { stage: "Customer Replies", count: inboundReplies, ratePct: replyRatePct },
    {
      stage: "Attributed Orders",
      count: attributedOrdersCount,
      ratePct: totalOutbound > 0 ? Math.min(100, Math.round((attributedOrdersCount / totalOutbound) * 100)) : 0,
    },
  ];

  const byChannel = Array.from(channelMap.values()).map((c) => ({
    ...c,
    deliveryRatePct: c.sent > 0 ? Math.round((c.delivered / c.sent) * 100) : 100,
  }));

  const byKind = Array.from(kindMap.values()).sort((a, b) => b.total - a.total).slice(0, 12);
  const dailySeries = Array.from(dailyMap.values()).sort((a, b) => a.dateIst.localeCompare(b.dateIst));

  const insights: string[] = [];
  if (totalOutbound === 0) {
    insights.push("No outbound WhatsApp, SMS, or Voice messages recorded in this window yet.");
  } else {
    if (deliveryRatePct < 90) {
      insights.push(`Delivery rate is ${deliveryRatePct}%. Enable Multi-Channel Failover (SMS/Voice) to recover failed sends.`);
    } else {
      insights.push(`Strong ${deliveryRatePct}% multi-channel delivery reliability across ${totalOutbound} messages.`);
    }
    if (automatedSharePct >= 40) {
      insights.push(`${automatedSharePct}% of your messaging is automated via Triggers & Chatbot flows.`);
    } else {
      insights.push(`Only ${automatedSharePct}% of sends are automated — enable Order & Khata Auto-Alerts to save manual effort.`);
    }
    if (roiMultiple >= 3) {
      insights.push(`Attributed order revenue generated a ${roiMultiple}x return on estimated messaging spend.`);
    }
  }

  return {
    days,
    summary: {
      totalOutbound,
      deliveredCount,
      readCount,
      failedCount,
      inboundReplies,
      deliveryRatePct,
      readRatePct,
      replyRatePct,
      automatedSharePct,
      estimatedSpendPaise,
      attributedOrdersCount,
      attributedRevenuePaise,
      roiMultiple,
      outboundDeltaPct: pctDelta(totalOutbound, prevOutbound.length),
      revenueDeltaPct: pctDelta(attributedRevenuePaise, prevAttributedRevenuePaise),
    },
    funnel,
    byChannel,
    byKind,
    campaignRoi,
    dailySeries,
    insights,
  };
}

function csvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function formatCommAnalyticsCsv(report: CommAnalyticsReport): string {
  const lines: string[] = [
    ["Metric", "Value"].map(csvCell).join(","),
    ["Window (Days)", report.days].map(csvCell).join(","),
    ["Total Outbound", report.summary.totalOutbound].map(csvCell).join(","),
    ["Delivered", report.summary.deliveredCount].map(csvCell).join(","),
    ["Delivery Rate %", report.summary.deliveryRatePct].map(csvCell).join(","),
    ["Inbound Replies", report.summary.inboundReplies].map(csvCell).join(","),
    ["Attributed Orders", report.summary.attributedOrdersCount].map(csvCell).join(","),
    ["Attributed Revenue (INR)", (report.summary.attributedRevenuePaise / 100).toFixed(2)].map(csvCell).join(","),
    ["Estimated Spend (INR)", (report.summary.estimatedSpendPaise / 100).toFixed(2)].map(csvCell).join(","),
    ["ROI Multiple", `${report.summary.roiMultiple}x`].map(csvCell).join(","),
    "",
    ["Campaign", "Channel", "Sent", "Failed", "Est. Cost (INR)", "Attributed Orders", "Attributed Revenue (INR)", "ROI"].map(csvCell).join(","),
  ];

  for (const c of report.campaignRoi) {
    lines.push(
      [
        c.name,
        c.channel,
        c.sentCount,
        c.failedCount,
        (c.estimatedCostPaise / 100).toFixed(2),
        c.attributedOrders,
        (c.attributedRevenuePaise / 100).toFixed(2),
        `${c.roiMultiple}x`,
      ]
        .map(csvCell)
        .join(","),
    );
  }

  return lines.join("\n");
}
