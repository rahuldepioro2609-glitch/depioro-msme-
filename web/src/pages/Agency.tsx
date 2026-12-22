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

export function AgencyPage() {
  const [section, setSection] = useState<"command" | "whitelabel" | "ops" | "team">("command");
  const [commandTool, setCommandTool] = useState<"command" | "architecture" | "audits">("command");
  const [brandTool, setBrandTool] = useState<"whitelabel" | "domain" | "portal">("whitelabel");
  const [opsTool, setOpsTool] = useState<"bulk" | "credits">("bulk");
  const [teamTool, setTeamTool] = useState<"team" | "qa">("team");

  return (
    <div className="space-y-5">
      <PageHeader
        title="Agency & Multi-Branch Command Center"
        subtitle="Manage client workspaces, white-label branding, custom domains, bulk actions, credits, and team workload."
      />

      <div className="flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm">
        {(
          [
            ["command", "Command & Clients", LayoutDashboard],
            ["whitelabel", "White-Label & Portal", Palette],
            ["ops", "Bulk Ops & Credits", Layers],
            ["team", "Team & QA", Users],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={cx(
              "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition sm:flex-1 sm:text-sm",
              section === id ? "bg-[#7657F6] text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
            )}
          >
            <Icon className="size-4" /> {label}
          </button>
        ))}
      </div>

      {section === "command" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/90 p-2">
            {(
              [
                ["command", "Master Command", LayoutDashboard],
                ["architecture", "Clients & Architecture", Building2],
                ["audits", "Prospect Audits", SearchCheck],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setCommandTool(id)}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition",
                  commandTool === id ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/60 hover:text-slate-900",
                )}
              >
                <Icon className="size-3.5" /> {label}
              </button>
            ))}
          </div>
          {commandTool === "command" && <AgencyCommandDashboardCard />}
          {commandTool === "architecture" && <AgencyArchitectureCard />}
          {commandTool === "audits" && <AgencyProspectAuditCard />}
        </div>
      )}

      {section === "whitelabel" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/90 p-2">
            {(
              [
                ["whitelabel", "White-Label Branding", Palette],
                ["domain", "Custom Domain & SSL", Globe],
                ["portal", "Client Portal", KeyRound],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setBrandTool(id)}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition",
                  brandTool === id ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/60 hover:text-slate-900",
                )}
              >
                <Icon className="size-3.5" /> {label}
              </button>
            ))}
          </div>
          {brandTool === "whitelabel" && <AgencyWhiteLabelCard />}
          {brandTool === "domain" && <AgencyCustomDomainCard />}
          {brandTool === "portal" && <AgencyClientPortalCard />}
        </div>
      )}

      {section === "ops" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/90 p-2">
            {(
              [
                ["bulk", "Bulk Actions", Layers],
                ["credits", "Credits & Seats", Coins],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setOpsTool(id)}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition",
                  opsTool === id ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/60 hover:text-slate-900",
                )}
              >
                <Icon className="size-3.5" /> {label}
              </button>
            ))}
          </div>
          {opsTool === "bulk" && <AgencyBulkActionsCard />}
          {opsTool === "credits" && <AgencyCreditSeatsCard />}
        </div>
      )}

      {section === "team" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/90 p-2">
            {(
              [
                ["team", "Team Workload", Users],
                ["qa", "Isolation & QA", ShieldCheck],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTeamTool(id)}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition",
                  teamTool === id ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/60 hover:text-slate-900",
                )}
              >
                <Icon className="size-3.5" /> {label}
              </button>
            ))}
          </div>
          {teamTool === "team" && <AgencyTeamWorkloadCard />}
          {teamTool === "qa" && <AgencyPostureQaCard />}
        </div>
      )}
    </div>
  );
}
