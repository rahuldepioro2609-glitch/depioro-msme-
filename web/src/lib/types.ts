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
}

export interface User {
  id: string;
  phone: string;
  name: string | null;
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
  type: "PAYMENT_REMINDER" | "INVOICE_WHATSAPP" | "PAYMENT_RECEIPT" | "ORDER_UPDATES" | "LOW_STOCK_ALERT";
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

export interface Meta {
  states: { code: string; name: string }[];
  gstRates: number[];
}
