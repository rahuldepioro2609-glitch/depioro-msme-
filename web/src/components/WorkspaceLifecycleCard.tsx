import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Archive, ArrowRightLeft, LogOut, RotateCcw, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { api, post } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import type { Business } from "../lib/types";
import { Button, Card, Field, Input, Select, errorText, useToast } from "./ui";

interface MemberRow {
  id: string;
  userId: string;
  role: string;
  isOwner: boolean;
  isCurrentUser: boolean;
  user: { id: string; name: string | null; email: string | null; phone: string | null };
}

interface ArchivedWorkspaceRow {
  id: string;
  name: string;
  city: string | null;
  category: string | null;
  branchLabel: string | null;
  archivedAt: string;
  archiveReason: string | null;
  recoveryDeadline: string | null;
  daysRemaining: number;
  canRestore: boolean;
}

export function WorkspaceLifecycleCard() {
  const business = useBusiness();
  const { workspaceRole, can, refresh, setBusiness } = useAuth();
  const isOwner = workspaceRole === "OWNER" && can("workspace.delete");
  const qc = useQueryClient();
  const toast = useToast();

  const [targetUserId, setTargetUserId] = useState("");
  const [transferConfirm, setTransferConfirm] = useState("");
  const [archiveConfirm, setArchiveConfirm] = useState("");
  const [archiveReason, setArchiveReason] = useState("");
  const [leaveStep, setLeaveStep] = useState(false);

  const membersQuery = useQuery({
    queryKey: ["workspace-members", business.id],
    queryFn: () => api<{ members: MemberRow[] }>("/business/members"),
    enabled: isOwner,
  });

  const archivedQuery = useQuery({
    queryKey: ["archived-workspaces"],
    queryFn: () => api<{ workspaces: ArchivedWorkspaceRow[] }>("/business/archived"),
  });

  const eligibleTransferMembers = (membersQuery.data?.members ?? []).filter((m) => !m.isOwner);
  const archivedList = archivedQuery.data?.workspaces ?? [];

  const transfer = useMutation({
    mutationFn: () =>
      post<{ ok: boolean; business: Business }>("/business/transfer-ownership", {
        targetUserId,
        confirmName: transferConfirm,
      }),
    onSuccess: async (res) => {
      setTargetUserId("");
      setTransferConfirm("");
      setBusiness(res.business);
      await refresh();
      qc.invalidateQueries({ queryKey: ["workspace-members", business.id] });
      toast("Workspace ownership transferred. Your role is now Admin.");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const leave = useMutation({
    mutationFn: () => post<{ ok: boolean; nextBusinessId: string | null }>("/business/leave", {}),
    onSuccess: async () => {
      setLeaveStep(false);
      await refresh();
      qc.clear();
      toast(`You left ${business.name}`);
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const archive = useMutation({
    mutationFn: () =>
      post<{ ok: boolean; recoveryDeadline: string }>("/business/archive", {
        confirmName: archiveConfirm,
        reason: archiveReason || undefined,
      }),
    onSuccess: async () => {
      setArchiveConfirm("");
      setArchiveReason("");
      await refresh();
      qc.invalidateQueries({ queryKey: ["archived-workspaces"] });
      toast(`${business.name} archived. You can restore it within 30 days.`);
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const restore = useMutation({
    mutationFn: (id: string) => post<Business>(`/business/${id}/restore`, {}),
    onSuccess: async (restored) => {
      setBusiness(restored);
      await refresh();
      qc.invalidateQueries({ queryKey: ["archived-workspaces"] });
      toast(`${restored.name} restored and set as your active workspace.`);
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const nameMatches = (val: string) =>
    val.trim().replace(/\s+/g, " ").toLowerCase() === business.name.trim().replace(/\s+/g, " ").toLowerCase();

  return (
    <Card className="mt-5 border-red-200/80 p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
          <ShieldAlert className="size-5" />
        </div>
        <div>
          <h2 className="font-semibold text-gray-900">Workspace Lifecycle & Danger Zone</h2>
          <p className="text-xs text-gray-500">
            {isOwner
              ? "Transfer ownership to a trusted teammate, archive this workspace with a 30-day recovery window, or restore previously archived workspaces."
              : "Manage your membership in this shared workspace."}
          </p>
        </div>
      </div>

      {!isOwner && (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-gray-900">Leave {business.name}</p>
              <p className="text-xs text-gray-600">
                You will lose access to this workspace immediately and can only rejoin via a new invitation.
              </p>
            </div>
            {!leaveStep ? (
              <Button variant="secondary" onClick={() => setLeaveStep(true)}>
                <LogOut className="size-4" /> Leave workspace
              </Button>
            ) : (
              <div className="flex items-center gap-2">
                <Button variant="secondary" onClick={() => setLeaveStep(false)}>
                  Cancel
                </Button>
                <Button
                  className="bg-red-600 text-white hover:bg-red-700"
                  loading={leave.isPending}
                  onClick={() => leave.mutate()}
                >
                  Confirm leave
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      {isOwner && (
        <div className="mt-5 space-y-5">
          {/* Transfer Ownership */}
          <div className="rounded-xl border border-gray-200 bg-gray-50/60 p-4">
            <div className="mb-3 flex items-center gap-2">
              <ArrowRightLeft className="size-4 text-gray-700" />
              <h3 className="text-sm font-semibold text-gray-900">Transfer Ownership</h3>
            </div>
            {eligibleTransferMembers.length === 0 ? (
              <p className="text-xs text-gray-500">
                Invite and accept at least one team member in Team & Roles above before transferring ownership.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="New workspace owner">
                  <Select value={targetUserId} onChange={(e) => setTargetUserId(e.target.value)}>
                    <option value="">Select a team member...</option>
                    {eligibleTransferMembers.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.user.name || m.user.email || m.user.phone || m.userId} ({m.role})
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={`Type "${business.name}" to confirm`}>
                  <Input
                    value={transferConfirm}
                    onChange={(e) => setTransferConfirm(e.target.value)}
                    placeholder={business.name}
                  />
                </Field>
                <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
                  <span className="text-xs text-gray-500">
                    You will be demoted to <strong>Admin</strong> so you retain workspace access.
                  </span>
                  <Button
                    variant="secondary"
                    disabled={!targetUserId || !nameMatches(transferConfirm)}
                    loading={transfer.isPending}
                    onClick={() => transfer.mutate()}
                  >
                    <ArrowRightLeft className="size-4" /> Transfer ownership
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Archive Workspace */}
          <div className="rounded-xl border border-red-200 bg-red-50/40 p-4">
            <div className="mb-2 flex items-center gap-2 text-red-700">
              <AlertTriangle className="size-4" />
              <h3 className="text-sm font-semibold">Archive Workspace (30-Day Soft Delete)</h3>
            </div>
            <p className="mb-3 text-xs text-red-900/80">
              Archiving immediately disables your public storefront, revokes all pending team invitations, and removes this workspace from active switching. You can restore it anytime within 30 days.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={`Type "${business.name}" to confirm`}>
                <Input
                  value={archiveConfirm}
                  onChange={(e) => setArchiveConfirm(e.target.value)}
                  placeholder={business.name}
                />
              </Field>
              <Field label="Reason (optional)">
                <Input
                  value={archiveReason}
                  onChange={(e) => setArchiveReason(e.target.value)}
                  placeholder="Seasonal pause, branch merged, etc."
                  maxLength={240}
                />
              </Field>
              <div className="sm:col-span-2">
                <Button
                  className="bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
                  disabled={!nameMatches(archiveConfirm)}
                  loading={archive.isPending}
                  onClick={() => archive.mutate()}
                >
                  <Archive className="size-4" /> Archive {business.name}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Archived Workspaces Recovery List (shown whenever user owns archived workspaces) */}
      {archivedList.length > 0 && (
        <div className="mt-5 rounded-xl border border-gray-200 p-4">
          <h3 className="mb-2 text-sm font-semibold text-gray-900">Archived Workspaces ({archivedList.length})</h3>
          <div className="divide-y divide-gray-100">
            {archivedList.map((w) => (
              <div key={w.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div>
                  <p className="text-sm font-medium text-gray-900">
                    {w.name} {w.branchLabel ? <span className="text-xs text-gray-500">· {w.branchLabel}</span> : null}
                  </p>
                  <p className="text-xs text-gray-500">
                    Archived {new Date(w.archivedAt).toLocaleDateString()}
                    {w.archiveReason ? ` · ${w.archiveReason}` : ""} ·{" "}
                    {w.canRestore ? `${w.daysRemaining} day(s) left to restore` : "Recovery window expired"}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  disabled={!w.canRestore}
                  loading={restore.isPending}
                  onClick={() => restore.mutate(w.id)}
                >
                  <RotateCcw className="size-3.5" /> Restore
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
