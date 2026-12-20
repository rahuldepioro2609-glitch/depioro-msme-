import { HelpCircle } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { cx } from "./ui";

interface HelpTooltipProps {
  text: string;
  label?: string;
  side?: "top" | "bottom";
  className?: string;
}

/**
 * Accessible hover / focus / click contextual tooltip for in-app guidance.
 */
export function HelpTooltip({ text, label = "More information", side = "top", className }: HelpTooltipProps) {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();
  const wrapperRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    function onClickOutside(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, [open]);

  return (
    <span
      ref={wrapperRef}
      className={cx("relative inline-flex items-center align-middle", className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex size-4 items-center justify-center rounded-full text-slate-400 transition hover:text-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/40"
      >
        <HelpCircle className="size-3.5" />
      </button>
      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          className={cx(
            "pointer-events-none absolute left-1/2 z-40 w-60 -translate-x-1/2 rounded-xl bg-slate-900 px-3 py-2 text-xs font-normal leading-relaxed text-white shadow-lg",
            side === "top" ? "bottom-full mb-2" : "top-full mt-2",
          )}
        >
          {text}
        </span>
      )}
    </span>
  );
}
