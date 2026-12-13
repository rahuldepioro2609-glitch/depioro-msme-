import { useState } from "react";
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { post } from "../api";
import { useAuth } from "../context";
import type { Business, User } from "../types";
import { Button, C, Card, Input, Segmented, T, s } from "../ui";

export function LoginScreen() {
  const { login } = useAuth();
  const [mode, setMode] = useState<"phone" | "email">("phone");
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [devOtp, setDevOtp] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function requestOtp() {
    setError("");
    setLoading(true);
    try {
      const r = await post<{ devOtp?: string }>("/auth/otp/request", { phone });
      setDevOtp(r.devOtp);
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
      const r = await post<{ token: string; refreshToken?: string; user: User; business: Business | null; businesses?: Business[] }>("/auth/otp/verify", { phone, code });
      await login(r.token, r.user, r.business, r.businesses, r.refreshToken);
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }

  async function emailLogin() {
    setError("");
    setLoading(true);
    try {
      const r = await post<{ token: string; refreshToken?: string; user: User; business: Business | null; businesses?: Business[] }>("/auth/login", { email: email.trim(), password });
      await login(r.token, r.user, r.business, r.businesses, r.refreshToken);
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 20 }} keyboardShouldPersistTaps="handled">
        <View style={{ backgroundColor: C.ink, borderRadius: 24, padding: 24, alignItems: "center", marginBottom: 20 }}>
          <Image source={require("../../assets/brand/depioro-mark.png")} style={{ width: 96, height: 52 }} resizeMode="contain" />
          <Text style={{ color: "#fff", fontSize: 22, fontWeight: "900", letterSpacing: 1, marginTop: 10 }}>DEPIORO AI</Text>
          <Text style={{ color: C.teal, fontSize: 13, fontWeight: "700", marginTop: 4 }}>Grow Smarter. Market Better.</Text>
        </View>

        <Card style={{ padding: 20, gap: 14 }}>
          <Segmented
            value={mode}
            onChange={(m) => {
              setMode(m);
              setError("");
            }}
            options={[
              ["phone", "Phone OTP"],
              ["email", "Email & Password"],
            ]}
          />

          {mode === "email" ? (
            <>
              <View>
                <T bold size={18}>
                  Sign in with email
                </T>
                <T muted size={13} style={{ marginTop: 2 }}>
                  Use the same email and password as the DEPIORO AI web app.
                </T>
              </View>
              <Input label="Email address" keyboardType="email-address" autoCapitalize="none" placeholder="you@business.com" value={email} onChangeText={setEmail} />
              <Input label="Password" secureTextEntry placeholder="••••••••" value={password} onChangeText={setPassword} />
              {!!error && <T style={{ color: C.gave }}>{error}</T>}
              <Button title="Sign in" onPress={emailLogin} loading={loading} disabled={!email.trim() || !password} />
            </>
          ) : step === "phone" ? (
            <>
              <View>
                <T bold size={18}>
                  Login / Sign up
                </T>
                <T muted size={13} style={{ marginTop: 2 }}>
                  Apna mobile number daalein, hum OTP bhejenge.
                </T>
              </View>
              <Input label="Mobile number" keyboardType="phone-pad" maxLength={10} placeholder="98765 43210" value={phone} onChangeText={(t) => setPhone(t.replace(/\D/g, ""))} />
              {!!error && <T style={{ color: C.gave }}>{error}</T>}
              <Button title="Get OTP" onPress={requestOtp} loading={loading} disabled={phone.length !== 10} />
              {__DEV__ && (
                <T muted size={12} style={{ textAlign: "center" }}>
                  Demo account: 9999999999
                </T>
              )}
            </>
          ) : (
            <>
              <Pressable onPress={() => setStep("phone")}>
                <T style={{ color: C.brand, fontWeight: "700" }}>← Change number</T>
              </Pressable>
              <View>
                <T bold size={18}>
                  Enter OTP
                </T>
                <T muted size={13} style={{ marginTop: 2 }}>
                  6-digit code sent to +91 {phone}
                </T>
              </View>
              {devOtp && (
                <Card style={{ backgroundColor: C.amberSoft, borderColor: "#fde68a" }}>
                  <T style={{ color: C.amber }}>
                    Development mode: your OTP is <Text style={{ fontWeight: "800", letterSpacing: 2 }}>{devOtp}</Text>
                  </T>
                </Card>
              )}
              <Input keyboardType="number-pad" maxLength={6} placeholder="••••••" value={code} onChangeText={(t) => setCode(t.replace(/\D/g, ""))} style={{ fontSize: 24, letterSpacing: 8, textAlign: "center" }} autoFocus />
              {!!error && <T style={{ color: C.gave }}>{error}</T>}
              <Button title="Verify & continue" onPress={verify} loading={loading} disabled={code.length !== 6} />
            </>
          )}
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function OnboardingScreen() {
  const { setBusiness, logout } = useAuth();
  const [f, setF] = useState({ name: "", ownerName: "", city: "", category: "", gstin: "", upiId: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    setError("");
    setLoading(true);
    try {
      setBusiness(
        await post<Business>("/business", {
          ...f,
          category: f.category.trim() || undefined,
          stateCode: f.gstin.length === 15 ? f.gstin.slice(0, 2) : "08",
        }),
      );
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 12 }} keyboardShouldPersistTaps="handled">
      <View style={{ backgroundColor: C.ink, borderRadius: 20, padding: 18 }}>
        <Text style={{ color: C.teal, fontSize: 12, fontWeight: "800", letterSpacing: 0.8 }}>STEP 1 OF 1 · QUICK SETUP</Text>
        <Text style={{ color: "#fff", fontSize: 22, fontWeight: "900", marginTop: 4 }}>Set up your business</Text>
        <Text style={{ color: "#ffffffb3", fontSize: 13, marginTop: 4 }}>
          DEPIORO AI inhi details se aapke posts, Google updates aur website banayega.
        </Text>
      </View>
      <Card>
        <Input label="Business name *" value={f.name} onChangeText={(name) => setF({ ...f, name })} placeholder="e.g. Sharma Kirana Store" />
        <Input label="Your name" value={f.ownerName} onChangeText={(ownerName) => setF({ ...f, ownerName })} placeholder="e.g. Rahul Sharma" />
        <Input label="Category (optional)" value={f.category} onChangeText={(category) => setF({ ...f, category })} placeholder="e.g. Salon, Kirana, Cafe, Clinic" />
        <Input label="City" value={f.city} onChangeText={(city) => setF({ ...f, city })} placeholder="e.g. Indore" />
        {process.env.EXPO_PUBLIC_BUSINESS_TOOLS === "true" && (
          <>
            <Input label="GSTIN (optional)" autoCapitalize="characters" maxLength={15} value={f.gstin} onChangeText={(gstin) => setF({ ...f, gstin: gstin.toUpperCase() })} />
            <Input label="UPI ID (optional)" autoCapitalize="none" value={f.upiId} onChangeText={(upiId) => setF({ ...f, upiId })} placeholder="name@okaxis" />
          </>
        )}
        {!!error && <T style={{ color: C.gave, marginBottom: 12 }}>{error}</T>}
        <Button title="Start using DEPIORO AI" onPress={submit} loading={loading} disabled={f.name.trim().length < 2} />
      </Card>
      <Button title="Log out" variant="ghost" onPress={logout} style={{ marginTop: 4 }} />
    </ScrollView>
  );
}
