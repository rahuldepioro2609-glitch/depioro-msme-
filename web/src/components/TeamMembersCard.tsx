import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, Trash2, Users } from "lucide-react";
import { api, del, patch } from "../lib/api";
import { Badge, Button, Card, Select, errorText, useToast } from "./ui";

type WorkspaceRole = "OWNER" | "ADMIN" | "MANAGER" | "MARKETER" | "STAFF" | "VIEWER";

type MemberRow = {
  id: string;
  userId: string;
  role: WorkspaceRole;
  isOwner: boolean;
  isCurrentUser: boolean;
  joinedAt: string;
  user: {
    id: string;
    name?: string | null;
    email?: string | null;
    phone?: string | null;
    twoFactorEnabled?: boolean;
  };
};

type MembersResponse = {
  myRole: WorkspaceRole;
  permissions: string[];
  members: MemberRow[];
};

const ROLE_OPTIONS: Array<{ value: WorkspaceRole; label: string; desc: string }> = [
  { value: "ADMIN", label: "Admin", desc: "Settings, billing, team & operations" },
  { value: "MANAGER", label: "Manager", desc: "Marketing, reviews, orders & team view" },
  { value: "MARKETER", label: "Marketer", desc: "AI posts, campaigns & store marketing" },
  { value: "STAFF", label: "Staff", desc: "Customers, khata, invoices & orders" },
  { value: "VIEWER", label: "Viewer", desc: "Read-only dashboards & reports" },
];

export function TeamMembersCard() {
  const qc = useQueryClient();
  const toast = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ["workspace-members"],
    queryFn: () => api<MembersResponse>("/business/members"),
    retry: false,
  });

  const updateRole = useMutation({
    mutationFn: ({ memberId, role }: { memberId: string; role: WorkspaceRole }) =>
      patch(`/business/members/${memberId}`, { role }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["workspace-members"] });
      toast("Member role updated");
    },
    onError: (err) => toast(errorText(err), "error"),
  });

  const removeMember = useMutation({
    mutationFn: (memberId: string) => del(`/business/members/${memberId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["workspace-members"] });
      toast("Member removed from workspace");
    },
    onError: (err) => toast(errorText(err), "error"),
  });

  const canManage = data?.permissions.includes("workspace.team.manage") ?? false;
  const assignableRoles = ROLE_OPTIONS.filter((r) =>
    data?.myRole === "OWNER" ? true : r.value !== "ADMIN",
  );

  return (
    <Card className="mt-6 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
            <Users className="size-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold text-slate-900 dark:text-white">Team & Workspace Roles (RBAC)</h2>
              {data?.myRole && <Badge color="brand">Your role: {data.myRole}</Badge>}
            </div>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
              Control who can edit settings, manage billing, run AI marketing, or handle daily orders.
            </p>
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="mt-4 h-16 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
      ) : data ? (
        <div className="mt-5 space-y-2.5">
          {data.members.map((m) => (
            <div
              key={m.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-3 dark:border-slate-800"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate font-medium text-slate-900 dark:text-white">
                    {m.user.name || m.user.email || m.user.phone || "Team member"}
                  </span>
                  {m.isCurrentUser && <Badge color="blue">You</Badge>}
                  {m.user.twoFactorEnabled && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                      <ShieldCheck className="size-3" /> 2FA
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {[m.user.email, m.user.phone].filter(Boolean).join(" · ") || "Workspace member"}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {m.isOwner || !canManage || (data.myRole === "ADMIN" && m.role === "ADMIN") ? (
                  <Badge color={m.isOwner ? "brand" : "slate"}>{m.role}</Badge>
                ) : (
                  <>
                    <Select
                      value={m.role}
                      disabled={updateRole.isPending}
                      onChange={(e) =>
                        updateRole.mutate({ memberId: m.id, role: e.target.value as WorkspaceRole })
                      }
                      className="h-9 w-36 text-xs"
                    >
                      {assignableRoles.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </Select>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={removeMember.isPending}
                      onClick={() => removeMember.mutate(m.id)}
                      title="Remove member"
                    >
                      <Trash2 className="size-4 text-rose-500" />
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
          Team member visibility requires Manager, Admin, or Owner access.
        </p>
      )}

      <div className="mt-4 grid gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600 sm:grid-cols-2 lg:grid-cols-3 dark:bg-slate-900/60 dark:text-slate-400">
        {ROLE_OPTIONS.map((r) => (
          <div key={r.value}>
            <span className="font-semibold text-slate-800 dark:text-slate-200">{r.label}:</span> {r.desc}
          </div>
        ))}
      </div>
    </Card>
  );
}
