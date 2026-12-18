/**
 * Phase 116 — Lead Nurture Drip Sequences Engine
 *
 * Zero-dependency domain engine for:
 * - Multi-step WhatsApp/SMS drip sequences tailored for Indian MSMEs (Hinglish / English / Hindi)
 * - Lead enrollment lifecycle (ACTIVE -> COMPLETED | EXITED_WON | EXITED_LOST | EXITED_MANUAL)
 * - Time-delay step scheduler (delayHours) with IST quiet-hours guard (21:00-09:00 IST)
 * - Automatic goal exit when a lead converts to WON or closes as LOST
 * - Portfolio KPIs & OWASP formula-safe CSV export
 */

export const LEAD_DRIP_RULE_TYPE = "LEAD_NURTURE_DRIP_SEQUENCES";

export const DRIP_LANGUAGES = ["HINGLISH", "ENGLISH", "HINDI"] as const;
export type DripLanguage = (typeof DRIP_LANGUAGES)[number];

export const DRIP_CHANNELS = ["WHATSAPP", "SMS"] as const;
export type DripChannel = (typeof DRIP_CHANNELS)[number];

export type DripEnrollmentStatus =
  | "ACTIVE"
  | "COMPLETED"
  | "EXITED_WON"
  | "EXITED_LOST"
  | "EXITED_MANUAL";

export interface DripStep {
  id: string;
  order: number;
  title: string;
  delayHours: number; // hours after enrollment (0 = immediate)
  channel: DripChannel;
  message: string;
}

export interface DripSequence {
  id: string;
  name: string;
  description: string;
  language: DripLanguage;
  enabled: boolean;
  exitOnWon: boolean;
  exitOnLost: boolean;
  respectQuietHours: boolean;
  steps: DripStep[];
  createdAt: string;
}

export interface DripEnrollment {
  id: string;
  sequenceId: string;
  leadId: string;
  contactName: string;
  contactPhone: string;
  status: DripEnrollmentStatus;
  currentStepIndex: number; // next step index to execute
  enrolledAt: string;
  lastSentAt: string | null;
  completedAt: string | null;
  exitReason?: string;
}

export interface DripDispatchLog {
  id: string;
  sequenceId: string;
  sequenceName: string;
  enrollmentId: string;
  leadId: string;
  contactName: string;
  contactPhone: string;
  stepOrder: number;
  stepTitle: string;
  channel: DripChannel;
  message: string;
  status: "SENT" | "DRY_RUN" | "AUTO_EXITED" | "SKIPPED_QUIET_HOURS";
  sentAt: string;
}

export interface LeadDripConfig {
  sequences: DripSequence[];
  enrollments: DripEnrollment[];
  recentLogs: DripDispatchLog[];
}

export const DEFAULT_DRIP_SEQUENCES: DripSequence[] = [
  {
    id: "seq_new_inquiry_warmup",
    name: "New Inquiry Warm-Up (4-Step)",
    description: "Welcome new leads immediately, share customer trust on Day 2, nudge with an offer on Day 5, and close on Day 10.",
    language: "HINGLISH",
    enabled: true,
    exitOnWon: true,
    exitOnLost: true,
    respectQuietHours: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    steps: [
      {
        id: "step_w1",
        order: 1,
        title: "Instant Welcome & Catalog",
        delayHours: 0,
        channel: "WHATSAPP",
        message:
          "Namaste {{contactName}}! {{businessName}} mein aapka swagat hai. Humari products/services dekhne ke liye click karein: {{storeUrl}}. Koi bhi sawal ho to yahan reply karein!",
      },
      {
        id: "step_w2",
        order: 2,
        title: "Day 2 Social Proof",
        delayHours: 48,
        channel: "WHATSAPP",
        message:
          "Hi {{contactName}}, {{businessName}} ke customers humein humari quality aur fast service ke liye trust karte hain. Kya aap price list ya demo dekhna chahenge?",
      },
      {
        id: "step_w3",
        order: 3,
        title: "Day 5 Special Offer Nudge",
        delayHours: 120,
        channel: "WHATSAPP",
        message:
          "Namaste {{contactName}}! Sirf naye inquiries ke liye {{businessName}} par khaas offer available hai. Details jaanne ke liye bas 'OFFER' reply karein!",
      },
      {
        id: "step_w4",
        order: 4,
        title: "Day 10 Final Check-In",
        delayHours: 240,
        channel: "WHATSAPP",
        message:
          "Hi {{contactName}}, humara aakhiri follow-up from {{businessName}}. Kya aap abhi bhi requirement dekh rahe hain ya hum ise close kar dein?",
      },
    ],
  },
  {
    id: "seq_quote_followup",
    name: "Quote Follow-Up Closer (3-Step)",
    description: "Convert sent quotations into paid orders with polite reminders at 24h, 72h, and 7 days.",
    language: "ENGLISH",
    enabled: true,
    exitOnWon: true,
    exitOnLost: true,
    respectQuietHours: true,
    createdAt: "2026-01-01T00:00:00.000Z",
    steps: [
      {
        id: "step_q1",
        order: 1,
        title: "24h Quote Check-In",
        delayHours: 24,
        channel: "WHATSAPP",
        message:
          "Hi {{contactName}}, hope you had a chance to review the quote from {{businessName}}. Let us know if you have any questions!",
      },
      {
        id: "step_q2",
        order: 2,
        title: "Day 3 Value Reminder",
        delayHours: 72,
        channel: "WHATSAPP",
        message:
          "Hello {{contactName}}, we can customize the package from {{businessName}} to fit your budget and timeline. Reply here for a quick call.",
      },
      {
        id: "step_q3",
        order: 3,
        title: "Day 7 Final Validity Notice",
        delayHours: 168,
        channel: "SMS",
        message:
          "Reminder from {{businessName}}: Your shared quote expires soon. Reply or call {{businessPhone}} to confirm your slot.",
      },
    ],
  },
];

function pickLang(raw: unknown): DripLanguage {
  const s = String(raw ?? "HINGLISH").toUpperCase();
  return (DRIP_LANGUAGES as readonly string[]).includes(s) ? (s as DripLanguage) : "HINGLISH";
}

function pickChannel(raw: unknown): DripChannel {
  const s = String(raw ?? "WHATSAPP").toUpperCase();
  return (DRIP_CHANNELS as readonly string[]).includes(s) ? (s as DripChannel) : "WHATSAPP";
}

export function normalizeDripSteps(rawSteps: unknown): DripStep[] {
  if (!Array.isArray(rawSteps)) return [];
  const steps = rawSteps
    .filter((s) => s && typeof s === "object")
    .map((item, idx) => {
      const s = item as Record<string, unknown>;
      return {
        id:
          typeof s.id === "string" && s.id.trim()
            ? s.id.trim().slice(0, 64)
            : `step_${idx + 1}`,
        order: idx + 1,
        title:
          typeof s.title === "string" && s.title.trim()
            ? s.title.trim().slice(0, 80)
            : `Step ${idx + 1}`,
        delayHours: Math.min(2160, Math.max(0, Math.round(Number(s.delayHours ?? 0) || 0))),
        channel: pickChannel(s.channel),
        message:
          typeof s.message === "string" ? s.message.trim().slice(0, 1000) : "",
      };
    })
    .filter((s) => s.message.length > 0);

  return steps
    .sort((a, b) => a.delayHours - b.delayHours || a.order - b.order)
    .map((s, idx) => ({ ...s, order: idx + 1 }));
}

export function normalizeDripConfig(raw: unknown): LeadDripConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rawSequences = Array.isArray(r.sequences) ? r.sequences : null;

  const sequences: DripSequence[] = rawSequences
    ? rawSequences
        .filter((s) => s && typeof s === "object")
        .map((item, idx) => {
          const s = item as Record<string, unknown>;
          return {
            id:
              typeof s.id === "string" && s.id.trim()
                ? s.id.trim().slice(0, 64)
                : `seq_${idx + 1}`,
            name:
              typeof s.name === "string" && s.name.trim()
                ? s.name.trim().slice(0, 100)
                : `Drip Sequence ${idx + 1}`,
            description:
              typeof s.description === "string" ? s.description.trim().slice(0, 300) : "",
            language: pickLang(s.language),
            enabled: typeof s.enabled === "boolean" ? s.enabled : true,
            exitOnWon: typeof s.exitOnWon === "boolean" ? s.exitOnWon : true,
            exitOnLost: typeof s.exitOnLost === "boolean" ? s.exitOnLost : true,
            respectQuietHours: typeof s.respectQuietHours === "boolean" ? s.respectQuietHours : true,
            steps: normalizeDripSteps(s.steps),
            createdAt:
              typeof s.createdAt === "string" && s.createdAt
                ? s.createdAt
                : "2026-01-01T00:00:00.000Z",
          };
        })
        .filter((s) => s.steps.length > 0)
    : DEFAULT_DRIP_SEQUENCES.map((s) => ({
        ...s,
        steps: s.steps.map((st) => ({ ...st })),
      }));

  const enrollments: DripEnrollment[] = Array.isArray(r.enrollments)
    ? (r.enrollments as DripEnrollment[]).slice(0, 500)
    : [];

  const recentLogs: DripDispatchLog[] = Array.isArray(r.recentLogs)
    ? (r.recentLogs as DripDispatchLog[]).slice(0, 150)
    : [];

  return { sequences, enrollments, recentLogs };
}

export function isIstQuietHours(now: Date): boolean {
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  const hour = ist.getUTCHours();
  return hour >= 21 || hour < 9;
}

export function interpolateDripMessage(
  template: string,
  vars: Record<string, string>,
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, k: string) => vars[k] ?? "");
}

export interface PlannedDripDispatch {
  enrollmentId: string;
  sequenceId: string;
  sequenceName: string;
  leadId: string;
  contactName: string;
  contactPhone: string;
  stepIndex: number;
  stepOrder: number;
  stepTitle: string;
  channel: DripChannel;
  message: string;
  isFinalStep: boolean;
}

export interface AutoExitDecision {
  enrollmentId: string;
  sequenceId: string;
  sequenceName: string;
  leadId: string;
  contactName: string;
  newStatus: "EXITED_WON" | "EXITED_LOST";
  reason: string;
}

export function buildDripDispatchPlan(input: {
  config: LeadDripConfig;
  leadsById: Map<string, { id: string; name: string; phone: string | null; status: string }>;
  businessName: string;
  businessPhone?: string | null;
  storeUrl?: string | null;
  now?: Date;
  maxDispatches?: number;
  ignoreQuietHours?: boolean;
}): {
  planned: PlannedDripDispatch[];
  autoExits: AutoExitDecision[];
  skippedQuietHours: number;
  skippedNoPhone: number;
} {
  const now = input.now ?? new Date();
  const maxDispatches = input.maxDispatches ?? 50;
  const seqMap = new Map(input.config.sequences.map((s) => [s.id, s]));
  const quietNow = !input.ignoreQuietHours && isIstQuietHours(now);

  const planned: PlannedDripDispatch[] = [];
  const autoExits: AutoExitDecision[] = [];
  let skippedQuietHours = 0;
  let skippedNoPhone = 0;

  for (const enr of input.config.enrollments) {
    if (enr.status !== "ACTIVE") continue;
    const seq = seqMap.get(enr.sequenceId);
    if (!seq || !seq.enabled) continue;

    const lead = input.leadsById.get(enr.leadId);
    if (lead) {
      if (seq.exitOnWon && lead.status === "WON") {
        autoExits.push({
          enrollmentId: enr.id,
          sequenceId: seq.id,
          sequenceName: seq.name,
          leadId: enr.leadId,
          contactName: lead.name || enr.contactName,
          newStatus: "EXITED_WON",
          reason: "Lead converted to WON — automatically exited drip sequence.",
        });
        continue;
      }
      if (seq.exitOnLost && lead.status === "LOST") {
        autoExits.push({
          enrollmentId: enr.id,
          sequenceId: seq.id,
          sequenceName: seq.name,
          leadId: enr.leadId,
          contactName: lead.name || enr.contactName,
          newStatus: "EXITED_LOST",
          reason: "Lead marked LOST — automatically exited drip sequence.",
        });
        continue;
      }
    }

    const step = seq.steps[enr.currentStepIndex];
    if (!step) continue;

    const enrolledMs = new Date(enr.enrolledAt).getTime();
    const dueMs = enrolledMs + step.delayHours * 60 * 60 * 1000;
    if (now.getTime() < dueMs) continue;

    if (seq.respectQuietHours && quietNow) {
      skippedQuietHours += 1;
      continue;
    }

    const phone = (lead?.phone || enr.contactPhone || "").trim();
    if (!phone) {
      skippedNoPhone += 1;
      continue;
    }

    if (planned.length >= maxDispatches) continue;

    const contactName = (lead?.name || enr.contactName || "Customer").trim();
    const message = interpolateDripMessage(step.message, {
      contactName,
      businessName: input.businessName,
      businessPhone: input.businessPhone ?? "",
      storeUrl: input.storeUrl ?? "",
    });

    planned.push({
      enrollmentId: enr.id,
      sequenceId: seq.id,
      sequenceName: seq.name,
      leadId: enr.leadId,
      contactName,
      contactPhone: phone,
      stepIndex: enr.currentStepIndex,
      stepOrder: step.order,
      stepTitle: step.title,
      channel: step.channel,
      message,
      isFinalStep: enr.currentStepIndex >= seq.steps.length - 1,
    });
  }

  return { planned, autoExits, skippedQuietHours, skippedNoPhone };
}

export function computeDripSummary(
  config: LeadDripConfig,
  dueNowCount: number,
) {
  let activeEnrollments = 0;
  let completedEnrollments = 0;
  let exitedOnGoal = 0;

  for (const enr of config.enrollments) {
    if (enr.status === "ACTIVE") activeEnrollments += 1;
    else if (enr.status === "COMPLETED") completedEnrollments += 1;
    else if (enr.status === "EXITED_WON" || enr.status === "EXITED_LOST") exitedOnGoal += 1;
  }

  const messagesSent = config.recentLogs.filter((l) => l.status === "SENT").length;

  return {
    totalSequences: config.sequences.length,
    activeSequences: config.sequences.filter((s) => s.enabled).length,
    activeEnrollments,
    completedEnrollments,
    exitedOnGoal,
    messagesSent,
    dueNowCount,
  };
}

function csvSafeCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function formatDripLogsCsv(logs: DripDispatchLog[]): string {
  const header = [
    "Log ID",
    "Sequence",
    "Contact Name",
    "Phone",
    "Step #",
    "Step Title",
    "Channel",
    "Status",
    "Message",
    "Sent At",
  ];
  const lines = [header.map(csvSafeCell).join(",")];
  for (const l of logs) {
    lines.push(
      [
        l.id,
        l.sequenceName,
        l.contactName,
        l.contactPhone,
        l.stepOrder,
        l.stepTitle,
        l.channel,
        l.status,
        l.message,
        l.sentAt,
      ]
        .map(csvSafeCell)
        .join(","),
    );
  }
  return lines.join("\n");
}
