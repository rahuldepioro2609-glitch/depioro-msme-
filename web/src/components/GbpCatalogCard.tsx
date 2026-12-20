import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Download, Package, RefreshCw, UploadCloud } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge, Button, Card, errorText, useToast } from "./ui";
import { api, post, downloadFromApi } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";

interface CatalogItemReadiness {
  id: string;
  name: string;
  category: string | null;
  priceInr: number;
  hasDescription: boolean;
  hasImage: boolean;
  hasCategory: boolean;
  ready: boolean;
}

interface CatalogResponse {
  connected: boolean;
  syncableCount: number;
  readiness: {
    totalActive: number;
    readyCount: number;
    readinessPct: number;
    missingDescriptionCount: number;
    missingImageCount: number;
    missingCategoryCount: number;
    items: CatalogItemReadiness[];
  };
}

export function GbpCatalogCard() {
  const business = useBusiness();
  const { can } = useAuth();
  const canManage = can("workspace.marketing.manage");
  const toast = useToast();

  const query = useQuery({
    queryKey: ["google-catalog", business.id],
    queryFn: () => api<CatalogResponse>("/google/catalog"),
  });

  const syncCatalog = useMutation({
    mutationFn: () =>
      post<{ ok: boolean; syncedCount: number; googleSync: { ok: boolean; provider: string; error?: string } }>(
        "/google/catalog/sync",
      ),
    onSuccess: (res) => {
      if (res.googleSync.provider === "google" && res.googleSync.ok) {
        toast(`Synced ${res.syncedCount} items to Google Business Profile Services`, "success");
      } else if (res.googleSync.provider === "google" && !res.googleSync.ok) {
        toast(`Google sync failed: ${res.googleSync.error ?? "unknown error"}`, "error");
      } else {
        toast(`Validated ${res.syncedCount} items (will push live once Google is connected)`, "success");
      }
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const exportCsv = () => {
    void downloadFromApi("/api/google/catalog/export");
  };

  if (query.isLoading || !query.data) return null;

  const { connected, syncableCount, readiness } = query.data;

  return (
    <Card className="space-y-4 p-5 lg:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Package className="size-4 text-brand-600" />
            <h2 className="font-semibold text-slate-900">GBP Services & Products Catalog Sync</h2>
            <Badge color={readiness.readinessPct >= 80 ? "green" : readiness.readinessPct >= 40 ? "amber" : "red"}>
              {readiness.readinessPct}% Ready ({readiness.readyCount}/{readiness.totalActive})
            </Badge>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Sync your active Depioro store items directly into your Google Business Profile Services list (up to 40 items) or export a GBP catalog CSV.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => void query.refetch()} loading={query.isFetching}>
            <RefreshCw className="size-3.5" /> Refresh
          </Button>
          {readiness.totalActive > 0 && (
            <Button size="sm" variant="secondary" onClick={exportCsv}>
              <Download className="size-3.5" /> Export CSV
            </Button>
          )}
          {canManage && readiness.totalActive > 0 && (
            <Button size="sm" onClick={() => syncCatalog.mutate()} loading={syncCatalog.isPending}>
              <UploadCloud className="size-3.5" />
              {connected ? `Sync ${syncableCount} to Google` : `Validate ${syncableCount} Items`}
            </Button>
          )}
        </div>
      </div>

      {readiness.totalActive === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-600">
          <span>No active store products found yet. Add products to sync your catalog to Google Maps.</span>
          <Link to="/products" className="font-semibold text-brand-700 hover:underline">
            Go to Products →
          </Link>
        </div>
      ) : (
        <>
          {(readiness.missingDescriptionCount > 0 ||
            readiness.missingImageCount > 0 ||
            readiness.missingCategoryCount > 0) && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
              <AlertTriangle className="size-4 shrink-0 text-amber-600" />
              <span>
                SEO quick wins: {readiness.missingDescriptionCount} missing description · {readiness.missingCategoryCount} missing category · {readiness.missingImageCount} missing photo.
              </span>
            </div>
          )}

          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {readiness.items.slice(0, 8).map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                <div className="flex min-w-0 items-center gap-2">
                  {item.ready ? (
                    <CheckCircle2 className="size-3.5 shrink-0 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="size-3.5 shrink-0 text-amber-500" />
                  )}
                  <span className="truncate font-semibold text-slate-800">{item.name}</span>
                  {item.category && <Badge color="blue">{item.category}</Badge>}
                </div>
                <div className="flex items-center gap-2 text-slate-500">
                  <span className="font-semibold text-slate-800">₹{item.priceInr.toFixed(0)}</span>
                  {!item.hasDescription && <span className="text-[11px] text-amber-700">No description</span>}
                  {!item.hasImage && <span className="text-[11px] text-slate-400">No photo</span>}
                </div>
              </div>
            ))}
          </div>
          {readiness.items.length > 8 && (
            <p className="text-right text-[11px] text-slate-400">
              Showing 8 of {readiness.items.length} active catalog items.
            </p>
          )}
        </>
      )}
    </Card>
  );
}
