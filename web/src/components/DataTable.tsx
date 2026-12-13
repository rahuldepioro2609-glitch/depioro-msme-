import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Download, Search, X } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Button, Card, EmptyState, Input, Skeleton, cx } from "./ui";

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: "left" | "right" | "center";
  className?: string;
  /** Optional sort value extractor; enables column sorting when provided. */
  sortBy?: (row: T) => string | number | Date | null | undefined;
  /** Optional plain-text extractor used for CSV export and search. */
  csvValue?: (row: T) => string | number | null | undefined;
  render: (row: T) => ReactNode;
}

export interface DataTableFilter {
  id: string;
  label: string;
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const s = val == null ? "" : String(val);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function DataTable<T>({
  rows,
  rowKey,
  columns,
  loading,
  searchable = true,
  searchPlaceholder = "Search...",
  searchValue,
  onSearchChange,
  searchText,
  filters,
  activeFilter,
  onFilterChange,
  exportFilename,
  pageSize = 15,
  emptyIcon,
  emptyTitle = "No records found",
  emptyText,
  emptyAction,
  toolbarRight,
  onRowClick,
}: {
  rows: T[];
  rowKey: (row: T) => string;
  columns: DataTableColumn<T>[];
  loading?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  /** Optional controlled search value */
  searchValue?: string;
  onSearchChange?: (q: string) => void;
  /** Text extractor for client-side search when not using server search */
  searchText?: (row: T) => string;
  filters?: DataTableFilter[];
  activeFilter?: string;
  onFilterChange?: (id: string) => void;
  /** If provided, renders a 1-click CSV export button with this filename (e.g. "customers.csv"). */
  exportFilename?: string;
  pageSize?: number;
  emptyIcon?: ReactNode;
  emptyTitle?: string;
  emptyText?: string;
  emptyAction?: ReactNode;
  toolbarRight?: ReactNode;
  onRowClick?: (row: T) => void;
}) {
  const [internalQuery, setInternalQuery] = useState("");
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);

  const query = searchValue !== undefined ? searchValue : internalQuery;
  const setQuery = (v: string) => {
    setPage(1);
    if (onSearchChange) onSearchChange(v);
    else setInternalQuery(v);
  };

  const filtered = useMemo(() => {
    if (!query.trim() || !searchText) return rows;
    const tokens = query.trim().toLowerCase().split(/\s+/);
    return rows.filter((r) => {
      const text = searchText(r).toLowerCase();
      return tokens.every((t) => text.includes(t));
    });
  }, [rows, query, searchText]);

  const sorted = useMemo(() => {
    if (!sortKey) return filtered;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortBy) return filtered;
    const getVal = col.sortBy;
    return [...filtered].sort((a, b) => {
      const av = getVal(a);
      const bv = getVal(b);
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      const an = av instanceof Date ? av.getTime() : av;
      const bn = bv instanceof Date ? bv.getTime() : bv;
      let cmp = 0;
      if (typeof an === "number" && typeof bn === "number") cmp = an - bn;
      else cmp = String(an).localeCompare(String(bn), undefined, { numeric: true, sensitivity: "base" });
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [filtered, sortKey, sortDir, columns]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return sorted.slice(start, start + pageSize);
  }, [sorted, safePage, pageSize]);

  function toggleSort(key: string) {
    setPage(1);
    if (sortKey !== key) {
      setSortKey(key);
      setSortDir("asc");
    } else if (sortDir === "asc") {
      setSortDir("desc");
    } else {
      setSortKey(null);
    }
  }

  function handleExportCsv() {
    if (!exportFilename) return;
    const exportCols = columns.filter((c) => c.csvValue);
    const cols = exportCols.length ? exportCols : columns;
    const header = cols.map((c) => escapeCsvCell(c.header)).join(",");
    const body = sorted.map((row) =>
      cols
        .map((c) => {
          const v = c.csvValue ? c.csvValue(row) : c.sortBy ? String(c.sortBy(row) ?? "") : "";
          return escapeCsvCell(v);
        })
        .join(","),
    );
    const csv = [header, ...body].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = exportFilename.endsWith(".csv") ? exportFilename : `${exportFilename}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const alignCls = (align?: "left" | "right" | "center") =>
    align === "right" ? "text-right" : align === "center" ? "text-center" : "text-left";

  return (
    <Card className="overflow-hidden">
      {/* Toolbar */}
      {(searchable || (filters && filters.length > 0) || exportFilename || toolbarRight) && (
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4">
          <div className="flex flex-wrap items-center gap-2.5">
            {searchable && (
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="pl-9 pr-8"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
            )}
            <div className="flex items-center gap-2">
              {toolbarRight}
              {exportFilename && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={sorted.length === 0}
                  onClick={handleExportCsv}
                >
                  <Download className="size-3.5" /> Export CSV
                </Button>
              )}
            </div>
          </div>

          {filters && filters.length > 0 && onFilterChange && (
            <div className="flex flex-wrap gap-1.5">
              {filters.map((f) => {
                const active = (activeFilter ?? "") === f.id;
                return (
                  <button
                    key={f.id || "all"}
                    type="button"
                    onClick={() => {
                      setPage(1);
                      onFilterChange(f.id);
                    }}
                    className={cx(
                      "rounded-full border px-3 py-1 text-xs font-semibold transition cursor-pointer",
                      active ? "border-ink-900 bg-ink-900 text-white" : "border-slate-200 text-slate-600 hover:border-slate-300",
                    )}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Body */}
      {loading ? (
        <div className="space-y-3 p-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      ) : paged.length === 0 ? (
        <EmptyState
          icon={emptyIcon ?? <Search className="size-6" />}
          title={emptyTitle}
          text={emptyText}
          action={emptyAction}
        />
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {columns.map((col) => (
                    <th key={col.key} className={cx("px-4 py-3 whitespace-nowrap", alignCls(col.align), col.className)}>
                      {col.sortBy ? (
                        <button
                          type="button"
                          onClick={() => toggleSort(col.key)}
                          className={cx(
                            "inline-flex items-center gap-1 font-bold uppercase tracking-wider hover:text-slate-900 cursor-pointer",
                            col.align === "right" && "flex-row-reverse",
                          )}
                        >
                          <span>{col.header}</span>
                          {sortKey === col.key ? (
                            sortDir === "asc" ? (
                              <ArrowUp className="size-3.5 text-brand-600" />
                            ) : (
                              <ArrowDown className="size-3.5 text-brand-600" />
                            )
                          ) : (
                            <ArrowUpDown className="size-3 opacity-50" />
                          )}
                        </button>
                      ) : (
                        col.header
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paged.map((row) => (
                  <tr
                    key={rowKey(row)}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={cx(
                      "transition hover:bg-slate-50/70",
                      onRowClick && "cursor-pointer",
                    )}
                  >
                    {columns.map((col) => (
                      <td key={col.key} className={cx("px-4 py-3 align-middle", alignCls(col.align), col.className)}>
                        {col.render(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
            <span>
              Showing <strong className="text-slate-800">{(safePage - 1) * pageSize + 1}</strong>–
              <strong className="text-slate-800">{Math.min(safePage * pageSize, sorted.length)}</strong> of{" "}
              <strong className="text-slate-800">{sorted.length}</strong>
            </span>
            {totalPages > 1 && (
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="size-3.5" /> Prev
                </Button>
                <span className="px-2 font-semibold text-slate-700">
                  {safePage} / {totalPages}
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next <ChevronRight className="size-3.5" />
                </Button>
              </div>
            )}
          </div>
        </>
      )}
    </Card>
  );
}
