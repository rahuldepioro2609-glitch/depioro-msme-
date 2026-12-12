import type {
  AiLanguage,
  BillingCycle,
  PlanCode,
  Role,
  SubscriptionStatus,
  TicketPriority,
  TicketStatus,
} from "./enums.js";

export interface ApiHealthResponse {
  ok: boolean;
  name: string;
  db: "ok" | "error";
  uptimeSeconds?: number;
  timestamp?: string;
}

export interface ApiUser {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  emailVerified: boolean;
  role: Role;
  suspended?: boolean;
  activeBusinessId: string | null;
}

export interface ApiBusinessSummary {
  id: string;
  name: string;
  category: string | null;
  city: string | null;
  phone: string;
  brandColor: string;
  aiCredits: number;
  aiLanguage: AiLanguage | string;
  gbpConnected: boolean;
  metaConnected: boolean;
}

export interface ApiPlan {
  id: string;
  code: PlanCode;
  name: string;
  tagline: string;
  monthlyPrice: number;
  annualPrice: number;
  monthlyCredits: number;
  maxBusinesses: number;
  features: string[];
}

export interface ApiSubscription {
  id: string;
  planId: string;
  billingCycle: BillingCycle;
  status: SubscriptionStatus;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  plan?: ApiPlan;
}

export interface ApiCreditLedgerEntry {
  id: string;
  delta: number;
  balanceAfter: number;
  reason: string;
  createdAt: string;
}

export interface ApiSupportTicket {
  id: string;
  ticketNumber: string;
  subject: string;
  category: string;
  priority: TicketPriority;
  status: TicketStatus;
  createdAt: string;
  updatedAt: string;
}
