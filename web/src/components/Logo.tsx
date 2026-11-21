import { cx } from "./ui";

/** Depioro logo from depioro9.in: infinity mark + wordmark. `light` for dark backgrounds. */
export function Logo({ size = "md", light, markOnly, className }: { size?: "sm" | "md" | "lg"; light?: boolean; markOnly?: boolean; className?: string }) {
  const h = { sm: "h-6", md: "h-8", lg: "h-11" }[size];
  return (
    <span className={cx("inline-flex items-center gap-2", className)}>
      <img src="/brand/depioro-mark.png" alt={markOnly ? "Depioro" : ""} className={cx(h, "w-auto")} />
      {!markOnly &&
        (light ? (
          <span className={cx("font-extrabold tracking-tight text-white", size === "lg" ? "text-3xl" : size === "md" ? "text-xl" : "text-lg")}>Depioro</span>
        ) : (
          <img src="/brand/depioro-wordmark.png" alt="Depioro" className={cx(size === "lg" ? "h-9" : size === "md" ? "h-6" : "h-5", "w-auto")} />
        ))}
    </span>
  );
}
