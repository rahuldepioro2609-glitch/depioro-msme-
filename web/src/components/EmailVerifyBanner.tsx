import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, Mail, X } from "lucide-react";
import { useState } from "react";
import { post } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Button, errorText, useToast } from "./ui";

export function EmailVerifyBanner() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [dismissed, setDismissed] = useState(false);
  const [devToken, setDevToken] = useState<string | null>(null);

  const resend = useMutation({
    mutationFn: () => post<{ ok: boolean; provider?: string; devVerifyToken?: string }>("/auth/resend-verification", {}),
    onSuccess: (res) => {
      if (res.devVerifyToken) setDevToken(res.devVerifyToken);
      if (res.provider === "mock" && !res.devVerifyToken) {
        toast("Email delivery is not configured yet (add RESEND_API_KEY on the server).", "error");
        return;
      }
      toast(
        res.provider === "mock"
          ? "Verification email logged in dev mode — click Verify now to test"
          : `Verification email sent to ${user?.email}`,
      );
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const verifyNow = useMutation({
    mutationFn: (token: string) => post<{ ok: boolean }>("/auth/verify-email", { token }),
    onSuccess: async () => {
      await refresh();
      setDevToken(null);
      toast("Email address verified");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (dismissed || !user?.email || user.emailVerified) return null;

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-sm text-amber-950">
      <div className="flex min-w-0 items-center gap-2.5">
        <Mail className="size-4 shrink-0 text-amber-600" />
        <p className="truncate">
          Verify <span className="font-semibold">{user.email}</span> to receive security alerts and account recovery links.
        </p>
      </div>
      <div className="flex items-center gap-2">
        {devToken && (
          <Button
            size="sm"
            variant="brand"
            loading={verifyNow.isPending}
            onClick={() => verifyNow.mutate(devToken)}
          >
            <CheckCircle2 className="size-3.5" /> Verify now (Dev)
          </Button>
        )}
        <Button
          size="sm"
          variant="secondary"
          loading={resend.isPending}
          onClick={() => resend.mutate()}
        >
          Resend verification email
        </Button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss verification banner"
          className="rounded-lg p-1 text-amber-700 hover:bg-amber-100"
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
