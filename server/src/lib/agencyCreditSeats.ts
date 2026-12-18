/**
 * Phase 147 — Agency Sub-Account Credit Allocation & Seat Billing
 *
 * Enterprise agency monetization & credit pooling engine:
 * - Atomic cross-workspace AI credit allocation & reclamation validation
 * - Multi-tier seat billing (STARTER_SEAT, GROWTH_SEAT, ENTERPRISE_SEAT)
 * - Wholesale vs client retail seat pricing & gross margin analytics
 * - Per-sub-account monthly credit cap & low-credit alert monitoring
 * - OWASP formula-safe CSV audit export
 */

export const AGENCY_CREDIT_SEATS_RULE_TYPE = "AGENCY_CREDIT_SEATS_STATE";

export const SEAT_TIERS = ["STARTER_SEAT", "GROWTH_SEAT", "ENTERPRISE_SEAT"] as const;
export type SeatTier = (typeof SEAT_TIERS)[number];

export const CREDIT_TRANSFER_DIRECTIONS = ["ALLOCATE", "RECLAIM"] as const;
export type CreditTransferDirection = (typeof CREDIT_TRANSFER_DIRECTIONS)[number];

export interface SeatTierPricing {
  tier: SeatTier;
  label: string;
  wholesalePaise: number;
  defaultRetailPaise: number;
  recommendedMonthlyCredits: number;
}

export const DEFAULT_SEAT_PRICING: Record<SeatTier, SeatTierPricing> = {
  STARTER_SEAT: {
    tier: "STARTER_SEAT",
    label: "Starter Sub-Account",
    wholesalePaise: 49_900, // ₹499/mo
    defaultRetailPaise: 149_900, // ₹1,499/mo
    recommendedMonthlyCredits: 100,
  },
  GROWTH_SEAT: {
    tier: "GROWTH_SEAT",
    label: "Growth Sub-Account",
    wholesalePaise: 99_900, // ₹999/mo
    defaultRetailPaise: 299_900, // ₹2,999/mo
    recommendedMonthlyCredits: 300,
  },
  ENTERPRISE_SEAT: {
    tier: "ENTERPRISE_SEAT",
    label: "Enterprise Sub-Account",
    wholesalePaise: 199_900, // ₹1,999/mo
    defaultRetailPaise: 599_900, // ₹5,999/mo
    recommendedMonthlyCredits: 1_000,
  },
};

export interface SubAccountSeatAssignment {
  businessId: string;
  seatTier: SeatTier;
  monthlyCreditCap: number;
  customRetailPaise: number | null;
  billingActive: boolean;
}

export interface AgencyCreditTransferRecord {
  id: string;
  timestamp: string;
  direction: CreditTransferDirection;
  sourceBusinessId: string;
  sourceBusinessName: string;
  targetBusinessId: string;
  targetBusinessName: string;
  amount: number;
  actorName: string;
  note: string;
}

export interface AgencyCreditSeatsPolicy {
  includedSeats: number;
  lowCreditThreshold: number;
  autoAlertOnLowCredits: boolean;
  tierWholesalePaise: Record<SeatTier, number>;
  tierRetailPaise: Record<SeatTier, number>;
}

export interface AgencyCreditSeatsState {
  policy: AgencyCreditSeatsPolicy;
  assignments: Record<string, SubAccountSeatAssignment>;
  transfers: AgencyCreditTransferRecord[];
  updatedAt: string;
}

export interface CreditSeatWorkspaceInput {
  businessId: string;
  name: string;
  city: string | null;
  groupName: string;
  planCode: string;
  aiCredits: number;
  isMasterWorkspace: boolean;
}

export interface CreditTransferValidationResult {
  valid: boolean;
  code: "OK" | "TENANT_FORBIDDEN" | "SELF_TRANSFER" | "INVALID_AMOUNT" | "INSUFFICIENT_CREDITS";
  reason: string;
}

export interface SubAccountSeatRow {
  businessId: string;
  name: string;
  city: string | null;
  groupName: string;
  planCode: string;
  aiCredits: number;
  isMasterWorkspace: boolean;
  seatTier: SeatTier;
  monthlyCreditCap: number;
  billingActive: boolean;
  wholesalePaise: number;
  retailPaise: number;
  marginPaise: number;
  lowCreditAlert: boolean;
}

export interface AgencyCreditSeatsSummary {
  masterWorkspaceCredits: number;
  subAccountTotalCredits: number;
  totalPortfolioCredits: number;
  totalSubAccounts: number;
  activeBillableSeats: number;
  includedSeats: number;
  overageSeats: number;
  lowCreditSubAccounts: number;
  monthlyWholesaleCostPaise: number;
  monthlyClientBillablePaise: number;
  monthlyGrossMarginPaise: number;
  grossMarginPct: number;
  totalCreditsAllocated: number;
  totalCreditsReclaimed: number;
  rows: SubAccountSeatRow[];
}

export const CREDIT_TRANSFER_MIN = 1;
export const CREDIT_TRANSFER_MAX = 100_000;

export function defaultAgencyCreditSeatsPolicy(): AgencyCreditSeatsPolicy {
  return {
    includedSeats: 3,
    lowCreditThreshold: 25,
    autoAlertOnLowCredits: true,
    tierWholesalePaise: {
      STARTER_SEAT: DEFAULT_SEAT_PRICING.STARTER_SEAT.wholesalePaise,
      GROWTH_SEAT: DEFAULT_SEAT_PRICING.GROWTH_SEAT.wholesalePaise,
      ENTERPRISE_SEAT: DEFAULT_SEAT_PRICING.ENTERPRISE_SEAT.wholesalePaise,
    },
    tierRetailPaise: {
      STARTER_SEAT: DEFAULT_SEAT_PRICING.STARTER_SEAT.defaultRetailPaise,
      GROWTH_SEAT: DEFAULT_SEAT_PRICING.GROWTH_SEAT.defaultRetailPaise,
      ENTERPRISE_SEAT: DEFAULT_SEAT_PRICING.ENTERPRISE_SEAT.defaultRetailPaise,
    },
  };
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function normalizeAgencyCreditSeatsState(raw: unknown): AgencyCreditSeatsState {
  const defaults = defaultAgencyCreditSeatsPolicy();
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const rawPol = obj.policy && typeof obj.policy === "object" ? (obj.policy as Record<string, unknown>) : {};
  const rawW =
    rawPol.tierWholesalePaise && typeof rawPol.tierWholesalePaise === "object"
      ? (rawPol.tierWholesalePaise as Record<string, unknown>)
      : {};
  const rawR =
    rawPol.tierRetailPaise && typeof rawPol.tierRetailPaise === "object"
      ? (rawPol.tierRetailPaise as Record<string, unknown>)
      : {};

  const policy: AgencyCreditSeatsPolicy = {
    includedSeats: clampInt(rawPol.includedSeats, 0, 500, defaults.includedSeats),
    lowCreditThreshold: clampInt(rawPol.lowCreditThreshold, 0, 50_000, defaults.lowCreditThreshold),
    autoAlertOnLowCredits:
      typeof rawPol.autoAlertOnLowCredits === "boolean"
        ? rawPol.autoAlertOnLowCredits
        : defaults.autoAlertOnLowCredits,
    tierWholesalePaise: {
      STARTER_SEAT: clampInt(rawW.STARTER_SEAT, 0, 50_000_000, defaults.tierWholesalePaise.STARTER_SEAT),
      GROWTH_SEAT: clampInt(rawW.GROWTH_SEAT, 0, 50_000_000, defaults.tierWholesalePaise.GROWTH_SEAT),
      ENTERPRISE_SEAT: clampInt(rawW.ENTERPRISE_SEAT, 0, 50_000_000, defaults.tierWholesalePaise.ENTERPRISE_SEAT),
    },
    tierRetailPaise: {
      STARTER_SEAT: clampInt(rawR.STARTER_SEAT, 0, 50_000_000, defaults.tierRetailPaise.STARTER_SEAT),
      GROWTH_SEAT: clampInt(rawR.GROWTH_SEAT, 0, 50_000_000, defaults.tierRetailPaise.GROWTH_SEAT),
      ENTERPRISE_SEAT: clampInt(rawR.ENTERPRISE_SEAT, 0, 50_000_000, defaults.tierRetailPaise.ENTERPRISE_SEAT),
    },
  };

  const assignments: Record<string, SubAccountSeatAssignment> = {};
  if (obj.assignments && typeof obj.assignments === "object") {
    for (const [bizId, val] of Object.entries(obj.assignments as Record<string, unknown>)) {
      if (!bizId || !val || typeof val !== "object") continue;
      const a = val as Record<string, unknown>;
      const tierRaw = String(a.seatTier ?? "STARTER_SEAT");
      const seatTier: SeatTier = (SEAT_TIERS as readonly string[]).includes(tierRaw)
        ? (tierRaw as SeatTier)
        : "STARTER_SEAT";
      assignments[bizId] = {
        businessId: bizId,
        seatTier,
        monthlyCreditCap: clampInt(
          a.monthlyCreditCap,
          0,
          1_000_000,
          DEFAULT_SEAT_PRICING[seatTier].recommendedMonthlyCredits,
        ),
        customRetailPaise:
          a.customRetailPaise === null || a.customRetailPaise === undefined || a.customRetailPaise === ""
            ? null
            : clampInt(a.customRetailPaise, 0, 50_000_000, policy.tierRetailPaise[seatTier]),
        billingActive: typeof a.billingActive === "boolean" ? a.billingActive : true,
      };
    }
  }

  const rawTransfers = Array.isArray(obj.transfers) ? obj.transfers : [];
  const transfers: AgencyCreditTransferRecord[] = rawTransfers
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === "object"))
    .slice(0, 100)
    .map((t, idx) => {
      const dirRaw = String(t.direction ?? "ALLOCATE").toUpperCase();
      const direction: CreditTransferDirection = dirRaw === "RECLAIM" ? "RECLAIM" : "ALLOCATE";
      return {
        id: String(t.id ?? `xfr_${idx}`).slice(0, 48),
        timestamp: typeof t.timestamp === "string" ? t.timestamp : new Date().toISOString(),
        direction,
        sourceBusinessId: String(t.sourceBusinessId ?? ""),
        sourceBusinessName: String(t.sourceBusinessName ?? "Source").slice(0, 120),
        targetBusinessId: String(t.targetBusinessId ?? ""),
        targetBusinessName: String(t.targetBusinessName ?? "Target").slice(0, 120),
        amount: clampInt(t.amount, 0, CREDIT_TRANSFER_MAX, 0),
        actorName: String(t.actorName ?? "Agency Admin").slice(0, 80),
        note: String(t.note ?? "").slice(0, 200),
      };
    });

  return {
    policy,
    assignments,
    transfers,
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : new Date().toISOString(),
  };
}

export function validateCreditTransfer(input: {
  sourceBusinessId: string;
  targetBusinessId: string;
  amount: number;
  sourceBalance: number;
  accessibleBusinessIds: Set<string>;
}): CreditTransferValidationResult {
  const src = String(input.sourceBusinessId ?? "").trim();
  const tgt = String(input.targetBusinessId ?? "").trim();
  if (!src || !tgt || !input.accessibleBusinessIds.has(src) || !input.accessibleBusinessIds.has(tgt)) {
    return {
      valid: false,
      code: "TENANT_FORBIDDEN",
      reason: "Both source and target workspaces must be accessible by your account.",
    };
  }
  if (src === tgt) {
    return {
      valid: false,
      code: "SELF_TRANSFER",
      reason: "Source and target workspaces cannot be the same.",
    };
  }
  const amt = Number(input.amount);
  if (!Number.isInteger(amt) || amt < CREDIT_TRANSFER_MIN || amt > CREDIT_TRANSFER_MAX) {
    return {
      valid: false,
      code: "INVALID_AMOUNT",
      reason: `Transfer amount must be an integer between ${CREDIT_TRANSFER_MIN} and ${CREDIT_TRANSFER_MAX.toLocaleString("en-IN")}.`,
    };
  }
  if (input.sourceBalance < amt) {
    return {
      valid: false,
      code: "INSUFFICIENT_CREDITS",
      reason: `Insufficient AI credits in source workspace (available: ${input.sourceBalance}, requested: ${amt}).`,
    };
  }
  return { valid: true, code: "OK", reason: "Transfer validated." };
}

export function calculateSeatBillingSummary(
  workspaces: CreditSeatWorkspaceInput[],
  state: AgencyCreditSeatsState,
): AgencyCreditSeatsSummary {
  let masterWorkspaceCredits = 0;
  let subAccountTotalCredits = 0;
  let activeBillableSeats = 0;
  let lowCreditSubAccounts = 0;
  let monthlyClientBillablePaise = 0;

  const billableWholesalePool: number[] = [];
  const rows: SubAccountSeatRow[] = [];

  for (const w of workspaces) {
    const existing = state.assignments[w.businessId];
    const seatTier: SeatTier = existing?.seatTier ?? (w.planCode === "PRO" ? "GROWTH_SEAT" : "STARTER_SEAT");
    const monthlyCreditCap =
      existing?.monthlyCreditCap ?? DEFAULT_SEAT_PRICING[seatTier].recommendedMonthlyCredits;
    const billingActive = w.isMasterWorkspace ? false : existing?.billingActive ?? true;

    const wholesalePaise = billingActive ? state.policy.tierWholesalePaise[seatTier] : 0;
    const retailPaise = billingActive
      ? existing?.customRetailPaise ?? state.policy.tierRetailPaise[seatTier]
      : 0;
    const marginPaise = Math.max(0, retailPaise - wholesalePaise);
    const lowCreditAlert = !w.isMasterWorkspace && w.aiCredits <= state.policy.lowCreditThreshold;

    if (w.isMasterWorkspace) {
      masterWorkspaceCredits += w.aiCredits;
    } else {
      subAccountTotalCredits += w.aiCredits;
      if (lowCreditAlert) lowCreditSubAccounts += 1;
      if (billingActive) {
        activeBillableSeats += 1;
        billableWholesalePool.push(wholesalePaise);
        monthlyClientBillablePaise += retailPaise;
      }
    }

    rows.push({
      businessId: w.businessId,
      name: w.name,
      city: w.city,
      groupName: w.groupName,
      planCode: w.planCode,
      aiCredits: w.aiCredits,
      isMasterWorkspace: w.isMasterWorkspace,
      seatTier,
      monthlyCreditCap,
      billingActive,
      wholesalePaise,
      retailPaise,
      marginPaise,
      lowCreditAlert,
    });
  }

  // Included seats waive the cheapest wholesale seats first
  billableWholesalePool.sort((a, b) => a - b);
  const includedUsed = Math.min(state.policy.includedSeats, billableWholesalePool.length);
  const overageSeats = Math.max(0, billableWholesalePool.length - state.policy.includedSeats);
  const monthlyWholesaleCostPaise = billableWholesalePool
    .slice(includedUsed)
    .reduce((sum, cost) => sum + cost, 0);

  const monthlyGrossMarginPaise = monthlyClientBillablePaise - monthlyWholesaleCostPaise;
  const grossMarginPct =
    monthlyClientBillablePaise > 0
      ? Math.round((monthlyGrossMarginPaise / monthlyClientBillablePaise) * 100)
      : 0;

  let totalCreditsAllocated = 0;
  let totalCreditsReclaimed = 0;
  for (const t of state.transfers) {
    if (t.direction === "ALLOCATE") totalCreditsAllocated += t.amount;
    else totalCreditsReclaimed += t.amount;
  }

  return {
    masterWorkspaceCredits,
    subAccountTotalCredits,
    totalPortfolioCredits: masterWorkspaceCredits + subAccountTotalCredits,
    totalSubAccounts: workspaces.filter((w) => !w.isMasterWorkspace).length,
    activeBillableSeats,
    includedSeats: state.policy.includedSeats,
    overageSeats,
    lowCreditSubAccounts,
    monthlyWholesaleCostPaise,
    monthlyClientBillablePaise,
    monthlyGrossMarginPaise,
    grossMarginPct,
    totalCreditsAllocated,
    totalCreditsReclaimed,
    rows,
  };
}

function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatCreditSeatsAuditCsv(
  summary: AgencyCreditSeatsSummary,
  transfers: AgencyCreditTransferRecord[],
): string {
  const header = [
    "record_type",
    "id_or_business",
    "name_or_route",
    "tier_or_direction",
    "credits",
    "wholesale_inr",
    "retail_inr",
    "margin_inr",
    "note",
  ];
  const lines = [header.join(",")];

  for (const r of summary.rows) {
    lines.push(
      [
        "SEAT_SUMMARY",
        r.businessId,
        r.name,
        r.isMasterWorkspace ? "MASTER_POOL" : r.seatTier,
        r.aiCredits,
        (r.wholesalePaise / 100).toFixed(2),
        (r.retailPaise / 100).toFixed(2),
        (r.marginPaise / 100).toFixed(2),
        r.lowCreditAlert ? "LOW_CREDIT_ALERT" : r.billingActive ? "BILLING_ACTIVE" : "PAUSED",
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }

  for (const t of transfers) {
    lines.push(
      [
        "CREDIT_TRANSFER",
        t.id,
        `${t.sourceBusinessName} -> ${t.targetBusinessName}`,
        t.direction,
        t.amount,
        "0.00",
        "0.00",
        "0.00",
        t.note || t.actorName,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }

  return lines.join("\n");
}
