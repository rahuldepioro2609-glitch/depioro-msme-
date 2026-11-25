import { dateLocale, tr } from "./i18n";

/** ₹1,23,456.50 from paise. */
export function rupees(paise: number, opts: { decimals?: boolean } = {}): string {
  const value = paise / 100;
  const decimals = opts.decimals ?? !Number.isInteger(value);
  return (
    "₹" +
    value.toLocaleString("en-IN", {
      minimumFractionDigits: decimals ? 2 : 0,
      maximumFractionDigits: 2,
    })
  );
}

/** Parse what the user typed ("1,250.5") into paise. */
export function toPaise(input: string | number): number {
  const n = typeof input === "number" ? input : Number(String(input).replace(/[,₹\s]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export const toRupeeInput = (paise: number | null | undefined) => (paise == null ? "" : String(paise / 100));

export function dateIN(d: string | Date, withTime = false): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleString(dateLocale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  });
}

export function timeAgo(d: string | Date): string {
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return tr("just now");
  if (s < 3600) return tr("{n} min ago", { n: Math.floor(s / 60) });
  if (s < 86400) return tr("{n} hr ago", { n: Math.floor(s / 3600) });
  if (s < 86400 * 30) return tr("{n} days ago", { n: Math.floor(s / 86400) });
  return dateIN(d);
}

export const todayInput = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

export const prettyPhone = (e164?: string | null) => {
  if (!e164) return "";
  const m = e164.match(/^\+91(\d{5})(\d{5})$/);
  return m ? `+91 ${m[1]} ${m[2]}` : e164;
};

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? " " + ONES[n % 10] : ""}`;
}

function threeDigits(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  return [h ? `${ONES[h]} Hundred` : "", rest ? twoDigits(rest) : ""].filter(Boolean).join(" ");
}

/** Indian numbering: "Rupees One Lakh Twenty Three Thousand Only". */
export function amountInWords(paise: number): string {
  const rupeesPart = Math.floor(paise / 100);
  const p = paise % 100;
  if (rupeesPart === 0 && p === 0) return "Rupees Zero Only";
  const crore = Math.floor(rupeesPart / 10000000);
  const lakh = Math.floor((rupeesPart % 10000000) / 100000);
  const thousand = Math.floor((rupeesPart % 100000) / 1000);
  const rest = rupeesPart % 1000;
  const words = [
    crore ? `${threeDigits(crore)} Crore` : "",
    lakh ? `${twoDigits(lakh)} Lakh` : "",
    thousand ? `${twoDigits(thousand)} Thousand` : "",
    rest ? threeDigits(rest) : "",
  ]
    .filter(Boolean)
    .join(" ");
  return `Rupees ${words || "Zero"}${p ? ` and ${twoDigits(p)} Paise` : ""} Only`;
}

export function upiLink(upiId: string, name: string, paise: number, note?: string) {
  const params = new URLSearchParams({ pa: upiId, pn: name, cu: "INR" });
  if (paise > 0) params.set("am", (paise / 100).toFixed(2));
  if (note) params.set("tn", note);
  return `upi://pay?${params.toString()}`;
}

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
