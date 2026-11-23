import { useState } from "react";
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { post } from "../api";
import { useAuth } from "../context";
import type { Business, User } from "../types";
import { Button, C, Card, Input, T, s } from "../ui";

export function LoginScreen() {
  const { login } = useAuth();
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [devOtp, setDevOtp] = useState<string>();
  const [channel, setChannel] = useState<"sms" | "whatsapp">("sms");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function requestOtp() {
    setError("");
    setLoading(true);
    try {
      const r = await post<{ devOtp?: string; channel?: "sms" | "whatsapp" }>("/auth/otp/request", { phone });
      setDevOtp(r.devOtp);
      setChannel(r.channel ?? "sms");
      setStep("otp");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function verify() {
    setError("");
    setLoading(true);
    try {
      const r = await post<{ token: string; user: User; business: Business | null }>("/auth/otp/verify", { phone, code });
      await login(r.token, r.user, r.business);
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24 }} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: "center", marginBottom: 32 }}>
          <Image source={require("../../assets/brand/depioro-mark.png")} style={{ width: 110, height: 60 }} resizeMode="contain" />
          <Image source={require("../../assets/brand/depioro-wordmark.png")} style={{ width: 150, height: 37, marginTop: 8 }} resizeMode="contain" />
          <T muted style={{ marginTop: 4, textAlign: "center" }}>
            Business + AI marketing app
          </T>
        </View>

        {step === "phone" ? (
          <>
            <T bold size={20}>
              Login / Sign up
            </T>
            <T muted style={{ marginBottom: 16, marginTop: 4 }}>
              Apna mobile number daalein, hum OTP bhejenge.
            </T>
            <Input label="Mobile number" keyboardType="phone-pad" maxLength={10} placeholder="98765 43210" value={phone} onChangeText={(t) => setPhone(t.replace(/\D/g, ""))} />
            {!!error && <T style={{ color: C.gave, marginBottom: 12 }}>{error}</T>}
            <Button title="Get OTP" onPress={requestOtp} loading={loading} disabled={phone.length !== 10} />
            {__DEV__ && (
              <T muted size={12} style={{ textAlign: "center", marginTop: 12 }}>
                Demo account: 9999999999
              </T>
            )}
          </>
        ) : (
          <>
            <Pressable onPress={() => setStep("phone")}>
              <T style={{ color: C.brand, fontWeight: "600", marginBottom: 12 }}>← Change number</T>
            </Pressable>
            <T bold size={20}>
              Enter OTP
            </T>
            <T muted style={{ marginBottom: 16, marginTop: 4 }}>
              6-digit code sent {channel === "whatsapp" ? "on WhatsApp " : ""}to +91 {phone}
            </T>
            {devOtp && (
              <Card style={{ backgroundColor: C.amberSoft, borderColor: "#fde68a", marginBottom: 16 }}>
                <T style={{ color: C.amber }}>
                  Development mode: your OTP is <Text style={{ fontWeight: "800", letterSpacing: 2 }}>{devOtp}</Text>
                </T>
              </Card>
            )}
            <Input keyboardType="number-pad" maxLength={6} placeholder="••••••" value={code} onChangeText={(t) => setCode(t.replace(/\D/g, ""))} style={{ fontSize: 24, letterSpacing: 8, textAlign: "center" }} autoFocus />
            {!!error && <T style={{ color: C.gave, marginBottom: 12 }}>{error}</T>}
            <Button title="Verify & continue" onPress={verify} loading={loading} disabled={code.length !== 6} />
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function OnboardingScreen() {
  const { setBusiness, logout } = useAuth();
  const [f, setF] = useState({ name: "", ownerName: "", city: "", gstin: "", upiId: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    setError("");
    setLoading(true);
    try {
      setBusiness(await post<Business>("/business", { ...f, stateCode: f.gstin.length === 15 ? f.gstin.slice(0, 2) : "08" }));
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 24 }} keyboardShouldPersistTaps="handled">
      <Text style={s.h1}>Set up your business</Text>
      <T muted style={{ marginTop: 4, marginBottom: 20 }}>
        AI inhi details se aapke posts, Google updates aur website banayega. Baaki details baad me web app me badal sakte hain.
      </T>
      <Input label="Business name *" value={f.name} onChangeText={(name) => setF({ ...f, name })} placeholder="e.g. Sharma Kirana Store" />
      <Input label="Your name" value={f.ownerName} onChangeText={(ownerName) => setF({ ...f, ownerName })} />
      <Input label="City" value={f.city} onChangeText={(city) => setF({ ...f, city })} />
      {process.env.EXPO_PUBLIC_BUSINESS_TOOLS === "true" && (
        <>
          <Input label="GSTIN (optional)" autoCapitalize="characters" maxLength={15} value={f.gstin} onChangeText={(gstin) => setF({ ...f, gstin: gstin.toUpperCase() })} />
          <Input label="UPI ID (optional)" autoCapitalize="none" value={f.upiId} onChangeText={(upiId) => setF({ ...f, upiId })} placeholder="name@okaxis" />
        </>
      )}
      {!!error && <T style={{ color: C.gave, marginBottom: 12 }}>{error}</T>}
      <Button title="Start using Depioro" onPress={submit} loading={loading} disabled={f.name.trim().length < 2} />
      <Button title="Log out" variant="ghost" onPress={logout} style={{ marginTop: 8 }} />
    </ScrollView>
  );
}
