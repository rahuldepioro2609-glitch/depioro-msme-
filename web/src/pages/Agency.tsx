import {
  Building2,
  Coins,
  Globe,
  KeyRound,
  Layers,
  LayoutDashboard,
  Palette,
  SearchCheck,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useState } from "react";
import { AgencyArchitectureCard } from "../components/AgencyArchitectureCard";
import { AgencyBulkActionsCard } from "../components/AgencyBulkActionsCard";
import { AgencyClientPortalCard } from "../components/AgencyClientPortalCard";
import { AgencyCommandDashboardCard } from "../components/AgencyCommandDashboardCard";
import { AgencyCreditSeatsCard } from "../components/AgencyCreditSeatsCard";
import { AgencyCustomDomainCard } from "../components/AgencyCustomDomainCard";
import { AgencyPostureQaCard } from "../components/AgencyPostureQaCard";
import { AgencyProspectAuditCard } from "../components/AgencyProspectAuditCard";
import { AgencyTeamWorkloadCard } from "../components/AgencyTeamWorkloadCard";
import { AgencyWhiteLabelCard } from "../components/AgencyWhiteLabelCard";
import { PageHeader, cx } from "../components/ui";

type AgencyTab =
  | "command"
  | "architecture"
  | "whitelabel"
  | "domain"
  | "portal"
  | "bulk"
  | "credits"
  | "audits"
  | "team"
  | "qa";

export function AgencyPage() {
  const [tab, setTab] = useState<AgencyTab>("command");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Agency & Multi-Branch Command Center"
        subtitle="Monitor cross-workspace health, revenue, leads, and reviews, configure white-label branding & custom domains, manage client portals, run bulk actions, allocate credits & seats, pitch prospects with instant audits, balance team workload, and verify isolation & QA posture."
      />

      <div className="inline-flex flex-wrap rounded-full border border-slate-200 bg-white p-1 shadow-sm">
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
        <button
          type="button"
          onClick={() => setTab("whitelabel")}
          className={cx(
            "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition",
            tab === "whitelabel" ? "bg-night text-white" : "text-slate-600 hover:text-slate-900",
          )}
        >
          <Palette className="size-3.5" /> White-Label Branding
        </button>
        <button
          type="button"
          onClick={() => setTab("domain")}
          className={cx(
            "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition",
            tab === "domain" ? "bg-night text-white" : "text-slate-600 hover:text-slate-900",
          )}
        >
          <Globe className="size-3.5" /> Custom Domain & SSL
        </button>
        <button
          type="button"
          onClick={() => setTab("portal")}
          className={cx(
            "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition",
            tab === "portal" ? "bg-night text-white" : "text-slate-600 hover:text-slate-900",
          )}
        >
          <KeyRound className="size-3.5" /> Client Portal
        </button>
        <button
          type="button"
          onClick={() => setTab("bulk")}
          className={cx(
            "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition",
            tab === "bulk" ? "bg-night text-white" : "text-slate-600 hover:text-slate-900",
          )}
        >
          <Layers className="size-3.5" /> Bulk Actions
        </button>
        <button
          type="button"
          onClick={() => setTab("credits")}
          className={cx(
            "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition",
            tab === "credits" ? "bg-night text-white" : "text-slate-600 hover:text-slate-900",
          )}
        >
          <Coins className="size-3.5" /> Credits & Seats
        </button>
        <button
          type="button"
          onClick={() => setTab("audits")}
          className={cx(
            "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition",
            tab === "audits" ? "bg-night text-white" : "text-slate-600 hover:text-slate-900",
          )}
        >
          <SearchCheck className="size-3.5" /> Prospect Audits
        </button>
        <button
          type="button"
          onClick={() => setTab("team")}
          className={cx(
            "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition",
            tab === "team" ? "bg-night text-white" : "text-slate-600 hover:text-slate-900",
          )}
        >
          <Users className="size-3.5" /> Team Workload
        </button>
        <button
          type="button"
          onClick={() => setTab("qa")}
          className={cx(
            "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition",
            tab === "qa" ? "bg-night text-white" : "text-slate-600 hover:text-slate-900",
          )}
        >
          <ShieldCheck className="size-3.5" /> Isolation & QA
        </button>
      </div>

      {tab === "command" && <AgencyCommandDashboardCard />}
      {tab === "architecture" && <AgencyArchitectureCard />}
      {tab === "whitelabel" && <AgencyWhiteLabelCard />}
      {tab === "domain" && <AgencyCustomDomainCard />}
      {tab === "portal" && <AgencyClientPortalCard />}
      {tab === "bulk" && <AgencyBulkActionsCard />}
      {tab === "credits" && <AgencyCreditSeatsCard />}
      {tab === "audits" && <AgencyProspectAuditCard />}
      {tab === "team" && <AgencyTeamWorkloadCard />}
      {tab === "qa" && <AgencyPostureQaCard />}
    </div>
  );
}
