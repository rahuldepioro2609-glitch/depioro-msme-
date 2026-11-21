import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, BarChart3, CalendarHeart, MessageCircle, MessageSquareReply, Search, Send, Sparkles, Star, Swords, TrendingDown, TrendingUp } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { ScoreGauge } from "../../components/ScoreGauge";
import { Badge, Button, Card, Spinner, Toggle, cx, errorText, useToast } from "../../components/ui";
import { api, post, put } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { dateIN } from "../../lib/format";
import type { AiOverview } from "../../lib/types";

export function OverviewTab() {
  const { user } = useAuth();
  const [, setParams] = useSearchParams();
  const go = (tab: string) => setParams({ tab });
  const qc = useQueryClient();
  const toast = useToast();
  const { data, isLoading } = useQuery({ queryKey: ["ai-overview"], queryFn: () => api<AiOverview>("/ai/overview") });

  const toggleReport = useMutation({
    mutationFn: (enabled: boolean) => put("/automations/DAILY_REPORT", { enabled }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ai-overview"] }),
    onError: (e) => toast(errorText(e), "error"),
  });
  const sendReport = useMutation({
    mutationFn: () => post("/ai/report/send"),
    onSuccess: () => toast("Daily report sent to your WhatsApp ✅"),
    onError: (e) => toast(errorText(e), "error"),
  });

  if (isLoading || !data) return <Spinner />;
  const g = data.google;
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <div className="space-y-4">
      {!data.placesEnabled && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          Google live data is off, so competitor and keyword results are <b>sample data</b> for trying the app. Add <code>GOOGLE_PLACES_API_KEY</code> on the server for real results.
        </p>
      )}

      <div className="bg-night-gradient overflow-hidden rounded-3xl p-5 text-white sm:p-6">
        <div className="flex flex-col items-center gap-6 md:flex-row md:items-center">
          <div className="flex-1 text-center md:text-left">
            <p className="text-sm text-white/70">
              {greet}
              {user?.name ? `, ${user.name.split(" ")[0]}` : ""} 👋
            </p>
            <h2 className="mt-1 text-2xl font-extrabold leading-tight">
              Your <span className="text-brand-gradient">Google audit score</span>
            </h2>
            <p className="mt-2 text-sm text-white/70">
              {g ? `Checked ${dateIN(g.checkedAt)}. ${g.label === "Good" ? "Great work, keep it up!" : "Follow the AI steps to rank higher on Google Maps."}` : "Check how strong your Google Maps profile is, and get an AI action plan."}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2 md:justify-start">
              <button onClick={() => go("google")} className="bg-brand-gradient inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold text-ink-900">
                {g ? "Check detailed report" : "Check my Google score"} <ArrowRight className="size-4" />
              </button>
              <button onClick={() => go("assistant")} className="inline-flex items-center gap-2 rounded-full border border-white/20 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/10">
                <Sparkles className="size-4" /> Ask Depioro AI
              </button>
            </div>
          </div>
          {g ? (
            <div className="flex flex-col items-center">
              <ScoreGauge score={g.score} dark />
              <div className="-mt-1 flex items-center gap-2">
                <Badge color={g.label === "Good" ? "green" : g.label === "Average" ? "amber" : "red"}>{g.label}</Badge>
                {g.change != null && g.change !== 0 && (
                  <span className={cx("flex items-center gap-0.5 text-xs font-semibold", g.change > 0 ? "text-emerald-300" : "text-red-300")}>
                    {g.change > 0 ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />}
                    {g.change > 0 ? "+" : ""}
                    {g.change} pts
                  </span>
                )}
              </div>
            </div>
          ) : (
            <ScoreGauge score={0} dark />
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          icon={<MessageSquareReply className="size-4" />}
          label="Replies pending"
          value={`${data.reviews.pending}/${data.reviews.total}`}
          hint={data.reviews.pending ? "Reply with AI →" : "All replied ✓"}
          onClick={() => go("reviews")}
        />
        <Tile
          icon={<Star className="size-4" />}
          label="Google rating"
          value={g?.profile.rating != null ? `${g.profile.rating} ★` : "-"}
          hint={g ? `${g.profile.reviewCount} reviews` : "Not checked yet"}
          onClick={() => go("google")}
        />
        <Tile
          icon={<Search className="size-4" />}
          label="Keywords in top 3"
          value={`${data.keywords.top3}/${data.keywords.total}`}
          hint={data.keywords.total ? "See rankings →" : "Find keywords →"}
          onClick={() => go("keywords")}
        />
        <Tile
          icon={<Swords className="size-4" />}
          label="Your rank vs competitors"
          value={data.competitors?.ratingRank ? `#${data.competitors.ratingRank} of ${data.competitors.count + 1}` : "-"}
          hint={data.competitors ? `by rating${data.competitors.sample ? " · sample" : ""}` : "Analyse competitors →"}
          onClick={() => go("competitors")}
        />
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <Card className="flex items-center gap-4 p-4">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
            <CalendarHeart className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{data.nextFestival ? `${data.nextFestival.name} ${data.nextFestival.daysLeft === 0 ? "is today" : `in ${data.nextFestival.daysLeft} days`}` : "Plan your next post"}</p>
            <p className="text-xs text-slate-500">{data.postsLast30Days} posts published in the last 30 days</p>
          </div>
          <Button size="sm" onClick={() => setParams(data.nextFestival ? { tab: "posts", occasion: data.nextFestival.name, kind: "FESTIVAL" } : { tab: "posts" })}>
            Create post
          </Button>
        </Card>
        <Card className="flex items-center gap-4 p-4">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[#25D366]/15 text-[#128C7E]">
            <MessageCircle className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Daily report on WhatsApp</p>
            <p className="text-xs text-slate-500">Every morning at {data.dailyReport.hour}:00: sales, dues, reviews, festivals</p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => sendReport.mutate()} loading={sendReport.isPending} title="Send today's report now">
              <Send className="size-3.5" />
            </Button>
            <Toggle checked={data.dailyReport.enabled} onChange={(v) => toggleReport.mutate(v)} />
          </div>
        </Card>
      </div>

      <button onClick={() => go("assistant")} className="flex w-full items-center gap-3 rounded-2xl border border-brand-100 bg-brand-50 p-4 text-left hover:bg-brand-100">
        <BarChart3 className="size-5 text-brand-700" />
        <div className="flex-1">
          <p className="text-sm font-semibold text-ink">Short on time? Ask Depioro AI</p>
          <p className="text-xs text-slate-600">"Is mahine kitni sale hui?" · "Diwali ka post banao" · "Google pe upar kaise aayein?"</p>
        </div>
        <ArrowRight className="size-4 text-brand-700" />
      </button>
    </div>
  );
}

function Tile({ icon, label, value, hint, onClick }: { icon: React.ReactNode; label: string; value: string; hint: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="rounded-2xl border border-slate-200/80 bg-white p-4 text-left shadow-sm transition hover:border-brand-200 hover:shadow">
      <div className="flex items-center gap-2 text-slate-500">
        {icon}
        <span className="text-xs font-medium">{label}</span>
      </div>
      <p className="mt-2 text-2xl font-extrabold tracking-tight text-ink">{value}</p>
      <p className="mt-0.5 text-xs font-medium text-brand-700">{hint}</p>
    </button>
  );
}
