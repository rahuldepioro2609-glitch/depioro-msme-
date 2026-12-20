export type MobileBillingTab = "plans" | "topups" | "invoices" | "ledger";
export type MobileSupportView = "tickets" | "kb" | "updates";
export type CreditAlertSeverity = "OK" | "WARNING" | "CRITICAL";

export function normalizeBillingSection(raw: string | null | undefined): MobileBillingTab {
  const v = (raw ?? "").trim().toLowerCase();
  if (v === "topups" || v === "topup" || v === "credits") return "topups";
  if (v === "invoices" || v === "invoice" || v === "payments") return "invoices";
  if (v === "ledger" || v === "history") return "ledger";
  return "plans";
}

export function normalizeSupportView(raw: string | null | undefined): MobileSupportView {
  const v = (raw ?? "").trim().toLowerCase();
  if (v === "kb" || v === "docs" || v === "articles") return "kb";
  if (v === "updates" || v === "announcements" || v === "changelog") return "updates";
  return "tickets";
}

export function formatMinorCurrency(amountMinor: number, currency = "INR"): string {
  const code = (currency || "INR").toUpperCase();
  const major = Math.round((amountMinor || 0) / 100);
  if (code === "USD") return `$${major.toLocaleString("en-US")}`;
  if (code === "EUR") return `€${major.toLocaleString("en-IE")}`;
  return `₹${major.toLocaleString("en-IN")}`;
}

export function getCreditRunwayLabel(
  daysRemaining: number | null | undefined,
  severity: CreditAlertSeverity = "OK",
): string {
  if (severity === "CRITICAL") return "Critical · Top up now";
  if (daysRemaining == null || !Number.isFinite(daysRemaining)) return "Steady balance";
  if (daysRemaining <= 0) return "Out of credits";
  if (daysRemaining < 1) return "< 1 day left";
  const rounded = Math.round(daysRemaining);
  return `~${rounded} day${rounded === 1 ? "" : "s"} runway`;
}

export function validateSupportAttachmentUrl(raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim();
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) return v.slice(0, 1000);
  return null;
}
