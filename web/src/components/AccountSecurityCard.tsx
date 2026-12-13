import { evaluatePasswordStrength } from "@depioro/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, KeyRound, Mail, UserCheck } from "lucide-react";
import { useState } from "react";
import { post, put } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { User } from "../lib/types";
import { PasswordStrengthMeter } from "./PasswordStrengthMeter";
import { Badge, Button, Card, Field, Input, errorText, useToast } from "./ui";

export function AccountSecurityCard() {
  const { user, setUser, refresh } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();

  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [devToken, setDevToken] = useState<string | null>(null);

  const saveProfile = useMutation({
    mutationFn: () =>
      put<{ user: User; devVerifyToken?: string }>("/auth/profile", {
        name: name.trim() || undefined,
        email: email.trim() || undefined,
      }),
    onSuccess: (res) => {
      setUser(res.user);
      if (res.devVerifyToken) setDevToken(res.devVerifyToken);
      toast(res.devVerifyToken ? "Account updated — verify your new email below" : "Account details saved");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const savePassword = useMutation({
    mutationFn: () =>
      put<{ user: User; revokedOtherSessions?: number }>("/auth/profile", {
        ...(user?.hasPassword ? { currentPassword } : {}),
        newPassword,
      }),
    onSuccess: (res) => {
      setUser(res.user);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      qc.invalidateQueries({ queryKey: ["auth-sessions"] });
      const revoked = res.revokedOtherSessions ?? 0;
      toast(
        revoked > 0
          ? `Password updated — signed out ${revoked} other device${revoked > 1 ? "s" : ""}`
          : "Password updated successfully",
      );
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const resendVerify = useMutation({
    mutationFn: () => post<{ ok: boolean; provider?: string; devVerifyToken?: string }>("/auth/resend-verification", {}),
    onSuccess: (res) => {
      if (res.devVerifyToken) setDevToken(res.devVerifyToken);
      toast(res.provider === "mock" ? "Verification link logged in dev mode" : "Verification email sent");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const verifyDev = useMutation({
    mutationFn: (token: string) => post<{ ok: boolean }>("/auth/verify-email", { token }),
    onSuccess: async () => {
      await refresh();
      setDevToken(null);
      toast("Email verified");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const passwordMismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;
  const passwordStrength = evaluatePasswordStrength(newPassword);
  const canSubmitPassword =
    passwordStrength.valid &&
    newPassword === confirmPassword &&
    (!user?.hasPassword || currentPassword.length > 0);

  return (
    <Card className="mt-6 space-y-6 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <UserCheck className="size-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold text-slate-900">Account &amp; Password</h2>
              {user?.email ? (
                user.emailVerified ? (
                  <Badge color="green">Email Verified</Badge>
                ) : (
                  <Badge color="amber">Email Unverified</Badge>
                )
              ) : (
                <Badge color="slate">Phone-Only Login</Badge>
              )}
              {user?.googleLinked && <Badge color="brand">Google Linked</Badge>}
            </div>
            <p className="mt-0.5 text-sm text-slate-500">
              Verified emails protect billing changes, password recovery, and security alerts.
            </p>
          </div>
        </div>

        {user?.email && !user.emailVerified && (
          <div className="flex flex-wrap items-center gap-2">
            {devToken && (
              <Button size="sm" variant="brand" loading={verifyDev.isPending} onClick={() => verifyDev.mutate(devToken)}>
                <CheckCircle2 className="size-3.5" /> Verify now (Dev)
              </Button>
            )}
            <Button size="sm" variant="secondary" loading={resendVerify.isPending} onClick={() => resendVerify.mutate()}>
              <Mail className="size-3.5" /> Resend verification
            </Button>
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveProfile.mutate();
        }}
        className="grid gap-4 border-b border-slate-100 pb-6 sm:grid-cols-2"
      >
        <Field label="Account display name">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your full name" />
        </Field>
        <Field label="Login email address" hint="Changing email resets verification status">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="founder@company.com" />
        </Field>
        <div className="sm:col-span-2">
          <Button type="submit" variant="secondary" loading={saveProfile.isPending}>
            Save account details
          </Button>
        </div>
      </form>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (canSubmitPassword) savePassword.mutate();
        }}
        className="grid gap-4 sm:grid-cols-2"
      >
        <div className="flex items-center gap-2 sm:col-span-2">
          <KeyRound className="size-4 text-slate-500" />
          <h3 className="text-sm font-semibold text-slate-900">
            {user?.hasPassword ? "Change password" : "Set an account password"}
          </h3>
        </div>
        {user?.hasPassword && (
          <Field label="Current password" className="sm:col-span-2">
            <Input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Enter current password"
            />
          </Field>
        )}
        <Field label="New password" hint="Minimum 8 characters with letters and numbers">
          <Input
            type="password"
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Min. 8 characters"
          />
          <PasswordStrengthMeter password={newPassword} />
        </Field>
        <Field label="Confirm new password" error={passwordMismatch ? "Passwords do not match" : undefined}>
          <Input
            type="password"
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Re-enter new password"
          />
        </Field>
        <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
          <p className="text-xs text-slate-500">
            Updating your password automatically signs out all other devices.
          </p>
          <Button type="submit" loading={savePassword.isPending} disabled={!canSubmitPassword}>
            {user?.hasPassword ? "Update password" : "Set password"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
