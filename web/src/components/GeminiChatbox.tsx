import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Maximize2, Megaphone, Mic, MicOff, Minus, Send, Sparkles, Square, Trash2, Volume2, VolumeX, Wand2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, del, post } from "../lib/api";
import { useAuth, useBusiness } from "../lib/auth";
import { aiHref } from "../lib/features";
import { tr } from "../lib/i18n";
import type { AiChatMessage, AiStatus } from "../lib/types";
import { Button, cx, errorText, useToast } from "./ui";

interface ChatResult {
  message: AiChatMessage;
  campaign: { name: string; message: string; audience: "ALL" | "DUE" } | null;
  post: { occasion: string; kind: string } | null;
}

const SOUND_KEY = "depioro_ai_sound";
const QUICK_PROMPTS = [
  "Agle festival ka post banao",
  "Google par customers kaise badhaun?",
  "Weekend offer WhatsApp message likho",
];

type SpeechRecognitionInstance = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function getSpeechRecognition(): (new () => SpeechRecognitionInstance) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function playChime(kind: "send" | "receive") {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    const now = ctx.currentTime;
    if (kind === "send") {
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.08);
    } else {
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.12);
    }
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
    setTimeout(() => void ctx.close().catch(() => {}), 250);
  } catch {
    /* audio context blocked or unavailable */
  }
}

export function GeminiChatbox() {
  const business = useBusiness();
  const { user } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [soundOn, setSoundOn] = useState(() => {
    try {
      return localStorage.getItem(SOUND_KEY) !== "false";
    } catch {
      return true;
    }
  });
  const [text, setText] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [actions, setActions] = useState<Record<string, Pick<ChatResult, "campaign" | "post">>>({});
  const bottomRef = useRef<HTMLDivElement>(null);
  const recRef = useRef<SpeechRecognitionInstance | null>(null);

  const statusQ = useQuery({
    queryKey: ["ai-status", business.id],
    queryFn: () => api<AiStatus>("/ai/status"),
    enabled: open,
  });

  const historyQ = useQuery({
    queryKey: ["ai-chat"],
    queryFn: () => api<AiChatMessage[]>("/ai/chat"),
    enabled: open,
  });

  function toggleSound() {
    const next = !soundOn;
    setSoundOn(next);
    try {
      localStorage.setItem(SOUND_KEY, String(next));
    } catch {
      /* ignore */
    }
    if (!next && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
    }
  }

  function stopSpeaking() {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingId(null);
  }

  function speakText(msgId: string, content: string) {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const clean = content.replace(/[*_`#]/g, "").trim();
    if (!clean) return;
    const utter = new SpeechSynthesisUtterance(clean);
    const voices = window.speechSynthesis.getVoices();
    const preferred =
      voices.find((v) => v.lang === (business.aiLanguage === "hindi" ? "hi-IN" : "en-IN")) ??
      voices.find((v) => v.lang.startsWith("en-")) ??
      voices[0];
    if (preferred) utter.voice = preferred;
    utter.lang = business.aiLanguage === "hindi" ? "hi-IN" : "en-IN";
    utter.rate = 1.02;
    utter.onstart = () => setSpeakingId(msgId);
    utter.onend = () => setSpeakingId((cur) => (cur === msgId ? null : cur));
    utter.onerror = () => setSpeakingId((cur) => (cur === msgId ? null : cur));
    window.speechSynthesis.speak(utter);
  }

  const send = useMutation({
    mutationFn: (message: string) => post<ChatResult>("/ai/chat", { message }),
    onMutate: (m) => {
      setPending(m);
      if (soundOn) playChime("send");
    },
    onSuccess: (r) => {
      if (r.campaign || r.post) {
        setActions((a) => ({ ...a, [r.message.id]: { campaign: r.campaign, post: r.post } }));
      }
      qc.invalidateQueries({ queryKey: ["ai-chat"] });
      if (soundOn) {
        playChime("receive");
        speakText(r.message.id, r.message.content);
      }
    },
    onError: (e) => toast(errorText(e), "error"),
    onSettled: () => setPending(null),
  });

  const clear = useMutation({
    mutationFn: () => del("/ai/chat"),
    onSuccess: () => {
      stopSpeaking();
      qc.invalidateQueries({ queryKey: ["ai-chat"] });
    },
  });

  const createCampaign = useMutation({
    mutationFn: (c: NonNullable<ChatResult["campaign"]>) => post("/campaigns", { ...c, channel: "WHATSAPP" }),
    onSuccess: () => {
      toast(tr("Campaign saved as draft. Review and send it in Marketing."));
      setOpen(false);
      navigate("/marketing");
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  useEffect(() => {
    if (open) void bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [open, historyQ.data, pending]);

  useEffect(() => () => stopSpeaking(), []);

  function submit(m: string) {
    const msg = m.trim();
    if (!msg || send.isPending) return;
    setText("");
    send.mutate(msg);
  }

  function toggleVoiceInput() {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    const Rec = getSpeechRecognition();
    if (!Rec) {
      toast("Voice input is not supported in this browser. Try Chrome or Safari.", "error");
      return;
    }
    const rec = new Rec();
    rec.lang = business.aiLanguage === "hindi" ? "hi-IN" : "en-IN";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      const spoken = e.results?.[0]?.[0]?.transcript?.trim();
      if (spoken) submit(spoken);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  }

  const messages = historyQ.data ?? [];
  const mode = statusQ.data?.mode ?? "mock";

  return (
    <div className="no-print fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-3 z-40 lg:bottom-5 lg:right-5">
      {!open ? (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setMinimized(false);
          }}
          className="bg-brand-gradient relative flex size-11 items-center justify-center gap-1.5 rounded-full text-xs font-bold text-white shadow-lg ring-2 ring-white/80 transition hover:brightness-105 sm:h-10 sm:w-auto sm:px-3.5"
          aria-label="Open DEPIORO AI Gemini chatbox"
          title="DEPIORO AI Gemini"
        >
          <Sparkles className="size-4 shrink-0" />
          <span className="hidden sm:inline">AI Gemini</span>
          {soundOn && <Volume2 className="hidden size-3.5 opacity-85 sm:inline" />}
        </button>
      ) : minimized ? (
        <div className="bg-night-gradient flex items-center gap-1.5 rounded-full px-3 py-1.5 text-white shadow-xl ring-2 ring-brand-500/30">
          <Sparkles className="size-3.5 text-teal-accent" />
          <span className="text-xs font-bold">AI Gemini</span>
          <button
            type="button"
            onClick={() => setMinimized(false)}
            className="rounded-full p-1 text-white/80 hover:bg-white/15 hover:text-white"
            title="Expand chatbox"
            aria-label="Expand chatbox"
          >
            <Maximize2 className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              stopSpeaking();
              setOpen(false);
              setMinimized(false);
            }}
            className="rounded-full p-1 text-white/80 hover:bg-white/15 hover:text-white"
            title="Close chatbox"
            aria-label="Close chatbox"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : (
        <div className="flex h-[480px] max-h-[calc(100dvh-10rem)] w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl sm:h-[520px] sm:max-h-[calc(100dvh-6rem)] sm:w-[380px]">
          {/* Header */}
          <div className="bg-night-gradient flex items-center gap-2 px-4 py-3 text-white">
            <div className="bg-brand-gradient flex size-9 shrink-0 items-center justify-center rounded-full">
              <Sparkles className="size-4 text-white" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p className="truncate text-sm font-bold">DEPIORO AI Gemini</p>
                <span
                  className={cx(
                    "rounded-full px-1.5 py-0.5 text-[10px] font-bold uppercase",
                    mode !== "mock" ? "bg-emerald-400/20 text-emerald-200" : "bg-white/15 text-white/80",
                  )}
                >
                  {mode === "hybrid" ? "Hybrid" : mode === "gemini" ? "Gemini" : mode === "claude" ? "Claude" : "Test"}
                </span>
              </div>
              <p className="truncate text-[11px] text-white/75">
                {soundOn ? "Voice & Sound ON" : "Sound Muted"} · {business.name}
              </p>
            </div>
            <button
              type="button"
              onClick={toggleSound}
              className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white"
              title={soundOn ? "Mute voice & sound" : "Enable voice & sound"}
              aria-label={soundOn ? "Mute voice & sound" : "Enable voice & sound"}
            >
              {soundOn ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
            </button>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => confirm(tr("Clear the chat?")) && clear.mutate()}
                className="rounded-lg p-1.5 text-white/75 hover:bg-white/15 hover:text-white"
                title={tr("Clear chat")}
                aria-label={tr("Clear chat")}
              >
                <Trash2 className="size-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setMinimized(true)}
              className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white"
              title="Minimize chatbox"
              aria-label="Minimize chatbox"
            >
              <Minus className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                setOpen(false);
                setMinimized(false);
              }}
              className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white"
              title="Close chatbox"
              aria-label="Close chatbox"
            >
              <X className="size-4" />
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 space-y-3 overflow-y-auto bg-[#F6F7FB] p-3.5">
            {messages.length === 0 && !pending ? (
              <div className="flex h-full flex-col items-center justify-center px-4 text-center">
                <div className="bg-brand-gradient mb-3 flex size-12 items-center justify-center rounded-2xl text-white shadow-md">
                  <Sparkles className="size-6" />
                </div>
                <p className="text-sm font-bold text-slate-900">
                  Namaste{user?.name ? ` ${user.name.split(" ")[0]}` : ""}! Main DEPIORO AI Gemini hoon.
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Mic dabakar bolein ya type karein — main aapke business ke liye posts, offers aur growth ideas dunga aur bolkar sunaunga.
                </p>
              </div>
            ) : (
              messages.map((m) => (
                <div key={m.id} className={cx("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                  <div
                    className={cx(
                      "max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-xs",
                      m.role === "user" ? "rounded-br-md bg-brand-600 text-white" : "rounded-bl-md border border-slate-200/80 bg-white text-slate-800",
                    )}
                  >
                    <p className="whitespace-pre-line">{m.content}</p>
                    {m.role === "assistant" && (
                      <div className="mt-1.5 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => (speakingId === m.id ? stopSpeaking() : speakText(m.id, m.content))}
                          className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-brand-50 hover:text-brand-700"
                        >
                          {speakingId === m.id ? (
                            <>
                              <Square className="size-2.5 fill-current" /> Stop
                            </>
                          ) : (
                            <>
                              <Volume2 className="size-3" /> Listen
                            </>
                          )}
                        </button>
                      </div>
                    )}
                    {actions[m.id]?.campaign && (
                      <div className="mt-2 rounded-xl bg-brand-50/70 p-2 text-slate-700">
                        <p className="text-[11px] font-semibold text-brand-700">WhatsApp draft</p>
                        <p className="mt-0.5 whitespace-pre-line text-[11px]">{actions[m.id].campaign!.message}</p>
                        <Button size="sm" className="mt-1.5" onClick={() => createCampaign.mutate(actions[m.id].campaign!)} loading={createCampaign.isPending}>
                          <Megaphone className="size-3" /> Create campaign
                        </Button>
                      </div>
                    )}
                    {actions[m.id]?.post && (
                      <Button
                        size="sm"
                        className="mt-2"
                        onClick={() => {
                          setOpen(false);
                          navigate(aiHref("posts", `occasion=${encodeURIComponent(actions[m.id].post!.occasion)}&kind=${actions[m.id].post!.kind}`));
                        }}
                      >
                        <Wand2 className="size-3" /> Create post: {actions[m.id].post!.occasion}
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
            {pending && (
              <>
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-md bg-brand-600 px-3.5 py-2 text-xs text-white">{pending}</div>
                </div>
                <div className="flex justify-start">
                  <div className="rounded-2xl rounded-bl-md border border-slate-200/80 bg-white px-3.5 py-2.5 text-xs text-slate-500">
                    <span className="inline-flex gap-1">
                      <span className="size-1.5 animate-bounce rounded-full bg-brand-500" />
                      <span className="size-1.5 animate-bounce rounded-full bg-brand-500 [animation-delay:150ms]" />
                      <span className="size-1.5 animate-bounce rounded-full bg-brand-500 [animation-delay:300ms]" />
                    </span>
                  </div>
                </div>
              </>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Quick prompts & Input */}
          <div className="border-t border-slate-100 bg-white p-2.5">
            <div className="mb-2 flex gap-1.5 overflow-x-auto pb-0.5">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => submit(q)}
                  disabled={send.isPending}
                  className="shrink-0 rounded-full border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-brand-500 hover:text-brand-700 disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submit(text);
              }}
              className="flex items-center gap-1.5"
            >
              <button
                type="button"
                onClick={toggleVoiceInput}
                className={cx(
                  "flex size-9 shrink-0 items-center justify-center rounded-full border transition",
                  listening ? "animate-pulse border-red-300 bg-red-50 text-red-600" : "border-slate-200 text-slate-600 hover:bg-slate-100",
                )}
                title={listening ? "Stop listening" : "Speak to DEPIORO AI Gemini"}
                aria-label={listening ? "Stop listening" : "Speak to DEPIORO AI Gemini"}
              >
                {listening ? <MicOff className="size-4" /> : <Mic className="size-4" />}
              </button>
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={1000}
                placeholder={listening ? "Sun raha hoon..." : "DEPIORO AI Gemini se poochhiye..."}
                className="min-w-0 flex-1 rounded-full border border-slate-200 px-3.5 py-2 text-xs focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
              />
              <Button type="submit" size="sm" disabled={!text.trim()} loading={send.isPending} aria-label="Send">
                <Send className="size-3.5" />
              </Button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
