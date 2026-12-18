import { AgencyArchitectureCard } from "../components/AgencyArchitectureCard";
import { PageHeader } from "../components/ui";

export function AgencyPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Agency & Multi-Branch Command Center"
        subtitle="Manage multi-client workspaces, branch hierarchies, retainers, and agency governance from one place."
      />
      <AgencyArchitectureCard />
    </div>
  );
}
