import { HttpError } from "./http.js";

/** Normalise an Indian (or international) phone number to E.164, e.g. "+919876543210". */
export function normalizePhone(input: string): string {
  const raw = input.trim();
  const digits = raw.replace(/\D/g, "");
  if (raw.startsWith("+") && digits.length >= 10 && digits.length <= 15) return `+${digits}`;
  if (digits.length === 10 && /^[6-9]/.test(digits)) return `+91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `+91${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  throw new HttpError(400, "Please enter a valid 10-digit mobile number");
}

export function tryNormalizePhone(input?: string | null): string | null {
  if (!input) return null;
  try {
    return normalizePhone(input);
  } catch {
    return null;
  }
}

/** Digits only, as WhatsApp click-to-chat links expect (wa.me/919876543210). */
export const waDigits = (e164: string) => e164.replace(/\D/g, "");
