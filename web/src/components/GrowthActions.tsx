import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, ChevronRight, Circle, Mic, Send, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { aiHref, type AiTab } from "../lib/features";
import type { GrowthActionT } from "../lib/types";
import { tr } from "../lib/i18n";
import { Button, Modal, cx } from "./ui";

export function useGrowth() {
  return useQuery({ queryKey: ["ai-growth"], queryFn: () => api<{ actions: GrowthActionT[]; done: number }>("/ai/growth"), refetchInterval: 60_000 });
}

/** The sheet with this week's 10 marketing goals. */
export function GrowthActionsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const { data } = useGrowth();
  if (!data) return null;
  const total = data.actions.length;
  const go = (tab: string) => {
    onClose();
    navigate(tab === "campaign" ? "/marketing" : aiHref(tab as AiTab));
  };
  return (
    <Modal open={open} onClose={onClose} title={tr("This week: {a}/{b} done", { a: data.done, b: total })}>
      <div className="mb-4 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={data.done} aria-valuemax={total} aria-label={tr("Weekly growth actions")}>
        <div className="bg-brand-gradient h-full rounded-full" style={{ width: `${(data.done / total) * 100}%` }} />
      </div>
      <ul className="space-y-2">
        {data.actions.map((a) => (
          <li key={a.key}>
            <button
              onClick={() => go(a.tab)}
              className={cx("flex w-full items-start gap-3 rounded-xl border p-3 text-left transition", a.done ? "border-emerald-100 bg-emerald-50/50" : "border-slate-200 hover:border-brand-200 hover:bg-brand-50/40")}
            >
              {a.done ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" aria-label={tr("Done")} /> : <Circle className="mt-0.5 size-5 shrink-0 text-slate-300" aria-label={tr("To do")} />}
              <span className="min-w-0 flex-1">
                <span className={cx("block text-sm font-semibold", a.done && "text-slate-500 line-through")}>{tr(a.title)}</span>
                <span className="block text-xs text-slate-500">{tr(a.why)}</span>
              </span>
              <span className="shrink-0 text-xs font-semibold text-slate-500">
                {a.progress}/{a.target}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-center text-xs text-slate-400">{tr("Goals reset every Monday")}</p>
    </Modal>
  );
}

/** Sticky bottom bar on Home: big "Growth action" pill + mic to ask Depioro AI by voice. */
export function GrowthActionsBar() {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const { data } = useGrowth();
  if (!data) return null;
  const total = data.actions.length;
  const next = data.actions.find((a) => !a.done);
  return (
    <>
      <div className="pointer-events-none sticky bottom-20 z-20 mt-6 flex items-center justify-center gap-2 lg:bottom-6">
        <button
          onClick={() => setOpen(true)}
          className="bg-night-gradient pointer-events-auto flex min-w-0 max-w-md flex-1 items-center gap-2 rounded-full py-2 pl-2 pr-3 text-left text-white shadow-xl ring-1 ring-white/10 transition hover:scale-[1.01] min-[360px]:gap-3 min-[360px]:pr-4"
          aria-label={tr("Growth actions: {a} of {b} done this week", { a: data.done, b: total })}
        >
          <span className="bg-brand-gradient flex size-9 shrink-0 items-center justify-center rounded-full text-ink-900 min-[360px]:size-10">
            <Zap className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline gap-1 whitespace-nowrap text-sm font-bold">
              <span className="truncate">{tr("Growth action")}</span>
              <span className="shrink-0 text-teal-accent">
                {data.done}/{total}
              </span>
            </span>
            <span className="block truncate text-[11px] text-white/65">{next ? tr("Next: {t}", { t: tr(next.title) }) : tr("All done this week 🎉")}</span>
          </span>
          <ChevronRight className="hidden size-4 shrink-0 text-white/60 min-[360px]:block" />
        </button>
        <button
          onClick={() => setAsking(true)}
          className="bg-brand-gradient pointer-events-auto flex size-12 shrink-0 items-center justify-center rounded-full text-ink-900 shadow-xl ring-4 ring-white transition hover:scale-105 min-[360px]:size-14"
          aria-label={tr("Ask Depioro AI by voice")}
          title={tr("Ask Depioro AI by voice")}
        >
          <Mic className="size-6" />
        </button>
      </div>
      <GrowthActionsModal open={open} onClose={() => setOpen(false)} />
      {asking && <VoiceAsk onClose={() => setAsking(false)} />}
    </>
  );
}

// ---------------------------------------------------------------- voice question → AI assistant

interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
}

const speechApi = () => {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

/** Listens in Hindi/Hinglish (the browser's speech service), then opens the AI assistant with the question. */
function VoiceAsk({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const supported = Boolean(speechApi());

  const ask = (q: string) => {
    const question = q.trim();
    if (!question) return;
    rec.current?.abort();
    onClose();
    navigate(aiHref("assistant"), { state: { ask: question } });
  };

  const listen = () => {
    const Api = speechApi();
    if (!Api) return;
    setError(null);
    const r = new Api();
    r.lang = "hi-IN";
    r.interimResults = true;
    r.continuous = false;
    let finalText = "";
    r.onresult = (e) => {
      const parts = Array.from(e.results);
      finalText = parts.map((p) => p[0].transcript).join(" ");
      setText(finalText);
    };
    r.onerror = (e) => setError(e.error === "not-allowed" ? tr("Microphone permission is blocked. Allow it in the browser, or type your question.") : tr("Couldn't hear that. Try again or type."));
    r.onend = () => {
      setListening(false);
      if (finalText.trim()) ask(finalText);
    };
    rec.current = r;
    setListening(true);
    r.start();
  };

  useEffect(() => {
    if (supported) listen();
    return () => rec.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Modal open onClose={onClose} title={tr("Ask Depioro AI")}>
      <div className="flex flex-col items-center gap-3 py-2 text-center">
        <button
          onClick={() => (listening ? rec.current?.stop() : listen())}
          disabled={!supported}
          className={cx("flex size-20 items-center justify-center rounded-full text-white transition", listening ? "mic-pulse bg-red-500" : "bg-brand-gradient text-ink-900", !supported && "opacity-40")}
          aria-label={listening ? tr("Stop listening") : tr("Start listening")}
        >
          <Mic className="size-8" />
        </button>
        <p className="text-sm font-semibold">{!supported ? tr("Voice isn't supported in this browser. Type your question below.") : listening ? tr("Listening… bolo (Hindi ya English)") : tr("Tap the mic and speak")}</p>
        {error && <p className="text-xs text-red-600">{error}</p>}
        <p className="text-xs text-slate-500">{tr("Example: “Is hafte Google par zyada customers kaise laaun?”")}</p>
      </div>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          ask(text);
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={tr("Ya yahan likho…")}
          className="min-w-0 flex-1 rounded-full border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
        />
        <Button type="submit" disabled={!text.trim()}>
          <Send className="size-4" /> {tr("Ask")}
        </Button>
      </form>
    </Modal>
  );
}
