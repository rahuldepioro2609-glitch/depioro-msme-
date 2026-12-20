import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { api, post, useApi } from "../api";
import { useAuth, useNav } from "../context";
import { timeAgo } from "../format";
import { Badge, Button, C, Card, EmptyState, ErrorBox, Loading, Segmented, T, s, useToast } from "../ui";

type GridSize = 3 | 5 | 7;

interface GeoGridPoint {
  row: number;
  col: number;
  lat: number;
  lng: number;
  distanceKm: number;
  isCenter: boolean;
  rank: number | null;
  topCompetitors?: string[];
}

interface GeoGridScan {
  id: string;
  keyword: string;
  gridSize: GridSize;
  radiusKm: number;
  solv: number;
  arp: number | null;
  atrp: number;
  top3Count: number;
  top10Count: number;
  unrankedCount: number;
  totalPoints: number;
  points: GeoGridPoint[];
  sample: boolean;
  createdAt: string;
}

interface GeoGridResponse {
  scans: GeoGridScan[];
  defaultCenter: { lat: number; lng: number; hasBusinessCoords: boolean };
  placesEnabled: boolean;
  googleConnected: boolean;
}

function heatStyle(rank: number | null): { bg: string; text: string } {
  if (rank != null && rank <= 3) return { bg: "#16a34a", text: "#ffffff" };
  if (rank != null && rank <= 10) return { bg: "#f59e0b", text: "#422006" };
  if (rank != null && rank <= 20) return { bg: "#f97316", text: "#ffffff" };
  return { bg: "#e2e8f0", text: "#475569" };
}

interface Props {
  initialKeyword?: string;
  initialGridSize?: GridSize;
  initialRadiusKm?: number;
}

export function GeoGridScreen({ initialKeyword, initialGridSize, initialRadiusKm }: Props) {
  const nav = useNav();
  const toast = useToast();
  const { business } = useAuth();
  const { data, loading, error, reload } = useApi<GeoGridResponse>("/ai/geogrid", nav.version);

  const defaultKw = `${business?.category ?? "shop"} ${business?.city ?? ""}`.trim();
  const [keyword, setKeyword] = useState(initialKeyword ?? defaultKw);
  const [gridSize, setGridSize] = useState<string>(String(initialGridSize ?? 3));
  const [radiusKm, setRadiusKm] = useState<number>(initialRadiusKm ?? 5);
  const [selectedScanId, setSelectedScanId] = useState<string | null>(null);
  const [selectedPin, setSelectedPin] = useState<GeoGridPoint | null>(null);
  const [scanning, setScanning] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function runScan() {
    const cleanKw = keyword.trim();
    if (cleanKw.length < 2) {
      toast("Enter a keyword (at least 2 characters).", true);
      return;
    }
    setScanning(true);
    try {
      const res = await post<{ scan: GeoGridScan }>("/ai/geogrid/scan", {
        keyword: cleanKw,
        gridSize: Number(gridSize) as GridSize,
        radiusKm,
      });
      setSelectedScanId(res.scan.id);
      setSelectedPin(null);
      toast(`Geo-Grid scan complete (${res.scan.gridSize}×${res.scan.gridSize}) ✅`);
      reload();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setScanning(false);
    }
  }

  async function deleteScan(id: string) {
    setDeleting(true);
    try {
      await api(`/ai/geogrid/${id}`, { method: "DELETE" });
      toast("Scan removed");
      setSelectedScanId(null);
      setSelectedPin(null);
      reload();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setDeleting(false);
    }
  }

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const activeScan =
    data.scans.find((sc) => sc.id === selectedScanId) ?? data.scans[0] ?? null;

  const gridRows: GeoGridPoint[][] = [];
  if (activeScan && Array.isArray(activeScan.points)) {
    const n = activeScan.gridSize;
    for (let r = 0; r < n; r++) {
      gridRows.push(
        activeScan.points
          .filter((p) => p.row === r)
          .sort((a, b) => a.col - b.col),
      );
    }
  }

  const cellSize = activeScan?.gridSize === 7 ? 38 : activeScan?.gridSize === 5 ? 50 : 72;
  const gradeColor =
    (activeScan?.solv ?? 0) >= 65
      ? C.got
      : (activeScan?.solv ?? 0) >= 35
        ? C.amber
        : C.gave;

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, paddingBottom: 36, gap: 14 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />}
    >
      <Card style={{ gap: 10 }}>
        <View style={s.between}>
          <T bold size={16}>Run Geo-Grid Scan</T>
          <Badge
            text={data.placesEnabled && data.googleConnected ? "Live Maps" : "Demo Matrix"}
            color={data.placesEnabled && data.googleConnected ? C.got : C.brandDark}
            bg={data.placesEnabled && data.googleConnected ? "#ecfdf5" : C.brandSoft}
          />
        </View>
        <TextInput
          value={keyword}
          onChangeText={setKeyword}
          placeholder="e.g. best cafe indore"
          placeholderTextColor={C.faint}
          style={s.input}
        />
        <Segmented
          value={gridSize}
          onChange={setGridSize}
          options={[
            ["3", "3×3 (9 pins)"],
            ["5", "5×5 (25 pins)"],
            ["7", "7×7 (49 pins)"],
          ]}
        />
        <View style={{ flexDirection: "row", gap: 8 }}>
          {[2, 5, 10, 15].map((km) => (
            <Pressable
              key={km}
              onPress={() => setRadiusKm(km)}
              style={{
                flex: 1,
                paddingVertical: 7,
                borderRadius: 999,
                alignItems: "center",
                borderWidth: 1,
                borderColor: radiusKm === km ? C.ink : C.border,
                backgroundColor: radiusKm === km ? C.ink : "#fff",
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "700", color: radiusKm === km ? "#fff" : C.muted }}>
                {km} km
              </Text>
            </Pressable>
          ))}
        </View>
        <Button title="📍 Scan Local Heatmap" onPress={runScan} loading={scanning} />
      </Card>

      {data.scans.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {data.scans.slice(0, 8).map((sc) => {
            const active = activeScan?.id === sc.id;
            return (
              <Pressable
                key={sc.id}
                onPress={() => {
                  setSelectedScanId(sc.id);
                  setSelectedPin(null);
                }}
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: active ? C.brand : C.border,
                  backgroundColor: active ? C.brandSoft : "#fff",
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: "700", color: active ? C.brandDark : C.text }}>
                  {sc.keyword} · {sc.gridSize}×{sc.gridSize} ({sc.solv}%)
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {!activeScan ? (
        <EmptyState
          icon="🗺️"
          title="No Geo-Grid scan yet"
          subtitle="Run a scan above to see how your business ranks pin-by-pin across your neighborhood."
        />
      ) : (
        <>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {[
              { label: "SoLV", value: `${activeScan.solv}%`, color: gradeColor },
              { label: "ARP", value: activeScan.arp != null ? `#${activeScan.arp}` : "–", color: C.text },
              { label: "ATRP", value: `#${activeScan.atrp}`, color: C.muted },
              { label: "Top 3", value: `${activeScan.top3Count}/${activeScan.totalPoints}`, color: C.got },
            ].map((kpi) => (
              <Card key={kpi.label} style={{ flex: 1, paddingVertical: 10, paddingHorizontal: 4, alignItems: "center", gap: 2 }}>
                <Text style={{ fontSize: 17, fontWeight: "900", color: kpi.color }}>{kpi.value}</Text>
                <T muted size={10} bold>{kpi.label}</T>
              </Card>
            ))}
          </View>

          <Card style={{ gap: 10, alignItems: "center" }}>
            <View style={[s.between, { alignSelf: "stretch" }]}>
              <View style={{ flex: 1 }}>
                <T bold size={15}>{activeScan.keyword}</T>
                <T muted size={11}>
                  {activeScan.gridSize}×{activeScan.gridSize} · {activeScan.radiusKm} km radius · {timeAgo(activeScan.createdAt)}
                </T>
              </View>
              <Button small variant="secondary" title="Delete" loading={deleting} onPress={() => deleteScan(activeScan.id)} />
            </View>

            <Text style={{ fontSize: 10, fontWeight: "700", color: C.muted }}>N ↑</Text>
            <View style={{ gap: 5 }}>
              {gridRows.map((row, rIdx) => (
                <View key={rIdx} style={{ flexDirection: "row", gap: 5 }}>
                  {row.map((pin) => {
                    const hs = heatStyle(pin.rank);
                    const isSelected = selectedPin?.row === pin.row && selectedPin?.col === pin.col;
                    return (
                      <Pressable
                        key={`${pin.row}-${pin.col}`}
                        onPress={() => setSelectedPin(pin)}
                        style={{
                          width: cellSize,
                          height: cellSize,
                          borderRadius: 12,
                          backgroundColor: hs.bg,
                          alignItems: "center",
                          justifyContent: "center",
                          borderWidth: isSelected ? 3 : pin.isCenter ? 2 : 0,
                          borderColor: isSelected ? C.ink : "#ffffff",
                        }}
                      >
                        <Text
                          style={{
                            color: hs.text,
                            fontWeight: "900",
                            fontSize: activeScan.gridSize === 7 ? 11 : activeScan.gridSize === 5 ? 14 : 18,
                          }}
                        >
                          {pin.rank != null ? pin.rank : "20+"}
                        </Text>
                        {pin.isCenter && (
                          <Text style={{ fontSize: 8, color: hs.text, fontWeight: "800" }}>SHOP</Text>
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>

            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 4, justifyContent: "center" }}>
              {[
                { label: "Top 3", bg: "#16a34a" },
                { label: "4–10", bg: "#f59e0b" },
                { label: "11–20", bg: "#f97316" },
                { label: "20+", bg: "#e2e8f0" },
              ].map((lg) => (
                <View key={lg.label} style={[s.row, { gap: 4 }]}>
                  <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: lg.bg }} />
                  <T muted size={11}>{lg.label}</T>
                </View>
              ))}
            </View>
            <T muted size={11}>Tap any pin to inspect top competitors at that location</T>
          </Card>

          {selectedPin && (
            <Card style={{ backgroundColor: C.ink, borderColor: C.ink, gap: 6 }}>
              <View style={s.between}>
                <Text style={{ color: C.teal, fontSize: 11, fontWeight: "800" }}>
                  PIN ({selectedPin.row + 1}, {selectedPin.col + 1}) · {selectedPin.isCenter ? "SHOP CENTER" : `${selectedPin.distanceKm} KM AWAY`}
                </Text>
                <Badge
                  text={selectedPin.rank != null ? `Rank #${selectedPin.rank}` : "Unranked (20+)"}
                  color={C.ink}
                  bg={selectedPin.rank != null && selectedPin.rank <= 3 ? "#86efac" : "#fde68a"}
                />
              </View>
              <Text style={{ color: "#ffffffaa", fontSize: 11 }}>
                {selectedPin.lat.toFixed(4)}, {selectedPin.lng.toFixed(4)}
              </Text>
              {(selectedPin.topCompetitors ?? []).length > 0 && (
                <View style={{ gap: 4, marginTop: 4 }}>
                  <Text style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}>Top 3 at this pin:</Text>
                  {(selectedPin.topCompetitors ?? []).map((name, i) => (
                    <Text key={i} style={{ color: "#ffffffcc", fontSize: 12 }}>
                      #{i + 1} · {name}
                    </Text>
                  ))}
                </View>
              )}
            </Card>
          )}
        </>
      )}

      <Pressable onPress={() => nav.push({ name: "competitors" })}>
        <Card style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Text style={{ fontSize: 22 }}>🏆</Text>
          <View style={{ flex: 1 }}>
            <T bold>Open Competitor Radar</T>
            <T muted size={12}>Compare authority scores, Share of Voice & gap playbook</T>
          </View>
          <Text style={{ color: C.brand, fontSize: 20, fontWeight: "700" }}>›</Text>
        </Card>
      </Pressable>
    </ScrollView>
  );
}
