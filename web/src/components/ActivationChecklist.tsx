import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, ChevronDown, Circle, Rocket, Sparkles, X } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useBusiness } from "../lib/auth";
import { Badge, Button, Card, Skeleton, cx } from "./ui";

interface ActivationStep {
  id: string;
  title: string;
  description: string;
  completed: boolean;
  weight: number;
  ctaLabel: string;
  href: string;
}

interface ActivationSnapshot {
  score: number;
  completedCount: number;
  totalCount: number;
  isLaunchReady: boolean;
  nextStep: ActivationStep | null;
  steps: ActivationStep[];
}

export function ActivationChecklist() {
  const business = useBusiness();
  const dismissKey = `depioro.activation.dismissed.${business.id}`;
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(dismissKey) === "1";
    } catch {
      return false;
    }
  });
  const [expanded, setExpanded] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["business-activation", business.id],
    queryFn: () => api<ActivationSnapshot>("/business/activation"),
    staleTime: 30_000,
  });

  if (dismissed && data?.isLaunchReady) return null;

  if (isLoading) {
    return (
      <Card className="p-4">
        <div className="flex items-center justify-between gap-4">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-8 w-32 rounded-full" />
        </div>
        <Skeleton className="mt-3 h-2 w-full rounded-full" />
      </Card>
    );
  }

  if (!data) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(dismissKey, "1");
    } catch {
      // ignore
    }
  };

  return (
    <Card className="overflow-hidden border-brand-100/90">
      <div className="p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <div
              className={cx(
                "flex size-10 shrink-0 items-center justify-center rounded-2xl",
                data.isLaunchReady ? "bg-emerald-50 text-emerald-600" : "bg-brand-50 text-brand-600",
              )}
            >
              {data.isLaunchReady ? <Sparkles className="size-5" /> : <Rocket className="size-5" />}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  {data.isLaunchReady ? "Your business is 100% Launch-Ready" : "Launch Readiness Checklist"}
                </h3>
                <Badge color={data.isLaunchReady ? "green" : "brand"}>
                  {data.score}% · {data.completedCount}/{data.totalCount}
                </Badge>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {data.isLaunchReady
                  ? "All core growth milestones are live. DEPIORO AI is working across your store, CRM, and marketing."
                  : data.nextStep
                    ? `Next best step: ${data.nextStep.title} (+${data.nextStep.weight}% readiness)`
                    : "Complete the steps below to unlock full AI growth automation."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {data.nextStep && (
              <Link to={data.nextStep.href}>
                <Button variant="brand" size="sm">
                  {data.nextStep.ctaLabel} <ArrowRight className="size-3.5" />
                </Button>
              </Link>
            )}
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              aria-expanded={expanded}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              <span>{expanded ? "Hide steps" : "View steps"}</span>
              <ChevronDown className={cx("size-3.5 transition", expanded && "rotate-180")} />
            </button>
            {data.isLaunchReady && (
              <button
                type="button"
                onClick={handleDismiss}
                aria-label="Dismiss checklist"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
        </div>

        {/* Progress Bar */}
        <div
          className="mt-4 h-2 w-full overflow-hidden rounded-full bg-slate-100"
          role="progressbar"
          aria-valuenow={data.score}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Launch readiness score"
        >
          <div
            className={cx(
              "h-full rounded-full transition-all duration-500",
              data.isLaunchReady ? "bg-emerald-500" : "bg-brand-gradient",
            )}
            style={{ width: `${data.score}%` }}
          />
        </div>
      </div>

      {/* Expandable Milestones */}
      {expanded && (
        <ul className="divide-y divide-slate-100 border-t border-slate-100 bg-slate-50/40">
          {data.steps.map((step) => (
            <li key={step.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
              {step.completed ? (
                <CheckCircle2 className="size-5 shrink-0 text-emerald-600" />
              ) : (
                <Circle className="size-5 shrink-0 text-slate-300" />
              )}
              <div className="min-w-0 flex-1">
                <p className={cx("text-sm font-semibold", step.completed ? "text-slate-500 line-through" : "text-slate-900")}>
                  {step.title}
                </p>
                <p className="text-xs text-slate-500">{step.description}</p>
              </div>
              {step.completed ? (
                <Badge color="green">Done</Badge>
              ) : (
                <Link to={step.href} className="shrink-0">
                  <Button variant="secondary" size="sm">
                    {step.ctaLabel} <ArrowRight className="size-3.5" />
                  </Button>
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
