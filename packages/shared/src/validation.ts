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

export const PASSWORD_MIN_LENGTH = 8;

const COMMON_WEAK_PASSWORDS = new Set([
  "password",
  "password1",
  "password123",
  "12345678",
  "123456789",
  "1234567890",
  "qwerty123",
  "admin123",
  "welcome1",
  "depioro123",
  "letmein1",
]);

export type PasswordStrengthLevel = "weak" | "fair" | "good" | "strong";

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  level: PasswordStrengthLevel;
  valid: boolean;
  checks: {
    minLength: boolean;
    hasLetter: boolean;
    hasNumber: boolean;
    hasMixedCase: boolean;
    hasSymbol: boolean;
    notCommon: boolean;
  };
  feedback: string;
}

/**
 * Evaluates password strength consistently across Server, Web, and Mobile.
 * Minimum policy: >= 8 chars, at least 1 letter, at least 1 number, not a common weak password.
 */
export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const minLength = password.length >= PASSWORD_MIN_LENGTH;
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasMixedCase = /[a-z]/.test(password) && /[A-Z]/.test(password);
  const hasSymbol = /[^a-zA-Z0-9]/.test(password);
  const notCommon = !COMMON_WEAK_PASSWORDS.has(password.trim().toLowerCase());

  const valid = minLength && hasLetter && hasNumber && notCommon;

  let rawScore = 0;
  if (minLength) rawScore += 1;
  if (hasLetter && hasNumber) rawScore += 1;
  if (hasMixedCase || password.length >= 12) rawScore += 1;
  if (hasSymbol && password.length >= 10) rawScore += 1;
  if (!notCommon) rawScore = Math.min(rawScore, 1);

  const score = Math.max(0, Math.min(4, rawScore)) as 0 | 1 | 2 | 3 | 4;
  const level: PasswordStrengthLevel =
    score <= 1 ? "weak" : score === 2 ? "fair" : score === 3 ? "good" : "strong";

  let feedback = "Strong password";
  if (!notCommon) feedback = "This password is too common — choose a more unique combination";
  else if (!minLength) feedback = `Use at least ${PASSWORD_MIN_LENGTH} characters`;
  else if (!hasLetter || !hasNumber) feedback = "Include both letters and numbers";
  else if (score === 2) feedback = "Good start — add uppercase letters or symbols to strengthen";
  else if (score === 3) feedback = "Good password";

  return {
    score,
    level,
    valid,
    checks: { minLength, hasLetter, hasNumber, hasMixedCase, hasSymbol, notCommon },
    feedback,
  };
}
