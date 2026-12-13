import { useMutation } from "@tanstack/react-query";
import { Building2, Clock, Copy, Globe, ImagePlus, Palette, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { del, post, put } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { initials } from "../lib/format";
import type { Business } from "../lib/types";
import { Button, Card, Field, Input, Select, Textarea, cx, errorText, useToast } from "./ui";

const BRAND_SWATCHES = ["#7657F6", "#0EA5E9", "#10B981", "#F59E0B", "#EF4444", "#0F172A"];

const TIMEZONES = [
  { value: "Asia/Kolkata", label: "India Standard Time (IST · Asia/Kolkata)" },
  { value: "Asia/Dubai", label: "Gulf Standard Time (GST · Asia/Dubai)" },
  { value: "Asia/Singapore", label: "Singapore Time (SGT · Asia/Singapore)" },
  { value: "Europe/London", label: "UK Time (Europe/London)" },
  { value: "America/New_York", label: "Eastern Time (America/New_York)" },
  { value: "UTC", label: "Coordinated Universal Time (UTC)" },
];

const DAYS = [
  { key: "mon", label: "Monday" },
  { key: "tue", label: "Tuesday" },
  { key: "wed", label: "Wednesday" },
  { key: "thu", label: "Thursday" },
  { key: "fri", label: "Friday" },
  { key: "sat", label: "Saturday" },
  { key: "sun", label: "Sunday" },
] as const;

type DayKey = (typeof DAYS)[number]["key"];
type DaySchedule = { open: string; close: string; closed: boolean };
type WeeklyHours = Record<DayKey, DaySchedule>;

function initialHours(raw?: Business["businessHours"]): WeeklyHours {
  const defaults: WeeklyHours = {
    mon: { open: "09:30", close: "21:00", closed: false },
    tue: { open: "09:30", close: "21:00", closed: false },
    wed: { open: "09:30", close: "21:00", closed: false },
    thu: { open: "09:30", close: "21:00", closed: false },
    fri: { open: "09:30", close: "21:00", closed: false },
    sat: { open: "09:30", close: "21:00", closed: false },
    sun: { open: "10:00", close: "18:00", closed: true },
  };
  if (!raw || typeof raw !== "object") return defaults;
  for (const { key } of DAYS) {
    const entry = raw[key];
    if (entry && typeof entry === "object") {
      defaults[key] = {
        open: entry.open || defaults[key].open,
        close: entry.close || defaults[key].close,
        closed: Boolean(entry.closed),
      };
    }
  }
  return defaults;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Could not read image file"));
    reader.readAsDataURL(file);
  });
}

export function BrandProfileCard() {
  const business = useBusiness();
  const { setBusiness, can } = useAuth();
  const canEdit = can("workspace.edit");
  const toast = useToast();

  const logoInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  const [brandColor, setBrandColor] = useState(business.brandColor || "#7657F6");
  const [description, setDescription] = useState(business.description ?? "");
  const [websiteUrl, setWebsiteUrl] = useState(business.websiteUrl ?? "");
  const [branchLabel, setBranchLabel] = useState(business.branchLabel ?? "");
  const [branchCode, setBranchCode] = useState(business.branchCode ?? "");
  const [timezone, setTimezone] = useState(business.timezone || "Asia/Kolkata");
  const [social, setSocial] = useState({
    instagram: business.socialLinks?.instagram ?? "",
    facebook: business.socialLinks?.facebook ?? "",
    youtube: business.socialLinks?.youtube ?? "",
  });
  const [hours, setHours] = useState<WeeklyHours>(() => initialHours(business.businessHours));

  const uploadAsset = useMutation({
    mutationFn: (payload: { kind: "logo" | "cover"; dataUrl: string }) =>
      post<Business>("/business/brand-asset", payload),
    onSuccess: (updated, vars) => {
      setBusiness(updated);
      toast(vars.kind === "logo" ? "Workspace logo updated" : "Cover banner updated");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const removeAsset = useMutation({
    mutationFn: (kind: "logo" | "cover") => del<Business>(`/business/brand-asset/${kind}`),
    onSuccess: (updated, kind) => {
      setBusiness(updated);
      toast(kind === "logo" ? "Logo removed" : "Cover banner removed");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const saveProfile = useMutation({
    mutationFn: () =>
      put<Business>("/business", {
        brandColor,
        description,
        websiteUrl,
        branchLabel,
        branchCode: branchCode.toUpperCase(),
        timezone,
        socialLinks: social,
        businessHours: hours,
      }),
    onSuccess: (updated) => {
      setBusiness(updated);
      toast("Brand kit, branch info & hours saved");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  async function handleFileSelect(kind: "logo" | "cover", e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast("Please choose an image 2 MB or smaller", "error");
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      uploadAsset.mutate({ kind, dataUrl });
    } catch (err) {
      toast(errorText(err), "error");
    }
  }

  function updateDay(day: DayKey, patch: Partial<DaySchedule>) {
    setHours((prev) => ({ ...prev, [day]: { ...prev[day], ...patch } }));
  }

  function copyMondayToWeekdays() {
    const mon = hours.mon;
    setHours((prev) => ({
      ...prev,
      tue: { ...mon },
      wed: { ...mon },
      thu: { ...mon },
      fri: { ...mon },
    }));
    toast("Copied Monday hours to Tue–Fri");
  }

  return (
    <Card className="mt-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-slate-900">
            <Palette className="size-4 text-brand-600" /> Brand Kit, Multi-Branch & Operating Hours
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Customize your logo, cover banner, branch metadata, social profiles, and live storefront hours.
          </p>
        </div>
      </div>

      {/* Logo & Cover Assets */}
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex items-center gap-3.5">
            {business.logoUrl ? (
              <img
                src={business.logoUrl}
                alt={`${business.name} logo`}
                className="size-16 shrink-0 rounded-xl border border-slate-200 bg-white object-cover"
              />
            ) : (
              <div
                className="flex size-16 shrink-0 items-center justify-center rounded-xl text-lg font-extrabold text-white shadow-sm"
                style={{ backgroundColor: brandColor }}
              >
                {initials(business.name)}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900">Workspace Logo</p>
              <p className="text-xs text-slate-500">Square PNG, JPEG, or WebP · max 2 MB</p>
              {canEdit && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => void handleFileSelect("logo", e)}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    loading={uploadAsset.isPending && uploadAsset.variables?.kind === "logo"}
                    onClick={() => logoInputRef.current?.click()}
                  >
                    <Upload className="size-3.5" /> {business.logoUrl ? "Change" : "Upload"}
                  </Button>
                  {business.logoUrl && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="text-red-600 hover:bg-red-50"
                      loading={removeAsset.isPending && removeAsset.variables === "logo"}
                      onClick={() => removeAsset.mutate("logo")}
                    >
                      <Trash2 className="size-3.5" /> Remove
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="relative h-16 overflow-hidden rounded-lg border border-slate-200">
            {business.coverUrl ? (
              <img src={business.coverUrl} alt={`${business.name} cover`} className="size-full object-cover" />
            ) : (
              <div
                className="flex size-full items-center justify-center text-xs font-semibold text-white/90"
                style={{ background: `linear-gradient(135deg, ${brandColor}, ${brandColor}99)` }}
              >
                <ImagePlus className="mr-1.5 size-4" /> Storefront Cover Preview
              </div>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">Wide banner · PNG/JPEG/WebP · max 2 MB</p>
            {canEdit && (
              <div className="flex gap-2">
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => void handleFileSelect("cover", e)}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  loading={uploadAsset.isPending && uploadAsset.variables?.kind === "cover"}
                  onClick={() => coverInputRef.current?.click()}
                >
                  <Upload className="size-3.5" /> {business.coverUrl ? "Change" : "Upload"}
                </Button>
                {business.coverUrl && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-red-600 hover:bg-red-50"
                    loading={removeAsset.isPending && removeAsset.variables === "cover"}
                    onClick={() => removeAsset.mutate("cover")}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Brand Color, Profile, Multi-Branch & Socials */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!canEdit) return;
          saveProfile.mutate();
        }}
        className="mt-5"
      >
        <fieldset disabled={!canEdit} className="space-y-5 disabled:opacity-75">
          {/* Brand Color */}
          <div>
            <p className="mb-1.5 text-xs font-semibold text-slate-700">Brand Accent Color</p>
            <div className="flex flex-wrap items-center gap-2">
              {BRAND_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setBrandColor(swatch)}
                  aria-label={`Select color ${swatch}`}
                  className={cx(
                    "size-7 rounded-full border-2 transition",
                    brandColor.toLowerCase() === swatch.toLowerCase() ? "scale-110 border-slate-900 ring-2 ring-brand-500/30" : "border-white shadow-sm",
                  )}
                  style={{ backgroundColor: swatch }}
                />
              ))}
              <input
                type="color"
                value={brandColor}
                onChange={(e) => setBrandColor(e.target.value)}
                className="h-8 w-10 cursor-pointer rounded-lg border border-slate-200 bg-white p-0.5"
                title="Custom brand color"
              />
              <Input
                value={brandColor}
                onChange={(e) => setBrandColor(e.target.value)}
                maxLength={7}
                className="w-28 font-mono text-xs"
                placeholder="#7657F6"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="About your business" hint="Shown on your online storefront and used by AI content tools" className="sm:col-span-2">
              <Textarea
                value={description}
                maxLength={500}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Tell customers what makes your shop, clinic, salon, or restaurant special..."
                className="min-h-20"
              />
            </Field>

            <Field label="Branch / Location Label" hint="Helpful for multi-branch businesses">
              <div className="relative">
                <Building2 className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <Input
                  value={branchLabel}
                  maxLength={80}
                  onChange={(e) => setBranchLabel(e.target.value)}
                  placeholder="e.g. Vijay Nagar Branch"
                  className="pl-9"
                />
              </div>
            </Field>

            <Field label="Branch Code" hint="Short ID like HQ, IND-01, MUM-02">
              <Input
                value={branchCode}
                maxLength={24}
                onChange={(e) => setBranchCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""))}
                placeholder="HQ"
                className="font-mono"
              />
            </Field>

            <Field label="Website URL">
              <div className="relative">
                <Globe className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <Input
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://yourbusiness.in"
                  className="pl-9"
                />
              </div>
            </Field>

            <Field label="Timezone">
              <Select value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                {TIMEZONES.map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {tz.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          {/* Social Links */}
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Social Links</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Instagram">
                <Input
                  value={social.instagram}
                  onChange={(e) => setSocial((s) => ({ ...s, instagram: e.target.value }))}
                  placeholder="@yourhandle or URL"
                />
              </Field>
              <Field label="Facebook">
                <Input
                  value={social.facebook}
                  onChange={(e) => setSocial((s) => ({ ...s, facebook: e.target.value }))}
                  placeholder="https://facebook.com/..."
                />
              </Field>
              <Field label="YouTube">
                <Input
                  value={social.youtube}
                  onChange={(e) => setSocial((s) => ({ ...s, youtube: e.target.value }))}
                  placeholder="https://youtube.com/..."
                />
              </Field>
            </div>
          </div>

          {/* Weekly Business Hours */}
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <Clock className="size-3.5" /> Weekly Operating Hours
              </p>
              {canEdit && (
                <button
                  type="button"
                  onClick={copyMondayToWeekdays}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-900"
                >
                  <Copy className="size-3" /> Copy Mon to Mon–Fri
                </button>
              )}
            </div>
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
              {DAYS.map(({ key, label }) => {
                const day = hours[key];
                return (
                  <div key={key} className="flex flex-wrap items-center gap-3 px-3.5 py-2.5 text-sm">
                    <span className="w-24 font-semibold text-slate-800">{label}</span>
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                      <input
                        type="checkbox"
                        checked={!day.closed}
                        onChange={(e) => updateDay(key, { closed: !e.target.checked })}
                        className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                      />
                      <span>{day.closed ? "Closed" : "Open"}</span>
                    </label>
                    {!day.closed ? (
                      <div className="ml-auto flex items-center gap-2">
                        <input
                          type="time"
                          value={day.open}
                          onChange={(e) => updateDay(key, { open: e.target.value })}
                          className="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-800"
                        />
                        <span className="text-xs text-slate-400">to</span>
                        <input
                          type="time"
                          value={day.close}
                          onChange={(e) => updateDay(key, { close: e.target.value })}
                          className="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-800"
                        />
                      </div>
                    ) : (
                      <span className="ml-auto text-xs font-medium text-slate-400">Closed all day</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {canEdit && (
            <div>
              <Button type="submit" loading={saveProfile.isPending}>
                Save brand & hours
              </Button>
            </div>
          )}
        </fieldset>
      </form>
    </Card>
  );
}
