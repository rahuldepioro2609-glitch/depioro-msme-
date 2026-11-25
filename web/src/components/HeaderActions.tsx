import { useQuery } from "@tanstack/react-query";
import { Bell, ChevronDown, ChevronRight, CircleHelp, Clock, Link2, MessageSquareReply, ShoppingBag, Sparkles } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useBusiness } from "../lib/auth";
import { aiHref } from "../lib/features";
import type { AgentState } from "../lib/types";
import { tr } from "../lib/i18n";
import { Button, Modal, cx } from "./ui";

interface Note {
  key: string;
  icon: React.ElementType;
  tone: string;
  title: string;
  text: string;
  to: string;
}

/** Things waiting for the owner: reviews to reply, posts to approve, new orders, missing connections. */
function useNotifications(): Note[] {
  const b = useBusiness();
  const { data: overview } = useQuery({ queryKey: ["ai-overview"], queryFn: () => api<{ reviews: { pending: number } }>("/ai/overview"), refetchInterval: 60_000 });
  const { data: agent } = useQuery({ queryKey: ["ai-agent"], queryFn: () => api<AgentState>("/ai/agent"), refetchInterval: 60_000 });
  const { data: orders } = useQuery({ queryKey: ["orders", "NEW"], queryFn: () => api<unknown[]>("/orders?status=NEW"), refetchInterval: 60_000 });
  const notes: Note[] = [];
  const reviews = overview?.reviews.pending ?? 0;
  if (reviews > 0)
    notes.push({ key: "reviews", icon: MessageSquareReply, tone: "bg-amber-50 text-amber-700", title: tr(reviews > 1 ? "{n} reviews waiting for a reply" : "{n} review waiting for a reply", { n: reviews }), text: tr("Replying quickly improves your Google ranking"), to: aiHref("reviews") });
  const posts = agent?.pendingCount ?? 0;
  if (posts > 0)
    notes.push({ key: "posts", icon: Clock, tone: "bg-blue-50 text-blue-700", title: tr(posts > 1 ? "{n} posts pending for approval" : "{n} post pending for approval", { n: posts }), text: tr("Accept or reject before they go out"), to: aiHref("posts") });
  const newOrders = orders?.length ?? 0;
  if (newOrders > 0)
    notes.push({ key: "orders", icon: ShoppingBag, tone: "bg-emerald-50 text-emerald-700", title: tr(newOrders > 1 ? "{n} new website orders" : "{n} new website order", { n: newOrders }), text: tr("Confirm them on WhatsApp"), to: "/orders" });
  if (!b.gbpConnected)
    notes.push({ key: "google", icon: Link2, tone: "bg-red-50 text-red-700", title: tr("Google Business Profile not connected"), text: tr("Connect it so AI can reply to reviews and post on Google"), to: aiHref("settings") });
  return notes;
}

export function NotificationsButton({ dark }: { dark?: boolean }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const notes = useNotifications();
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className={cx("relative flex size-9 shrink-0 items-center justify-center rounded-full transition", dark ? "bg-white/10 text-white hover:bg-white/20" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50")}
        aria-label={notes.length ? tr("Notifications: {n} new", { n: notes.length }) : tr("Notifications")}
      >
        <Bell className="size-[18px]" />
        {notes.length > 0 && (
          <span className={cx("absolute -right-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-4 text-white ring-2", dark ? "ring-night" : "ring-white")}>{notes.length}</span>
        )}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={tr("Notifications")}>
        {notes.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">{tr("You're all caught up ✅")}</p>
        ) : (
          <ul className="space-y-2">
            {notes.map((n) => (
              <li key={n.key}>
                <button
                  onClick={() => {
                    setOpen(false);
                    navigate(n.to);
                  }}
                  className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 p-3 text-left hover:bg-slate-50"
                >
                  <span className={cx("flex size-10 shrink-0 items-center justify-center rounded-full", n.tone)}>
                    <n.icon className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{n.title}</span>
                    <span className="block text-xs text-slate-500">{n.text}</span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-slate-400" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </>
  );
}

const FAQ = [
  { q: tr("Marketing score kya hai?"), a: tr("Ye aapke Google profile ki health hai: photos, reviews, replies, posts, timing aur details. 75 se upar matlab Good. 'Improve marketing score' par jaake har kami theek kijiye.") },
  { q: tr("AI post kaise kaam karta hai?"), a: tr("Depioro AI har din ke liye ek post (festival, offer ya tip) plan karta hai. Aap Accept ya Reject karein. Reject karne par AI naya post bana deta hai. Agar aapne kuch nahi kiya, to post time se 2 ghante pehle khud approve ho jata hai.") },
  { q: tr("Google Business Profile kaise connect karein?"), a: tr("Settings → Google Business Profile → 'Connect Google'. Wahi Google account chuniye jisse aapka business profile manage hota hai.") },
  { q: tr("Facebook / Instagram kaise jodein?"), a: tr("Settings mein apna Facebook Page aur Instagram business account connect kijiye. Uske baad AI posts dono par apne aap jayenge.") },
  { q: tr("Reviews ka reply kaun karta hai?"), a: tr("AI aapki bhasha mein reply likhta hai. Aap edit karke bhej sakte hain, ya Settings mein 4-5 star reviews ke liye auto-reply on kar sakte hain.") },
];

export function HelpButton({ dark }: { dark?: boolean }) {
  const [open, setOpen] = useState(false);
  const [faq, setFaq] = useState<number | null>(0);
  const navigate = useNavigate();
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label={tr("Help")}
        className={cx(
          "flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full text-sm font-semibold transition",
          // on very narrow phones only the icon shows, so the business name keeps its room
          dark ? "w-9 bg-white/10 text-white hover:bg-white/20 min-[360px]:w-auto min-[360px]:px-3" : "border border-slate-200 bg-white px-3 text-slate-700 hover:bg-slate-50",
        )}
      >
        <CircleHelp className="size-4" />
        <span className={cx(dark && "hidden min-[360px]:inline")}>{tr("Help")}</span>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={tr("Help")}>
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200">
          {FAQ.map((f, i) => (
            <li key={f.q}>
              <button onClick={() => setFaq(faq === i ? null : i)} className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold hover:bg-slate-50" aria-expanded={faq === i}>
                <span className="flex-1">{f.q}</span>
                <ChevronDown className={cx("size-4 text-slate-400 transition", faq === i && "rotate-180")} />
              </button>
              {faq === i && <p className="px-4 pb-3 text-sm text-slate-600">{f.a}</p>}
            </li>
          ))}
        </ul>
        <Button
          className="mt-4 w-full"
          onClick={() => {
            setOpen(false);
            navigate(aiHref("assistant"));
          }}
        >
          <Sparkles className="size-4" /> {tr("Ask Depioro AI anything")}
        </Button>
      </Modal>
    </>
  );
}
