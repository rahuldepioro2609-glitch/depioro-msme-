import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Sparkles } from "lucide-react";
import { useState } from "react";
import { Badge, Card, EmptyState, Spinner, cx } from "./ui";
import { api } from "../lib/api";
import { dateIN } from "../lib/format";

type ChangelogType = "FEATURE" | "IMPROVEMENT" | "FIX" | "SECURITY";

interface ChangelogEntry {
  id: string;
  version: string;
  title: string;
  summary: string;
  type: ChangelogType;
  highlights: string[];
  publishedAt: string;
}

const TYPE_COLOR: Record<ChangelogType, "brand" | "blue" | "amber" | "green"> = {
  FEATURE: "brand",
  IMPROVEMENT: "blue",
  FIX: "amber",
  SECURITY: "green",
};

const FILTERS: { id: "ALL" | ChangelogType; label: string }[] = [
  { id: "ALL", label: "All Updates" },
  { id: "FEATURE", label: "Features" },
  { id: "IMPROVEMENT", label: "Improvements" },
  { id: "FIX", label: "Fixes" },
  { id: "SECURITY", label: "Security" },
];

export function ChangelogPanel() {
  const [filter, setFilter] = useState<"ALL" | ChangelogType>("ALL");

  const noticesQ = useQuery({
    queryKey: ["public-announcements"],
    queryFn: () => api<{ changelog: ChangelogEntry[] }>("/support/announcements"),
  });

  const entries = (noticesQ.data?.changelog ?? []).filter(
    (c) => filter === "ALL" || c.type === filter,
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-brand-600" />
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-600">
            Product Changelog & Release Notes
          </h2>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={cx(
                "rounded-full px-3 py-1 text-xs font-semibold transition",
                filter === f.id
                  ? "bg-brand-600 text-white"
                  : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {noticesQ.isLoading ? (
        <Spinner />
      ) : entries.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Sparkles className="size-7" />}
            title="No release notes in this category"
            text="Switch to All Updates to browse the latest DEPIORO AI releases."
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {entries.map((entry) => (
            <Card key={entry.id} className="p-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-lg bg-slate-900 px-2 py-0.5 font-mono text-xs font-bold text-white">
                  {entry.version}
                </span>
                <Badge color={TYPE_COLOR[entry.type]}>{entry.type}</Badge>
                <span className="ml-auto text-xs text-slate-400">
                  {dateIN(entry.publishedAt)}
                </span>
              </div>
              <h3 className="mt-2.5 text-lg font-extrabold text-slate-900">{entry.title}</h3>
              <p className="mt-1 text-sm text-slate-600">{entry.summary}</p>
              {entry.highlights.length > 0 && (
                <ul className="mt-3 space-y-1.5 rounded-xl bg-slate-50/80 p-3.5 text-xs text-slate-700">
                  {entry.highlights.map((h, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
