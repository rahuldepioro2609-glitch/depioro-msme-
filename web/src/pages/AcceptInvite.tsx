import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertCircle, ArrowRight, CheckCircle2, ShieldCheck, Users } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Logo } from "../components/Logo";
import { Badge, Button, Card, Spinner, errorText, useToast } from "../components/ui";
import { api, post } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { Business } from "../lib/types";

type InvitePreview = {
  businessName: string;
  city?: string | null;
  category?: string | null;
  role: string;
  inviterName: string;
  maskedEmail: string;
  status: "PENDING" | "ACCEPTED" | "REVOKED" | "EXPIRED";
  expiresAt: string;
  valid: boolean;
  message: string | null;
};

export function AcceptInvitePage() {
  const { token = "" } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { ready, user, refresh } = useAuth();

  const { data, isLoading, error } = useQuery({
    queryKey: ["public-invite", token],
    queryFn: () => api<InvitePreview>(`/public/invites/${encodeURIComponent(token)}`),
    enabled: Boolean(token),
    retry: false,
  });

  const accept = useMutation({
    mutationFn: () => post<{ ok: boolean; business: Business; role: string }>("/business/invites/accept", { token }),
    onSuccess: async (res) => {
      await refresh();
      toast(`Welcome to ${res.business.name} (${res.role})!`);
      navigate("/", { replace: true });
    },
    onError: (err) => toast(errorText(err), "error"),
  });

  if (isLoading || !ready) {
    return <Spinner className="min-h-screen" />;
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10 dark:bg-slate-950">
      <div className="mb-6">
        <Logo size="lg" />
      </div>

      <Card className="w-full max-w-md p-6 sm:p-7">
        {error || !data ? (
          <div className="text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
              <AlertCircle className="size-6" />
            </div>
            <h1 className="mt-4 text-xl font-bold text-slate-900 dark:text-white">Invitation not found</h1>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              {error ? errorText(error) : "This invite link is invalid or no longer exists."}
            </p>
            <Link to="/login" className="mt-5 inline-block">
              <Button>Go to Sign In</Button>
            </Link>
          </div>
        ) : !data.valid ? (
          <div className="text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
              <AlertCircle className="size-6" />
            </div>
            <h1 className="mt-4 text-xl font-bold text-slate-900 dark:text-white">
              Invitation {data.status.toLowerCase()}
            </h1>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              {data.message || "Ask your workspace admin to send a fresh invitation."}
            </p>
            <Link to="/" className="mt-5 inline-block">
              <Button variant="secondary">Return to DEPIORO AI</Button>
            </Link>
          </div>
        ) : (
          <div>
            <div className="flex items-center gap-3">
              <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                <Users className="size-6" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
                  Workspace Invitation
                </p>
                <h1 className="text-xl font-bold text-slate-900 dark:text-white">{data.businessName}</h1>
              </div>
            </div>

            <div className="mt-5 space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-sm dark:border-slate-800 dark:bg-slate-900/50">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Invited by</span>
                <span className="font-medium text-slate-900 dark:text-white">{data.inviterName}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Assigned role</span>
                <Badge color="brand">{data.role}</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Invited email</span>
                <span className="font-mono text-xs text-slate-700 dark:text-slate-300">{data.maskedEmail}</span>
              </div>
            </div>

            {user ? (
              <div className="mt-5 space-y-3">
                <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <ShieldCheck className="size-4 text-emerald-500" />
                  Signed in as <span className="font-medium text-slate-800 dark:text-slate-200">{user.email || user.phone}</span>
                </p>
                <Button
                  size="lg"
                  className="w-full"
                  loading={accept.isPending}
                  onClick={() => accept.mutate()}
                >
                  <CheckCircle2 className="size-4" /> Accept Invitation & Open Workspace
                </Button>
              </div>
            ) : (
              <div className="mt-5 space-y-3">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Sign in or create an account with your invited email to join <strong>{data.businessName}</strong>.
                </p>
                <Link to={`/login?returnTo=${encodeURIComponent(`/invite/${token}`)}`} className="block">
                  <Button size="lg" className="w-full">
                    Sign in to Accept <ArrowRight className="size-4" />
                  </Button>
                </Link>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
