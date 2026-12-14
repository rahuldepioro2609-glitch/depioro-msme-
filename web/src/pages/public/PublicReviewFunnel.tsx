import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, ExternalLink, MessageSquareHeart, Star } from "lucide-react";
import { useState } from "react";
import { useParams } from "react-router-dom";
import { Button, Field, Input, Spinner, Textarea, cx, errorText } from "../../components/ui";
import { api, post } from "../../lib/api";

interface FunnelConfig {
  campaignId: string;
  campaignName: string;
  status: "ACTIVE" | "PAUSED";
  minHappyStars: number;
  customPrompt: string | null;
  thankYouMessage: string | null;
  business: {
    name: string;
    category: string | null;
    city: string | null;
    logoUrl: string | null;
    brandColor: string;
  };
}

interface FunnelSubmitResult {
  id: string;
  routeTaken: "GOOGLE_REDIRECT" | "PRIVATE_FEEDBACK";
  redirectUrl: string | null;
  thankYouMessage: string;
}

export function PublicReviewFunnelPage() {
  const { slug } = useParams();
  const [rating, setRating] = useState<number>(0);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [feedbackText, setFeedbackText] = useState("");
  const [result, setResult] = useState<FunnelSubmitResult | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["public-review-funnel", slug],
    queryFn: () => api<FunnelConfig>(`/public/review-funnel/${slug}`),
    retry: false,
  });

  const submit = useMutation({
    mutationFn: (payload: { rating: number; customerName?: string; customerPhone?: string; feedbackText?: string }) =>
      post<FunnelSubmitResult>(`/public/review-funnel/${slug}/submit`, payload),
    onSuccess: (res) => {
      setSubmitError(null);
      setResult(res);
    },
    onError: (e) => setSubmitError(errorText(e)),
  });

  if (isLoading) return <Spinner className="min-h-screen" />;
  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="max-w-sm rounded-3xl bg-white p-6 text-center shadow-lg">
          <p className="text-base font-semibold text-slate-800">Review link not found</p>
          <p className="mt-1 text-xs text-slate-500">This feedback link may have expired or been removed.</p>
        </div>
      </div>
    );
  }

  const b = data.business;
  const activeStars = hoverRating || rating;
  const isHappy = rating > 0 && rating >= data.minHappyStars;
  const isRecovery = rating > 0 && rating < data.minHappyStars;

  const handleStarSelect = (stars: number) => {
    setRating(stars);
    setSubmitError(null);
    if (stars >= data.minHappyStars && !submit.isPending && !result) {
      submit.mutate({ rating: stars });
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-xl">
        <div className="p-6 text-center text-white" style={{ background: b.brandColor || "#7657F6" }}>
          {b.logoUrl && (
            <img
              src={b.logoUrl}
              alt={b.name}
              className="mx-auto mb-3 size-14 rounded-2xl border border-white/30 bg-white object-cover p-0.5 shadow-sm"
            />
          )}
          <h1 className="text-xl font-bold">{b.name}</h1>
          <p className="mt-0.5 text-xs text-white/80">
            {[b.category, b.city].filter(Boolean).join(" · ") || "Customer Feedback"}
          </p>
        </div>

        <div className="p-6">
          {data.status !== "ACTIVE" ? (
            <div className="py-6 text-center">
              <p className="text-base font-semibold text-slate-800">Feedback paused</p>
              <p className="mt-1 text-xs text-slate-500">This campaign is not accepting responses right now.</p>
            </div>
          ) : result ? (
            <div className="space-y-4 py-2 text-center">
              <CheckCircle2 className="mx-auto size-12 text-emerald-500" />
              <p className="text-lg font-bold text-slate-900">
                {result.routeTaken === "GOOGLE_REDIRECT" ? "Thank you for the love!" : "Thank you for telling us"}
              </p>
              <p className="text-sm text-slate-600">{result.thankYouMessage}</p>
              {result.routeTaken === "GOOGLE_REDIRECT" && result.redirectUrl && (
                <a href={result.redirectUrl} target="_blank" rel="noreferrer" className="block pt-2">
                  <Button size="lg" className="w-full">
                    Post Review on Google <ExternalLink className="size-4" />
                  </Button>
                </a>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              <div className="text-center">
                <p className="text-sm font-semibold text-slate-800">
                  {data.customPrompt || `How was your experience with ${b.name}?`}
                </p>
                <p className="mt-1 text-xs text-slate-500">Tap a star to rate us</p>
              </div>

              <div className="flex justify-center gap-2" role="radiogroup" aria-label="Star rating">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    role="radio"
                    aria-checked={rating === star}
                    aria-label={`${star} star${star > 1 ? "s" : ""}`}
                    onMouseEnter={() => setHoverRating(star)}
                    onMouseLeave={() => setHoverRating(0)}
                    onClick={() => handleStarSelect(star)}
                    className="rounded-xl p-1.5 transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-brand-500"
                  >
                    <Star
                      className={cx(
                        "size-9 transition-colors",
                        star <= activeStars ? "fill-amber-400 text-amber-400" : "text-slate-300",
                      )}
                    />
                  </button>
                ))}
              </div>

              {isHappy && submit.isPending && (
                <p className="text-center text-xs font-medium text-slate-500">Preparing your Google review link…</p>
              )}

              {isRecovery && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    submit.mutate({
                      rating,
                      customerName: customerName.trim() || undefined,
                      customerPhone: customerPhone.trim() || undefined,
                      feedbackText: feedbackText.trim(),
                    });
                  }}
                  className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/50 p-4"
                >
                  <div className="flex items-start gap-2">
                    <MessageSquareHeart className="mt-0.5 size-4 shrink-0 text-amber-600" />
                    <p className="text-xs font-medium text-slate-700">
                      We're sorry we didn't earn 5 stars. Share what went wrong privately so the owner can fix it right away.
                    </p>
                  </div>

                  <Field label="What could we improve?">
                    <Textarea
                      required
                      minLength={4}
                      value={feedbackText}
                      onChange={(e) => setFeedbackText(e.target.value)}
                      placeholder="Tell us what happened..."
                      className="min-h-20 bg-white text-sm"
                    />
                  </Field>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Field label="Your name (optional)">
                      <Input
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="e.g. Rahul"
                        className="bg-white text-sm"
                      />
                    </Field>
                    <Field label="Phone (optional)">
                      <Input
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="+91..."
                        className="bg-white text-sm"
                      />
                    </Field>
                  </div>

                  {submitError && <p className="text-xs font-medium text-red-600">{submitError}</p>}

                  <Button type="submit" className="w-full" loading={submit.isPending}>
                    Send Private Feedback
                  </Button>
                </form>
              )}

              {submitError && !isRecovery && (
                <p className="text-center text-xs font-medium text-red-600">{submitError}</p>
              )}
            </div>
          )}
        </div>

        <p className="pb-4 text-center text-[10px] text-slate-400">Powered by Depioro AI</p>
      </div>
    </div>
  );
}
