import { DAYS_OF_WEEK, normalizeBusinessHours, type BusinessHours, type DayOfWeek } from "./businessProfile.js";
import { HttpError } from "./http.js";

export interface HolidayHourEntry {
  date: string; // YYYY-MM-DD
  label: string;
  closed: boolean;
  open?: string; // HH:MM
  close?: string; // HH:MM
}

export interface GbpTimeOfDay {
  hours: number;
  minutes: number;
}

export interface GbpRegularPeriod {
  openDay: string;
  openTime: GbpTimeOfDay;
  closeDay: string;
  closeTime: GbpTimeOfDay;
}

export interface GbpSpecialPeriod {
  startDate: { year: number; month: number; day: number };
  endDate: { year: number; month: number; day: number };
  closed?: boolean;
  openTime?: GbpTimeOfDay;
  closeTime?: GbpTimeOfDay;
}

const GBP_DAY_MAP: Record<DayOfWeek, string> = {
  mon: "MONDAY",
  tue: "TUESDAY",
  wed: "WEDNESDAY",
  thu: "THURSDAY",
  fri: "FRIDAY",
  sat: "SATURDAY",
  sun: "SUNDAY",
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function parseTime(hhmm: string): GbpTimeOfDay {
  const [h, m] = hhmm.split(":").map(Number);
  return { hours: h, minutes: m };
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function toGbpRegularHours(rawHours: unknown): { periods: GbpRegularPeriod[] } {
  const hours: BusinessHours = normalizeBusinessHours(rawHours);
  const periods: GbpRegularPeriod[] = [];

  for (const day of DAYS_OF_WEEK) {
    const entry = hours[day];
    if (entry.closed) continue;
    const gbpDay = GBP_DAY_MAP[day];
    periods.push({
      openDay: gbpDay,
      openTime: parseTime(entry.open),
      closeDay: gbpDay,
      closeTime: parseTime(entry.close),
    });
  }

  return { periods };
}

export function normalizeHolidayHours(raw: unknown): HolidayHourEntry[] {
  if (!Array.isArray(raw)) return [];
  const byDate = new Map<string, HolidayHourEntry>();

  for (const item of raw.slice(0, 30)) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const date = typeof obj.date === "string" ? obj.date.trim() : "";
    if (!DATE_RE.test(date)) {
      throw new HttpError(400, `Invalid holiday date "${date}". Use YYYY-MM-DD format.`);
    }
    const label = typeof obj.label === "string" ? obj.label.trim().slice(0, 60) : "Special Hours";
    const closed = Boolean(obj.closed);

    if (closed) {
      byDate.set(date, { date, label: label || "Holiday", closed: true });
    } else {
      const open = typeof obj.open === "string" ? obj.open.trim() : "";
      const close = typeof obj.close === "string" ? obj.close.trim() : "";
      if (!TIME_RE.test(open) || !TIME_RE.test(close)) {
        throw new HttpError(400, `Provide valid HH:MM open and close times for ${label || date}.`);
      }
      if (toMinutes(open) >= toMinutes(close)) {
        throw new HttpError(400, `Closing time must be after opening time for ${label || date}.`);
      }
      byDate.set(date, { date, label: label || "Special Hours", closed: false, open, close });
    }
  }

  return Array.from(byDate.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 25);
}

export function toGbpSpecialHours(entries: HolidayHourEntry[]): { specialHourPeriods: GbpSpecialPeriod[] } {
  const normalized = normalizeHolidayHours(entries);
  const specialHourPeriods: GbpSpecialPeriod[] = normalized.map((e) => {
    const [year, month, day] = e.date.split("-").map(Number);
    const dateObj = { year, month, day };
    if (e.closed) {
      return { startDate: dateObj, endDate: dateObj, closed: true };
    }
    return {
      startDate: dateObj,
      endDate: dateObj,
      openTime: parseTime(e.open!),
      closeTime: parseTime(e.close!),
    };
  });
  return { specialHourPeriods };
}

interface CategoryCluster {
  vertical: string;
  keywords: string[];
  primary: string;
  secondary: Array<{ category: string; reason: string }>;
}

const CATEGORY_CLUSTERS: CategoryCluster[] = [
  {
    vertical: "Grocery & Kirana",
    keywords: ["kirana", "grocery", "supermarket", "general store", "mart", "provision"],
    primary: "Grocery store",
    secondary: [
      { category: "Indian grocery store", reason: "Captures regional spice & staple searches." },
      { category: "General store", reason: "Ranks for everyday household & neighborhood queries." },
      { category: "Grocery delivery service", reason: "Signals doorstep & WhatsApp ordering." },
      { category: "Dairy store", reason: "Boosts morning milk, paneer & curd searches." },
    ],
  },
  {
    vertical: "Cafe, Coffee & Bakery",
    keywords: ["cafe", "coffee", "bakery", "cake", "roaster", "tea", "chai"],
    primary: "Coffee shop",
    secondary: [
      { category: "Cafe", reason: "Broadest high-volume local discovery keyword." },
      { category: "Bakery", reason: "Captures birthday cake & pastry intent." },
      { category: "Dessert shop", reason: "Increases evening & weekend footfall." },
      { category: "Tea house", reason: "Strong fit for Indian chai & snack searches." },
    ],
  },
  {
    vertical: "Restaurant & Sweets",
    keywords: ["restaurant", "hotel", "sweet", "mithai", "dhaba", "food", "kitchen", "biryani", "tiffin"],
    primary: "Restaurant",
    secondary: [
      { category: "Indian restaurant", reason: "Targets regional dining & family searches." },
      { category: "Indian sweets shop", reason: "High festive demand during Diwali & weddings." },
      { category: "Takeout restaurant", reason: "Captures parcel & quick-pickup traffic." },
      { category: "Catering service", reason: "Unlocks high-ticket bulk event orders." },
    ],
  },
  {
    vertical: "Salon, Beauty & Wellness",
    keywords: ["salon", "parlour", "parlor", "beauty", "hair", "spa", "barber", "makeup", "nail"],
    primary: "Beauty salon",
    secondary: [
      { category: "Hair salon", reason: "Top search term for haircuts & styling." },
      { category: "Make-up artist", reason: "Captures bridal & party makeup bookings." },
      { category: "Skin care clinic", reason: "Ranks for facials & grooming treatments." },
      { category: "Barber shop", reason: "Captures men's grooming queries nearby." },
    ],
  },
  {
    vertical: "Auto & Car Care",
    keywords: ["car", "auto", "wash", "detailing", "garage", "mechanic", "tyre", "bike", "service"],
    primary: "Car wash",
    secondary: [
      { category: "Car detailing service", reason: "High-margin ceramic & interior cleaning leads." },
      { category: "Auto repair shop", reason: "Captures urgent local breakdown & service queries." },
      { category: "Car accessories store", reason: "Cross-sells seat covers, mats & audio." },
    ],
  },
  {
    vertical: "Pharmacy, Dental & Clinic",
    keywords: ["pharmacy", "medical", "chemist", "clinic", "doctor", "dental", "hospital", "lab"],
    primary: "Pharmacy",
    secondary: [
      { category: "Medical clinic", reason: "Captures doctor consultation searches." },
      { category: "Health and beauty shop", reason: "Ranks for OTC wellness & skincare products." },
      { category: "Surgical supply store", reason: "Captures medical equipment & home-care buyers." },
    ],
  },
  {
    vertical: "Clothing, Apparel & Jewellery",
    keywords: ["cloth", "garment", "saree", "boutique", "fashion", "jewel", "apparel", "tailor", "shoe"],
    primary: "Clothing store",
    secondary: [
      { category: "Boutique", reason: "Attracts designer & festive wear shoppers." },
      { category: "Women's clothing store", reason: "High-intent gender-specific local searches." },
      { category: "Jewelry store", reason: "Captures bridal & festive jewellery traffic." },
    ],
  },
];

export interface CategoryRecommendationResult {
  matchedVertical: string;
  currentPrimary: string | null;
  suggestedPrimary: string;
  secondarySuggestions: Array<{ category: string; reason: string }>;
}

export function recommendGbpCategories(
  currentPrimary?: string | null,
  businessName?: string | null,
  description?: string | null,
): CategoryRecommendationResult {
  const haystack = `${currentPrimary ?? ""} ${businessName ?? ""} ${description ?? ""}`.toLowerCase();
  const matched =
    CATEGORY_CLUSTERS.find((c) => c.keywords.some((kw) => haystack.includes(kw))) ??
    CATEGORY_CLUSTERS[0];

  const currentNorm = (currentPrimary ?? "").trim().toLowerCase();
  const secondarySuggestions = matched.secondary.filter(
    (s) => s.category.toLowerCase() !== currentNorm,
  );

  return {
    matchedVertical: matched.vertical,
    currentPrimary: currentPrimary?.trim() || null,
    suggestedPrimary: matched.primary,
    secondarySuggestions,
  };
}

export function getUpcomingIndianHolidays(referenceDate: Date = new Date()): Array<{ date: string; label: string }> {
  const year = referenceDate.getUTCFullYear();
  const fixed = [
    { month: 1, day: 1, label: "New Year's Day" },
    { month: 1, day: 26, label: "Republic Day" },
    { month: 8, day: 15, label: "Independence Day" },
    { month: 10, day: 2, label: "Gandhi Jayanti" },
    { month: 12, day: 25, label: "Christmas Day" },
  ];

  const isoToday = referenceDate.toISOString().slice(0, 10);
  const candidates: Array<{ date: string; label: string }> = [];

  for (const y of [year, year + 1]) {
    for (const h of fixed) {
      const date = `${y}-${String(h.month).padStart(2, "0")}-${String(h.day).padStart(2, "0")}`;
      if (date >= isoToday) {
        candidates.push({ date, label: h.label });
      }
    }
  }

  return candidates.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6);
}
