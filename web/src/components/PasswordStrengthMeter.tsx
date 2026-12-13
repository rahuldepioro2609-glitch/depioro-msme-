import { evaluatePasswordStrength } from "@depioro/shared";
import { Check, Circle } from "lucide-react";

const BAR_COLORS = ["bg-red-500", "bg-amber-500", "bg-sky-500", "bg-emerald-500"] as const;
const LEVEL_TEXT: Record<string, string> = {
  weak: "text-red-600",
  fair: "text-amber-600",
  good: "text-sky-600",
  strong: "text-emerald-600",
};

export function PasswordStrengthMeter({ password }: { password: string }) {
  if (!password) return null;
  const result = evaluatePasswordStrength(password);
  const activeColor = BAR_COLORS[Math.max(0, result.score - 1)] ?? BAR_COLORS[0];

  const items = [
    { label: "8+ chars", ok: result.checks.minLength },
    { label: "Letter", ok: result.checks.hasLetter },
    { label: "Number", ok: result.checks.hasNumber },
    { label: "Not common", ok: result.checks.notCommon },
  ];

  return (
    <div className="mt-2 space-y-2">
      <div className="flex items-center gap-1.5">
        {[1, 2, 3, 4].map((step) => (
          <span
            key={step}
            className={`h-1.5 flex-1 rounded-full transition-colors ${result.score >= step ? activeColor : "bg-slate-200"}`}
          />
        ))}
        <span className={`ml-1.5 text-[11px] font-semibold capitalize ${LEVEL_TEXT[result.level]}`}>
          {result.level}
        </span>
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
        {items.map((item) => (
          <span key={item.label} className={`inline-flex items-center gap-1 ${item.ok ? "text-emerald-700" : "text-slate-400"}`}>
            {item.ok ? <Check className="size-3" /> : <Circle className="size-2.5" />}
            {item.label}
          </span>
        ))}
      </div>
      {!result.valid && <p className="text-[11px] text-amber-700">{result.feedback}</p>}
    </div>
  );
}
