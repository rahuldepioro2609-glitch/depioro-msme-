import { useState } from "react";
import { rupees } from "../lib/format";

/** Single-series column chart: sales for the last 7 days, with hover tooltips. */
export function SalesChart({ data }: { data: { date: string; total: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...data.map((d) => d.total), 1);
  const maxIdx = data.findIndex((d) => d.total === max);
  const height = 150;
  const day = (d: string) => new Date(d).toLocaleDateString("en-IN", { weekday: "short" });

  return (
    <div>
      <div className="relative flex items-end gap-0.5 border-b border-slate-200" style={{ height }} role="img" aria-label="Sales in the last 7 days">
        {data.map((d, i) => {
          const h = d.total > 0 ? Math.max(4, Math.round((d.total / max) * (height - 28))) : 0;
          return (
            <div
              key={d.date}
              className="relative flex h-full flex-1 cursor-default items-end justify-center"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
            >
              {i === maxIdx && d.total > 0 && hover === null && (
                <span className="absolute text-[11px] font-semibold text-slate-700" style={{ bottom: h + 4 }}>
                  {rupees(d.total, { decimals: false })}
                </span>
              )}
              <div className="w-full max-w-6 rounded-t-[4px] bg-brand-600 transition-opacity" style={{ height: h, opacity: hover === null || hover === i ? 1 : 0.45 }} />
              {hover === i && (
                <div className="pointer-events-none absolute z-10 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs text-white shadow-lg" style={{ bottom: h + 8 }}>
                  <p className="text-slate-300">{new Date(d.date).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" })}</p>
                  <p className="font-semibold">{rupees(d.total)}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-0.5">
        {data.map((d) => (
          <span key={d.date} className="flex-1 text-center text-[11px] text-slate-500">
            {day(d.date)}
          </span>
        ))}
      </div>
      <div className="sr-only">
        <table>
          <caption>Sales in the last 7 days</caption>
          <tbody>
            {data.map((d) => (
              <tr key={d.date}>
                <td>{day(d.date)}</td>
                <td>{rupees(d.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
