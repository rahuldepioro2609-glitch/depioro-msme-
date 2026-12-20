import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Download, Gift, Plus, Tag } from "lucide-react";
import { useState } from "react";
import { api, post, tokenStore, apiFetch } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { dateIN, rupees } from "../lib/format";
import type { BillingCycle, PlanCode } from "../lib/types";
import { Badge, Button, Card, Spinner, errorText, useToast } from "./ui";

interface CouponDefinition {
  code: string;
  label: string;
  kind: "PERCENT" | "FLAT_PAISE" | "BONUS_CREDITS";
  value: number;
  maxDiscountPaise: number | null;
  minAmountPaise: number;
  applicablePlans: PlanCode[];
  applicableCycles: BillingCycle[];
  expiresAt: string | null;
  active: boolean;
  system: boolean;
}

interface PromoValidationResult {
  valid: boolean;
  code: string;
  reason: string;
  discountPaise: number;
  finalAmountPaise: number;
  bonusCredits: number;
  summary: string;
}

interface PromosResponse {
  rewardConfig: { referrerCredits: number; refereeCredits: number };
  plans: Array<{ code: PlanCode; name: string; monthlyPrice: number; annualPrice: number }>;
  state: {
    ownReferralCode: string;
    referredByCode: string | null;
    referralCreditsEarned: number;
    successfulReferrals: number;
    coupons: CouponDefinition[];
    redeemedCodes: string[];
    redemptions: Array<{
      id: string;
      code: string;
      label: string;
      planCode: PlanCode;
      billingCycle: BillingCycle;
      discountPaise: number;
      bonusCreditsGranted: number;
      redeemedAt: string;
    }>;
    referrals: Array<{
      id: string;
      referralCode: string;
      direction: "SENT" | "RECEIVED";
      counterpartyLabel: string;
      creditsAwarded: number;
      createdAt: string;
    }>;
  };
}

export function CouponsReferralsCard() {
  const business = useBusiness();
  const { can, refresh } = useAuth();
  const canManage = can("workspace.billing");
  const qc = useQueryClient();
  const toast = useToast();

  const [promoCode, setPromoCode] = useState("WELCOME20");
  const [planCode, setPlanCode] = useState<PlanCode>("PROFESSIONAL");
  const [cycle, setCycle] = useState<BillingCycle>("MONTHLY");
  const [checkResult, setCheckResult] = useState<PromoValidationResult | null>(null);
  const [busy, setBusy] = useState(false);

  const [refCodeInput, setRefCodeInput] = useState("");
  const [refBusy, setRefBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [newCode, setNewCode] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [newKind, setNewKind] = useState<"PERCENT" | "FLAT_PAISE" | "BONUS_CREDITS">("PERCENT");
  const [newValue, setNewValue] = useState(15);

  const q = useQuery({
    queryKey: ["billing-promos", business.id],
    queryFn: () => api<PromosResponse>("/billing/promos"),
  });

  async function refreshAll() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["billing-promos", business.id] }),
      qc.invalidateQueries({ queryKey: ["billing-overview", business.id] }),
      refresh(),
    ]);
  }

  async function handleValidate() {
    setBusy(true);
    try {
      const res = await post<{ ok: boolean; result: PromoValidationResult }>("/billing/promos/validate", {
        code: promoCode,
        planCode,
        billingCycle: cycle,
      });
      setCheckResult(res.result);
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleRedeem() {
    setBusy(true);
    try {
      const res = await post<{ ok: boolean; result: PromoValidationResult }>("/billing/promos/redeem", {
        code: promoCode,
        planCode,
        billingCycle: cycle,
      });
      toast(res.result.summary);
      setCheckResult(res.result);
      await refreshAll();
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleApplyReferral() {
    setRefBusy(true);
    try {
      const res = await post<{ ok: boolean; creditsAwarded: number }>("/billing/referrals/apply", {
        referralCode: refCodeInput,
      });
      toast(`Referral applied! +${res.creditsAwarded} AI credits granted.`);
      setRefCodeInput("");
      await refreshAll();
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setRefBusy(false);
    }
  }

  async function handleCreatePromo() {
    setBusy(true);
    try {
      await post("/billing/promos/create", {
        code: newCode,
        label: newLabel || `${newCode.toUpperCase()} promo`,
        kind: newKind,
        value: newKind === "FLAT_PAISE" ? Math.round(newValue * 100) : Math.round(newValue),
      });
      toast(`Promo ${newCode.toUpperCase()} created`);
      setNewCode("");
      setNewLabel("");
      setShowCreate(false);
      await refreshAll();
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setBusy(false);
    }
  }

  async function handleCopyReferral(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      toast("Referral code copied");
    } catch {
      toast("Could not copy referral code", "error");
    }
  }

  async function handleExportCsv() {
    try {
      const token = tokenStore.get();
      const res = await apiFetch("/api/billing/promos/export", {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        credentials: "include",
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "depioro-promos-referrals.csv";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast(errorText(err), "error");
    }
  }

  if (q.isLoading || !q.data) {
    return (
      <Card className="p-5">
        <Spinner />
      </Card>
    );
  }

  const { state, rewardConfig, plans } = q.data;

  return (
    <Card className="space-y-5 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Tag className="size-4 text-brand-600" />
            Coupons, Referral Credits & Promo Code Engine
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Apply percentage/flat discounts, claim bonus AI credits, and share your referral code for dual-sided rewards.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canManage && (
            <Button variant="secondary" size="sm" onClick={() => setShowCreate((v) => !v)}>
              <Plus className="size-3.5" /> New Promo
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={handleExportCsv}>
            <Download className="size-3.5" /> CSV
          </Button>
        </div>
      </div>

      {/* Referral Program Box */}
      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-brand-200 bg-brand-50/40 p-4 md:grid-cols-2">
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-xs font-bold text-brand-900">
            <Gift className="size-4 text-brand-600" />
            Your Workspace Referral Code
          </p>
          <div className="flex items-center gap-2">
            <code className="rounded-xl border border-brand-200 bg-white px-3 py-2 font-mono text-sm font-bold text-slate-900">
              {state.ownReferralCode}
            </code>
            <Button size="sm" variant="secondary" onClick={() => handleCopyReferral(state.ownReferralCode)}>
              {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <p className="text-[11px] text-slate-600">
            Earn <strong>+{rewardConfig.referrerCredits} credits</strong> per referral · Friends get{" "}
            <strong>+{rewardConfig.refereeCredits} credits</strong> · Earned so far:{" "}
            <strong>{state.referralCreditsEarned} credits</strong>.
          </p>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-bold text-slate-800">Have a friend&apos;s referral code?</p>
          {state.referredByCode ? (
            <Badge color="green">Applied: {state.referredByCode}</Badge>
          ) : (
            <div className="flex items-center gap-2">
              <input
                value={refCodeInput}
                onChange={(e) => setRefCodeInput(e.target.value.toUpperCase())}
                placeholder="DEP-XXXXX"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs uppercase text-slate-900"
              />
              <Button size="sm" disabled={!canManage || !refCodeInput.trim()} loading={refBusy} onClick={handleApplyReferral}>
                Apply
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Create Custom Promo Form */}
      {showCreate && canManage && (
        <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs">
          <label className="font-semibold text-slate-700">
            Code
            <input
              value={newCode}
              onChange={(e) => setNewCode(e.target.value.toUpperCase())}
              placeholder="DIWALI25"
              className="mt-1 block w-32 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono uppercase"
            />
          </label>
          <label className="font-semibold text-slate-700">
            Label
            <input
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="25% Festive Offer"
              className="mt-1 block w-44 rounded-xl border border-slate-200 bg-white px-3 py-2"
            />
          </label>
          <label className="font-semibold text-slate-700">
            Type
            <select
              value={newKind}
              onChange={(e) => setNewKind(e.target.value as "PERCENT" | "FLAT_PAISE" | "BONUS_CREDITS")}
              className="mt-1 block rounded-xl border border-slate-200 bg-white px-3 py-2"
            >
              <option value="PERCENT">% Off</option>
              <option value="FLAT_PAISE">Flat ₹ Off</option>
              <option value="BONUS_CREDITS">Bonus AI Credits</option>
            </select>
          </label>
          <label className="font-semibold text-slate-700">
            Value
            <input
              type="number"
              min={1}
              value={newValue}
              onChange={(e) => setNewValue(Number(e.target.value))}
              className="mt-1 block w-24 rounded-xl border border-slate-200 bg-white px-3 py-2"
            />
          </label>
          <Button size="sm" loading={busy} disabled={!newCode.trim()} onClick={handleCreatePromo}>
            Save Promo
          </Button>
        </div>
      )}

      {/* Validator & Redeemer */}
      <div className="space-y-3 rounded-2xl border border-slate-200 p-4">
        <div className="flex flex-wrap items-end gap-3 text-xs">
          <label className="font-semibold text-slate-700">
            Promo Code
            <input
              value={promoCode}
              onChange={(e) => {
                setPromoCode(e.target.value.toUpperCase());
                setCheckResult(null);
              }}
              placeholder="WELCOME20"
              className="mt-1 block w-36 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono uppercase"
            />
          </label>
          <label className="font-semibold text-slate-700">
            Plan
            <select
              value={planCode}
              onChange={(e) => {
                setPlanCode(e.target.value as PlanCode);
                setCheckResult(null);
              }}
              className="mt-1 block rounded-xl border border-slate-200 bg-white px-3 py-2"
            >
              {plans.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="font-semibold text-slate-700">
            Cycle
            <select
              value={cycle}
              onChange={(e) => {
                setCycle(e.target.value as BillingCycle);
                setCheckResult(null);
              }}
              className="mt-1 block rounded-xl border border-slate-200 bg-white px-3 py-2"
            >
              <option value="MONTHLY">Monthly</option>
              <option value="ANNUAL">Annual</option>
            </select>
          </label>
          <Button size="sm" variant="secondary" loading={busy} onClick={handleValidate}>
            Validate
          </Button>
          {checkResult?.valid && canManage && (
            <Button size="sm" loading={busy} onClick={handleRedeem}>
              Redeem Promo
            </Button>
          )}
        </div>

        {checkResult && (
          <div
            className={`rounded-xl border px-3 py-2 text-xs ${
              checkResult.valid
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-red-200 bg-red-50 text-red-900"
            }`}
          >
            <strong>{checkResult.valid ? "Valid:" : "Ineligible:"}</strong> {checkResult.summary}
          </div>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          {state.coupons.map((c) => {
            const used = state.redeemedCodes.includes(c.code);
            return (
              <button
                key={c.code}
                type="button"
                onClick={() => {
                  setPromoCode(c.code);
                  setCheckResult(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-semibold text-slate-700 hover:border-brand-400"
              >
                <span className="font-mono text-brand-700">{c.code}</span>
                <span className="text-slate-400">·</span>
                <span>{c.label}</span>
                {used && <Badge color="green">Used</Badge>}
              </button>
            );
          })}
        </div>
      </div>

      {/* Redemption History */}
      {(state.redemptions.length > 0 || state.referrals.length > 0) && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-[10px] uppercase text-slate-400">
                <th className="py-1.5 pr-3">Type</th>
                <th className="py-1.5 pr-3">Code</th>
                <th className="py-1.5 pr-3">Savings / Bonus</th>
                <th className="py-1.5">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.redemptions.slice(0, 5).map((r) => (
                <tr key={r.id}>
                  <td className="py-2 pr-3 font-semibold text-slate-800">Coupon</td>
                  <td className="py-2 pr-3 font-mono text-brand-700">{r.code}</td>
                  <td className="py-2 pr-3 text-slate-700">
                    {r.bonusCreditsGranted > 0 ? `+${r.bonusCreditsGranted} AI credits` : `${rupees(r.discountPaise)} saved`}
                  </td>
                  <td className="py-2 text-slate-400">{dateIN(r.redeemedAt, true)}</td>
                </tr>
              ))}
              {state.referrals.slice(0, 5).map((ref) => (
                <tr key={ref.id}>
                  <td className="py-2 pr-3 font-semibold text-emerald-700">Referral</td>
                  <td className="py-2 pr-3 font-mono text-slate-700">{ref.referralCode}</td>
                  <td className="py-2 pr-3 text-slate-700">+{ref.creditsAwarded} AI credits</td>
                  <td className="py-2 text-slate-400">{dateIN(ref.createdAt, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
