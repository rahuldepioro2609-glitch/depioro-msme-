export interface Business {
  id: string;
  name: string;
  category: string | null;
  phone: string;
  email: string | null;
  address: string | null;
  city: string | null;
  stateCode: string;
  pincode: string | null;
  gstin: string | null;
  upiId: string | null;
  invoicePrefix: string;
  invoiceTerms: string | null;
  storeSlug: string;
  storeEnabled: boolean;
  storeTagline: string | null;
  storeDeliveryNote: string | null;
  brandColor: string;
  logoUrl?: string | null;
  coverUrl?: string | null;
  description?: string | null;
  websiteUrl?: string | null;
  branchCode?: string | null;
  branchLabel?: string | null;
  timezone?: string;
  businessHours?: Record<string, { open: string; close: string; closed: boolean }> | null;
  socialLinks?: { instagram?: string | null; facebook?: string | null; youtube?: string | null; whatsapp?: string | null } | null;
  aiCredits?: number;
  aiLanguage?: "hinglish" | "hindi" | "english";
  googlePlaceId?: string | null;
  googleReviewUrl?: string | null;
  metaPageId?: string | null;
  metaIgUserId?: string | null;
  metaConnected?: boolean;
  gbpConnected?: boolean;
  gbpLocationTitle?: string | null;
  archivedAt?: string | null;
  archiveReason?: string | null;
  workspaceRole?: "OWNER" | "ADMIN" | "MANAGER" | "MARKETER" | "STAFF" | "VIEWER";
}

export interface User {
  id: string;
  phone: string | null;
  email?: string | null;
  emailVerified?: boolean;
  hasPassword?: boolean;
  googleLinked?: boolean;
  twoFactorEnabled?: boolean;
  recoveryCodesRemaining?: number;
  avatarUrl?: string | null;
  name: string | null;
  role?: "OWNER" | "ADMIN" | "SUPER_ADMIN";
  isAdmin?: boolean;
  activeBusinessId?: string | null;
}

export interface Customer {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  gstin: string | null;
  stateCode: string | null;
  tags: string[];
  notes: string | null;
  balance: number;
  publicId: string;
  lastReminderAt: string | null;
  remindersSent: number;
  updatedAt: string;
  createdAt: string;
}

export interface LedgerEntry {
  id: string;
  customerId: string;
  type: "GAVE" | "GOT";
  amount: number;
  note: string | null;
  date: string;
  invoiceId: string | null;
  customer?: { name: string };
}

export interface Product {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  unit: string;
  price: number;
  mrp: number | null;
  hsnCode: string | null;
  gstRate: number;
  stock: number | null;
  lowStockAt: number | null;
  imageUrl: string | null;
  showInStore: boolean;
}

export type InvoiceStatus = "UNPAID" | "PARTIAL" | "PAID" | "CANCELLED";

export interface InvoiceItem {
  id: string;
  productId: string | null;
  name: string;
  hsnCode: string | null;
  unit: string;
  qty: number;
  unitPrice: number;
  gstRate: number;
  taxableValue: number;
  taxAmount: number;
  total: number;
}

export interface Invoice {
  id: string;
  number: string;
  publicId: string;
  date: string;
  dueDate: string | null;
  customerId: string | null;
  customerName: string;
  customerPhone: string | null;
  customerAddress: string | null;
  customerGstin: string | null;
  placeOfSupply: string;
  isInterState: boolean;
  isGst: boolean;
  pricesIncludeTax: boolean;
  subtotal: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  total: number;
  paidAmount: number;
  status: InvoiceStatus;
  paymentMode: string | null;
  notes: string | null;
  items?: InvoiceItem[];
}

export type OrderStatus = "NEW" | "ACCEPTED" | "READY" | "DELIVERED" | "CANCELLED";

export interface Order {
  id: string;
  number: number;
  customerName: string;
  customerPhone: string;
  address: string | null;
  note: string | null;
  total: number;
  status: OrderStatus;
  createdAt: string;
  items: { id: string; name: string; qty: number; price: number; total: number }[];
  invoice: { id: string; number: string } | null;
}

export interface Campaign {
  id: string;
  name: string;
  channel: "WHATSAPP" | "CALL";
  message: string;
  audience: "ALL" | "DUE" | "TAG" | "SELECTED";
  tag: string | null;
  status: "DRAFT" | "SCHEDULED" | "SENDING" | "SENT" | "FAILED";
  scheduledAt: string | null;
  sentAt: string | null;
  sentCount: number;
  failedCount: number;
  createdAt: string;
}

export interface MessageLog {
  id: string;
  channel: "WHATSAPP" | "CALL" | "SMS";
  kind: string;
  to: string;
  body: string;
  status: string;
  provider: string;
  error: string | null;
  automated: boolean;
  createdAt: string;
  customer: { id: string; name: string } | null;
}

export interface AutomationRule {
  id: string;
  type: "PAYMENT_REMINDER" | "INVOICE_WHATSAPP" | "PAYMENT_RECEIPT" | "ORDER_UPDATES" | "LOW_STOCK_ALERT" | "DAILY_REPORT";
  enabled: boolean;
  title: string;
  description: string;
  lastRunAt: string | null;
  config: {
    minDue?: number;
    everyDays?: number;
    channel?: "WHATSAPP" | "CALL";
    callAfter?: number;
    notifyOwner?: boolean;
  };
}

export type PosterThemeId = "festive" | "royal" | "fresh" | "night";

export interface PostIdea {
  caption: string;
  hashtags: string[];
  headline: string;
  subtext: string;
  badge: string;
  theme: PosterThemeId;
}

export interface SocialPost extends Omit<PostIdea, "badge"> {
  id: string;
  kind: string;
  occasion: string | null;
  language: string;
  badge: string | null;
  imagePath: string | null;
  channels: string[];
  status: "DRAFT" | "SCHEDULED" | "PUBLISHED" | "FAILED";
  scheduledAt: string | null;
  publishedAt: string | null;
  results: Record<string, { ok: boolean; provider: string; error?: string; skipped?: boolean }> | { reason: string } | null;
  createdAt: string;
  source?: string;
  approval?: "PENDING" | "APPROVED" | "REJECTED";
  forDate?: string | null;
}

export interface Festival {
  date: string;
  name: string;
  approx?: boolean;
  idea: string;
  theme: PosterThemeId;
  daysLeft: number;
}

export interface AiStatus {
  mode: "hybrid" | "gemini" | "claude" | "mock";
  model: string;
  creativeModel?: string;
  fastModel?: string;
  googlePlaces: boolean;
  social: { provider: string; live: boolean; connected: boolean; pageId: string | null; igUserId: string | null };
  language: "hinglish" | "hindi" | "english";
}

export interface ScoreItem {
  key: string;
  label: string;
  points: number;
  max: number;
  tip: string;
}

export interface GoogleAudit {
  id: string;
  source: "PLACES" | "MANUAL";
  profile: { name: string; address?: string | null; mapsUrl?: string | null; rating: number | null; reviewCount: number; photoCount: number };
  score: number;
  breakdown: ScoreItem[];
  actions: { summary: string; actions: { title: string; why: string; how: string; impact: "HIGH" | "MEDIUM" | "LOW" }[] };
  reviews: { author: string; rating: number; text: string; when?: string; reply: string }[] | null;
  createdAt: string;
}

export interface AiChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
}

export interface ReviewItem {
  id: string;
  source: string;
  googleName?: string | null;
  author: string;
  rating: number;
  text: string;
  reviewedAt: string | null;
  reviewUrl: string | null;
  reply: string | null;
  replyStatus: "PENDING" | "DRAFTED" | "REPLIED";
  repliedAt: string | null;
  createdAt: string;
}

export interface KeywordItem {
  id: string;
  keyword: string;
  popularity: "HIGH" | "MEDIUM" | "LOW";
  rank: number | null;
  topResults: string[] | null;
  sample: boolean;
  checkedAt: string | null;
}

export interface CompetitorRowT {
  placeId: string;
  name: string;
  address: string;
  rating: number | null;
  reviewCount: number;
  photoCount: number;
  distanceKm: number | null;
  mapsUrl: string | null;
}

export interface CompetitorSnapshotT {
  id: string;
  query: string;
  you: { name: string; rating: number | null; reviewCount: number; photoCount: number };
  rows: CompetitorRowT[];
  insights: { summary: string; strengths: string[]; weaknesses: string[]; actions: { title: string; how: string }[] };
  sample: boolean;
  createdAt: string;
}

export interface AiOverview {
  google: { score: number; label: string; change: number | null; checkedAt: string; breakdown: ScoreItem[]; profile: GoogleAudit["profile"] } | null;
  reviews: { total: number; pending: number; avgRating: number | null };
  keywords: { total: number; top3: number; checked: number };
  competitors: { count: number; ratingRank: number | null; sample: boolean; checkedAt: string } | null;
  postsLast30Days: number;
  nextFestival: Festival | null;
  dailyReport: { enabled: boolean; hour: number };
  google_connected: boolean;
  placesEnabled: boolean;
}

export interface Meta {
  states: { code: string; name: string }[];
  gstRates: number[];
}

export interface AgentState {
  config: { enabled: boolean; hour: number; daysAhead: number; autoPost: boolean; channels: string[] };
  next: (SocialPost & { source: string; approval: string; forDate: string | null }) | null;
  upcoming: (SocialPost & { source: string; approval: string; forDate: string | null })[];
  pendingCount: number;
  nextAutoPostAt: string | null;
}

export type CalendarStatus = "GENERATED" | "APPROVED" | "POSTED" | "NOT_POSTED";

export interface GrowthActionT {
  key: string;
  title: string;
  why: string;
  progress: number;
  target: number;
  done: boolean;
  tab: string;
}

export interface PerformanceT {
  days: number;
  totals: { views: number; leads: number; bills: number };
  series: { date: string; views: number; leads: number; bills: number }[];
}

export interface GooglePostT {
  id: string;
  summary: string;
  keyword: string | null;
  topicType?: "STANDARD" | "OFFER" | "EVENT";
  ctaType?: "BOOK" | "ORDER" | "SHOP" | "LEARN_MORE" | "SIGN_UP" | "CALL" | null;
  ctaUrl?: string | null;
  offerTitle?: string | null;
  couponCode?: string | null;
  eventTitle?: string | null;
  eventStartDate?: string | null;
  eventEndDate?: string | null;
  source: string;
  status: "SCHEDULED" | "POSTED" | "FAILED";
  scheduledAt: string;
  postedAt: string | null;
  retryCount?: number;
  maxRetries?: number;
  nextRetryAt?: string | null;
  error: string | null;
}

export interface GoogleMediaT {
  id: string;
  imagePath: string;
  category: string;
  caption?: string | null;
  width?: number | null;
  height?: number | null;
  sizeBytes?: number | null;
  status: "SCHEDULED" | "UPLOADED" | "FAILED";
  scheduledAt: string;
  uploadedAt: string | null;
  retryCount?: number;
  maxRetries?: number;
  nextRetryAt?: string | null;
  error: string | null;
}

export interface GoogleStatusT {
  configured: boolean;
  signedIn: boolean;
  connected: boolean;
  location: { name: string; title: string | null } | null;
  connectedAt: string | null;
  redirectUri: string;
}

export interface GbpLocationT {
  account: string;
  accountName: string;
  location: string;
  title: string;
  address: string;
  placeId: string | null;
  mapsUri: string | null;
}

export interface GoogleInsightsT {
  connected: boolean;
  from?: string;
  to?: string;
  previousFrom?: string;
  previousTo?: string;
  totals?: { views: number; calls: number; directions: number; website: number; actions?: number };
  previousTotals?: { views: number; calls: number; directions: number; website: number; actions?: number };
  deltas?: {
    views: number | null;
    calls: number | null;
    directions: number | null;
    website: number | null;
    actions: number | null;
  };
  actionRatePct?: number;
  peakDay?: { date: string; views: number; actions: number } | null;
  highlights?: string[];
  series?: { date: string; views: number; calls: number; directions: number; website: number }[];
}

export type PlanCode = "FREE" | "STARTER" | "PROFESSIONAL" | "BUSINESS";
export type BillingCycle = "MONTHLY" | "ANNUAL";

export interface PlanT {
  id: string;
  code: PlanCode;
  name: string;
  tagline: string;
  monthlyPrice: number;
  annualPrice: number;
  monthlyCredits: number;
  maxBusinesses: number;
  features: string[];
  active: boolean;
  sortOrder: number;
  _count?: { subscriptions: number };
}

export interface SubscriptionT {
  id: string;
  businessId: string;
  planId: string;
  plan: PlanT;
  billingCycle: BillingCycle;
  status: "ACTIVE" | "TRIALING" | "PAST_DUE" | "CANCELLED";
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
}

export interface PaymentT {
  id: string;
  businessId: string;
  provider: string;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  amount: number;
  currency: string;
  status: "CREATED" | "PAID" | "FAILED" | "REFUNDED";
  invoiceNumber: string | null;
  notes: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface AiCreditLedgerT {
  id: string;
  businessId: string;
  delta: number;
  balanceAfter: number;
  reason: string;
  meta: Record<string, unknown> | null;
  createdAt: string;
  business?: { id: string; name: string };
}

export type TicketStatus = "OPEN" | "IN_PROGRESS" | "WAITING_FOR_CUSTOMER" | "RESOLVED" | "CLOSED";
export type TicketPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";

export interface SupportMessageT {
  id: string;
  ticketId: string;
  senderId: string;
  isAdmin: boolean;
  isInternal: boolean;
  body: string;
  attachmentName: string | null;
  attachmentUrl: string | null;
  createdAt: string;
}

export interface SupportTicketT {
  id: string;
  ticketNumber: string;
  userId: string;
  businessId: string | null;
  assignedToId: string | null;
  subject: string;
  category: string;
  priority: TicketPriority;
  status: TicketStatus;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  business?: { id: string; name: string } | null;
  user?: { id: string; name: string | null; email: string | null; phone: string | null };
  _count?: { messages: number };
  messages?: SupportMessageT[];
}
