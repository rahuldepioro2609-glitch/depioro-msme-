import { useState } from "react";

/**
 * Single-series column chart with hover tooltips (no legend: the card title names the series).
 * Columns ≤24px wide, 4px rounded tops, 2px gaps, hairline baseline, peak value labelled.
 */
export function ColumnChart({
  data,
  height = 150,
  format = (v) => String(v),
  emptyText = "No data yet",
  ariaLabel,
}: {
  data: { label: string; tooltip?: string; value: number }[];
  height?: number;
  format?: (v: number) => string;
  emptyText?: string;
  ariaLabel: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...data.map((d) => d.value), 0);
  const peak = data.findIndex((d) => d.value === max);
  const showLabels = data.length <= 12;

  return (
    <div>
      <div className="relative flex items-end gap-0.5 border-b border-slate-200" style={{ height }} role="img" aria-label={ariaLabel}>
        {max === 0 && <p className="absolute inset-0 flex items-center justify-center text-xs text-slate-400">{emptyText}</p>}
        {data.map((d, i) => {
          const h = d.value > 0 ? Math.max(4, Math.round((d.value / (max || 1)) * (height - 26))) : 0;
          return (
            <div key={d.label + i} className="relative flex h-full flex-1 items-end justify-center" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              {i === peak && max > 0 && hover === null && (
                <span className="absolute text-[11px] font-semibold text-slate-700" style={{ bottom: h + 4 }}>
                  {format(d.value)}
                </span>
              )}
              <div className="w-full max-w-6 rounded-t-[4px] bg-brand-600 transition-opacity" style={{ height: h, opacity: hover === null || hover === i ? 1 : 0.45 }} />
              {hover === i && (
                <div className="pointer-events-none absolute z-10 whitespace-nowrap rounded-lg bg-ink-900 px-2.5 py-1.5 text-xs text-white shadow-lg" style={{ bottom: Math.max(h, 8) + 8 }}>
                  <p className="text-white/70">{d.tooltip ?? d.label}</p>
                  <p className="font-semibold">{format(d.value)}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {showLabels ? (
        <div className="mt-1.5 flex gap-0.5">
          {data.map((d, i) => (
            <span key={d.label + i} className="flex-1 text-center text-[11px] text-slate-500">
              {d.label}
            </span>
          ))}
        </div>
      ) : (
        <div className="mt-1.5 flex justify-between text-[11px] text-slate-500">
          <span>{data[0]?.label}</span>
          <span>{data[data.length - 1]?.label}</span>
        </div>
      )}
      <div className="sr-only">
        <table>
          <caption>{ariaLabel}</caption>
          <tbody>
            {data.map((d, i) => (
              <tr key={i}>
                <td>{d.tooltip ?? d.label}</td>
                <td>{format(d.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
