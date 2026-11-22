import { Router } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { biz } from "../lib/auth.js";
import { encrypt } from "../lib/crypto.js";
import { HttpError } from "../lib/http.js";
import { authUrl, exchangeCode, forgetToken, gbpConfigured, gbpConnected, listLocations, redirectUri, revoke } from "../providers/googleBusiness.js";
import { decrypt } from "../lib/crypto.js";

/** OAuth callback from Google (no Depioro login: the signed `state` identifies the business). */
export const googlePublicRouter = Router();

googlePublicRouter.get("/oauth/callback", async (req, res) => {
  const back = (q: string) => res.redirect(`${config.webUrl}/ai?tab=settings&${q}`);
  const { code, state, error } = req.query as Record<string, string | undefined>;
  if (error) return back(`google=error&reason=${encodeURIComponent(error)}`);
  let bid: string;
  try {
    const payload = jwt.verify(String(state), config.jwtSecret) as { bid: string; p: string };
    if (payload.p !== "gbp") throw new Error("wrong state");
    bid = payload.bid;
  } catch {
    return back("google=error&reason=expired");
  }
  try {
    const tokens = await exchangeCode(String(code));
    if (!tokens.refresh_token) return back("google=error&reason=no_refresh_token");
    await prisma.business.update({
      where: { id: bid },
      data: { gbpRefreshToken: encrypt(tokens.refresh_token), gbpAccount: null, gbpLocation: null, gbpLocationTitle: null, gbpConnectedAt: new Date() },
    });
    forgetToken(bid);
    back("google=connected");
  } catch (e) {
    console.error("[google oauth]", e);
    back(`google=error&reason=${encodeURIComponent((e as Error).message.slice(0, 120))}`);
  }
});

/** Logged-in endpoints to connect / pick a location / disconnect. */
export const googleRouter = Router();

googleRouter.get("/status", (req, res) => {
  const b = biz(req);
  res.json({
    configured: gbpConfigured(),
    signedIn: Boolean(b.gbpRefreshToken),
    connected: gbpConnected(b),
    location: b.gbpLocation ? { name: b.gbpLocation, title: b.gbpLocationTitle } : null,
    connectedAt: b.gbpConnectedAt,
    redirectUri: redirectUri(),
  });
});

googleRouter.post("/connect", (req, res) => {
  const b = biz(req);
  if (!gbpConfigured()) throw new HttpError(400, "Google sign-in is not set up on the server yet (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).");
  const state = jwt.sign({ bid: b.id, p: "gbp" }, config.jwtSecret, { expiresIn: "15m" });
  res.json({ url: authUrl(state) });
});

googleRouter.get("/locations", async (req, res) => {
  const b = biz(req);
  if (!b.gbpRefreshToken) throw new HttpError(400, "Connect your Google account first");
  res.json(await listLocations(b));
});

googleRouter.post("/location", async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      account: z.string().regex(/^accounts\/[\w-]+$/),
      location: z.string().regex(/^locations\/[\w-]+$/),
      title: z.string().max(200),
      placeId: z.string().max(300).nullable().optional(),
      mapsUri: z.string().url().max(500).nullable().optional(),
    })
    .parse(req.body);
  // make sure the location really belongs to this Google account
  const mine = await listLocations(b);
  if (!mine.some((l) => l.account === body.account && l.location === body.location)) throw new HttpError(403, "This location is not in your Google account");
  await prisma.business.update({
    where: { id: b.id },
    data: {
      gbpAccount: body.account,
      gbpLocation: body.location,
      gbpLocationTitle: body.title,
      ...(body.placeId ? { googlePlaceId: body.placeId } : {}),
      ...(body.mapsUri ? { googleMapsUrl: body.mapsUri } : {}),
    },
  });
  res.json({ ok: true });
});

googleRouter.post("/disconnect", async (req, res) => {
  const b = biz(req);
  if (b.gbpRefreshToken) {
    try {
      await revoke(decrypt(b.gbpRefreshToken));
    } catch {
      /* token may already be invalid */
    }
  }
  forgetToken(b.id);
  await prisma.business.update({ where: { id: b.id }, data: { gbpRefreshToken: null, gbpAccount: null, gbpLocation: null, gbpLocationTitle: null, gbpConnectedAt: null } });
  res.json({ ok: true });
});
