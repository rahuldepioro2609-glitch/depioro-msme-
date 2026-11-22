/**
 * Depioro is a marketing app first. The older business tools (khata / udhaar, GST billing, GST reports,
 * payment automation) are still in the code and come back with VITE_BUSINESS_TOOLS=true in web/.env.
 */
export const BUSINESS_TOOLS = import.meta.env.VITE_BUSINESS_TOOLS === "true";

/** Marketing sections that live on the Depioro AI page, addressed as /?tab=<id>. */
export const AI_TABS = ["overview", "reviews", "posts", "gposts", "gmedia", "google", "competitors", "keywords", "assistant", "settings"] as const;
export type AiTab = (typeof AI_TABS)[number];
export const aiHref = (tab: AiTab, extra = "") => (tab === "overview" ? `/${extra ? `?${extra}` : ""}` : `/?tab=${tab}${extra ? `&${extra}` : ""}`);
