import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { useBusiness } from "../lib/auth";
import { prettyPhone } from "../lib/format";
import { drawPoster, type PosterTheme } from "../lib/poster";

export interface PosterData {
  headline: string;
  subtext: string;
  badge?: string | null;
  theme: string;
}

/** Renders a post's 1080×1080 poster; the ref exposes the canvas for download/upload. */
export const PosterCanvas = forwardRef<HTMLCanvasElement | null, { post: PosterData; className?: string }>(function PosterCanvas({ post, className }, ref) {
  const business = useBusiness();
  const canvas = useRef<HTMLCanvasElement>(null);
  useImperativeHandle(ref, () => canvas.current!, []);
  useEffect(() => {
    if (!canvas.current) return;
    drawPoster(canvas.current, {
      businessName: business.name,
      headline: post.headline,
      subtext: post.subtext,
      badge: post.badge,
      footerLine1: `Call / WhatsApp: ${prettyPhone(business.phone)}`,
      footerLine2: `${location.host}/s/${business.storeSlug}`,
      theme: (["festive", "royal", "fresh", "night"].includes(post.theme) ? post.theme : "festive") as PosterTheme,
    });
  }, [post.headline, post.subtext, post.badge, post.theme, business]);
  return <canvas ref={canvas} className={className} />;
});
