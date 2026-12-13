import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { biz } from "../lib/auth.js";
import { normalizeBusinessHours } from "../lib/businessProfile.js";
import { decrypt, encrypt } from "../lib/crypto.js";
import {
  getUpcomingIndianHolidays,
  normalizeHolidayHours,
  recommendGbpCategories,
  toGbpRegularHours,
  toGbpSpecialHours,
} from "../lib/gbpHoursAndCategories.js";
import {
  computeGbpConnectionState,
  consumeGbpStateNonce,
  createGbpOAuthState,
  filterGbpLocations,
  verifyGbpOAuthState,
} from "../lib/gbpLifecycle.js";
import {
  buildLocalImportPatch,
  computeGbpProfileDrift,
  evaluateGbpCompleteness,
  IMPORTABLE_GBP_FIELDS,
  type ImportableGbpField,
} from "../lib/gbpProfileSync.js";
import { HttpError } from "../lib/http.js";
import { requireWorkspacePermission } from "../lib/rbac.js";
import { publicBusiness } from "../lib/serialize.js";
import {
  authUrl,
  exchangeCode,
  forgetToken,
  gbpConfigured,
  gbpConnected,
  getLocationProfile,
  listLocations,
  redirectUri,
  revoke,
  updateLocationHours,
  verifyGbpTokenHealth,
} from "../providers/googleBusiness.js";

/** OAuth callback from Google (no Depioro login: signed single-use `state` identifies business + actor). */
export const googlePublicRouter = Router();

googlePublicRouter.get("/oauth/callback", async (req, res) => {
  const back = (q: string) => res.redirect(`${config.webUrl}/ai?tab=settings&${q}`);
  const { code, state, error } = req.query as Record<string, string | undefined>;
  if (error) return back(`google=error&reason=${encodeURIComponent(error)}`);

  const parsed = verifyGbpOAuthState(String(state ?? ""));
  if (!parsed) return back("google=error&reason=expired");

  const fresh = await consumeGbpStateNonce(parsed.nonce);
  if (!fresh) return back("google=error&reason=replayed");

  const targetBiz = await prisma.business.findUnique({
    where: { id: parsed.bid },
    select: { id: true, archivedAt: true },
  });
  if (!targetBiz || targetBiz.archivedAt) {
    return back("google=error&reason=workspace_unavailable");
  }

  try {
    const tokens = await exchangeCode(String(code ?? ""));
    if (!tokens.refresh_token) return back("google=error&reason=no_refresh_token");
    await prisma.business.update({
      where: { id: parsed.bid },
      data: {
        gbpRefreshToken: encrypt(tokens.refresh_token),
        gbpAccount: null,
        gbpLocation: null,
        gbpLocationTitle: null,
        gbpConnectedAt: new Date(),
      },
    });
    forgetToken(parsed.bid);
    void prisma.auditLog
      .create({
        data: {
          actorId: parsed.uid,
          businessId: parsed.bid,
          action: "GBP_CONNECTED",
          targetType: "Business",
          targetId: parsed.bid,
          ip: req.ip,
        },
      })
      .catch(() => {});
    back("google=connected");
  } catch (e) {
    console.error("[google oauth]", e);
    back(`google=error&reason=${encodeURIComponent((e as Error).message.slice(0, 120))}`);
  }
});

/** Logged-in endpoints to connect / verify token health / pick a location / disconnect. */
export const googleRouter = Router();

googleRouter.get("/status", (req, res) => {
  const b = biz(req);
  const configured = gbpConfigured();
  const signedIn = Boolean(b.gbpRefreshToken);
  const connected = gbpConnected(b);
  res.json({
    configured,
    signedIn,
    connected,
    state: computeGbpConnectionState({
      configured,
      hasRefreshToken: signedIn,
      hasLocation: Boolean(b.gbpAccount && b.gbpLocation),
    }),
    account: b.gbpAccount ?? null,
    location: b.gbpLocation ? { name: b.gbpLocation, title: b.gbpLocationTitle } : null,
    connectedAt: b.gbpConnectedAt,
    redirectUri: redirectUri(),
  });
});

googleRouter.post("/connect", requireWorkspacePermission("workspace.marketing.manage"), (req, res) => {
  const b = biz(req);
  if (!gbpConfigured()) {
    throw new HttpError(400, "Google sign-in is not set up on the server yet (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).");
  }
  const { state } = createGbpOAuthState(b.id, req.userId!);
  res.json({ url: authUrl(state) });
});

googleRouter.post("/health/check", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const health = await verifyGbpTokenHealth(b);
  res.json({
    ...health,
    state: computeGbpConnectionState({
      configured: gbpConfigured(),
      hasRefreshToken: Boolean(b.gbpRefreshToken),
      hasLocation: Boolean(b.gbpAccount && b.gbpLocation),
      tokenRevoked: Boolean(health.reconnectRequired),
    }),
  });
});

googleRouter.get("/locations", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  if (!b.gbpRefreshToken) throw new HttpError(400, "Connect your Google account first");
  const all = await listLocations(b);
  const q = typeof req.query.q === "string" ? req.query.q : "";
  res.json(filterGbpLocations(all, q));
});

googleRouter.post("/location", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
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
  if (!mine.some((l) => l.account === body.account && l.location === body.location)) {
    throw new HttpError(403, "This location is not in your Google account");
  }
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
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "GBP_LOCATION_SELECTED",
      targetType: "Business",
      targetId: b.id,
      meta: { account: body.account, location: body.location, title: body.title },
      ip: req.ip,
    },
  });
  res.json({ ok: true });
});

googleRouter.post("/disconnect", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  if (b.gbpRefreshToken) {
    try {
      await revoke(decrypt(b.gbpRefreshToken));
    } catch {
      /* token may already be invalid */
    }
  }
  forgetToken(b.id);
  await prisma.business.update({
    where: { id: b.id },
    data: {
      gbpRefreshToken: null,
      gbpAccount: null,
      gbpLocation: null,
      gbpLocationTitle: null,
      gbpConnectedAt: null,
    },
  });
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "GBP_DISCONNECTED",
      targetType: "Business",
      targetId: b.id,
      meta: { previousLocation: b.gbpLocationTitle ?? b.gbpLocation ?? null },
      ip: req.ip,
    },
  });
  res.json({ ok: true });
});

googleRouter.get("/profile-sync", async (req, res) => {
  const b = biz(req);
  const checkedAt = new Date().toISOString();
  const localHoursConfigured = Boolean(b.businessHours && typeof b.businessHours === "object" && Object.keys(b.businessHours as Record<string, unknown>).length > 0);

  if (!gbpConnected(b)) {
    const completeness = evaluateGbpCompleteness({
      title: b.name,
      primaryCategory: b.category,
      phone: b.phone,
      address: [b.address, b.city, b.pincode].filter(Boolean).join(", "),
      websiteUri: b.websiteUrl,
      description: b.description,
      hasHours: localHoursConfigured,
    });
    res.json({
      connected: false,
      source: "LOCAL_PREVIEW",
      checkedAt,
      googleProfile: null,
      completeness,
      drift: null,
    });
    return;
  }

  const googleProfile = await getLocationProfile(b);
  const completeness = evaluateGbpCompleteness(googleProfile);
  const drift = computeGbpProfileDrift(
    {
      name: b.name,
      category: b.category,
      phone: b.phone,
      websiteUrl: b.websiteUrl,
      description: b.description,
      address: b.address,
      city: b.city,
      pincode: b.pincode,
      businessHours: b.businessHours,
    },
    googleProfile,
  );

  res.json({
    connected: true,
    source: "GOOGLE_LIVE",
    checkedAt,
    googleProfile,
    completeness,
    drift,
  });
});

googleRouter.post("/profile-sync/import", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const b = biz(req);
  if (!gbpConnected(b)) throw new HttpError(400, "Connect a Google Business Profile location before importing.");
  const { fields } = z
    .object({
      fields: z.array(z.enum(IMPORTABLE_GBP_FIELDS)).min(1, "Select at least one field to import"),
    })
    .parse(req.body);

  const googleProfile = await getLocationProfile(b);
  const patch = buildLocalImportPatch(googleProfile, fields as ImportableGbpField[]);
  if (Object.keys(patch).length === 0) {
    throw new HttpError(400, "None of the selected fields have values on your Google Business Profile.");
  }

  const updated = await prisma.business.update({
    where: { id: b.id },
    data: patch,
  });
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "GBP_PROFILE_IMPORTED",
      targetType: "Business",
      targetId: b.id,
      meta: { importedFields: Object.keys(patch) },
      ip: req.ip,
    },
  });
  res.json({ ok: true, importedFields: Object.keys(patch), business: publicBusiness(updated) });
});

googleRouter.get("/optimization", (req, res) => {
  const b = biz(req);
  res.json({
    connected: gbpConnected(b),
    categorySuggestions: recommendGbpCategories(b.category, b.name, b.description),
    businessHours: normalizeBusinessHours(b.businessHours),
    specialHours: normalizeHolidayHours(b.specialHours),
    upcomingIndianHolidays: getUpcomingIndianHolidays(),
  });
});

googleRouter.put("/hours", requireWorkspacePermission("workspace.edit"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      businessHours: z.record(z.unknown()).optional(),
      specialHours: z.array(z.unknown()).max(30).optional(),
      syncToGoogle: z.boolean().optional().default(true),
    })
    .parse(req.body ?? {});

  const nextBusinessHours = normalizeBusinessHours(body.businessHours ?? b.businessHours);
  const nextSpecialHours = normalizeHolidayHours(body.specialHours ?? b.specialHours);

  const updated = await prisma.business.update({
    where: { id: b.id },
    data: {
      businessHours: nextBusinessHours as unknown as object,
      specialHours: nextSpecialHours as unknown as object[],
    },
  });

  const googleSync = body.syncToGoogle
    ? await updateLocationHours(
        updated,
        toGbpRegularHours(nextBusinessHours),
        toGbpSpecialHours(nextSpecialHours),
      )
    : null;

  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "GBP_HOURS_SYNCED",
      targetType: "Business",
      targetId: b.id,
      meta: {
        holidayCount: nextSpecialHours.length,
        syncedToGoogle: Boolean(googleSync?.ok && googleSync.provider === "google"),
        provider: googleSync?.provider ?? "local",
      },
      ip: req.ip,
    },
  });

  res.json({
    ok: true,
    businessHours: nextBusinessHours,
    specialHours: nextSpecialHours,
    googleSync,
    business: publicBusiness(updated),
  });
});
