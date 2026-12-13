import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, KeyRound, ShieldAlert, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { post } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Badge, Button, Card, Field, Input, errorText, useToast } from "./ui";

interface SetupResponse {
  secret: string;
  otpauthUrl: string;
  issuer: string;
  accountLabel: string;
}

export function TwoFactorCard() {
  const { user, refresh } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();

  const [setupData, setSetupData] = useState<SetupResponse | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedCodes, setCopiedCodes] = useState(false);

  const [disabling, setDisabling] = useState(false);
  const [disableCode, setDisableCode] = useState("");
  const [disablePassword, setDisablePassword] = useState("");

  const startSetup = useMutation({
    mutationFn: () => post<SetupResponse>("/auth/2fa/setup", {}),
    onSuccess: (res) => {
      setSetupData(res);
      setVerifyCode("");
      setRecoveryCodes(null);
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const enable2fa = useMutation({
    mutationFn: () => post<{ ok: boolean; recoveryCodes: string[] }>("/auth/2fa/enable", { code: verifyCode }),
    onSuccess: async (res) => {
      setSetupData(null);
      setVerifyCode("");
      setRecoveryCodes(res.recoveryCodes);
      await refresh();
      qc.invalidateQueries({ queryKey: ["auth-security-events"] });
      toast("Two-factor authentication enabled");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const disable2fa = useMutation({
    mutationFn: () =>
      post<{ ok: boolean }>("/auth/2fa/disable", {
        code: disableCode,
        ...(user?.hasPassword ? { currentPassword: disablePassword } : {}),
      }),
    onSuccess: async () => {
      setDisabling(false);
      setDisableCode("");
      setDisablePassword("");
      setRecoveryCodes(null);
      await refresh();
      qc.invalidateQueries({ queryKey: ["auth-security-events"] });
      toast("Two-factor authentication disabled");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  function copyText(text: string, which: "secret" | "codes") {
    void navigator.clipboard.writeText(text);
    if (which === "secret") {
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 1800);
    } else {
      setCopiedCodes(true);
      setTimeout(() => setCopiedCodes(false), 1800);
    }
    toast("Copied to clipboard");
  }

  return (
    <Card className="mt-6 space-y-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <ShieldCheck className="size-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold text-slate-900">Two-Factor Authentication (2FA)</h2>
              {user?.twoFactorEnabled ? (
                <Badge color="green">Enabled</Badge>
              ) : (
                <Badge color="slate">Off</Badge>
              )}
            </div>
            <p className="mt-0.5 text-sm text-slate-500">
              Protect your workspace with an authenticator app (Google Authenticator, Authy, 1Password) and 8 one-time recovery codes.
            </p>
          </div>
        </div>

        {!user?.twoFactorEnabled && !setupData && (
          <Button size="sm" variant="brand" loading={startSetup.isPending} onClick={() => startSetup.mutate()}>
            <KeyRound className="size-3.5" /> Enable 2FA
          </Button>
        )}

        {user?.twoFactorEnabled && !disabling && (
          <Button size="sm" variant="secondary" onClick={() => setDisabling(true)}>
            Disable 2FA
          </Button>
        )}
      </div>

      {setupData && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-900">Step 1: Add this setup key to your authenticator app</p>
            <p className="text-xs text-slate-500">
              Account: <span className="font-medium text-slate-700">{setupData.accountLabel}</span> · Issuer: {setupData.issuer}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm tracking-widest text-slate-900">
              {setupData.secret}
            </code>
            <Button size="sm" variant="secondary" onClick={() => copyText(setupData.secret, "secret")}>
              {copiedSecret ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copiedSecret ? "Copied" : "Copy key"}
            </Button>
            <a
              href={setupData.otpauthUrl}
              className="rounded-xl border border-brand-200 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-700 hover:bg-brand-100"
            >
              Open in Authenticator
            </a>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              enable2fa.mutate();
            }}
            className="flex flex-wrap items-end gap-3 pt-1"
          >
            <Field label="Step 2: Enter the 6-digit code from your app" className="min-w-[220px] flex-1">
              <Input
                inputMode="numeric"
                maxLength={6}
                placeholder="123456"
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, ""))}
                className="font-mono tracking-[0.35em]"
              />
            </Field>
            <Button type="submit" loading={enable2fa.isPending} disabled={verifyCode.length !== 6}>
              Verify &amp; Activate
            </Button>
            <Button type="button" variant="ghost" onClick={() => setSetupData(null)}>
              Cancel
            </Button>
          </form>
        </div>
      )}

      {recoveryCodes && (
        <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/80 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="size-4 text-amber-700" />
              <p className="text-sm font-semibold text-amber-900">Save your 8 one-time recovery codes</p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => copyText(recoveryCodes.join("\n"), "codes")}>
              {copiedCodes ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copiedCodes ? "Copied all" : "Copy all"}
            </Button>
          </div>
          <p className="text-xs text-amber-800">
            These codes are shown only once. Store them in a password manager in case you lose access to your authenticator device.
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {recoveryCodes.map((c) => (
              <div key={c} className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-center font-mono text-xs font-semibold text-slate-800">
                {c}
              </div>
            ))}
          </div>
        </div>
      )}

      {user?.twoFactorEnabled && !recoveryCodes && !disabling && (
        <p className="text-xs text-slate-500">
          Backup recovery codes remaining: <strong className="text-slate-800">{user.recoveryCodesRemaining ?? 0} / 8</strong>
        </p>
      )}

      {disabling && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            disable2fa.mutate();
          }}
          className="grid gap-3 rounded-xl border border-red-200 bg-red-50/60 p-4 sm:grid-cols-2"
        >
          {user?.hasPassword && (
            <Field label="Current password">
              <Input
                type="password"
                value={disablePassword}
                onChange={(e) => setDisablePassword(e.target.value)}
                placeholder="Enter password"
              />
            </Field>
          )}
          <Field label="Authenticator or recovery code">
            <Input
              value={disableCode}
              onChange={(e) => setDisableCode(e.target.value)}
              placeholder="6-digit code or XXXX-XXXX"
            />
          </Field>
          <div className="flex items-center gap-2 sm:col-span-2">
            <Button type="submit" variant="danger" loading={disable2fa.isPending} disabled={disableCode.trim().length < 6}>
              Confirm Disable 2FA
            </Button>
            <Button type="button" variant="ghost" onClick={() => setDisabling(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
