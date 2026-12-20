import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  Globe,
  Headphones,
  Lock,
  Mail,
  Phone,
  Send,
  ShieldCheck,
  Smartphone,
  User as UserIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { HeroGrowthArtwork, OtpBottomArtwork, SignupBottomArtwork } from "../components/AuthArtwork";
import { Logo } from "../components/Logo";
import { PasswordStrengthMeter } from "../components/PasswordStrengthMeter";
import { cx, errorText } from "../components/ui";
import { api, post } from "../lib/api";
import { useAuth } from "../lib/auth";
import { setUiLang, tr, uiLang } from "../lib/i18n";
import type { Business, User } from "../lib/types";

type AuthResponse = {
  token: string;
  refreshToken?: string;
  user: User;
  business: Business | null;
  businesses?: Business[];
  devVerifyToken?: string;
};

type LoginResponse = AuthResponse | { requiresTwoFactor: true; challengeToken: string };

interface AuthProvidersResponse {
  google: {
    enabled: boolean;
    webRedirectEnabled: boolean;
    clientId: string | null;
  };
}

const HERO_BULLETS = ["Smart Campaigns", "AI Content", "Analytics & Insights"];

function GoogleIcon() {
  return (
    <svg className="size-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3.01h3.88c2.27-2.09 3.54-5.17 3.54-8.88Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.01c-1.08.72-2.45 1.15-4.05 1.15-3.12 0-5.77-2.11-6.72-4.96H1.29v3.11A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.28 14.27a7.21 7.21 0 0 1 0-4.54V6.62H1.29a12 12 0 0 0 0 10.76l3.99-3.11Z" />
      <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.11c.95-2.85 3.6-4.96 6.72-4.96Z" />
    </svg>
  );
}

function IndiaFlagIcon() {
  return (
    <svg className="h-4 w-6 shrink-0 rounded-[3px] shadow-xs" viewBox="0 0 24 16" aria-hidden="true">
      <rect width="24" height="5.33" fill="#FF9933" />
      <rect y="5.33" width="24" height="5.34" fill="#FFFFFF" />
      <rect y="10.67" width="24" height="5.33" fill="#138808" />
      <circle cx="12" cy="8" r="1.9" fill="none" stroke="#000080" strokeWidth="0.8" />
      <circle cx="12" cy="8" r="0.45" fill="#000080" />
    </svg>
  );
}

export function LoginPage() {
  const { login } = useAuth();
  const [screen, setScreen] = useState<"signin" | "signup" | "otp" | "forgot" | "reset" | "twoFactor">("signin");
  const [otpStep, setOtpStep] = useState<"phone" | "code">("phone");

  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [otpChannel, setOtpChannel] = useState<"sms" | "whatsapp">("sms");
  const [deliveredVia, setDeliveredVia] = useState<"sms" | "whatsapp" | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [devOtp, setDevOtp] = useState<string>();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [resetToken, setResetToken] = useState("");
  const [challengeToken, setChallengeToken] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [info, setInfo] = useState("");
  const [helpOpen, setHelpOpen] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const { data: providers } = useQuery({
    queryKey: ["auth-providers"],
    queryFn: () => api<AuthProvidersResponse>("/auth/providers"),
    staleTime: 5 * 60_000,
    retry: false,
  });

  const googleEnabled = Boolean(providers?.google?.webRedirectEnabled);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const vt = params.get("verifyToken");
    const rt = params.get("resetToken");
    const oauth = params.get("oauth");
    const oauthError = params.get("oauthError");
    const returnTo = params.get("returnTo");
    if (oauth === "google") {
      const safeTarget = returnTo && returnTo.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/";
      window.location.replace(safeTarget);
      return;
    }
    if (oauthError) {
      setError(oauthError);
      window.history.replaceState({}, "", "/login");
      return;
    }
    if (vt) {
      setScreen("signin");
      post("/auth/verify-email", { token: vt })
        .then(() => setInfo("Email verified! You can sign in now."))
        .catch((err) => setError(errorText(err)));
    } else if (rt) {
      setScreen("reset");
      setResetToken(rt);
      setInfo("Enter a new password to complete your reset.");
    }
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setInterval(() => setResendCooldown((c) => (c > 1 ? c - 1 : 0)), 1000);
    return () => window.clearInterval(t);
  }, [resendCooldown]);

  function switchScreen(next: typeof screen) {
    setScreen(next);
    setError("");
    setInfo("");
    setHelpOpen(false);
  }

  function toggleLang() {
    setUiLang(uiLang === "en" ? "hi" : "en");
  }

  function startGoogleOAuth() {
    if (!googleEnabled) {
      setInfo("Google Sign-In is not configured yet. Please use Email or Mobile OTP.");
      return;
    }
    window.location.href = "/api/auth/google/start";
  }

  async function requestOtp(e?: React.FormEvent) {
    e?.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await post<{ devOtp?: string; channelUsed?: "sms" | "whatsapp"; cooldownSeconds?: number }>("/auth/otp/request", {
        phone,
        channel: otpChannel,
      });
      setDevOtp(res.devOtp);
      setDeliveredVia(res.channelUsed ?? otpChannel);
      setResendCooldown(res.cooldownSeconds ?? 60);
      setOtpStep("code");
      setCode("");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }

  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await post<AuthResponse>("/auth/otp/verify", { phone, code });
      login(res.token, res.user, res.business, res.businesses, res.refreshToken);
    } catch (err) {
      setError(errorText(err));
      setLoading(false);
    }
  }

  async function submitEmail(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setInfo("");
    setLoading(true);
    try {
      if (screen === "signin") {
        const res = await post<LoginResponse>("/auth/login", { email, password });
        if ("requiresTwoFactor" in res) {
          setChallengeToken(res.challengeToken);
          setTotpCode("");
          setScreen("twoFactor");
          setInfo("Enter the 6-digit code from your authenticator app or a backup recovery code.");
          return;
        }
        login(res.token, res.user, res.business, res.businesses, res.refreshToken);
      } else if (screen === "twoFactor") {
        const res = await post<AuthResponse>("/auth/2fa/verify", { challengeToken, code: totpCode.trim() });
        login(res.token, res.user, res.business, res.businesses, res.refreshToken);
      } else if (screen === "signup") {
        const res = await post<AuthResponse>("/auth/register", {
          name,
          email,
          password,
          phone: phone.length === 10 ? phone : undefined,
        });
        login(res.token, res.user, res.business, res.businesses, res.refreshToken);
      } else if (screen === "forgot") {
        const res = await post<{ ok: boolean; devResetToken?: string }>("/auth/forgot-password", { email });
        if (res.devResetToken) setResetToken(res.devResetToken);
        setInfo(res.devResetToken ? `Dev reset token: ${res.devResetToken}` : "If an account exists for that email, a reset link has been sent.");
        setScreen("reset");
      } else if (screen === "reset") {
        await post("/auth/reset-password", { token: resetToken, password });
        setInfo("Password updated. You can sign in now.");
        setPassword("");
        setScreen("signin");
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }

  const nameValid = name.trim().length >= 2;
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const phoneValid = phone.length === 10;
  const passwordValid = password.length >= 8;

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#dbeafe] via-[#eaf2ff] to-[#d8f3f0] sm:flex sm:items-center sm:justify-center sm:p-6">
      <div className="relative mx-auto flex min-h-screen w-full flex-col overflow-hidden bg-[#f4f8ff] sm:min-h-[780px] sm:max-w-[430px] sm:rounded-[34px] sm:border sm:border-white/70 sm:shadow-[0_24px_70px_rgba(7,21,53,0.22)]">
        {/* ======================== SCREEN 1: SIGN IN ======================== */}
        {screen === "signin" && (
          <div className="flex flex-1 flex-col">
            {/* Dark Navy-to-Teal Wavy Header + Hero */}
            <div className="relative overflow-hidden bg-gradient-to-b from-[#071535] via-[#0c2d54] to-[#e9f2ff] pb-6 pt-5">
              {/* Decorative wave overlay */}
              <div className="pointer-events-none absolute -right-12 -top-12 size-56 rounded-full bg-[#0d9488]/30 blur-2xl" />
              <div className="pointer-events-none absolute -left-16 top-20 size-52 rounded-full bg-[#38bdf8]/20 blur-2xl" />

              {/* Top brand bar */}
              <div className="relative z-10 flex items-center justify-between px-5">
                <div>
                  <Logo size="md" light />
                  <p className="mt-0.5 pl-11 text-[10px] font-medium tracking-[0.14em] text-sky-100/80">
                    Grow • Market • Scale
                  </p>
                </div>
                <button
                  type="button"
                  onClick={toggleLang}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md transition hover:bg-white/20"
                >
                  <Globe className="size-3.5 text-teal-300" />
                  <span>{uiLang === "en" ? "English" : "हिन्दी"}</span>
                  <ChevronDown className="size-3 text-white/70" />
                </button>
              </div>

              {/* Hero split: text left, rocket/chart artwork right */}
              <div className="relative z-10 mt-5 grid grid-cols-[1.12fr_0.88fr] items-center gap-1 px-5 pt-2">
                <div>
                  <h1 className="text-[28px] font-extrabold leading-[1.1] tracking-tight text-[#071535] drop-shadow-[0_1px_12px_rgba(255,255,255,0.85)]">
                    <span className="block text-white sm:text-[#071535]" style={{ color: "#0b1936" }}>
                      {tr("Your")}
                    </span>
                    <span className="block text-[#0d9488]">{tr("Marketing")}</span>
                    <span className="block text-[#0b1936]">{tr("Growth Partner")}</span>
                  </h1>
                  <p className="mt-2.5 text-[12px] font-medium leading-snug text-[#1e3a5f]">
                    {tr("Create, Automate & Grow with AI-Powered Marketing Tools")}
                  </p>
                  <ul className="mt-3 space-y-1.5">
                    {HERO_BULLETS.map((item) => (
                      <li key={item} className="flex items-center gap-2 text-[12px] font-semibold text-[#0b1936]">
                        <CheckCircle2 className="size-4 shrink-0 fill-[#0d9488] text-white" />
                        <span>{tr(item)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="-mr-3 flex justify-end">
                  <HeroGrowthArtwork className="h-[188px] w-[188px] drop-shadow-lg" />
                </div>
              </div>
            </div>

            {/* Rounded White Bottom Auth Sheet */}
            <div className="relative -mt-4 flex flex-1 flex-col rounded-t-[28px] bg-white px-5 pb-7 pt-5 shadow-[0_-10px_30px_rgba(7,21,53,0.08)]">
              {/* Sign In / Create Account pill switcher */}
              <div className="mb-5 grid grid-cols-2 rounded-full bg-[#f1f5f9] p-1 text-sm font-bold">
                <button
                  type="button"
                  onClick={() => switchScreen("signin")}
                  className="rounded-full bg-[#071535] py-2.5 text-white shadow-sm transition"
                >
                  {tr("Sign In")}
                </button>
                <button
                  type="button"
                  onClick={() => switchScreen("signup")}
                  className="rounded-full py-2.5 text-[#0b1936] transition hover:text-[#0d9488]"
                >
                  {tr("Create Account")}
                </button>
              </div>

              {info && <div className="mb-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">{info}</div>}
              {error && <div className="mb-3 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">{error}</div>}

              <form onSubmit={submitEmail} className="space-y-3.5">
                <label className="flex items-center gap-3 rounded-2xl border border-slate-200/90 bg-slate-50/70 px-3.5 py-3 focus-within:border-[#0d9488] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#0d9488]/15">
                  <Mail className="size-4.5 shrink-0 text-[#0b1936]/70" />
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={tr("Email address")}
                    className="w-full bg-transparent text-sm font-medium text-[#0b1936] placeholder:text-slate-400 focus:outline-none"
                  />
                </label>

                <label className="flex items-center gap-3 rounded-2xl border border-slate-200/90 bg-slate-50/70 px-3.5 py-3 focus-within:border-[#0d9488] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#0d9488]/15">
                  <Lock className="size-4.5 shrink-0 text-[#0b1936]/70" />
                  <input
                    required
                    minLength={8}
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={tr("Password")}
                    className="w-full bg-transparent text-sm font-medium text-[#0b1936] placeholder:text-slate-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="text-slate-400 hover:text-[#0b1936]"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="size-4.5" /> : <Eye className="size-4.5" />}
                  </button>
                </label>

                <div className="flex items-center justify-between pt-0.5 text-xs">
                  <label className="flex cursor-pointer items-center gap-2 font-medium text-[#0b1936]">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="size-4 rounded border-slate-300 accent-[#0d9488]"
                    />
                    <span>{tr("Remember me")}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => switchScreen("forgot")}
                    className="font-semibold text-[#1d4ed8] hover:underline"
                  >
                    {tr("Forgot password?")}
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="mt-1 flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#071535] via-[#0b3962] to-[#0d9488] py-3.5 text-sm font-bold text-white shadow-[0_10px_24px_rgba(13,148,136,0.28)] transition hover:brightness-110 disabled:opacity-60"
                >
                  <span>{loading ? tr("Signing in...") : tr("Sign In")}</span>
                  <ArrowRight className="size-4" />
                </button>
              </form>

              {/* Divider */}
              <div className="my-4 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-xs font-semibold text-slate-400">{tr("or")}</span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              {/* Alternate Login Row: Google + Mobile OTP */}
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={startGoogleOAuth}
                  title={googleEnabled ? "Continue with Google" : "Google OAuth setup required"}
                  className="flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 text-xs font-bold text-[#0b1936] shadow-xs transition hover:border-slate-300 hover:bg-slate-50"
                >
                  <GoogleIcon />
                  <span>Google</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOtpStep("phone");
                    switchScreen("otp");
                  }}
                  className="flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl border border-[#0d9488]/30 bg-[#f0fdfa] px-4 text-xs font-bold text-[#0b1936] shadow-xs transition hover:border-[#0d9488] hover:bg-[#ccfbf1]/60"
                >
                  <Smartphone className="size-4 text-[#0d9488]" />
                  <span>{tr("Mobile OTP")}</span>
                </button>
              </div>

              {/* Trust badge */}
              <div className="mt-auto flex items-center justify-center gap-1.5 pt-5 text-xs font-semibold text-[#0b1936]">
                <ShieldCheck className="size-4 text-[#16a34a]" />
                <span>{tr("Your data is 100% secure")}</span>
              </div>
            </div>

            {/* Bottom wave accent */}
            <div className="h-3 w-full bg-gradient-to-r from-[#071535] via-[#0b3962] to-[#0d9488]" />
          </div>
        )}

        {/* ======================== SCREEN 2: CREATE ACCOUNT ======================== */}
        {screen === "signup" && (
          <div className="flex flex-1 flex-col bg-gradient-to-b from-[#f3f8ff] via-[#f7faff] to-[#e8f4f8]">
            {/* Top Bar */}
            <div className="relative flex items-center justify-center px-5 pb-3 pt-5">
              <button
                type="button"
                onClick={() => switchScreen("signin")}
                aria-label="Back to sign in"
                className="absolute left-5 flex size-9 items-center justify-center rounded-full border border-slate-200/80 bg-white text-[#0b1936] shadow-xs transition hover:bg-slate-50"
              >
                <ArrowLeft className="size-4" />
              </button>
              <Logo size="md" />
            </div>

            <div className="flex-1 px-5 pt-3">
              <h1 className="text-[26px] font-extrabold leading-[1.15] tracking-tight text-[#0b1936]">
                {tr("Create Your")}
                <span className="block">
                  <span className="text-[#0d9488]">{tr("Marketing")}</span> {tr("Account")}
                </span>
              </h1>
              <p className="mt-1.5 text-xs font-medium text-slate-500">
                {tr("Start your AI marketing journey in seconds")}
              </p>

              {error && <div className="mt-3 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">{error}</div>}

              <form onSubmit={submitEmail} className="mt-4 space-y-3">
                {/* Full Name Card */}
                <label className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-white px-4 py-2.5 shadow-[0_6px_20px_rgba(15,23,42,0.05)] focus-within:border-[#0d9488]">
                  <UserIcon className="size-5 shrink-0 text-[#0b1936]/70" />
                  <div className="min-w-0 flex-1">
                    <span className="block text-[11px] font-medium text-slate-400">{tr("Full Name")}</span>
                    <input
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Rahul Dhakad"
                      className="w-full bg-transparent text-sm font-semibold text-[#0b1936] placeholder:font-normal placeholder:text-slate-300 focus:outline-none"
                    />
                  </div>
                  {nameValid && <CheckCircle2 className="size-5 shrink-0 fill-[#16a34a] text-white" />}
                </label>

                {/* Email Address Card */}
                <label className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-white px-4 py-2.5 shadow-[0_6px_20px_rgba(15,23,42,0.05)] focus-within:border-[#0d9488]">
                  <Mail className="size-5 shrink-0 text-[#0b1936]/70" />
                  <div className="min-w-0 flex-1">
                    <span className="block text-[11px] font-medium text-slate-400">{tr("Email Address")}</span>
                    <input
                      required
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@company.com"
                      className="w-full bg-transparent text-sm font-semibold text-[#0b1936] placeholder:font-normal placeholder:text-slate-300 focus:outline-none"
                    />
                  </div>
                  {emailValid && <CheckCircle2 className="size-5 shrink-0 fill-[#16a34a] text-white" />}
                </label>

                {/* Mobile Number Card */}
                <label className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-white px-4 py-2.5 shadow-[0_6px_20px_rgba(15,23,42,0.05)] focus-within:border-[#0d9488]">
                  <Phone className="size-5 shrink-0 text-[#0b1936]/70" />
                  <div className="min-w-0 flex-1">
                    <span className="block text-[11px] font-medium text-slate-400">{tr("Mobile Number (Optional)")}</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-slate-500">+91</span>
                      <input
                        inputMode="numeric"
                        maxLength={10}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
                        placeholder="9876543210"
                        className="w-full bg-transparent text-sm font-semibold text-[#0b1936] placeholder:font-normal placeholder:text-slate-300 focus:outline-none"
                      />
                    </div>
                  </div>
                  {phoneValid && <CheckCircle2 className="size-5 shrink-0 fill-[#16a34a] text-white" />}
                </label>

                {/* Password Card */}
                <div className="rounded-2xl border border-slate-100 bg-white px-4 py-2.5 shadow-[0_6px_20px_rgba(15,23,42,0.05)] focus-within:border-[#0d9488]">
                  <label className="flex items-center gap-3">
                    <Lock className="size-5 shrink-0 text-[#0b1936]/70" />
                    <div className="min-w-0 flex-1">
                      <span className="block text-[11px] font-medium text-slate-400">{tr("Password")}</span>
                      <input
                        required
                        minLength={8}
                        type={showPassword ? "text" : "password"}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={tr("Min. 8 characters")}
                        className="w-full bg-transparent text-sm font-semibold text-[#0b1936] placeholder:font-normal placeholder:text-slate-300 focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="text-slate-400 hover:text-[#0b1936]"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff className="size-4.5" /> : <Eye className="size-4.5" />}
                    </button>
                    {passwordValid && <CheckCircle2 className="size-5 shrink-0 fill-[#16a34a] text-white" />}
                  </label>
                  {password.length > 0 && (
                    <div className="mt-2">
                      <PasswordStrengthMeter password={password} />
                    </div>
                  )}
                </div>

                {/* Mint Security Callout Banner */}
                <div className="flex items-center gap-3 rounded-2xl bg-[#dff5f0] px-4 py-3 text-xs font-semibold text-[#0b3b3c]">
                  <ShieldCheck className="size-5 shrink-0 text-[#0d9488]" />
                  <span>{tr("Create account to unlock powerful marketing tools & features")}</span>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#071535] via-[#0b3962] to-[#0d9488] py-3.5 text-sm font-bold text-white shadow-[0_10px_24px_rgba(13,148,136,0.28)] transition hover:brightness-110 disabled:opacity-60"
                >
                  <span>{loading ? tr("Creating account...") : tr("Create Account")}</span>
                  <ArrowRight className="size-4" />
                </button>
              </form>

              <p className="mt-4 text-center text-xs font-medium text-[#0b1936]">
                {tr("Already have an account?")}{" "}
                <button type="button" onClick={() => switchScreen("signin")} className="font-bold text-[#1d4ed8] hover:underline">
                  {tr("Sign In")}
                </button>
              </p>
            </div>

            {/* Bottom Wave + Analytics Artwork */}
            <div className="mt-4">
              <SignupBottomArtwork className="h-[104px] w-full" />
            </div>
          </div>
        )}

        {/* ======================== SCREEN 3: MOBILE OTP ======================== */}
        {screen === "otp" && (
          <div className="flex flex-1 flex-col bg-gradient-to-b from-[#f3f8ff] via-white to-[#edf6fb]">
            {/* Dark Navy-to-Teal Wavy Header */}
            <div className="relative overflow-hidden bg-gradient-to-br from-[#071535] via-[#0c2d54] to-[#0e7490] px-5 pb-12 pt-5 text-white">
              <div className="pointer-events-none absolute -right-10 -top-10 size-44 rounded-full bg-[#14b8a6]/30 blur-2xl" />
              <div className="relative z-10 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => (otpStep === "code" ? setOtpStep("phone") : switchScreen("signin"))}
                  aria-label="Back"
                  className="flex size-9 items-center justify-center rounded-full border border-white/25 bg-white/10 text-white backdrop-blur-md transition hover:bg-white/20"
                >
                  <ArrowLeft className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setHelpOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-md transition hover:bg-white/20"
                >
                  <Headphones className="size-3.5 text-teal-300" />
                  <span>{tr("Need Help ?")}</span>
                </button>
              </div>
              <div className="relative z-10 mt-3 flex justify-center">
                <Logo size="lg" light />
              </div>
              {/* Smooth white wave bottom edge */}
              <svg viewBox="0 0 430 36" fill="none" className="pointer-events-none absolute bottom-0 left-0 w-full" preserveAspectRatio="none">
                <path d="M0 16 C110 -6, 260 40, 430 8 L430 36 L0 36 Z" fill="#f3f8ff" />
              </svg>
            </div>

            <div className="flex-1 px-5 pt-2">
              {helpOpen && (
                <div className="mb-3 rounded-2xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-900">
                  {tr("OTP not arriving? Switch to the Email tab for instant password login, or check SMS/WhatsApp delivery below.")}
                </div>
              )}

              <div className="text-center">
                <h1 className="text-[26px] font-extrabold tracking-tight text-[#0b1936]">
                  {otpStep === "phone" ? tr("Login / Sign Up") : tr("Enter OTP")}
                </h1>
                <p className="mt-1 text-xs font-medium text-slate-500">
                  {otpStep === "phone"
                    ? tr("Enter your mobile number to continue")
                    : `${tr("6-digit code sent to +91")} ${phone}${deliveredVia ? ` via ${deliveredVia === "whatsapp" ? "WhatsApp" : "SMS"}` : ""}`}
                </p>
              </div>

              {/* Mobile OTP / Email segmented toggle */}
              <div className="mt-5 grid grid-cols-2 rounded-full bg-slate-100 p-1 text-xs font-bold shadow-inner">
                <button
                  type="button"
                  onClick={() => switchScreen("otp")}
                  className="flex items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#071535] via-[#0b3962] to-[#0d9488] py-2.5 text-white shadow-sm"
                >
                  <Smartphone className="size-4" />
                  <span>{tr("Mobile OTP")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchScreen("signin")}
                  className="flex items-center justify-center gap-1.5 rounded-full py-2.5 text-[#0b1936] transition hover:text-[#0d9488]"
                >
                  <Mail className="size-4" />
                  <span>{tr("Email")}</span>
                </button>
              </div>

              {error && <div className="mt-3 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">{error}</div>}

              {otpStep === "phone" ? (
                <form onSubmit={requestOtp} className="mt-5 space-y-4">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-13 items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3 text-sm font-bold text-[#0b1936] shadow-xs">
                      <IndiaFlagIcon />
                      <span>+91</span>
                    </div>
                    <div className="flex h-13 flex-1 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 shadow-xs focus-within:border-[#0d9488] focus-within:ring-2 focus-within:ring-[#0d9488]/15">
                      <input
                        autoFocus
                        inputMode="numeric"
                        maxLength={10}
                        placeholder="9876543210"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
                        className="w-full bg-transparent text-base font-bold tracking-wide text-[#0b1936] placeholder:font-normal placeholder:text-slate-300 focus:outline-none"
                      />
                      {phoneValid && <CheckCircle2 className="size-5 shrink-0 fill-[#16a34a] text-white" />}
                    </div>
                  </div>

                  {/* Subtle SMS / WhatsApp delivery channel switch */}
                  <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white/80 px-3.5 py-2 text-xs">
                    <span className="font-medium text-slate-500">{tr("Deliver OTP via")}</span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setOtpChannel("sms")}
                        className={cx(
                          "rounded-full px-3 py-1 font-bold transition",
                          otpChannel === "sms" ? "bg-[#071535] text-white" : "text-slate-500 hover:text-[#0b1936]"
                        )}
                      >
                        SMS
                      </button>
                      <button
                        type="button"
                        onClick={() => setOtpChannel("whatsapp")}
                        className={cx(
                          "rounded-full px-3 py-1 font-bold transition",
                          otpChannel === "whatsapp" ? "bg-[#0d9488] text-white" : "text-slate-500 hover:text-[#0b1936]"
                        )}
                      >
                        WhatsApp
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading || !phoneValid}
                    className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#071535] via-[#0b3962] to-[#0d9488] py-3.5 text-sm font-bold text-white shadow-[0_10px_24px_rgba(13,148,136,0.28)] transition hover:brightness-110 disabled:opacity-50"
                  >
                    <Send className="size-4" />
                    <span>{loading ? tr("Sending OTP...") : tr("Get OTP")}</span>
                    <ArrowRight className="size-4" />
                  </button>
                </form>
              ) : (
                <form onSubmit={verifyOtp} className="mt-5 space-y-4">
                  {devOtp && (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                      Development mode OTP: <b className="font-mono tracking-widest">{devOtp}</b>
                    </div>
                  )}
                  <input
                    autoFocus
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="••••••"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                    className="w-full rounded-2xl border border-slate-200 bg-white py-3.5 text-center font-mono text-2xl font-bold tracking-[0.5em] text-[#0b1936] shadow-xs focus:border-[#0d9488] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={loading || code.length !== 6}
                    className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#071535] via-[#0b3962] to-[#0d9488] py-3.5 text-sm font-bold text-white shadow-[0_10px_24px_rgba(13,148,136,0.28)] transition hover:brightness-110 disabled:opacity-50"
                  >
                    <span>{loading ? tr("Verifying...") : tr("Verify & Continue")}</span>
                    <ArrowRight className="size-4" />
                  </button>
                  <button
                    type="button"
                    disabled={resendCooldown > 0 || loading}
                    onClick={() => requestOtp()}
                    className="w-full text-center text-xs font-bold text-[#0d9488] hover:underline disabled:text-slate-400 disabled:no-underline"
                  >
                    {resendCooldown > 0 ? `Resend OTP in ${resendCooldown}s` : tr("Resend OTP")}
                  </button>
                </form>
              )}

              {/* Divider + Security Card */}
              <div className="my-4 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-xs font-semibold text-slate-400">{tr("or")}</span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              <div className="flex items-center justify-center gap-3 rounded-2xl border border-white bg-white/80 px-4 py-3.5 shadow-[0_6px_20px_rgba(15,23,42,0.05)]">
                <ShieldCheck className="size-7 shrink-0 text-[#0d9488]" />
                <p className="text-xs font-semibold leading-snug text-[#0b1936]">
                  {tr("Your information is secure with Depioro")}
                </p>
              </div>
            </div>

            {/* Bottom OTP Phone Illustration + Wave */}
            <div className="mt-3">
              <OtpBottomArtwork className="h-[132px] w-full" />
            </div>
          </div>
        )}

        {/* ======================== SECONDARY FLOWS: FORGOT / RESET / 2FA ======================== */}
        {(screen === "forgot" || screen === "reset" || screen === "twoFactor") && (
          <div className="flex flex-1 flex-col bg-gradient-to-b from-[#f3f8ff] via-white to-[#e8f4f8]">
            <div className="relative flex items-center justify-center px-5 pb-3 pt-5">
              <button
                type="button"
                onClick={() => {
                  setChallengeToken("");
                  setTotpCode("");
                  switchScreen("signin");
                }}
                aria-label="Back to sign in"
                className="absolute left-5 flex size-9 items-center justify-center rounded-full border border-slate-200/80 bg-white text-[#0b1936] shadow-xs transition hover:bg-slate-50"
              >
                <ArrowLeft className="size-4" />
              </button>
              <Logo size="md" />
            </div>

            <div className="flex-1 px-5 pt-6">
              <h1 className="text-2xl font-extrabold text-[#0b1936]">
                {screen === "forgot" ? tr("Forgot Password") : screen === "reset" ? tr("Reset Password") : tr("Two-Factor Verification")}
              </h1>
              <p className="mt-1 text-xs font-medium text-slate-500">
                {screen === "forgot"
                  ? tr("Enter your email to receive a password reset token")
                  : screen === "reset"
                    ? tr("Enter your reset token and choose a new password")
                    : tr("Enter the 6-digit code from your authenticator app or a backup code")}
              </p>

              {info && <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 break-all">{info}</div>}
              {error && <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">{error}</div>}

              <form onSubmit={submitEmail} className="mt-5 space-y-3.5">
                {screen === "forgot" && (
                  <label className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs focus-within:border-[#0d9488]">
                    <Mail className="size-4.5 text-[#0b1936]/70" />
                    <input
                      required
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@company.com"
                      className="w-full bg-transparent text-sm font-medium text-[#0b1936] focus:outline-none"
                    />
                  </label>
                )}

                {screen === "reset" && (
                  <>
                    <label className="block rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs focus-within:border-[#0d9488]">
                      <span className="block text-[11px] font-medium text-slate-400">Reset token</span>
                      <input
                        required
                        value={resetToken}
                        onChange={(e) => setResetToken(e.target.value)}
                        placeholder="Paste reset token"
                        className="mt-0.5 w-full bg-transparent text-sm font-semibold text-[#0b1936] focus:outline-none"
                      />
                    </label>
                    <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs focus-within:border-[#0d9488]">
                      <label className="flex items-center gap-3">
                        <Lock className="size-4.5 text-[#0b1936]/70" />
                        <input
                          required
                          minLength={8}
                          type={showPassword ? "text" : "password"}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="New password (min. 8 characters)"
                          className="w-full bg-transparent text-sm font-semibold text-[#0b1936] focus:outline-none"
                        />
                        <button type="button" onClick={() => setShowPassword((v) => !v)} className="text-slate-400 hover:text-[#0b1936]">
                          {showPassword ? <EyeOff className="size-4.5" /> : <Eye className="size-4.5" />}
                        </button>
                      </label>
                      {password.length > 0 && (
                        <div className="mt-2">
                          <PasswordStrengthMeter password={password} />
                        </div>
                      )}
                    </div>
                  </>
                )}

                {screen === "twoFactor" && (
                  <input
                    autoFocus
                    required
                    maxLength={12}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.toUpperCase())}
                    placeholder="123456 or ABCD-EFGH"
                    className="w-full rounded-2xl border border-slate-200 bg-white py-3.5 text-center font-mono text-lg font-bold tracking-widest text-[#0b1936] shadow-xs focus:border-[#0d9488] focus:outline-none"
                  />
                )}

                <button
                  type="submit"
                  disabled={loading || (screen === "twoFactor" && totpCode.trim().length < 6)}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#071535] via-[#0b3962] to-[#0d9488] py-3.5 text-sm font-bold text-white shadow-[0_10px_24px_rgba(13,148,136,0.28)] transition hover:brightness-110 disabled:opacity-50"
                >
                  <span>
                    {screen === "forgot" ? tr("Send Reset Token") : screen === "reset" ? tr("Update Password") : tr("Verify & Sign In")}
                  </span>
                  <ArrowRight className="size-4" />
                </button>
              </form>
            </div>

            <div className="mt-4">
              <SignupBottomArtwork className="h-[104px] w-full" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
