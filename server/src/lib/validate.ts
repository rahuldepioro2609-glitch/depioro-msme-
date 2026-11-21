import { z } from "zod";
import { tryNormalizePhone } from "./phone.js";

/** Optional text field: "" becomes null (clears the value), undefined leaves it unchanged. */
export const optional = <T extends z.ZodTypeAny>(s: T) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), s.nullable().optional());

/** Money in paise (integer, non-negative, up to ₹1 crore per value). */
export const paise = z.number().int().min(0).max(1_000_000_000);

export const optionalPhone = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? null : v),
  z
    .string()
    .nullable()
    .optional()
    .refine((v) => v == null || tryNormalizePhone(v) !== null, "Invalid mobile number")
    .transform((v) => (v == null ? v : tryNormalizePhone(v))),
);

export const dateInput = z.coerce.date();

export const pageQuery = z.object({
  q: z.string().optional(),
  take: z.coerce.number().int().min(1).max(200).default(50),
  skip: z.coerce.number().int().min(0).default(0),
});
