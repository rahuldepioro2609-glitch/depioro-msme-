import { useState } from "react";
import { RefreshControl, ScrollView, Share, Text, TextInput, View } from "react-native";
import { post, useApi } from "../api";
import { useAuth, useNav } from "../context";
import { rupees, timeAgo } from "../format";
import { Badge, Button, C, Card, EmptyState, ErrorBox, Loading, Segmented, T, s, useToast } from "../ui";

type BillingTab = "plans" | "topups" | "invoices" | "ledger";

interface BillingPlan {
  id: string;
  code: string;
  name: string;
  monthlyPrice: number;
  annualPrice: number;
  monthlyCredits: number;
  maxBusinesses: number;
  features: string[];
}

interface PaymentRow {
  id: string;
  invoiceNumber: string | null;
  provider?: string;
  amount: number;
  currency?: string;
  status: string;
  notes: string | null;
  paidAt?: string | null;
  createdAt: string;
}

interface BillingOverview {
  aiCredits: number;
  subscription: {
    status: string;
    billingCycle: string;
    currentPeriodEnd: string;
    cancelAtPeriodEnd?: boolean;
    plan: BillingPlan;
  } | null;
  payments?: PaymentRow[];
  ledger: { id: string; delta: number; balanceAfter: number; reason: string; createdAt: string }[];
  creditCosts: Record<string, number>;
}

interface PortalSnapResp {
  snapshot: {
    healthScore: number;
    statusLabel: "HEALTHY" | "ATTENTION" | "ACTION_REQUIRED";
    attentionReasons: string[];
    referralCode: string;
    paidInvoicesCount: number;
  };
  annualWebsiteAppPerk?: {
    eligible: boolean;
    freeWebsiteStorefront: boolean;
    freeCustomDomain: boolean;
    freeInstallablePwaApp: boolean;
    websitePath: string | null;
    reason: string;
    upgradeCtaPath: string | null;
  };
  scaleGuardrails?: {
    monthlyAiCredits: number;
    maxAiRequestsPerMinute: number;
    maxApiRequestsPerMinute: number;
    maxConcurrentJobs: number;
  };
}

interface TopupPack {
  code: string;
  name: string;
  baseCredits: number;
  bonusCredits: number;
  totalCredits: number;
  pricesMinor: Record<string, number>;
  badge?: string | null;
}

interface CreditForecastResp {
  currency: string;
  packs: TopupPack[];
  forecast: {
    currentCredits: number;
    avgDailyBurn: number;
    daysRemaining: number | null;
    consumedLast30d: number;
  };
  alertEvaluation: {
    severity: "OK" | "WARNING" | "CRITICAL";
    reasons: string[];
  };
  razorpaySandbox: boolean;
}

export function BillingScreen({ initialTab }: { initialTab?: BillingTab }) {
  const nav = useNav();
  const toast = useToast();
  const { can } = useAuth();
  const canBilling = can("workspace.billing");

  const overview = useApi<BillingOverview>("/billing/overview", nav.version);
  const plans = useApi<BillingPlan[]>("/billing/plans", nav.version);
  const portal = useApi<PortalSnapResp>("/billing/portal", nav.version);
  const forecast = useApi<CreditForecastResp>("/billing/credits/forecast?currency=INR", nav.version);

  const [tab, setTab] = useState<BillingTab>(initialTab ?? "plans");
  const [cycle, setCycle] = useState<"MONTHLY" | "ANNUAL">("MONTHLY");
  const [promoCode, setPromoCode] = useState("");
  const [promoMsg, setPromoMsg] = useState<string | null>(null);
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [busyPack, setBusyPack] = useState<string | null>(null);
  const [promoBusy, setPromoBusy] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);

  if (overview.error) return <ErrorBox message={overview.error} onRetry={overview.reload} />;
  if (!overview.data || !plans.data) return <Loading />;

  const sub = overview.data.subscription;
  const snap = portal.data?.snapshot;
  const annualPerk = portal.data?.annualWebsiteAppPerk;
  const guardrails = portal.data?.scaleGuardrails;
  const fc = forecast.data;
  const payments = overview.data.payments ?? [];

  async function refreshBilling() {
    overview.reload();
    portal.reload();
    forecast.reload();
    nav.refresh();
  }

  async function handleSelectPlan(p: BillingPlan) {
    if (!canBilling) return;
    setBusyPlan(p.code);
    try {
      const res = await post<{ free: boolean; sandbox?: boolean; orderId?: string }>("/billing/subscribe", {
        planCode: p.code,
        billingCycle: cycle,
      });
      if (res.free) {
        toast(`Switched to ${p.name} plan`);
        await refreshBilling();
        return;
      }
      if (res.sandbox && res.orderId) {
        await post("/billing/verify", {
          razorpay_order_id: res.orderId,
          razorpay_payment_id: `pay_mob_sbx_${Date.now()}`,
          razorpay_signature: `sig_mob_sbx_${Date.now()}`,
          planCode: p.code,
          billingCycle: cycle,
        });
        toast(`${p.name} (${cycle}) activated!`);
        await refreshBilling();
        return;
      }
      toast("Order created — complete live Razorpay checkout on Web.");
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusyPlan(null);
    }
  }

  async function handleCancelSubscription() {
    if (!canBilling) return;
    setCancelBusy(true);
    try {
      await post("/billing/cancel");
      toast("Cancellation scheduled for end of billing period");
      await refreshBilling();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setCancelBusy(false);
    }
  }

  async function handleBuyTopup(pack: TopupPack) {
    if (!canBilling) return;
    setBusyPack(pack.code);
    try {
      const order = await post<{ sandbox: boolean; orderId: string }>("/billing/credits/topup/order", {
        packCode: pack.code,
        currency: "INR",
      });
      if (order.sandbox) {
        await post("/billing/credits/topup/verify", {
          orderId: order.orderId,
          gatewayPaymentId: `pay_topup_sbx_${Date.now()}`,
          gatewaySignature: `sig_topup_sbx_${Date.now()}`,
          packCode: pack.code,
        });
        toast(`+${pack.totalCredits} AI credits added ✅`);
        await refreshBilling();
        return;
      }
      toast("Top-up order created — complete live payment on Web.");
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusyPack(null);
    }
  }

  async function handleRedeemPromo() {
    if (!promoCode.trim()) return;
    setPromoBusy(true);
    setPromoMsg(null);
    try {
      const res = await post<{ ok: boolean; result: { summary: string } }>("/billing/promos/redeem", {
        code: promoCode.trim(),
        planCode: sub?.plan.code ?? "FREE",
        billingCycle: cycle,
      });
      setPromoMsg(res.result.summary);
      toast(res.result.summary);
      setPromoCode("");
      await refreshBilling();
    } catch (e) {
      setPromoMsg((e as Error).message);
      toast((e as Error).message, true);
    } finally {
      setPromoBusy(false);
    }
  }

  const runwayLabel = fc
    ? fc.alertEvaluation.severity === "CRITICAL"
      ? "Critical · Top up now"
      : fc.forecast.daysRemaining == null
        ? "Steady balance"
        : `~${Math.max(0, Math.round(fc.forecast.daysRemaining))}d runway`
    : null;

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 14 }}
      refreshControl={<RefreshControl refreshing={overview.loading} onRefresh={refreshBilling} />}
    >
      <View style={{ backgroundColor: C.ink, borderRadius: 22, padding: 18, gap: 6 }}>
        <View style={s.between}>
          <Text style={{ color: C.teal, fontSize: 11, fontWeight: "800", letterSpacing: 0.8 }}>AI CREDITS BALANCE</Text>
          {snap && (
            <Badge
              text={`Health ${snap.healthScore}/100`}
              color="#fff"
              bg={snap.statusLabel === "HEALTHY" ? "#059669" : snap.statusLabel === "ATTENTION" ? "#d97706" : "#dc2626"}
            />
          )}
        </View>
        <Text style={{ color: "#fff", fontSize: 36, fontWeight: "900" }}>{overview.data.aiCredits} credits</Text>
        <Text style={{ color: "#ffffffb3", fontSize: 13 }}>
          {sub ? `${sub.plan.name} plan (${sub.billingCycle.toLowerCase()}) · ${sub.cancelAtPeriodEnd ? "Cancelling at period end" : sub.status}` : "Free tier"}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
          {runwayLabel && (
            <Badge
              text={runwayLabel}
              color={C.ink}
              bg={fc?.alertEvaluation.severity === "CRITICAL" ? "#fca5a5" : fc?.alertEvaluation.severity === "WARNING" ? "#fde68a" : C.teal}
            />
          )}
          {snap?.referralCode && (
            <Text style={{ color: "#a5b4fc", fontSize: 12, alignSelf: "center" }}>
              Ref: {snap.referralCode}
            </Text>
          )}
        </View>
        {annualPerk && (
          <View style={{ marginTop: 6, backgroundColor: annualPerk.eligible ? "#064e3b" : "#1e293b", borderRadius: 12, padding: 10, gap: 4 }}>
            <View style={s.between}>
              <Badge
                text={annualPerk.eligible ? "1-Yr Bonus Unlocked" : "1-Yr Website + App Bonus"}
                color="#fff"
                bg={annualPerk.eligible ? "#059669" : "#d97706"}
              />
              {guardrails && (
                <Text style={{ color: "#cbd5e1", fontSize: 10 }}>
                  {guardrails.monthlyAiCredits} cr · {guardrails.maxAiRequestsPerMinute} AI rpm
                </Text>
              )}
            </View>
            <Text style={{ color: "#e2e8f0", fontSize: 11 }}>{annualPerk.reason}</Text>
          </View>
        )}
      </View>

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          ["plans", "Plans"],
          ["topups", "Top-Ups"],
          ["invoices", `Bills (${payments.length})`],
          ["ledger", "Ledger"],
        ]}
      />

      {tab === "plans" && (
        <>
          <Card>
            <View style={[s.between, { marginBottom: 10 }]}>
              <T bold size={16}>Plans & Upgrade</T>
              {sub && sub.plan.code !== "FREE" && !sub.cancelAtPeriodEnd && canBilling && (
                <Button small variant="secondary" title="Cancel plan" loading={cancelBusy} onPress={handleCancelSubscription} />
              )}
            </View>
            <Segmented
              value={cycle}
              onChange={setCycle}
              options={[
                ["MONTHLY", "Monthly"],
                ["ANNUAL", "Annual (-17%)"],
              ]}
            />
            <View style={{ gap: 10, marginTop: 12 }}>
              {plans.data.map((p) => {
                const current = sub?.plan.code === p.code && (p.code === "FREE" || sub?.billingCycle === cycle);
                const price = cycle === "ANNUAL" ? p.annualPrice : p.monthlyPrice;
                return (
                  <View key={p.id} style={{ borderWidth: 1, borderColor: current ? C.brand : C.border, backgroundColor: current ? C.brandSoft : "#fff", borderRadius: 14, padding: 12, gap: 6 }}>
                    <View style={s.between}>
                      <T bold size={15}>{p.name}</T>
                      {current ? (
                        <Badge text="Current" color="#fff" bg={C.brand} />
                      ) : (
                        <T bold>{price === 0 ? "Free" : `${rupees(price)}/${cycle === "ANNUAL" ? "yr" : "mo"}`}</T>
                      )}
                    </View>
                    <T muted size={12}>
                      {p.monthlyCredits} AI credits / month · up to {p.maxBusinesses} business{p.maxBusinesses > 1 ? "es" : ""}
                    </T>
                    {!current && canBilling && (
                      <Button
                        small
                        title={price === 0 ? "Switch to Free" : "Activate Plan"}
                        loading={busyPlan === p.code}
                        disabled={busyPlan !== null}
                        onPress={() => handleSelectPlan(p)}
                        style={{ marginTop: 4 }}
                      />
                    )}
                  </View>
                );
              })}
            </View>
          </Card>

          <Card style={{ gap: 8 }}>
            <T bold size={16}>Promo Code</T>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <TextInput
                value={promoCode}
                onChangeText={(t) => setPromoCode(t.toUpperCase())}
                placeholder="WELCOME20 or BONUS150"
                placeholderTextColor={C.faint}
                autoCapitalize="characters"
                style={[s.input, { flex: 1, marginBottom: 0 }]}
              />
              <Button small title="Redeem" loading={promoBusy} disabled={!canBilling || !promoCode.trim()} onPress={handleRedeemPromo} />
            </View>
            {promoMsg && <T size={12} style={{ color: C.brandDark }}>{promoMsg}</T>}
          </Card>
        </>
      )}

      {tab === "topups" && (
        <>
          {fc && (
            <Card style={{ gap: 8 }}>
              <T bold size={15}>Usage Forecast (30d)</T>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1, backgroundColor: C.bg, borderRadius: 12, padding: 10, alignItems: "center" }}>
                  <T bold size={16}>{fc.forecast.consumedLast30d}</T>
                  <T muted size={10}>Used (30d)</T>
                </View>
                <View style={{ flex: 1, backgroundColor: C.bg, borderRadius: 12, padding: 10, alignItems: "center" }}>
                  <T bold size={16}>{fc.forecast.avgDailyBurn.toFixed(1)}</T>
                  <T muted size={10}>Avg / day</T>
                </View>
                <View style={{ flex: 1, backgroundColor: C.bg, borderRadius: 12, padding: 10, alignItems: "center" }}>
                  <T bold size={16}>{fc.forecast.daysRemaining == null ? "∞" : `${Math.round(fc.forecast.daysRemaining)}d`}</T>
                  <T muted size={10}>Runway</T>
                </View>
              </View>
            </Card>
          )}
          <Card style={{ gap: 10 }}>
            <T bold size={16}>Instant AI Credit Top-Ups</T>
            {!fc ? (
              <Loading />
            ) : fc.packs.length === 0 ? (
              <T muted size={13}>No top-up packs configured.</T>
            ) : (
              fc.packs.map((pack) => {
                const pricePaise = pack.pricesMinor.INR ?? 0;
                return (
                  <View key={pack.code} style={{ borderWidth: 1, borderColor: C.border, borderRadius: 14, padding: 12, gap: 6 }}>
                    <View style={s.between}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <T bold size={15}>{pack.name}</T>
                        {!!pack.badge && <Badge text={pack.badge} color={C.brandDark} bg={C.brandSoft} />}
                      </View>
                      <T bold>{rupees(pricePaise)}</T>
                    </View>
                    <T muted size={12}>
                      {pack.baseCredits} base{pack.bonusCredits > 0 ? ` + ${pack.bonusCredits} bonus` : ""} = {pack.totalCredits} AI credits
                    </T>
                    {canBilling && (
                      <Button
                        small
                        title={`Buy +${pack.totalCredits} Credits`}
                        loading={busyPack === pack.code}
                        disabled={busyPack !== null}
                        onPress={() => handleBuyTopup(pack)}
                      />
                    )}
                  </View>
                );
              })
            )}
          </Card>
        </>
      )}

      {tab === "invoices" && (
        payments.length === 0 ? (
          <EmptyState icon="🧾" title="No invoices yet" subtitle="Your subscription payments and top-up receipts will appear here." />
        ) : (
          <Card style={{ paddingVertical: 4 }}>
            {payments.map((pay, i) => {
              const stColor = pay.status === "PAID" ? C.got : pay.status === "FAILED" ? C.gave : C.amber;
              const stBg = pay.status === "PAID" ? "#ecfdf5" : pay.status === "FAILED" ? "#fee2e2" : C.amberSoft;
              return (
                <View key={pay.id} style={[s.between, { paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: "#f1f5f9", gap: 10 }]}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <T bold size={13}>{pay.invoiceNumber || "Receipt"}</T>
                      <Badge text={pay.status} color={stColor} bg={stBg} />
                    </View>
                    <T muted size={11} style={{ marginTop: 2 }}>
                      {pay.notes || "Plan payment"} · {timeAgo(pay.createdAt)}
                    </T>
                  </View>
                  <View style={{ alignItems: "flex-end", gap: 4 }}>
                    <T bold>{rupees(pay.amount)}</T>
                    <Button
                      small
                      variant="secondary"
                      title="Share"
                      onPress={() =>
                        Share.share({
                          message: `DEPIORO Invoice ${pay.invoiceNumber || pay.id}\nAmount: ${rupees(pay.amount)}\nStatus: ${pay.status}\n${pay.notes || ""}`.trim(),
                        })
                      }
                    />
                  </View>
                </View>
              );
            })}
          </Card>
        )
      )}

      {tab === "ledger" && (
        <Card>
          <T bold size={16} style={{ marginBottom: 8 }}>Recent credit activity</T>
          {overview.data.ledger.length === 0 ? (
            <T muted size={13}>No credit transactions yet.</T>
          ) : (
            overview.data.ledger.slice(0, 20).map((l, i) => (
              <View key={l.id} style={[s.between, { paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: "#f1f5f9" }]}>
                <View style={{ flex: 1 }}>
                  <T bold size={13}>{l.reason.replace(/_/g, " ")}</T>
                  <T muted size={11}>{timeAgo(l.createdAt)} · Balance {l.balanceAfter}</T>
                </View>
                <T bold style={{ color: l.delta >= 0 ? C.got : C.gave }}>
                  {l.delta >= 0 ? `+${l.delta}` : l.delta}
                </T>
              </View>
            ))
          )}
        </Card>
      )}
    </ScrollView>
  );
}
