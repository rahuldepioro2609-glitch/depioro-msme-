import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Code2, Copy, Download, Globe, XCircle } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, cx, useToast } from "./ui";
import { api } from "../lib/api";
import { tr } from "../lib/i18n";

interface SchemaAuditCheck {
  key: string;
  label: string;
  passed: boolean;
  tip: string;
}

interface LocalSchemaResponse {
  storeUrl: string;
  storeEnabled: boolean;
  bundle: {
    schemaType: string;
    meta: {
      title: string;
      description: string;
      canonicalUrl: string;
      ogTitle: string;
      ogDescription: string;
      ogImage: string | null;
      keywords: string[];
    };
    jsonLd: Record<string, unknown>;
    scriptTag: string;
    audit: {
      score: number;
      passedCount: number;
      totalChecks: number;
      checks: SchemaAuditCheck[];
    };
  };
}

export function LocalSchemaCard() {
  const toast = useToast();
  const [showCode, setShowCode] = useState(false);

  const { data } = useQuery({
    queryKey: ["ai-local-seo-schema"],
    queryFn: () => api<LocalSchemaResponse>("/ai/local-seo/schema"),
  });

  if (!data) return null;
  const { bundle } = data;
  const scoreColor = bundle.audit.score >= 80 ? "green" : bundle.audit.score >= 50 ? "amber" : "red";

  const copyScript = () => {
    navigator.clipboard.writeText(bundle.scriptTag);
    toast(tr("JSON-LD script copied to clipboard"), "success");
  };

  const downloadJson = () => {
    const blob = new Blob([JSON.stringify(bundle.jsonLd, null, 2)], { type: "application/ld+json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "depioro-localbusiness-schema.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card className="p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
            <Code2 className="size-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">{tr("Local Schema (JSON-LD) & Storefront SEO")}</h3>
              <Badge color="brand">@{bundle.schemaType}</Badge>
              <Badge color={scoreColor}>{bundle.audit.score}/100</Badge>
            </div>
            <p className="text-xs text-slate-500">
              {tr("Auto-injected on your Depioro storefront and ready to paste on any external website for Google Rich Results.")}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={copyScript}>
            <Copy className="size-3.5" /> {tr("Copy JSON-LD")}
          </Button>
          <Button size="sm" variant="secondary" onClick={downloadJson}>
            <Download className="size-3.5" /> {tr("Download .json")}
          </Button>
        </div>
      </div>

      {/* Live Google SERP Preview */}
      <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3.5">
        <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
          <Globe className="size-3" /> {tr("Google Search Snippet Preview")}
        </p>
        <p className="truncate text-xs text-emerald-700">{bundle.meta.canonicalUrl}</p>
        <p className="mt-0.5 text-base font-semibold text-blue-700">{bundle.meta.title}</p>
        <p className="mt-1 line-clamp-2 text-xs text-slate-600">{bundle.meta.description}</p>
        {bundle.meta.keywords.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {bundle.meta.keywords.slice(0, 6).map((k) => (
              <span key={k} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                {k}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* 10-Point Schema Readiness Checklist */}
      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="font-semibold uppercase tracking-wide text-slate-500">
            {tr("Structured Data Readiness")} ({bundle.audit.passedCount}/{bundle.audit.totalChecks})
          </span>
          <button
            type="button"
            onClick={() => setShowCode((s) => !s)}
            className="font-semibold text-brand-600 hover:underline"
          >
            {showCode ? tr("Hide JSON-LD code") : tr("Inspect JSON-LD code")}
          </button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {bundle.audit.checks.map((c) => (
            <div
              key={c.key}
              className={cx(
                "flex items-start gap-2 rounded-xl border px-3 py-2 text-xs",
                c.passed ? "border-emerald-100 bg-emerald-50/40" : "border-slate-100 bg-slate-50/70",
              )}
            >
              {c.passed ? (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
              ) : (
                <XCircle className="mt-0.5 size-4 shrink-0 text-slate-400" />
              )}
              <div className="min-w-0">
                <p className={cx("font-semibold", c.passed ? "text-emerald-900" : "text-slate-700")}>{c.label}</p>
                {!c.passed && <p className="mt-0.5 text-[11px] text-slate-500">{c.tip}</p>}
              </div>
            </div>
          ))}
        </div>
      </div>

      {showCode && (
        <pre className="mt-4 max-h-80 overflow-auto rounded-xl bg-slate-950 p-3.5 text-[11px] leading-relaxed text-emerald-300">
          {bundle.scriptTag}
        </pre>
      )}
    </Card>
  );
}
