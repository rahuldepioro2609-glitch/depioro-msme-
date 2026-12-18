import { Building2, LayoutDashboard } from "lucide-react";
import { useState } from "react";
import { AgencyArchitectureCard } from "../components/AgencyArchitectureCard";
import { AgencyCommandDashboardCard } from "../components/AgencyCommandDashboardCard";
import { PageHeader, cx } from "../components/ui";

type AgencyTab = "command" | "architecture";

export function AgencyPage() {
  const [tab, setTab] = useState<AgencyTab>("command");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Agency & Multi-Branch Command Center"
        subtitle="Monitor cross-workspace health, revenue, leads, and reviews, and manage multi-client branch hierarchies from one place."
      />

      <div className="inline-flex rounded-full border border-slate-200 bg-white p-1 shadow-sm">
        <button
          type="button"
          onClick={() => setTab("command")}
          className={cx(
            "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition",
            tab === "command" ? "bg-night text-white" : "text-slate-600 hover:text-slate-900",
          )}
        >
          <LayoutDashboard className="size-3.5" /> Master Command
        </button>
        <button
          type="button"
          onClick={() => setTab("architecture")}
          className={cx(
            "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition",
            tab === "architecture" ? "bg-night text-white" : "text-slate-600 hover:text-slate-900",
          )}
        >
          <Building2 className="size-3.5" /> Clients & Architecture
        </button>
      </div>

      {tab === "command" ? <AgencyCommandDashboardCard /> : <AgencyArchitectureCard />}
    </div>
  );
}
