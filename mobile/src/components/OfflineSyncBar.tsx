import { Pressable, Text, View } from "react-native";
import { useOfflineStatus } from "../offlineCache";
import { C } from "../ui";

/**
 * Compact status strip shown only when offline, syncing, or holding queued/failed mutations.
 */
export function OfflineSyncBar() {
  const { online, syncing, pendingCount, failedCount, syncNow, retryFailed, clearFailed } = useOfflineStatus();

  if (online && !syncing && pendingCount === 0 && failedCount === 0) return null;

  const isFailed = failedCount > 0;
  const isOffline = !online;
  const bg = isOffline ? "#fef3c7" : isFailed ? "#fee2e2" : "#e0e7ff";
  const border = isOffline ? "#fde68a" : isFailed ? "#fecaca" : "#c7d2fe";
  const fg = isOffline ? "#92400e" : isFailed ? "#991b1b" : "#3730a3";

  const label = isOffline
    ? pendingCount > 0
      ? `Offline · Showing cached data · ${pendingCount} change${pendingCount === 1 ? "" : "s"} queued`
      : "Offline · Showing saved data"
    : syncing
      ? `Syncing ${pendingCount} queued change${pendingCount === 1 ? "" : "s"}…`
      : isFailed
        ? `${failedCount} change${failedCount === 1 ? "" : "s"} failed to sync`
        : `${pendingCount} change${pendingCount === 1 ? "" : "s"} waiting to sync`;

  return (
    <View
      accessibilityRole="alert"
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
        paddingHorizontal: 12,
        paddingVertical: 8,
        backgroundColor: bg,
        borderBottomWidth: 1,
        borderBottomColor: border,
      }}
    >
      <Text numberOfLines={2} style={{ flex: 1, fontSize: 12, fontWeight: "700", color: fg }}>
        {label}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {isFailed && (
          <>
            <Pressable
              onPress={() => void retryFailed()}
              style={{ backgroundColor: "#fff", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: border }}
            >
              <Text style={{ fontSize: 11, fontWeight: "800", color: fg }}>Retry</Text>
            </Pressable>
            <Pressable onPress={clearFailed} hitSlop={8} style={{ paddingHorizontal: 4 }}>
              <Text style={{ fontSize: 11, fontWeight: "700", color: fg }}>Clear</Text>
            </Pressable>
          </>
        )}
        {!isFailed && pendingCount > 0 && !syncing && (
          <Pressable
            onPress={() => void syncNow()}
            style={{ backgroundColor: C.brand, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 }}
          >
            <Text style={{ fontSize: 11, fontWeight: "800", color: "#fff" }}>Sync now</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
