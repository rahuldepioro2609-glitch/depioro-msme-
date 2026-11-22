import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, ChevronRight, Circle, Zap } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import type { GrowthActionT } from "../lib/types";
import { Modal, cx } from "./ui";

/** Floating "Growth action" pill + sheet with this week's 10 marketing goals. */
export function GrowthActionsBar() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { data } = useQuery({ queryKey: ["ai-growth"], queryFn: () => api<{ actions: GrowthActionT[]; done: number }>("/ai/growth"), refetchInterval: 60_000 });
  if (!data) return null;
  const total = data.actions.length;
  const go = (tab: string) => {
    setOpen(false);
    navigate(tab === "campaign" ? "/marketing" : `/ai?tab=${tab}`);
  };
  return (
    <>
      <div className="pointer-events-none sticky bottom-20 z-20 mt-6 flex justify-center lg:bottom-6">
        <button
          onClick={() => setOpen(true)}
          className="bg-night-gradient pointer-events-auto flex items-center gap-3 rounded-full py-2 pl-2 pr-5 text-left text-white shadow-xl ring-1 ring-white/10 transition hover:scale-[1.02]"
        >
          <span className="bg-brand-gradient flex size-10 items-center justify-center rounded-full text-ink-900">
            <Zap className="size-5" />
          </span>
          <span>
            <span className="block text-sm font-bold">Growth actions</span>
            <span className="block text-xs text-white/70">
              {data.done} of {total} done · {total - data.done} left this week
            </span>
          </span>
          <ChevronRight className="size-4 text-white/60" />
        </button>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title={`This week: ${data.done}/${total} done`}>
        <div className="mb-4 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={data.done} aria-valuemax={total} aria-label="Weekly growth actions">
          <div className="bg-brand-gradient h-full rounded-full" style={{ width: `${(data.done / total) * 100}%` }} />
        </div>
        <ul className="space-y-2">
          {data.actions.map((a) => (
            <li key={a.key}>
              <button
                onClick={() => go(a.tab)}
                className={cx("flex w-full items-start gap-3 rounded-xl border p-3 text-left transition", a.done ? "border-emerald-100 bg-emerald-50/50" : "border-slate-200 hover:border-brand-200 hover:bg-brand-50/40")}
              >
                {a.done ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" aria-label="Done" /> : <Circle className="mt-0.5 size-5 shrink-0 text-slate-300" aria-label="To do" />}
                <span className="min-w-0 flex-1">
                  <span className={cx("block text-sm font-semibold", a.done && "text-slate-500 line-through")}>{a.title}</span>
                  <span className="block text-xs text-slate-500">{a.why}</span>
                </span>
                <span className="shrink-0 text-xs font-semibold text-slate-500">
                  {a.progress}/{a.target}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-center text-xs text-slate-400">Goals reset every Monday</p>
      </Modal>
    </>
  );
}
