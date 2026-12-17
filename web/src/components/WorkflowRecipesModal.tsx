import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, Pencil, Search, ShieldCheck, Sparkles, Zap } from "lucide-react";
import { useState } from "react";
import { api, post } from "../lib/api";
import { Badge, Button, Input, Modal, Select, Spinner, cx, errorText, useToast } from "./ui";
import type { BuilderWorkflowRecord } from "./WorkflowVisualBuilder";

export interface WorkflowRecipeItem {
  key: string;
  title: string;
  summary: string;
  category: string;
  verticals: string[];
  estimatedImpact: string;
  setupMinutes: number;
  triggerType: string;
  stepCount: number;
  recommendedForVertical: boolean;
  alreadyInstalled: boolean;
  healthScore: number;
  steps: Array<{ id: string; type: string; name: string }>;
}

interface RecipesResponse {
  summary: {
    totalRecipes: number;
    installedCount: number;
    recommendedCount: number;
    byCategory: Record<string, number>;
  };
  recipes: WorkflowRecipeItem[];
  categories: string[];
  languages: string[];
}

interface WorkflowRecipesModalProps {
  open: boolean;
  onClose: () => void;
  onInstalledAndEdit: (workflow: BuilderWorkflowRecord) => void;
}

const CATEGORY_LABELS: Record<string, string> = {
  ALL: "All Recipes",
  LEAD_CONVERSION: "Lead Conversion",
  REPUTATION: "Reputation",
  RETENTION: "Retention & VIP",
  REVENUE_RECOVERY: "Khata & Revenue",
  OPERATIONS: "Referrals & Ops",
};

export function WorkflowRecipesModal({
  open,
  onClose,
  onInstalledAndEdit,
}: WorkflowRecipesModalProps) {
  const qc = useQueryClient();
  const toast = useToast();

  const [category, setCategory] = useState("ALL");
  const [search, setSearch] = useState("");
  const [language, setLanguage] = useState<"HINGLISH" | "ENGLISH" | "HINDI">("HINGLISH");
  const [activateImmediately, setActivateImmediately] = useState(true);
  const [installingKey, setInstallingKey] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["workflow-recipes"],
    queryFn: () => api<RecipesResponse>("/workflows/recipes"),
    enabled: open,
  });

  const installMut = useMutation({
    mutationFn: ({
      key,
      openInBuilder,
    }: {
      key: string;
      openInBuilder: boolean;
    }) =>
      post<{ workflow: BuilderWorkflowRecord }>(`/workflows/recipes/${key}/install`, {
        language,
        activateImmediately: openInBuilder ? false : activateImmediately,
      }).then((res) => ({ ...res, openInBuilder })),
    onMutate: ({ key }) => setInstallingKey(key),
    onSettled: () => setInstallingKey(null),
    onSuccess: ({ workflow, openInBuilder }) => {
      qc.invalidateQueries({ queryKey: ["workflows"] });
      qc.invalidateQueries({ queryKey: ["workflow-recipes"] });
      if (openInBuilder) {
        toast(`Installed "${workflow.name}" as Draft — opening in Visual Builder`);
        onClose();
        onInstalledAndEdit(workflow);
      } else {
        toast(`Installed "${workflow.name}" (${workflow.status})`);
      }
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  const allRecipes = data?.recipes ?? [];
  const filtered = allRecipes.filter((r) => {
    if (category !== "ALL" && r.category !== category) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      if (!`${r.title} ${r.summary} ${r.estimatedImpact} ${r.triggerType}`.toLowerCase().includes(q)) {
        return false;
      }
    }
    return true;
  });

  return (
    <Modal open={open} onClose={onClose} title="Prebuilt Local Growth Recipes" wide>
      <div className="space-y-4">
        <p className="text-xs text-slate-500">
          Launch battle-tested Indian MSME automation journeys in one click. Every recipe comes pre-validated with personalization tokens and IST quiet-hours protection.
        </p>

        {/* Controls Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-slate-700 dark:bg-slate-800/40">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 size-3.5 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search recipes (lead, review, khata, VIP)..."
              className="pl-8"
            />
          </div>

          <Select
            value={language}
            onChange={(e) => setLanguage(e.target.value as "HINGLISH" | "ENGLISH" | "HINDI")}
            className="w-36"
          >
            <option value="HINGLISH">Hinglish Copy</option>
            <option value="ENGLISH">English Copy</option>
            <option value="HINDI">Hindi Copy</option>
          </Select>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              className="size-4 accent-brand-600"
              checked={activateImmediately}
              onChange={(e) => setActivateImmediately(e.target.checked)}
            />
            Activate on 1-click install
          </label>
        </div>

        {/* Category Filter Pills */}
        <div className="flex flex-wrap gap-1.5">
          {["ALL", ...(data?.categories ?? [])].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={cx(
                "rounded-full px-3 py-1 text-xs font-semibold transition",
                category === cat
                  ? "bg-brand-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300",
              )}
            >
              {CATEGORY_LABELS[cat] ?? cat}
            </button>
          ))}
        </div>

        {/* Recipes Grid */}
        {isLoading ? (
          <Spinner />
        ) : filtered.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">No growth recipes match your filter.</p>
        ) : (
          <div className="grid max-h-[55vh] gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
            {filtered.map((recipe) => {
              const busy = installingKey === recipe.key && installMut.isPending;
              return (
                <div
                  key={recipe.key}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge color="brand">{CATEGORY_LABELS[recipe.category] ?? recipe.category}</Badge>
                      {recipe.recommendedForVertical && (
                        <Badge color="green">
                          <Sparkles className="mr-0.5 inline size-3" /> Recommended
                        </Badge>
                      )}
                      {recipe.alreadyInstalled && (
                        <Badge color="slate">
                          <CheckCircle2 className="mr-0.5 inline size-3 text-emerald-600" /> Installed
                        </Badge>
                      )}
                    </div>

                    <h4 className="mt-2 text-sm font-bold text-slate-900 dark:text-white">{recipe.title}</h4>
                    <p className="mt-1 text-xs text-slate-500">{recipe.summary}</p>

                    <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-500">
                      <span className="text-emerald-600 dark:text-emerald-400">{recipe.estimatedImpact}</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3" /> {recipe.setupMinutes}m setup
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <ShieldCheck className="size-3 text-brand-500" /> {recipe.healthScore}/100
                      </span>
                    </div>

                    {/* Step pipeline */}
                    <div className="mt-2.5 flex flex-wrap gap-1">
                      {recipe.steps.map((st, idx) => (
                        <span
                          key={st.id}
                          className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                        >
                          {idx + 1}. {st.name}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <Button
                      size="sm"
                      className="flex-1"
                      loading={busy}
                      onClick={() => installMut.mutate({ key: recipe.key, openInBuilder: false })}
                    >
                      <Zap className="size-3.5" /> 1-Click Install
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={busy}
                      onClick={() => installMut.mutate({ key: recipe.key, openInBuilder: true })}
                    >
                      <Pencil className="size-3.5" /> Customize
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
