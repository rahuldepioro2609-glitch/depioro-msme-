import { ArrowLeft, Mail, MapPin, MessageCircle, MessageSquareReply, Phone, Sparkles, Store } from "lucide-react";
import { Logo } from "../components/Logo";
import { useEffect, useState } from "react";
import { post } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { Business, User } from "../lib/types";
import { tr } from "../lib/i18n";
import { GoogleSignInButton } from "../components/GoogleSignInButton";
import { LanguageSwitch } from "../components/LanguageSwitch";
import { PasswordStrengthMeter } from "../components/PasswordStrengthMeter";
import { Button, Field, Input, cx, errorText } from "../components/ui";

const FEATURES = [
  { icon: MapPin, title: tr("Google Maps growth"), text: tr("Google score, keywords & competitors near you") },
  { icon: MessageSquareReply, title: tr("Review replies with AI"), text: tr("Reply to every Google review in one tap") },
  { icon: Sparkles, title: tr("AI posts every day"), text: tr("Festival, offer & product posts for Facebook + Instagram") },
  { icon: MessageCircle, title: tr("WhatsApp marketing"), text: tr("Offers, festival wishes & review requests") },
  { icon: Store, title: tr("Your own website"), text: tr("Products, prices and WhatsApp ordering") },
];

type AuthResponse = {
  token: string;
  refreshToken?: string;
  user: User;
  business: Business | null;
  businesses?: Business[];
  devVerifyToken?: string;
};

type LoginResponse = AuthResponse | { requiresTwoFactor: true; challengeToken: string };

export function LoginPage() {
  const { login } = useAuth();
  const [method, setMethod] = useState<"phone" | "email">("phone");
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [emailMode, setEmailMode] = useState<"signin" | "signup" | "forgot" | "reset" | "twoFactor">("signin");

  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [otpChannel, setOtpChannel] = useState<"sms" | "whatsapp">("sms");
  const [deliveredVia, setDeliveredVia] = useState<"sms" | "whatsapp" | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [devOtp, setDevOtp] = useState<string>();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [challengeToken, setChallengeToken] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [info, setInfo] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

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
      setMethod("email");
      setEmailMode("signin");
      post("/auth/verify-email", { token: vt })
        .then(() => setInfo("Email verified! You can sign in now."))
        .catch((err) => setError(errorText(err)));
    } else if (rt) {
      setMethod("email");
      setEmailMode("reset");
      setResetToken(rt);
      setInfo("Enter a new password to complete your reset.");
    }
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setInterval(() => setResendCooldown((c) => (c > 1 ? c - 1 : 0)), 1000);
    return () => window.clearInterval(t);
  }, [resendCooldown]);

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
      setStep("otp");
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
      if (emailMode === "signin") {
        const res = await post<LoginResponse>("/auth/login", { email, password });
        if ("requiresTwoFactor" in res) {
          setChallengeToken(res.challengeToken);
          setTotpCode("");
          setEmailMode("twoFactor");
          setInfo("Enter the 6-digit code from your authenticator app or a backup recovery code.");
          return;
        }
        login(res.token, res.user, res.business, res.businesses, res.refreshToken);
      } else if (emailMode === "twoFactor") {
        const res = await post<AuthResponse>("/auth/2fa/verify", { challengeToken, code: totpCode.trim() });
        login(res.token, res.user, res.business, res.businesses, res.refreshToken);
      } else if (emailMode === "signup") {
        const res = await post<AuthResponse>("/auth/register", { name, email, password, phone: phone.length === 10 ? phone : undefined });
        login(res.token, res.user, res.business, res.businesses, res.refreshToken);
      } else if (emailMode === "forgot") {
        const res = await post<{ ok: boolean; devResetToken?: string }>("/auth/forgot-password", { email });
        if (res.devResetToken) setResetToken(res.devResetToken);
        setInfo(res.devResetToken ? `Dev reset token: ${res.devResetToken}` : "If an account exists for that email, a reset link has been sent.");
        setEmailMode("reset");
      } else {
        await post("/auth/reset-password", { token: resetToken, password });
        setInfo("Password updated. You can sign in now.");
        setPassword("");
        setEmailMode("signin");
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="bg-night-gradient relative hidden overflow-hidden p-12 text-white lg:flex lg:flex-col">
        <Logo size="lg" light />
        <div className="my-auto max-w-md">
          <p className="mb-4 inline-flex rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-white/80">
            Grow Smarter. Market Better.
          </p>
          <h1 className="text-4xl font-extrabold leading-tight">
            {tr("Apne dhande ki")} <span className="text-brand-gradient">{tr("AI marketing.")}</span>
          </h1>
          <p className="mt-3 text-lg text-white/80">{tr("Google, Instagram, Facebook aur WhatsApp par AI se marketing. Zyada customers, kam mehnat.")}</p>
          <div className="mt-10 space-y-4">
            {FEATURES.map((f) => (
              <div key={f.title} className="flex items-center gap-4">
                <div className="flex size-11 items-center justify-center rounded-xl bg-white/10 text-teal-accent">
                  <f.icon className="size-5" />
                </div>
                <div>
                  <p className="font-semibold">{f.title}</p>
                  <p className="text-sm text-white/70">{f.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="absolute -bottom-24 -right-24 size-96 rounded-full bg-white/10" />
      </div>

      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <Logo size="lg" />
          </div>

          <LanguageSwitch className="mb-5 w-44" />

          <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 text-sm font-semibold">
            <button
              type="button"
              onClick={() => {
                setMethod("phone");
                setError("");
                setInfo("");
              }}
              className={cx("flex items-center justify-center gap-1.5 rounded-lg py-2 transition", method === "phone" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500")}
            >
              <Phone className="size-4" /> Mobile OTP
            </button>
            <button
              type="button"
              onClick={() => {
                setMethod("email");
                setError("");
                setInfo("");
              }}
              className={cx("flex items-center justify-center gap-1.5 rounded-lg py-2 transition", method === "email" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500")}
            >
              <Mail className="size-4" /> Email
            </button>
          </div>

          {method === "phone" ? (
            step === "phone" ? (
              <form onSubmit={requestOtp} className="space-y-5">
                <div>
                  <h2 className="text-2xl font-bold">{tr("Login / Sign up")}</h2>
                  <p className="mt-1 text-sm text-slate-500">{tr("Apna mobile number daalein, hum OTP bhejenge.")}</p>
                </div>
                <Field label={tr("Mobile number")} error={error}>
                  <div className="flex">
                    <span className="flex items-center rounded-l-xl border border-r-0 border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-600">+91</span>
                    <Input
                      autoFocus
                      inputMode="numeric"
                      maxLength={10}
                      placeholder="98765 43210"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
                      className="rounded-l-none text-base tracking-wide"
                    />
                  </div>
                </Field>
                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs">
                  <span className="font-medium text-slate-600">Deliver OTP via</span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setOtpChannel("sms")}
                      className={cx("rounded-lg px-2.5 py-1 font-semibold transition", otpChannel === "sms" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700")}
                    >
                      SMS
                    </button>
                    <button
                      type="button"
                      onClick={() => setOtpChannel("whatsapp")}
                      className={cx("rounded-lg px-2.5 py-1 font-semibold transition", otpChannel === "whatsapp" ? "bg-emerald-600 text-white shadow-sm" : "text-slate-500 hover:text-slate-700")}
                    >
                      WhatsApp
                    </button>
                  </div>
                </div>
                <Button type="submit" size="lg" className="w-full" loading={loading} disabled={phone.length !== 10}>
                  {tr("Get OTP")}
                </Button>
                {import.meta.env.DEV && <p className="text-center text-xs text-slate-400">Demo account: 9999999999</p>}
              </form>
            ) : (
              <form onSubmit={verifyOtp} className="space-y-5">
                <button type="button" onClick={() => setStep("phone")} className="flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800">
                  <ArrowLeft className="size-4" /> {tr("Change number")}
                </button>
                <div>
                  <h2 className="text-2xl font-bold">{tr("Enter OTP")}</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {tr("6-digit code sent to +91")} {phone}
                    {deliveredVia ? ` via ${deliveredVia === "whatsapp" ? "WhatsApp" : "SMS"}` : ""}
                  </p>
                </div>
                {devOtp && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                    Development mode: your OTP is <b className="font-mono tracking-widest">{devOtp}</b>
                  </div>
                )}
                <Field error={error}>
                  <Input
                    autoFocus
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="••••••"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                    className="text-center font-mono text-2xl tracking-[0.5em]"
                  />
                </Field>
                <Button type="submit" size="lg" className="w-full" loading={loading} disabled={code.length !== 6}>
                  {tr("Verify & continue")}
                </Button>
                <button
                  type="button"
                  disabled={resendCooldown > 0 || loading}
                  onClick={() => requestOtp()}
                  className="w-full text-center text-sm font-medium text-brand-600 hover:underline disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline"
                >
                  {resendCooldown > 0 ? `Resend OTP in ${resendCooldown}s` : tr("Resend OTP")}
                </button>
              </form>
            )
          ) : (
            <form onSubmit={submitEmail} className="space-y-4">
              <div>
                <h2 className="text-2xl font-bold">
                  {emailMode === "signin"
                    ? "Sign in"
                    : emailMode === "twoFactor"
                      ? "Two-factor verification"
                      : emailMode === "signup"
                        ? "Create account"
                        : emailMode === "forgot"
                          ? "Forgot password"
                          : "Reset password"}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {emailMode === "signin"
                    ? "Access your DEPIORO AI workspace"
                    : emailMode === "twoFactor"
                      ? "Verify your identity to finish signing in"
                      : emailMode === "signup"
                        ? "Start your AI marketing workspace in seconds"
                        : emailMode === "forgot"
                          ? "Enter your email to get a reset token"
                          : "Enter the reset token and your new password"}
                </p>
              </div>
              {info && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800 break-all">{info}</div>}
              {emailMode === "twoFactor" && (
                <Field label="Authenticator or recovery code" error={error}>
                  <Input
                    autoFocus
                    required
                    maxLength={12}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.toUpperCase())}
                    placeholder="123456 or ABCD-EFGH"
                    className="text-center font-mono text-lg tracking-widest"
                  />
                </Field>
              )}
              {emailMode === "signup" && (
                <Field label="Your name">
                  <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Rahul Dhakad" />
                </Field>
              )}
              {(emailMode === "signin" || emailMode === "signup" || emailMode === "forgot") && (
                <Field label="Email address">
                  <Input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
                </Field>
              )}
              {emailMode === "signup" && (
                <Field label="Mobile number (optional)">
                  <Input inputMode="numeric" maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))} placeholder="9876543210" />
                </Field>
              )}
              {emailMode === "reset" && (
                <Field label="Reset token">
                  <Input required value={resetToken} onChange={(e) => setResetToken(e.target.value)} placeholder="Paste reset token" />
                </Field>
              )}
              {(emailMode === "signin" || emailMode === "signup" || emailMode === "reset") && (
                <Field label={emailMode === "reset" ? "New password" : "Password"} error={error}>
                  <Input required minLength={8} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Min. 8 characters" />
                  {(emailMode === "signup" || emailMode === "reset") && <PasswordStrengthMeter password={password} />}
                </Field>
              )}
              {emailMode === "forgot" && error && <p className="text-xs text-red-600">{error}</p>}
              <Button type="submit" size="lg" className="w-full" loading={loading} disabled={emailMode === "twoFactor" && totpCode.trim().length < 6}>
                {emailMode === "signin"
                  ? "Sign in"
                  : emailMode === "twoFactor"
                    ? "Verify & sign in"
                    : emailMode === "signup"
                      ? "Create account"
                      : emailMode === "forgot"
                        ? "Send reset token"
                        : "Update password"}
              </Button>
              <div className="flex items-center justify-between text-xs font-medium text-brand-600">
                {emailMode === "signin" ? (
                  <>
                    <button type="button" onClick={() => { setEmailMode("forgot"); setError(""); }} className="hover:underline">
                      Forgot password?
                    </button>
                    <button type="button" onClick={() => { setEmailMode("signup"); setError(""); }} className="hover:underline">
                      Create account
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setEmailMode("signin");
                      setChallengeToken("");
                      setTotpCode("");
                      setError("");
                      setInfo("");
                    }}
                    className="hover:underline"
                  >
                    Back to sign in
                  </button>
                )}
              </div>
            </form>
          )}

          <GoogleSignInButton />
        </div>
      </div>
    </div>
  );
}
