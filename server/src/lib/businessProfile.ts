import { HttpError } from "./http.js";

export const DAYS_OF_WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type DayOfWeek = (typeof DAYS_OF_WEEK)[number];

export interface DayHours {
  open: string; // "09:30"
  close: string; // "21:00"
  closed: boolean;
}

export type BusinessHours = Record<DayOfWeek, DayHours>;

export interface SocialLinks {
  instagram?: string | null;
  facebook?: string | null;
  youtube?: string | null;
  whatsapp?: string | null;
}

export const DAY_LABELS: Record<DayOfWeek, string> = {
  mon: "Mon",
  tue: "Tue",
  wed: "Wed",
  thu: "Thu",
  fri: "Fri",
  sat: "Sat",
  sun: "Sun",
};

export const DEFAULT_BUSINESS_HOURS: BusinessHours = {
  mon: { open: "09:30", close: "21:00", closed: false },
  tue: { open: "09:30", close: "21:00", closed: false },
  wed: { open: "09:30", close: "21:00", closed: false },
  thu: { open: "09:30", close: "21:00", closed: false },
  fri: { open: "09:30", close: "21:00", closed: false },
  sat: { open: "09:30", close: "21:00", closed: false },
  sun: { open: "10:00", close: "18:00", closed: true },
};

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function normalizeBusinessHours(raw: unknown): BusinessHours {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_BUSINESS_HOURS };
  }
  const input = raw as Record<string, unknown>;
  const result = {} as BusinessHours;

  for (const day of DAYS_OF_WEEK) {
    const fallback = DEFAULT_BUSINESS_HOURS[day];
    const entry = input[day];
    if (!entry || typeof entry !== "object") {
      result[day] = { ...fallback };
      continue;
    }
    const obj = entry as Record<string, unknown>;
    const closed = Boolean(obj.closed);
    const open = typeof obj.open === "string" && TIME_RE.test(obj.open.trim()) ? obj.open.trim() : fallback.open;
    const close = typeof obj.close === "string" && TIME_RE.test(obj.close.trim()) ? obj.close.trim() : fallback.close;
    if (!closed && toMinutes(open) >= toMinutes(close)) {
      throw new HttpError(400, `Closing time must be after opening time for ${DAY_LABELS[day]}.`);
    }
    result[day] = { open, close, closed };
  }

  return result;
}

const JS_DAY_TO_KEY: DayOfWeek[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

export interface OpenStatus {
  isOpen: boolean;
  label: string;
  todayHours: string;
}

/**
 * Computes live open/closed status for a workspace's operating hours.
 * Defaults to IST (+05:30) offset if Intl timezone lookup is unavailable.
 */
export function getOpenStatus(
  rawHours: unknown,
  now: Date = new Date(),
  timezone = "Asia/Kolkata",
): OpenStatus | null {
  if (!rawHours || typeof rawHours !== "object") return null;
  let hours: BusinessHours;
  try {
    hours = normalizeBusinessHours(rawHours);
  } catch {
    return null;
  }

  let dayKey: DayOfWeek = "mon";
  let currentMinutes = 0;

  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(now);
    const wd = parts.find((p) => p.type === "weekday")?.value?.toLowerCase().slice(0, 3) as DayOfWeek | undefined;
    const hh = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
    const mm = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
    dayKey = wd && DAYS_OF_WEEK.includes(wd) ? wd : JS_DAY_TO_KEY[now.getDay()];
    currentMinutes = hh * 60 + mm;
  } catch {
    const ist = new Date(now.getTime() + 330 * 60_000);
    dayKey = JS_DAY_TO_KEY[ist.getUTCDay()];
    currentMinutes = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  }

  const today = hours[dayKey];
  if (!today.closed) {
    const openMin = toMinutes(today.open);
    const closeMin = toMinutes(today.close);
    if (currentMinutes >= openMin && currentMinutes < closeMin) {
      return {
        isOpen: true,
        label: `Open now · Closes ${today.close}`,
        todayHours: `${today.open} – ${today.close}`,
      };
    }
    if (currentMinutes < openMin) {
      return {
        isOpen: false,
        label: `Closed · Opens today at ${today.open}`,
        todayHours: `${today.open} – ${today.close}`,
      };
    }
  }

  // Find next open day
  const startIdx = DAYS_OF_WEEK.indexOf(dayKey);
  for (let offset = 1; offset <= 7; offset++) {
    const nextDay = DAYS_OF_WEEK[(startIdx + offset) % 7];
    const entry = hours[nextDay];
    if (!entry.closed) {
      return {
        isOpen: false,
        label: `Closed · Opens ${DAY_LABELS[nextDay]} ${entry.open}`,
        todayHours: today.closed ? "Closed today" : `${today.open} – ${today.close}`,
      };
    }
  }

  return { isOpen: false, label: "Temporarily closed", todayHours: "Closed" };
}

export function sanitizeHttpUrl(value: unknown, fieldName: string): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  const candidate = hasExplicitScheme ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new HttpError(400, `Invalid ${fieldName} URL.`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new HttpError(400, `${fieldName} must be an http(s) URL.`);
  }
  return parsed.toString();
}

export function normalizeSocialLinks(raw: unknown): SocialLinks {
  if (!raw || typeof raw !== "object") return {};
  const obj = raw as Record<string, unknown>;
  const out: SocialLinks = {};
  if ("instagram" in obj) {
    const val = typeof obj.instagram === "string" ? obj.instagram.trim() : "";
    if (val && val.startsWith("@")) {
      const handle = val.slice(1).replace(/[^a-zA-Z0-9._]/g, "");
      out.instagram = handle ? `https://instagram.com/${handle}` : null;
    } else {
      out.instagram = sanitizeHttpUrl(obj.instagram, "Instagram");
    }
  }
  if ("facebook" in obj) out.facebook = sanitizeHttpUrl(obj.facebook, "Facebook");
  if ("youtube" in obj) out.youtube = sanitizeHttpUrl(obj.youtube, "YouTube");
  if ("whatsapp" in obj) out.whatsapp = sanitizeHttpUrl(obj.whatsapp, "WhatsApp");
  return out;
}

const ALLOWED_IMAGE_MIMES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

const MAX_BRAND_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

export function validateBrandImageDataUrl(dataUrl: string): {
  mime: string;
  ext: string;
  buffer: Buffer;
} {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl.trim());
  if (!match) {
    throw new HttpError(400, "Upload a PNG, JPEG, or WebP image.");
  }
  const mime = match[1];
  const ext = ALLOWED_IMAGE_MIMES[mime];
  const buffer = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
  if (buffer.length < 32) {
    throw new HttpError(400, "Image file appears empty or corrupted.");
  }
  if (buffer.length > MAX_BRAND_IMAGE_BYTES) {
    throw new HttpError(400, "Image must be 2 MB or smaller.");
  }
  return { mime, ext, buffer };
}
