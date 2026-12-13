import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";

interface AuthProvidersResponse {
  google: {
    enabled: boolean;
    webRedirectEnabled: boolean;
    clientId: string | null;
  };
}

function GoogleMark() {
  return (
    <svg className="size-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3.01h3.88c2.27-2.09 3.54-5.17 3.54-8.88Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.01c-1.08.72-2.45 1.15-4.05 1.15-3.12 0-5.77-2.11-6.72-4.96H1.29v3.11A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.27a7.21 7.21 0 0 1 0-4.54V6.62H1.29a12 12 0 0 0 0 10.76l3.99-3.11Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.11c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export function GoogleSignInButton({ returnTo = "/" }: { returnTo?: string }) {
  const { data } = useQuery({
    queryKey: ["auth-providers"],
    queryFn: () => api<AuthProvidersResponse>("/auth/providers"),
    staleTime: 5 * 60_000,
    retry: false,
  });

  const configured = Boolean(data?.google?.webRedirectEnabled);

  if (!configured && !import.meta.env.DEV) return null;

  function handleClick() {
    if (!configured) return;
    const qs = returnTo && returnTo !== "/" ? `?returnTo=${encodeURIComponent(returnTo)}` : "";
    window.location.href = `/api/auth/google/start${qs}`;
  }

  return (
    <div className="mt-5">
      <div className="relative my-4 flex items-center">
        <div className="flex-1 border-t border-slate-200" />
        <span className="px-3 text-xs font-medium uppercase tracking-wider text-slate-400">or</span>
        <div className="flex-1 border-t border-slate-200" />
      </div>
      <button
        type="button"
        onClick={handleClick}
        disabled={!configured}
        title={configured ? "Sign in with your Google account" : "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in server/.env to enable"}
        className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <GoogleMark />
        <span>Continue with Google</span>
      </button>
      {!configured && import.meta.env.DEV && (
        <p className="mt-1.5 text-center text-[11px] text-slate-400">
          Add <code className="font-mono">GOOGLE_CLIENT_ID</code> &amp; <code className="font-mono">GOOGLE_CLIENT_SECRET</code> in <code className="font-mono">server/.env</code> to activate Google OAuth.
        </p>
      )}
    </div>
  );
}
