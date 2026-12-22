import { tr } from "../lib/i18n";
import { useMutation } from "@tanstack/react-query";
import { Lock, LogOut } from "lucide-react";
import { useState } from "react";
import { AccountSecurityCard } from "../components/AccountSecurityCard";
import { ActiveSessionsCard } from "../components/ActiveSessionsCard";
import { PushNotificationsCard } from "../components/PushNotificationsCard";
import { BrandProfileCard } from "../components/BrandProfileCard";
import { TeamMembersCard } from "../components/TeamMembersCard";
import { TwoFactorCard } from "../components/TwoFactorCard";
import { WorkspaceApiKeysCard } from "../components/WorkspaceApiKeysCard";
import { WorkspaceAuditCard } from "../components/WorkspaceAuditCard";
import { WorkspaceLifecycleCard } from "../components/WorkspaceLifecycleCard";
import { WorkspaceWebhooksCard } from "../components/WorkspaceWebhooksCard";
import { Button, Card, Field, Input, PageHeader, Select, Textarea, cx, errorText, useToast } from "../components/ui";
import { put } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { BUSINESS_TOOLS } from "../lib/features";
import { useMeta } from "../lib/hooks";
import { WORKSPACE_ROLE_META } from "../lib/rbac";
import type { Business } from "../lib/types";

export function SettingsPage() {
  const business = useBusiness();
  const { setBusiness, logout, user, workspaceRole, can } = useAuth();
  const canEditBusiness = can("workspace.edit");
  const roleMeta = WORKSPACE_ROLE_META[workspaceRole];
  const { data: meta } = useMeta();
  const toast = useToast();
  const [section, setSection] = useState<"business" | "team" | "security" | "developer">("business");
  const [devTool, setDevTool] = useState<"keys" | "webhooks" | "audit" | "lifecycle">("keys");
  const [f, setF] = useState({
    name: business.name,
    ownerName: user?.name ?? "",
    category: business.category ?? "",
    phone: business.phone.replace(/^\+91/, ""),
    email: business.email ?? "",
    address: business.address ?? "",
    city: business.city ?? "",
    stateCode: business.stateCode,
    pincode: business.pincode ?? "",
    gstin: business.gstin ?? "",
    upiId: business.upiId ?? "",
    invoicePrefix: business.invoicePrefix,
    invoiceTerms: business.invoiceTerms ?? "",
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const save = useMutation({
    mutationFn: () => put<Business>("/business", f),
    onSuccess: (b) => {
      setBusiness(b);
      toast(tr("Settings saved"));
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  return (
    <>
      <PageHeader
        title={tr("Settings")}
        subtitle={tr("Shown on your website, posters, Google updates and WhatsApp messages")}
        actions={
          <Button variant="secondary" onClick={logout}>
            <LogOut className="size-4" /> {tr("Log out")}
          </Button>
        }
      />

      <div className="mb-5 flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm">
        {(
          [
            ["business", tr("Business & Brand")],
            ["team", tr("Team & Alerts")],
            ["security", tr("Security & Sessions")],
            ["developer", tr("API & Workspace")],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={cx(
              "shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition sm:flex-1 sm:text-sm",
              section === id ? "bg-[#7657F6] text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {section === "business" && (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!canEditBusiness) return;
              save.mutate();
            }}
          >
            <Card className="p-5 sm:p-6">
              {!canEditBusiness && (
                <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                  <Lock className="size-4 shrink-0 text-amber-600" />
                  <span>
                    You have <strong>{roleMeta.label}</strong> access on this workspace. Only Owners and Admins can edit business settings.
                  </span>
                </div>
              )}
              <fieldset disabled={!canEditBusiness} className="grid gap-4 disabled:opacity-75 sm:grid-cols-2">
                <h2 className="font-semibold sm:col-span-2">{tr("Business")}</h2>
                <Field label={tr("Business name")}>
                  <Input required value={f.name} onChange={set("name")} />
                </Field>
                <Field label={tr("Owner name")}>
                  <Input value={f.ownerName} onChange={set("ownerName")} />
                </Field>
                <Field label={tr("Business type")}>
                  <Input value={f.category} onChange={set("category")} />
                </Field>
                <Field label={tr("Business WhatsApp number")} hint={tr("Daily report and alerts come here; customers contact you on it")}>
                  <Input value={f.phone} onChange={set("phone")} />
                </Field>
                <Field label={tr("Email")}>
                  <Input type="email" value={f.email} onChange={set("email")} />
                </Field>
                {BUSINESS_TOOLS && (
                  <Field label="UPI ID" hint={tr("Used for pay links and QR codes")}>
                    <Input value={f.upiId} onChange={set("upiId")} placeholder="name@okaxis" />
                  </Field>
                )}
                <Field label={tr("Address")} className="sm:col-span-2">
                  <Input value={f.address} onChange={set("address")} />
                </Field>
                <Field label={tr("City")}>
                  <Input value={f.city} onChange={set("city")} />
                </Field>
                <Field label={tr("Pincode")}>
                  <Input inputMode="numeric" maxLength={6} value={f.pincode} onChange={set("pincode")} />
                </Field>

                {BUSINESS_TOOLS && (
                  <>
                    <h2 className="mt-4 font-semibold sm:col-span-2">{tr("GST & invoicing")}</h2>
                    <Field label="GSTIN" hint={tr("State is picked from GSTIN automatically")}>
                      <Input value={f.gstin} maxLength={15} onChange={(e) => setF({ ...f, gstin: e.target.value.toUpperCase() })} placeholder="08ABCDE1234F1Z5" />
                    </Field>
                  </>
                )}
                <Field label={tr("State")}>
                  <Select value={f.stateCode} onChange={set("stateCode")} disabled={!canEditBusiness || f.gstin.length === 15}>
                    {meta?.states.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.code} · {s.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                {BUSINESS_TOOLS && (
                  <>
                    <Field label={tr("Invoice number prefix")} hint={`Next bill: ${f.invoicePrefix}-0001 style`}>
                      <Input value={f.invoicePrefix} maxLength={10} onChange={(e) => setF({ ...f, invoicePrefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })} />
                    </Field>
                    <Field label={tr("Terms printed on bills")} className="sm:col-span-2">
                      <Textarea value={f.invoiceTerms} onChange={set("invoiceTerms")} className="min-h-16" />
                    </Field>
                  </>
                )}
                {canEditBusiness && (
                  <div className="sm:col-span-2">
                    <Button type="submit" loading={save.isPending}>
                      {tr("Save settings")}
                    </Button>
                  </div>
                )}
              </fieldset>
            </Card>
          </form>
          <BrandProfileCard />
        </>
      )}

      {section === "team" && (
        <>
          <TeamMembersCard />
          <PushNotificationsCard />
        </>
      )}

      {section === "security" && (
        <>
          <AccountSecurityCard />
          <TwoFactorCard />
          <ActiveSessionsCard />
        </>
      )}

      {section === "developer" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/90 p-2">
            {(
              [
                ["keys", tr("API Keys")],
                ["webhooks", tr("Webhooks")],
                ["audit", tr("Audit Log")],
                ["lifecycle", tr("Workspace Lifecycle")],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setDevTool(id)}
                className={cx(
                  "rounded-xl px-3 py-1.5 text-xs font-semibold transition",
                  devTool === id ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/60 hover:text-slate-900",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {devTool === "keys" && <WorkspaceApiKeysCard />}
          {devTool === "webhooks" && <WorkspaceWebhooksCard />}
          {devTool === "audit" && <WorkspaceAuditCard />}
          {devTool === "lifecycle" && <WorkspaceLifecycleCard />}
        </div>
      )}
    </>
  );
}
