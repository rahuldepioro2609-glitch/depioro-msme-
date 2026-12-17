import crypto from "node:crypto";
import { normalizeCrmPhone, normalizeCrmTags, type CrmLeadSource } from "./crmFoundation.js";

export const CRM_CAPTURE_RULE_TYPE = "CRM_LEAD_CAPTURE_CONFIG";

export const CRM_CAPTURE_CHANNELS = [
  "WEB_FORM",
  "MICROSITE",
  "WHATSAPP",
  "GBP",
  "LEAD_ADS",
] as const;

export type CrmCaptureChannel = (typeof CRM_CAPTURE_CHANNELS)[number];

export interface CrmCaptureChannelRule {
  enabled: boolean;
  defaultTags: string[];
}

export interface CrmLeadCaptureConfig {
  enabled: boolean;
  autoCreateCustomer: boolean;
  notifyOwner: boolean;
  dedupeOpenLeads: boolean;
  defaultStageSlug: string;
  webhookSecret: string;
  channels: Record<CrmCaptureChannel, CrmCaptureChannelRule>;
}

export interface RawCapturedLeadInput {
  channel: CrmCaptureChannel;
  name: string;
  phone?: string | null;
  email?: string | null;
  company?: string | null;
  notes?: string | null;
  estimatedValuePaise?: number | null;
  tags?: string[];
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  productInterest?: string | null;
  externalRef?: string | null;
}

export interface NormalizedCapturedLead {
  channel: CrmCaptureChannel;
  source: CrmLeadSource;
  name: string;
  phone: string | null;
  email: string | null;
  company: string | null;
  notes: string | null;
  estimatedValuePaise: number;
  tags: string[];
  activityTitle: string;
  activityBody: string;
}

export interface CaptureMetricsLeadInput {
  id: string;
  source: string;
  status: string;
  estimatedValuePaise: number;
  tags: string[];
  createdAt: Date | string;
}

export interface CaptureChannelMetric {
  channel: CrmCaptureChannel;
  label: string;
  enabled: boolean;
  totalLeads: number;
  openLeads: number;
  wonLeads: number;
  conversionRatePct: number;
  pipelineValuePaise: number;
  wonValuePaise: number;
}

export interface CaptureSummary {
  totalCapturedLeads: number;
  last30DaysCaptured: number;
  totalCapturedValuePaise: number;
  overallConversionPct: number;
  channels: CaptureChannelMetric[];
}

export const CHANNEL_LABELS: Record<CrmCaptureChannel, string> = {
  WEB_FORM: "Website Embed Form",
  MICROSITE: "Depioro Microsite",
  WHATSAPP: "WhatsApp Inbound",
  GBP: "Google Business Profile",
  LEAD_ADS: "Meta / Google Lead Ads",
};

export function generateCaptureWebhookSecret(): string {
  return `dp_cap_${crypto.randomBytes(18).toString("hex")}`;
}

export function getDefaultCaptureConfig(existingSecret?: string): CrmLeadCaptureConfig {
  return {
    enabled: true,
    autoCreateCustomer: false,
    notifyOwner: true,
    dedupeOpenLeads: true,
    defaultStageSlug: "new-lead",
    webhookSecret: existingSecret && existingSecret.length >= 12 ? existingSecret : generateCaptureWebhookSecret(),
    channels: {
      WEB_FORM: { enabled: true, defaultTags: ["web-form"] },
      MICROSITE: { enabled: true, defaultTags: ["microsite"] },
      WHATSAPP: { enabled: true, defaultTags: ["whatsapp-inbound"] },
      GBP: { enabled: true, defaultTags: ["gbp-lead"] },
      LEAD_ADS: { enabled: true, defaultTags: ["lead-ads"] },
    },
  };
}

export function normalizeCaptureConfig(raw: unknown): CrmLeadCaptureConfig {
  const base = getDefaultCaptureConfig();
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;
  const rawChannels = (obj.channels && typeof obj.channels === "object" ? obj.channels : {}) as Record<
    string,
    unknown
  >;

  const channels = { ...base.channels };
  for (const ch of CRM_CAPTURE_CHANNELS) {
    const chRaw = rawChannels[ch];
    if (chRaw && typeof chRaw === "object") {
      const c = chRaw as Record<string, unknown>;
      channels[ch] = {
        enabled: typeof c.enabled === "boolean" ? c.enabled : base.channels[ch].enabled,
        defaultTags: Array.isArray(c.defaultTags)
          ? normalizeCrmTags(c.defaultTags.map(String))
          : base.channels[ch].defaultTags,
      };
    }
  }

  return {
    enabled: typeof obj.enabled === "boolean" ? obj.enabled : base.enabled,
    autoCreateCustomer:
      typeof obj.autoCreateCustomer === "boolean" ? obj.autoCreateCustomer : base.autoCreateCustomer,
    notifyOwner: typeof obj.notifyOwner === "boolean" ? obj.notifyOwner : base.notifyOwner,
    dedupeOpenLeads:
      typeof obj.dedupeOpenLeads === "boolean" ? obj.dedupeOpenLeads : base.dedupeOpenLeads,
    defaultStageSlug:
      typeof obj.defaultStageSlug === "string" && obj.defaultStageSlug.trim()
        ? obj.defaultStageSlug.trim()
        : base.defaultStageSlug,
    webhookSecret:
      typeof obj.webhookSecret === "string" && obj.webhookSecret.trim().length >= 12
        ? obj.webhookSecret.trim()
        : base.webhookSecret,
    channels,
  };
}

export function mapCaptureChannelToCrmSource(channel: CrmCaptureChannel): CrmLeadSource {
  switch (channel) {
    case "WEB_FORM":
    case "MICROSITE":
      return "WEB_STORE";
    case "WHATSAPP":
      return "WHATSAPP";
    case "GBP":
      return "GBP";
    case "LEAD_ADS":
      return "SOCIAL";
  }
}

export function verifyCaptureWebhookSecret(expectedSecret: string, providedSecret: string | undefined): boolean {
  if (!expectedSecret || !providedSecret) return false;
  try {
    const a = Buffer.from(expectedSecret, "utf8");
    const b = Buffer.from(providedSecret.trim(), "utf8");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function normalizeCapturedLeadPayload(
  input: RawCapturedLeadInput,
  config: CrmLeadCaptureConfig,
): NormalizedCapturedLead {
  const name = input.name.trim().slice(0, 100);
  if (!name) throw new Error("Lead name is required");

  const phone = normalizeCrmPhone(input.phone);
  if (input.phone && input.phone.trim() && !phone) {
    throw new Error("Invalid mobile number format");
  }

  const email = input.email && input.email.trim() ? input.email.trim().toLowerCase().slice(0, 120) : null;
  if (!phone && !email) {
    throw new Error("Provide at least a mobile number or email address");
  }

  const channelRule = config.channels[input.channel];
  const utmTag = input.utmCampaign ? `utm-${input.utmCampaign}` : null;
  const channelTag = input.channel.toLowerCase().replace(/_/g, "-");
  const mergedTags = normalizeCrmTags([
    ...channelRule.defaultTags,
    channelTag,
    ...(input.tags ?? []),
    ...(utmTag ? [utmTag] : []),
  ]);

  const noteParts = [
    input.productInterest ? `Interested in: ${input.productInterest.trim()}` : null,
    input.notes ? input.notes.trim() : null,
  ].filter(Boolean);

  const utmParts = [
    input.utmSource ? `source=${input.utmSource}` : null,
    input.utmMedium ? `medium=${input.utmMedium}` : null,
    input.utmCampaign ? `campaign=${input.utmCampaign}` : null,
    input.externalRef ? `ref=${input.externalRef}` : null,
  ].filter(Boolean);

  return {
    channel: input.channel,
    source: mapCaptureChannelToCrmSource(input.channel),
    name,
    phone,
    email,
    company: input.company?.trim().slice(0, 100) || null,
    notes: noteParts.length > 0 ? noteParts.join(" · ").slice(0, 1000) : null,
    estimatedValuePaise: Math.max(0, Math.min(1_000_000_000, Math.round(input.estimatedValuePaise ?? 0))),
    tags: mergedTags,
    activityTitle: `Captured via ${CHANNEL_LABELS[input.channel]}`,
    activityBody:
      [...noteParts, utmParts.length > 0 ? `Tracking: ${utmParts.join(", ")}` : null]
        .filter(Boolean)
        .join(" | ") || `Inbound ${CHANNEL_LABELS[input.channel]} submission`,
  };
}

export function detectLeadCaptureChannel(lead: { source: string; tags: string[] }): CrmCaptureChannel {
  const tags = new Set(lead.tags.map((t) => t.toLowerCase()));
  if (tags.has("lead-ads") || lead.source === "SOCIAL") return "LEAD_ADS";
  if (tags.has("gbp-lead") || lead.source === "GBP") return "GBP";
  if (tags.has("whatsapp-inbound") || lead.source === "WHATSAPP") return "WHATSAPP";
  if (tags.has("web-form")) return "WEB_FORM";
  if (tags.has("microsite") || lead.source === "WEB_STORE") return "MICROSITE";
  return "WEB_FORM";
}

export function summarizeCaptureMetrics(
  leads: CaptureMetricsLeadInput[],
  config: CrmLeadCaptureConfig,
  now = new Date(),
): CaptureSummary {
  const thirtyDaysAgo = now.getTime() - 30 * 86_400_000;
  const buckets = new Map<CrmCaptureChannel, CaptureMetricsLeadInput[]>();
  for (const ch of CRM_CAPTURE_CHANNELS) buckets.set(ch, []);

  for (const lead of leads) {
    const ch = detectLeadCaptureChannel(lead);
    buckets.get(ch)?.push(lead);
  }

  let totalCapturedLeads = 0;
  let last30DaysCaptured = 0;
  let totalCapturedValuePaise = 0;
  let totalWon = 0;

  const channels: CaptureChannelMetric[] = CRM_CAPTURE_CHANNELS.map((ch) => {
    const list = buckets.get(ch) ?? [];
    const totalLeads = list.length;
    const openLeads = list.filter((l) => l.status === "OPEN").length;
    const wonLeads = list.filter((l) => l.status === "WON").length;
    const pipelineValuePaise = list.reduce((s, l) => s + (l.estimatedValuePaise || 0), 0);
    const wonValuePaise = list
      .filter((l) => l.status === "WON")
      .reduce((s, l) => s + (l.estimatedValuePaise || 0), 0);

    totalCapturedLeads += totalLeads;
    totalWon += wonLeads;
    totalCapturedValuePaise += pipelineValuePaise;
    last30DaysCaptured += list.filter((l) => new Date(l.createdAt).getTime() >= thirtyDaysAgo).length;

    return {
      channel: ch,
      label: CHANNEL_LABELS[ch],
      enabled: config.channels[ch].enabled,
      totalLeads,
      openLeads,
      wonLeads,
      conversionRatePct: totalLeads > 0 ? Math.round((wonLeads / totalLeads) * 100) : 0,
      pipelineValuePaise,
      wonValuePaise,
    };
  });

  return {
    totalCapturedLeads,
    last30DaysCaptured,
    totalCapturedValuePaise,
    overallConversionPct: totalCapturedLeads > 0 ? Math.round((totalWon / totalCapturedLeads) * 100) : 0,
    channels,
  };
}

export function buildCaptureEmbedSnippets(opts: {
  storeSlug: string;
  businessName: string;
  apiBaseUrl: string;
  webUrl: string;
  webhookSecret: string;
}) {
  const base = opts.apiBaseUrl.replace(/\/$/, "");
  const web = opts.webUrl.replace(/\/$/, "");
  const micrositeUrl = `${web}/s/${opts.storeSlug}?inquire=1`;
  const webFormEndpoint = `${base}/api/public/store/${opts.storeSlug}/inquire`;
  const webhookEndpoint = `${base}/api/public/crm/capture/${opts.storeSlug}`;

  const htmlFormSnippet = `<form action="${webFormEndpoint}" method="POST" style="max-width:420px;font-family:sans-serif">
  <h3>Enquire with ${opts.businessName.replace(/[<>&"]/g, "")}</h3>
  <input type="hidden" name="channel" value="WEB_FORM" />
  <input name="name" placeholder="Your Name" required style="width:100%;padding:8px;margin:6px 0" />
  <input name="phone" placeholder="Mobile / WhatsApp" required style="width:100%;padding:8px;margin:6px 0" />
  <textarea name="notes" placeholder="How can we help?" style="width:100%;padding:8px;margin:6px 0"></textarea>
  <button type="submit" style="padding:10px 16px;background:#7657F6;color:#fff;border:0;border-radius:6px">Request Callback</button>
</form>`;

  const webhookCurlExample = `curl -X POST "${webhookEndpoint}" \\
  -H "Content-Type: application/json" \\
  -H "X-Depioro-Capture-Key: ${opts.webhookSecret}" \\
  -d '{"channel":"LEAD_ADS","name":"Aarav Sharma","phone":"9876543210","utmCampaign":"diwali_offer","estimatedValuePaise":1500000}'`;

  return {
    micrositeUrl,
    webFormEndpoint,
    webhookEndpoint,
    htmlFormSnippet,
    webhookCurlExample,
  };
}

function csvSafeCell(value: unknown): string {
  const str = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function formatCaptureAnalyticsCsv(summary: CaptureSummary): string {
  const header = ["Channel", "Label", "Enabled", "Total Leads", "Open", "Won", "Conversion %", "Pipeline INR", "Won INR"];
  const rows = summary.channels.map((c) => [
    c.channel,
    c.label,
    c.enabled ? "YES" : "NO",
    c.totalLeads,
    c.openLeads,
    c.wonLeads,
    c.conversionRatePct,
    (c.pipelineValuePaise / 100).toFixed(2),
    (c.wonValuePaise / 100).toFixed(2),
  ]);
  return [header, ...rows].map((row) => row.map(csvSafeCell).join(",")).join("\n");
}
