export interface Business {
  id: string;
  name: string;
  phone: string;
  email?: string | null;
  category?: string | null;
  gstin: string | null;
  upiId: string | null;
  stateCode: string;
  storeSlug: string;
  brandColor: string;
  logoUrl?: string | null;
  coverUrl?: string | null;
  description?: string | null;
  websiteUrl?: string | null;
  branchCode?: string | null;
  branchLabel?: string | null;
  timezone?: string;
  city?: string | null;
  aiCredits?: number;
  gbpConnected?: boolean;
  metaConnected?: boolean;
  metaPageId?: string | null;
  metaIgUserId?: string | null;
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
  role?: string;
}
export interface Customer {
  id: string;
  name: string;
  phone: string | null;
  balance: number;
  tags: string[];
  lastReminderAt: string | null;
  updatedAt: string;
  stateCode: string | null;
  gstin: string | null;
}
export interface LedgerEntry {
  id: string;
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
  price: number;
  unit: string;
  gstRate: number;
  hsnCode: string | null;
  stock: number | null;
}
export interface Invoice {
  id: string;
  number: string;
  publicId: string;
  date: string;
  customerName: string;
  customerPhone: string | null;
  subtotal: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  total: number;
  paidAmount: number;
  status: "UNPAID" | "PARTIAL" | "PAID" | "CANCELLED";
  isGst: boolean;
  items?: { id: string; name: string; qty: number; unit: string; unitPrice: number; gstRate: number; total: number }[];
}
export interface Order {
  id: string;
  number: number;
  customerName: string;
  customerPhone: string;
  address: string | null;
  total: number;
  status: "NEW" | "ACCEPTED" | "READY" | "DELIVERED" | "CANCELLED";
  createdAt: string;
  items: { id: string; name: string; qty: number; total: number }[];
  invoice: { id: string; number: string } | null;
}
export interface AutomationRule {
  id: string;
  type: string;
  title: string;
  description: string;
  enabled: boolean;
}
