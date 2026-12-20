import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Compass, Download, Grid3X3, MapPin, Play, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge, Button, Card, Input, Select, Spinner, cx, errorText, useToast } from "./ui";
import { api, del, post, downloadFromApi } from "../lib/api";
import { useAuth } from "../lib/auth";
import { timeAgo } from "../lib/format";

interface GeoGridPoint {
  row: number;
  col: number;
  lat: number;
  lng: number;
  distanceKm: number;
  isCenter: boolean;
  rank: number | null;
  topCompetitors: string[];
}

interface GeoGridScan {
  id: string;
  keyword: string;
  gridSize: number;
  radiusKm: number;
  centerLat: number;
  centerLng: number;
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

function pinClasses(rank: number | null, selected: boolean) {
  const base =
    rank != null && rank <= 3
      ? "bg-emerald-500 text-white hover:bg-emerald-600"
      : rank != null && rank <= 10
        ? "bg-amber-400 text-slate-950 hover:bg-amber-500"
        : rank != null && rank <= 20
          ? "bg-orange-500 text-white hover:bg-orange-600"
          : "bg-red-500/90 text-white hover:bg-red-600";
  return cx(base, selected && "ring-2 ring-slate-900 ring-offset-2");
}

export function GeoGridCard({ suggestedKeywords }: { suggestedKeywords: string[] }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { can } = useAuth();
  const canManage = can("workspace.marketing.manage");

  const [keyword, setKeyword] = useState(suggestedKeywords[0] ?? "");
  const [gridSize, setGridSize] = useState<3 | 5 | 7>(3);
  const [radiusKm, setRadiusKm] = useState(5);
  const [selectedScanId, setSelectedScanId] = useState<string | null>(null);
  const [selectedPin, setSelectedPin] = useState<GeoGridPoint | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["ai-geogrid"],
    queryFn: () => api<GeoGridResponse>("/ai/geogrid"),
  });

  useEffect(() => {
    if (!keyword && suggestedKeywords[0]) setKeyword(suggestedKeywords[0]);
  }, [suggestedKeywords, keyword]);

  const activeScan =
    data?.scans.find((s) => s.id === selectedScanId) ?? data?.scans[0] ?? null;

  useEffect(() => {
    if (activeScan) {
      const center = activeScan.points.find((p) => p.isCenter) ?? activeScan.points[0] ?? null;
      setSelectedPin(center);
    } else {
      setSelectedPin(null);
    }
  }, [activeScan?.id]);

  const runScan = useMutation({
    mutationFn: () =>
      post<{ scan: GeoGridScan }>("/ai/geogrid/scan", {
        keyword: keyword.trim(),
        gridSize,
        radiusKm,
      }),
    onSuccess: (res) => {
      setSelectedScanId(res.scan.id);
      qc.invalidateQueries({ queryKey: ["ai-geogrid"] });
      toast(
        `Geo-Grid ${res.scan.gridSize}×${res.scan.gridSize} scan completed (SoLV ${res.scan.solv}%)`,
        "success",
      );
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const removeScan = useMutation({
    mutationFn: (id: string) => del(`/ai/geogrid/${id}`),
    onSuccess: () => {
      setSelectedScanId(null);
      qc.invalidateQueries({ queryKey: ["ai-geogrid"] });
      toast("Geo-Grid scan removed");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (isLoading || !data) {
    return (
      <Card className="p-5">
        <Spinner />
      </Card>
    );
  }

  const solvColor =
    activeScan && activeScan.solv >= 65
      ? "green"
      : activeScan && activeScan.solv >= 35
        ? "amber"
        : "red";

  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
            <Grid3X3 className="size-5" />
          </span>
          <div>
            <h3 className="font-semibold text-slate-900">Geo-Grid Local Rank Matrix</h3>
            <p className="text-xs text-slate-500">
              See how your business ranks across every neighborhood around your shop (SoLV %, ARP &amp; ATRP)
            </p>
          </div>
        </div>
        {activeScan && (
          <div className="flex items-center gap-2">
            <Badge color={solvColor}>SoLV {activeScan.solv}%</Badge>
            <button type="button" onClick={() => void downloadFromApi(`/api/ai/geogrid/${activeScan.id}/export`)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
              <Download className="size-3.5" /> CSV
            </button>
          </div>
        )}
      </div>

      {/* Scan Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (keyword.trim().length >= 2) runScan.mutate();
        }}
        className="grid gap-2 sm:grid-cols-12"
      >
        <div className="sm:col-span-5">
          <Input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Keyword, e.g. grocery store near me"
            maxLength={80}
            list="geogrid-kw-suggestions"
          />
          <datalist id="geogrid-kw-suggestions">
            {suggestedKeywords.map((k) => (
              <option key={k} value={k} />
            ))}
          </datalist>
        </div>
        <div className="sm:col-span-2">
          <Select
            value={gridSize}
            onChange={(e) => setGridSize(Number(e.target.value) as 3 | 5 | 7)}
            aria-label="Grid size"
          >
            <option value={3}>3×3 (9 pins)</option>
            <option value={5}>5×5 (25 pins)</option>
            <option value={7}>7×7 (49 pins)</option>
          </Select>
        </div>
        <div className="sm:col-span-2">
          <Select
            value={radiusKm}
            onChange={(e) => setRadiusKm(Number(e.target.value))}
            aria-label="Scan radius"
          >
            <option value={2}>2 km radius</option>
            <option value={5}>5 km radius</option>
            <option value={10}>10 km radius</option>
            <option value={15}>15 km radius</option>
          </Select>
        </div>
        <div className="sm:col-span-3">
          <Button
            type="submit"
            className="w-full"
            disabled={!canManage || keyword.trim().length < 2}
            loading={runScan.isPending}
          >
            <Play className="size-3.5" /> Run Geo-Grid
          </Button>
        </div>
      </form>

      {!data.placesEnabled && (
        <p className="text-xs text-amber-700">
          Live Google Places API is not configured — scans run in deterministic distance-decay preview mode.
        </p>
      )}

      {activeScan && (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Interactive Heatmap Matrix */}
          <div className="space-y-3 lg:col-span-7">
            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                <p className="text-[11px] text-slate-500">SoLV %</p>
                <p className="text-base font-extrabold text-slate-900">{activeScan.solv}%</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                <p className="text-[11px] text-slate-500">ATRP</p>
                <p className="text-base font-extrabold text-slate-900">{activeScan.atrp}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                <p className="text-[11px] text-slate-500">ARP</p>
                <p className="text-base font-extrabold text-slate-900">{activeScan.arp ?? "—"}</p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5">
                <p className="text-[11px] text-emerald-700">Top 3 Pins</p>
                <p className="text-base font-extrabold text-emerald-900">
                  {activeScan.top3Count}/{activeScan.totalPoints}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="mb-2 flex items-center justify-between text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1 font-medium">
                  <Compass className="size-3.5 text-brand-600" /> North ↑ · {activeScan.radiusKm} km radius
                </span>
                <span>{activeScan.sample ? "Preview mode" : "Live Google Maps"}</span>
              </div>
              <div
                className="mx-auto grid max-w-sm gap-2"
                style={{ gridTemplateColumns: `repeat(${activeScan.gridSize}, minmax(0, 1fr))` }}
              >
                {activeScan.points.map((pt) => {
                  const isSel = selectedPin?.row === pt.row && selectedPin?.col === pt.col;
                  return (
                    <button
                      key={`${pt.row}-${pt.col}`}
                      type="button"
                      onClick={() => setSelectedPin(pt)}
                      className={cx(
                        "relative flex aspect-square items-center justify-center rounded-full text-xs font-extrabold shadow-sm transition",
                        pinClasses(pt.rank, isSel),
                      )}
                      title={`Row ${pt.row + 1}, Col ${pt.col + 1} · ${pt.distanceKm} km · Rank ${pt.rank ?? "20+"}`}
                    >
                      {pt.rank ?? "20+"}
                      {pt.isCenter && (
                        <span className="absolute -bottom-1 size-2 rounded-full bg-slate-900 ring-2 ring-white" />
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <span className="size-2.5 rounded-full bg-emerald-500" /> #1–3 (Map Pack)
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="size-2.5 rounded-full bg-amber-400" /> #4–10
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="size-2.5 rounded-full bg-orange-500" /> #11–20
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="size-2.5 rounded-full bg-red-500" /> 20+
                </span>
              </div>
            </div>
          </div>

          {/* Pin Inspector + Scan History */}
          <div className="space-y-3 lg:col-span-5">
            {selectedPin && (
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                    <MapPin className="size-3.5 text-brand-600" />
                    {selectedPin.isCenter ? "Shop Center Pin" : `Pin R${selectedPin.row + 1}·C${selectedPin.col + 1}`}
                  </span>
                  <Badge color={selectedPin.rank != null && selectedPin.rank <= 3 ? "green" : selectedPin.rank != null && selectedPin.rank <= 10 ? "amber" : "red"}>
                    Rank {selectedPin.rank ? `#${selectedPin.rank}` : "20+"}
                  </Badge>
                </div>
                <p className="mt-1 text-slate-500">
                  {selectedPin.lat.toFixed(4)}, {selectedPin.lng.toFixed(4)} · {selectedPin.distanceKm} km from center
                </p>
                {selectedPin.topCompetitors?.length > 0 && (
                  <div className="mt-2.5 border-t border-slate-100 pt-2">
                    <p className="font-medium text-slate-600">Top 3 at this location:</p>
                    <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-slate-700">
                      {selectedPin.topCompetitors.map((c, idx) => (
                        <li key={`${c}-${idx}`}>{c}</li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Recent Scans ({data.scans.length})
              </p>
              <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                {data.scans.map((s) => (
                  <div
                    key={s.id}
                    className={cx(
                      "flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition",
                      s.id === activeScan.id
                        ? "border-brand-400 bg-brand-50/50"
                        : "border-slate-200 hover:bg-slate-50",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedScanId(s.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate font-semibold text-slate-900">{s.keyword}</p>
                      <p className="text-[11px] text-slate-500">
                        {s.gridSize}×{s.gridSize} · {s.radiusKm}km · SoLV {s.solv}% · {timeAgo(s.createdAt)}
                      </p>
                    </button>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => removeScan.mutate(s.id)}
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        title="Delete scan"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
