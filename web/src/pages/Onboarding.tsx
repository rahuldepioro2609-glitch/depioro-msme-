import { tr } from "../lib/i18n";
import { useState } from "react";
import { post } from "../lib/api";
import { useAuth } from "../lib/auth";
import { BUSINESS_TOOLS } from "../lib/features";
import { useMeta } from "../lib/hooks";
import type { Business } from "../lib/types";
import { Logo } from "../components/Logo";
import { Button, Card, Field, Input, Select, errorText } from "../components/ui";

const CATEGORIES = ["Restaurant / Cafe", "Hotel / Guest House", "Kirana / General Store", "Clothing & Fashion", "Salon & Beauty", "Clinic / Doctor", "Medical / Pharmacy", "Electronics & Mobile", "Gym / Fitness", "Coaching / Education", "Real Estate", "Hardware & Sanitary", "Services", "Other"];

export function OnboardingPage() {
  const { setBusiness, logout, user } = useAuth();
  const { data: meta } = useMeta();
  const [form, setForm] = useState({ name: "", ownerName: user?.name ?? "", phone: user?.phone ?? "", category: CATEGORIES[0], city: "", stateCode: "08", gstin: "", upiId: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      setBusiness(await post<Business>("/business", form));
    } catch (err) {
      setError(errorText(err));
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-lg p-6 sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <Logo size="md" markOnly />
          <div>
            <h1 className="text-xl font-bold">{tr("Set up your business")}</h1>
            <p className="text-sm text-slate-500">{tr("Bas 1 minute. AI inhi details se aapke posts, Google updates aur website banayega.")}</p>
          </div>
        </div>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <Field label={tr("Business name *")} className="sm:col-span-2">
            <Input required autoFocus placeholder={tr("e.g. Sharma Kirana Store")} value={form.name} onChange={set("name")} />
          </Field>
          <Field label={tr("Business phone / WhatsApp *")} className="sm:col-span-2">
            <Input required type="tel" inputMode="tel" placeholder="9876543210" value={form.phone} onChange={set("phone")} />
          </Field>
          <Field label={tr("Your name")}>
            <Input placeholder={tr("Owner name")} value={form.ownerName} onChange={set("ownerName")} />
          </Field>
          <Field label={tr("Business type")}>
            <Select value={form.category} onChange={set("category")}>
              {CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label={tr("City")}>
            <Input placeholder="Jaipur" value={form.city} onChange={set("city")} />
          </Field>
          <Field label={tr("State")}>
            <Select value={form.stateCode} onChange={set("stateCode")}>
              {meta?.states.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          {BUSINESS_TOOLS && (
            <>
              <Field label={tr("GSTIN (optional)")} hint={tr("Without GSTIN, bills are made as non-GST")}>
                <Input placeholder="08ABCDE1234F1Z5" value={form.gstin} onChange={set("gstin")} className="uppercase" maxLength={15} />
              </Field>
              <Field label={tr("UPI ID (optional)")} hint={tr("Customers pay you directly")}>
                <Input placeholder="yourname@okaxis" value={form.upiId} onChange={set("upiId")} />
              </Field>
            </>
          )}
          {error && <p className="text-sm text-red-600 sm:col-span-2">{error}</p>}
          <div className="flex items-center justify-between gap-3 pt-2 sm:col-span-2">
            <button type="button" onClick={logout} className="text-sm text-slate-500 hover:text-slate-800">
              {tr("Log out")}
            </button>
            <Button type="submit" size="lg" loading={loading}>
              {tr("Start using Depioro")}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
