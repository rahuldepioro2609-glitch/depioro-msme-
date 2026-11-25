import { ArrowLeft, MapPin, MessageCircle, MessageSquareReply, Sparkles, Store } from "lucide-react";
import { Logo } from "../components/Logo";
import { useState } from "react";
import { post } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { Business, User } from "../lib/types";
import { tr } from "../lib/i18n";
import { LanguageSwitch } from "../components/LanguageSwitch";
import { Button, Field, Input, errorText } from "../components/ui";

const FEATURES = [
  { icon: MapPin, title: tr("Google Maps growth"), text: tr("Google score, keywords & competitors near you") },
  { icon: MessageSquareReply, title: tr("Review replies with AI"), text: tr("Reply to every Google review in one tap") },
  { icon: Sparkles, title: tr("AI posts every day"), text: tr("Festival, offer & product posts for Facebook + Instagram") },
  { icon: MessageCircle, title: tr("WhatsApp marketing"), text: tr("Offers, festival wishes & review requests") },
  { icon: Store, title: tr("Your own website"), text: tr("Products, prices and WhatsApp ordering") },
];

export function LoginPage() {
  const { login } = useAuth();
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [devOtp, setDevOtp] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function requestOtp(e?: React.FormEvent) {
    e?.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await post<{ devOtp?: string }>("/auth/otp/request", { phone });
      setDevOtp(res.devOtp);
      setStep("otp");
      setCode("");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await post<{ token: string; user: User; business: Business | null }>("/auth/otp/verify", { phone, code });
      login(res.token, res.user, res.business);
    } catch (err) {
      setError(errorText(err));
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="bg-night-gradient relative hidden overflow-hidden p-12 text-white lg:flex lg:flex-col">
        <Logo size="lg" light />
        <div className="my-auto max-w-md">
          <p className="mb-4 inline-flex rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-white/80">{tr("AI marketing app for local businesses")}</p>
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

          <LanguageSwitch className="mb-6 w-44" />
          {step === "phone" ? (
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
              <Button type="submit" size="lg" className="w-full" loading={loading} disabled={phone.length !== 10}>
                {tr("Get OTP")}
              </Button>
              {import.meta.env.DEV && <p className="text-center text-xs text-slate-400">Demo account: 9999999999</p>}
            </form>
          ) : (
            <form onSubmit={verify} className="space-y-5">
              <button type="button" onClick={() => setStep("phone")} className="flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800">
                <ArrowLeft className="size-4" /> {tr("Change number")}
              </button>
              <div>
                <h2 className="text-2xl font-bold">{tr("Enter OTP")}</h2>
                <p className="mt-1 text-sm text-slate-500">{tr("6-digit code sent to +91")} {phone}</p>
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
              <button type="button" onClick={() => requestOtp()} className="w-full text-center text-sm font-medium text-brand-600 hover:underline">
                {tr("Resend OTP")}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
