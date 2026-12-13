import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { DEPIORO_BRAND } from "@depioro/shared";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// DEPIORO AI brand tokens synced from @depioro/shared
export const C = {
  brand: DEPIORO_BRAND.colors.violet,
  brandDark: DEPIORO_BRAND.colors.violetDark,
  brandSoft: DEPIORO_BRAND.colors.violetSoft,
  ink: DEPIORO_BRAND.colors.navy,
  teal: DEPIORO_BRAND.colors.cyan,
  bg: DEPIORO_BRAND.colors.background,
  card: DEPIORO_BRAND.colors.surface,
  text: DEPIORO_BRAND.colors.textPrimary,
  muted: DEPIORO_BRAND.colors.textMuted,
  faint: DEPIORO_BRAND.colors.textFaint,
  border: DEPIORO_BRAND.colors.border,
  got: DEPIORO_BRAND.colors.success,
  gave: DEPIORO_BRAND.colors.danger,
  whatsapp: DEPIORO_BRAND.colors.whatsapp,
  amber: DEPIORO_BRAND.colors.warning,
  amberSoft: DEPIORO_BRAND.colors.warningSoft,
};

type Variant = "primary" | "secondary" | "danger" | "success" | "whatsapp" | "ghost";
const BG: Record<Variant, string> = { primary: C.brand, secondary: C.card, danger: C.gave, success: C.got, whatsapp: C.whatsapp, ghost: "transparent" };

export function Button({
  title,
  onPress,
  variant = "primary",
  loading,
  disabled,
  small,
  style,
}: {
  title: string;
  onPress?: () => void;
  variant?: Variant;
  loading?: boolean;
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const light = variant === "secondary" || variant === "ghost";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        s.btn,
        small && s.btnSmall,
        { backgroundColor: BG[variant], opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
        variant === "secondary" && { borderWidth: 1, borderColor: C.border },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={light ? C.brand : "#fff"} />
      ) : (
        <Text style={[s.btnText, small && { fontSize: 13 }, { color: light ? (variant === "ghost" ? C.brand : C.text) : "#fff" }]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Label({ children }: { children: ReactNode }) {
  return <Text style={s.label}>{children}</Text>;
}

export function Input(props: TextInputProps & { label?: string }) {
  const { label, style, ...rest } = props;
  return (
    <View style={{ marginBottom: 12 }}>
      {label && <Label>{label}</Label>}
      <TextInput placeholderTextColor={C.faint} {...rest} style={[s.input, style]} />
    </View>
  );
}

export function T({ children, style, muted, bold, size }: { children: ReactNode; style?: StyleProp<TextStyle>; muted?: boolean; bold?: boolean; size?: number }) {
  return <Text style={[{ color: muted ? C.muted : C.text, fontWeight: bold ? "700" : "400", fontSize: size ?? 14 }, style]}>{children}</Text>;
}

export function Loading() {
  return (
    <View style={{ padding: 48, alignItems: "center" }}>
      <ActivityIndicator color={C.brand} size="large" />
    </View>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Card style={{ margin: 16, alignItems: "center", gap: 10 }}>
      <T style={{ color: C.gave, textAlign: "center" }}>{message}</T>
      {onRetry && <Button title="Try again" small variant="secondary" onPress={onRetry} />}
    </Card>
  );
}

export function EmptyState({ icon, title, subtitle, action }: { icon: string; title: string; subtitle?: string; action?: { label: string; onPress: () => void } }) {
  return (
    <Card style={{ alignItems: "center", paddingVertical: 28, gap: 8 }}>
      <Text style={{ fontSize: 32 }}>{icon}</Text>
      <T bold size={16} style={{ textAlign: "center" }}>
        {title}
      </T>
      {!!subtitle && (
        <T muted size={13} style={{ textAlign: "center", lineHeight: 19 }}>
          {subtitle}
        </T>
      )}
      {action && <Button small title={action.label} onPress={action.onPress} style={{ marginTop: 4 }} />}
    </Card>
  );
}

export function Badge({ text, color = C.muted, bg = "#f1f5f9" }: { text: string; color?: string; bg?: string }) {
  return (
    <View style={{ backgroundColor: bg, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, alignSelf: "flex-start" }}>
      <Text style={{ color, fontSize: 11, fontWeight: "700" }}>{text}</Text>
    </View>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <View style={s.segment}>
      {options.map(([k, label]) => (
        <Pressable key={k} onPress={() => onChange(k)} style={[s.segmentItem, value === k && s.segmentActive]}>
          <Text style={{ fontWeight: "600", fontSize: 13, color: value === k ? C.text : C.muted }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} />
      <View style={[s.sheet, { paddingBottom: 16 + insets.bottom }]}>
        <View style={s.sheetHeader}>
          <Text style={{ fontSize: 17, fontWeight: "700", color: C.text }}>{title}</Text>
          <Pressable onPress={onClose} hitSlop={12}>
            <Text style={{ fontSize: 22, color: C.faint }}>×</Text>
          </Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" style={{ paddingHorizontal: 16 }}>
          {children}
        </ScrollView>
      </View>
    </Modal>
  );
}

// ---------- toast ----------
const ToastCtx = createContext<(msg: string, error?: boolean) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback(
    (text: string, error?: boolean) => {
      setMsg({ text, error });
      Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => setMsg(null)), 2800);
    },
    [opacity],
  );
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && (
        <Animated.View pointerEvents="none" style={[s.toast, { opacity, backgroundColor: msg.error ? C.gave : C.ink }]}>
          <Text style={{ color: "#fff", fontWeight: "600", textAlign: "center" }}>{msg.text}</Text>
        </Animated.View>
      )}
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

export const s = StyleSheet.create({
  btn: { borderRadius: 999, paddingVertical: 13, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", flexDirection: "row" },
  btnSmall: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999 },
  btnText: { fontSize: 15, fontWeight: "700" },
  card: { backgroundColor: C.card, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: "#e8ebf2" },
  label: { fontSize: 13, fontWeight: "600", color: "#334155", marginBottom: 6 },
  input: { borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: C.text, backgroundColor: "#fff" },
  segment: { flexDirection: "row", backgroundColor: "#eef0f6", borderRadius: 12, padding: 3 },
  segmentItem: { flex: 1, paddingVertical: 8, alignItems: "center", borderRadius: 9 },
  segmentActive: { backgroundColor: "#fff", shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  backdrop: { flex: 1, backgroundColor: "rgba(16,23,45,0.45)" },
  sheet: { backgroundColor: "#fff", borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: "88%" },
  sheetHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 16, borderBottomWidth: 1, borderBottomColor: "#f1f5f9", marginBottom: 12 },
  toast: { position: "absolute", bottom: 100, left: 24, right: 24, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 16 },
  row: { flexDirection: "row", alignItems: "center" },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  h1: { fontSize: 24, fontWeight: "800", color: C.text },
  divider: { height: 1, backgroundColor: "#f1f5f9" },
});
