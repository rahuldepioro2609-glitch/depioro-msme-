import { useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { del, post, useApi } from "../api";
import { useAuth, useNav } from "../context";
import { timeAgo } from "../format";
import { Badge, Button, C, Card, ErrorBox, Loading, T, s, useToast } from "../ui";

interface SessionItem {
  id: string;
  deviceLabel: string;
  ip: string | null;
  lastUsedAt: string;
  createdAt: string;
  current: boolean;
}

interface SecurityEventItem {
  id: string;
  action: string;
  ip: string | null;
  createdAt: string;
}

const EVENT_LABELS: Record<string, string> = {
  AUTH_LOGIN_FAILED: "Failed password sign-in attempt",
  AUTH_LOGIN_LOCKED: "Account temporarily locked",
  AUTH_OTP_FAILED: "Failed OTP attempt",
  AUTH_OTP_LOCKED: "Phone OTP login locked",
  AUTH_TOKEN_REUSE_DETECTED: "Suspicious token reuse blocked",
  AUTH_PASSWORD_RESET: "Password reset completed",
  AUTH_GOOGLE_LOGIN: "Signed in with Google",
  AUTH_GOOGLE_LINKED: "Google account linked",
  AUTH_2FA_ENABLED: "Two-factor authentication enabled",
  AUTH_2FA_DISABLED: "Two-factor authentication disabled",
  AUTH_2FA_RECOVERY_USED: "2FA backup recovery code used",
  AUTH_REVOKE_OTHER_SESSIONS: "Signed out other devices",
  AUTH_REVOKE_ALL_SESSIONS: "Signed out all devices",
};

export function SecurityScreen() {
  const nav = useNav();
  const toast = useToast();
  const { user } = useAuth();
  const sessions = useApi<{ sessions: SessionItem[]; total: number }>("/auth/sessions", nav.version);
  const events = useApi<{ events: SecurityEventItem[] }>("/auth/security-events", nav.version);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [revokingOthers, setRevokingOthers] = useState(false);

  async function revokeOne(id: string) {
    setBusyId(id);
    try {
      await del(`/auth/sessions/${id}`);
      toast("Device signed out");
      sessions.reload();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusyId(null);
    }
  }

  async function revokeOthers() {
    setRevokingOthers(true);
    try {
      const res = await post<{ ok: boolean; revokedCount: number }>("/auth/sessions/revoke-others", {
        includeCurrent: false,
      });
      toast(res.revokedCount > 0 ? `Signed out ${res.revokedCount} other device(s)` : "No other active devices");
      sessions.reload();
      events.reload();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setRevokingOthers(false);
    }
  }

  if (sessions.error) return <ErrorBox message={sessions.error} onRetry={sessions.reload} />;
  if (!sessions.data) return <Loading />;

  const activeList = sessions.data.sessions ?? [];
  const otherCount = activeList.filter((x) => !x.current).length;
  const eventList = events.data?.events ?? [];

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 14 }}
      refreshControl={
        <RefreshControl
          refreshing={sessions.loading || events.loading}
          onRefresh={() => {
            sessions.reload();
            events.reload();
          }}
        />
      }
    >
      <Card style={{ gap: 8 }}>
        <T bold size={16}>
          Account Security Status
        </T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {user?.email ? (
            <Badge
              text={user.emailVerified ? "Email Verified" : "Email Unverified"}
              color={user.emailVerified ? C.got : C.amber}
              bg={user.emailVerified ? "#ecfdf5" : C.amberSoft}
            />
          ) : (
            <Badge text="Phone OTP Account" color={C.muted} bg="#f1f5f9" />
          )}
          {user?.googleLinked && <Badge text="Google Linked" color={C.brandDark} bg={C.brandSoft} />}
          {user?.twoFactorEnabled && <Badge text="2FA Active" color={C.got} bg="#ecfdf5" />}
          {user?.hasPassword && <Badge text="Password Set" color={C.ink} bg="#eef2ff" />}
        </View>
        <T muted size={12}>
          Protected by 15-minute access JWTs and SecureStore rotating refresh tokens.
        </T>
      </Card>

      <Card style={{ gap: 10 }}>
        <View style={s.between}>
          <T bold size={16}>
            Active Devices ({activeList.length})
          </T>
          {otherCount > 0 && (
            <Button
              small
              variant="secondary"
              title={`Sign out others (${otherCount})`}
              loading={revokingOthers}
              onPress={revokeOthers}
            />
          )}
        </View>

        {activeList.length === 0 ? (
          <T muted size={13}>
            No active rotating sessions recorded yet.
          </T>
        ) : (
          activeList.map((item, i) => (
            <View
              key={item.id}
              style={[
                s.between,
                {
                  gap: 10,
                  paddingTop: i ? 12 : 4,
                  borderTopWidth: i ? 1 : 0,
                  borderTopColor: "#f1f5f9",
                },
              ]}
            >
              <View style={{ flex: 1 }}>
                <View style={[s.row, { gap: 6, flexWrap: "wrap" }]}>
                  <T bold size={14}>
                    {item.deviceLabel}
                  </T>
                  {item.current && <Badge text="This device" color={C.got} bg="#ecfdf5" />}
                </View>
                <T muted size={12} style={{ marginTop: 2 }}>
                  {item.ip ? `${item.ip} · ` : ""}Active {timeAgo(item.lastUsedAt)}
                </T>
              </View>
              {!item.current && (
                <Button
                  small
                  variant="ghost"
                  title="Revoke"
                  loading={busyId === item.id}
                  onPress={() => revokeOne(item.id)}
                />
              )}
            </View>
          ))
        )}
      </Card>

      {eventList.length > 0 && (
        <Card style={{ gap: 8 }}>
          <T bold size={16}>
            Recent Security Activity
          </T>
          {eventList.slice(0, 8).map((ev, i) => (
            <View
              key={ev.id}
              style={[
                s.between,
                {
                  gap: 10,
                  paddingTop: i ? 8 : 2,
                  borderTopWidth: i ? 1 : 0,
                  borderTopColor: "#f1f5f9",
                },
              ]}
            >
              <Text style={{ flex: 1, fontSize: 13, fontWeight: "600", color: C.text }}>
                {EVENT_LABELS[ev.action] ?? ev.action.replace(/^AUTH_/, "").replace(/_/g, " ")}
              </Text>
              <T muted size={11}>
                {timeAgo(ev.createdAt)}
              </T>
            </View>
          ))}
        </Card>
      )}
    </ScrollView>
  );
}
