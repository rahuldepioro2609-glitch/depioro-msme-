const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

/**
 * Normalizes an Indian mobile number to E.164 (+91XXXXXXXXXX).
 * Returns null if the input does not represent a valid 10-digit Indian mobile number.
 */
export function normalizeIndianPhone(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `+91${digits}`;
  }
  if (digits.length === 12 && digits.startsWith("91") && /^[6-9]/.test(digits.slice(2))) {
    return `+${digits}`;
  }
  if (digits.length === 11 && digits.startsWith("0") && /^[6-9]/.test(digits.slice(1))) {
    return `+91${digits.slice(1)}`;
  }
  return null;
}

export function isValidEmail(input: string): boolean {
  return EMAIL_RE.test(input.trim().toLowerCase());
}

export function isValidGstin(input: string): boolean {
  return GSTIN_RE.test(input.trim().toUpperCase());
}

/** Converts integer paise to rupees (rounded to 2 decimal places). */
export function paiseToRupees(paise: number): number {
  return Math.round(paise) / 100;
}

/** Converts rupees to integer paise safely without floating-point drift. */
export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}
