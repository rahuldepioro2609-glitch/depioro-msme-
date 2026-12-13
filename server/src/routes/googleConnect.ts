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
import { buildGbpServiceItems, evaluateCatalogReadiness, formatGbpCatalogCsv } from "../lib/gbpCatalog.js";
import {
  aggregatePortfolioHealth,
  buildIndianCitationChecklist,
  evaluateLocationHealth,
} from "../lib/gbpMonitor.js";
import { buildStarterFaqs, draftQaAnswer, summarizeQaHealth } from "../lib/gbpQa.js";
import { HttpError, notFound, param } from "../lib/http.js";
import { publicId } from "../lib/ids.js";
import { requireWorkspacePermission } from "../lib/rbac.js";
import { publicBusiness } from "../lib/serialize.js";
import {
  authUrl,
  exchangeCode,
  forgetToken,
  gbpConfigured,
  gbpConnected,
  getLocationProfile,
  listLocationQuestions,
  listLocations,
  redirectUri,
  revoke,
  syncLocationServices,
  updateLocationHours,
  upsertQuestionAnswer,
  verifyGbpTokenHealth,
} from "../providers/googleBusiness.js";
import { links } from "../services/templates.js";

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

// ---------------------------------------------------------------- GBP Q&A Manager

googleRouter.get("/questions", async (req, res) => {
  const b = biz(req);
  const questions = await prisma.googleQuestion.findMany({
    where: { businessId: b.id },
    orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
    take: 100,
  });
  res.json({
    connected: gbpConnected(b),
    questions,
    health: summarizeQaHealth(questions),
    starterFaqs: buildStarterFaqs(b),
  });
});

googleRouter.post("/questions/sync", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  if (!gbpConnected(b)) {
    throw new HttpError(400, "Connect a Google Business Profile location before syncing live Q&A.");
  }
  const live = await listLocationQuestions(b);
  let synced = 0;
  for (const item of live) {
    if (!item.text) continue;
    const answered = Boolean(item.topAnswer);
    await prisma.googleQuestion.upsert({
      where: { businessId_externalKey: { businessId: b.id, externalKey: item.name } },
      create: {
        businessId: b.id,
        source: "GOOGLE",
        externalKey: item.name,
        googleName: item.name,
        author: item.author,
        question: item.text,
        upvoteCount: item.upvoteCount,
        answer: item.topAnswer,
        status: answered ? "PUBLISHED" : "UNANSWERED",
        askedAt: item.createTime ? new Date(item.createTime) : null,
        answeredAt: item.topAnswerTime ? new Date(item.topAnswerTime) : null,
      },
      update: {
        author: item.author,
        question: item.text,
        upvoteCount: item.upvoteCount,
        ...(answered
          ? {
              answer: item.topAnswer,
              status: "PUBLISHED",
              answeredAt: item.topAnswerTime ? new Date(item.topAnswerTime) : new Date(),
            }
          : {}),
      },
    });
    synced++;
  }
  res.json({ ok: true, synced });
});

googleRouter.post("/questions", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      question: z.string().trim().min(5).max(500),
      answer: z.string().trim().max(4096).optional(),
      author: z.string().trim().max(80).optional(),
      source: z.enum(["MANUAL", "FAQ_SEED"]).optional().default("MANUAL"),
      externalKey: z.string().trim().max(120).optional(),
    })
    .parse(req.body);

  const hasAnswer = Boolean(body.answer?.trim());
  const key = body.externalKey || `local-${publicId(8)}`;
  const created = await prisma.googleQuestion.upsert({
    where: { businessId_externalKey: { businessId: b.id, externalKey: key } },
    create: {
      businessId: b.id,
      source: body.source,
      externalKey: key,
      author: body.author || (body.source === "FAQ_SEED" ? "Owner FAQ" : "Customer"),
      question: body.question,
      answer: hasAnswer ? body.answer!.trim() : null,
      status: hasAnswer ? "PUBLISHED" : "UNANSWERED",
      askedAt: new Date(),
      answeredAt: hasAnswer ? new Date() : null,
    },
    update: {
      question: body.question,
      answer: hasAnswer ? body.answer!.trim() : null,
      status: hasAnswer ? "PUBLISHED" : "UNANSWERED",
      answeredAt: hasAnswer ? new Date() : null,
    },
  });
  res.status(201).json(created);
});

googleRouter.post("/questions/:id/draft", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const q = await prisma.googleQuestion.findFirst({ where: { id: param(req, "id"), businessId: b.id } });
  if (!q) throw notFound("Question");
  const draft = draftQaAnswer(q.question, b);
  const updated = await prisma.googleQuestion.update({
    where: { id: q.id },
    data: { answer: draft, status: q.status === "PUBLISHED" ? "PUBLISHED" : "DRAFTED" },
  });
  res.json(updated);
});

googleRouter.post("/questions/:id/answer", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const { answer } = z.object({ answer: z.string().trim().min(5).max(4096) }).parse(req.body);
  const q = await prisma.googleQuestion.findFirst({ where: { id: param(req, "id"), businessId: b.id } });
  if (!q) throw notFound("Question");

  const googleSync = await upsertQuestionAnswer(b, q.googleName, answer);
  if (!googleSync.ok) {
    throw new HttpError(502, googleSync.error ?? "Failed to publish answer to Google Business Profile.");
  }

  const updated = await prisma.googleQuestion.update({
    where: { id: q.id },
    data: { answer, status: "PUBLISHED", answeredAt: new Date() },
  });
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "GBP_QA_ANSWERED",
      targetType: "GoogleQuestion",
      targetId: q.id,
      meta: { provider: googleSync.provider, question: q.question.slice(0, 120) },
      ip: req.ip,
    },
  });
  res.json({ question: updated, googleSync });
});

googleRouter.delete("/questions/:id", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const q = await prisma.googleQuestion.findFirst({ where: { id: param(req, "id"), businessId: b.id } });
  if (!q) throw notFound("Question");
  await prisma.googleQuestion.delete({ where: { id: q.id } });
  res.json({ ok: true });
});

// ---------------------------------------------------------------- GBP Services & Products Catalog Sync

googleRouter.get("/catalog", async (req, res) => {
  const b = biz(req);
  const products = await prisma.product.findMany({
    where: { businessId: b.id, active: true, showInStore: true },
    orderBy: [{ category: "asc" }, { name: "asc" }],
    take: 100,
  });
  res.json({
    connected: gbpConnected(b),
    readiness: evaluateCatalogReadiness(products),
    syncableCount: Math.min(products.length, 40),
  });
});

googleRouter.post("/catalog/sync", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const products = await prisma.product.findMany({
    where: { businessId: b.id, active: true, showInStore: true },
    orderBy: [{ category: "asc" }, { name: "asc" }],
    take: 40,
  });
  if (products.length === 0) {
    throw new HttpError(400, "Add at least one active store product before syncing to Google Business Profile.");
  }
  const serviceItems = buildGbpServiceItems(products);
  const googleSync = await syncLocationServices(b, serviceItems);
  await prisma.auditLog.create({
    data: {
      actorId: req.userId,
      businessId: b.id,
      action: "GBP_CATALOG_SYNCED",
      targetType: "Business",
      targetId: b.id,
      meta: { syncedCount: googleSync.syncedCount, provider: googleSync.provider, ok: googleSync.ok },
      ip: req.ip,
    },
  });
  res.json({ ok: googleSync.ok, syncedCount: googleSync.syncedCount, googleSync });
});

googleRouter.get("/catalog/export", async (req, res) => {
  const b = biz(req);
  const products = await prisma.product.findMany({
    where: { businessId: b.id, active: true, showInStore: true },
    orderBy: [{ category: "asc" }, { name: "asc" }],
    take: 200,
  });
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="depioro-gbp-catalog.csv"');
  res.send(formatGbpCatalogCsv(products, links.store(b)));
});

// ---------------------------------------------------------------- GBP Multi-Location Health Monitor & Citations

googleRouter.get("/monitor", async (req, res) => {
  const active = biz(req);
  const userId = req.userId!;

  const [owned, memberships] = await Promise.all([
    prisma.business.findMany({
      where: { ownerId: userId, archivedAt: null },
      orderBy: { createdAt: "asc" },
      take: 25,
    }),
    prisma.workspaceMember.findMany({
      where: { userId, business: { archivedAt: null } },
      include: { business: true },
      take: 25,
    }),
  ]);

  const byId = new Map<string, typeof active>();
  byId.set(active.id, active);
  for (const b of owned) byId.set(b.id, b);
  for (const m of memberships) byId.set(m.business.id, m.business);
  const businesses = Array.from(byId.values());
  const businessIds = businesses.map((b) => b.id);
  const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [
    recentPostRows,
    failedPostRows,
    mediaRows,
    failedMediaRows,
    unansweredQaRows,
    totalReviewRows,
    unrepliedReviewRows,
    activeProductRows,
  ] = await Promise.all([
    prisma.googlePost.groupBy({
      by: ["businessId"],
      where: { businessId: { in: businessIds }, status: "POSTED", postedAt: { gte: since30d } },
      _count: { _all: true },
    }),
    prisma.googlePost.groupBy({
      by: ["businessId"],
      where: { businessId: { in: businessIds }, status: "FAILED" },
      _count: { _all: true },
    }),
    prisma.googleMedia.groupBy({
      by: ["businessId"],
      where: { businessId: { in: businessIds }, status: "UPLOADED" },
      _count: { _all: true },
    }),
    prisma.googleMedia.groupBy({
      by: ["businessId"],
      where: { businessId: { in: businessIds }, status: "FAILED" },
      _count: { _all: true },
    }),
    prisma.googleQuestion.groupBy({
      by: ["businessId"],
      where: { businessId: { in: businessIds }, status: { not: "PUBLISHED" } },
      _count: { _all: true },
    }),
    prisma.googleReview.groupBy({
      by: ["businessId"],
      where: { businessId: { in: businessIds } },
      _count: { _all: true },
    }),
    prisma.googleReview.groupBy({
      by: ["businessId"],
      where: { businessId: { in: businessIds }, replyStatus: { not: "REPLIED" } },
      _count: { _all: true },
    }),
    prisma.product.groupBy({
      by: ["businessId"],
      where: { businessId: { in: businessIds }, active: true, showInStore: true },
      _count: { _all: true },
    }),
  ]);

  const toMap = (rows: Array<{ businessId: string; _count: { _all: number } }>) =>
    new Map(rows.map((r) => [r.businessId, r._count._all]));

  const recentPostsMap = toMap(recentPostRows);
  const failedPostsMap = toMap(failedPostRows);
  const mediaMap = toMap(mediaRows);
  const failedMediaMap = toMap(failedMediaRows);
  const unansweredQaMap = toMap(unansweredQaRows);
  const totalReviewsMap = toMap(totalReviewRows);
  const unrepliedReviewsMap = toMap(unrepliedReviewRows);
  const activeProductsMap = toMap(activeProductRows);

  const reports = businesses.map((b) => {
    const hasBusinessHours = Boolean(
      b.businessHours && typeof b.businessHours === "object" && Object.keys(b.businessHours as Record<string, unknown>).length > 0,
    );
    const specialHoursCount = Array.isArray(b.specialHours) ? b.specialHours.length : 0;
    return evaluateLocationHealth({
      id: b.id,
      name: b.name,
      branchLabel: b.branchLabel,
      city: b.city,
      phone: b.phone,
      address: b.address,
      category: b.category,
      websiteUrl: b.websiteUrl,
      hasRefreshToken: Boolean(b.gbpRefreshToken),
      gbpLocation: b.gbpLocation,
      gbpLocationTitle: b.gbpLocationTitle,
      gbpConnectedAt: b.gbpConnectedAt,
      hasBusinessHours,
      specialHoursCount,
      recentPosts30d: recentPostsMap.get(b.id) ?? 0,
      failedPosts: failedPostsMap.get(b.id) ?? 0,
      mediaCount: mediaMap.get(b.id) ?? 0,
      failedMedia: failedMediaMap.get(b.id) ?? 0,
      unansweredQuestions: unansweredQaMap.get(b.id) ?? 0,
      totalReviews: totalReviewsMap.get(b.id) ?? 0,
      unrepliedReviews: unrepliedReviewsMap.get(b.id) ?? 0,
      activeProducts: activeProductsMap.get(b.id) ?? 0,
    });
  });

  const { portfolio, sortedLocations } = aggregatePortfolioHealth(reports);
  const activeReport = reports.find((r) => r.businessId === active.id) ?? reports[0];
  const citations = buildIndianCitationChecklist({
    name: active.name,
    phone: active.phone,
    address: active.address,
    city: active.city,
    pincode: active.pincode,
    category: active.category,
    websiteUrl: active.websiteUrl,
    storeUrl: links.store(active),
    gbpConnected: gbpConnected(active),
    hasGoogleMapsUrl: Boolean(active.googleMapsUrl),
    hasWhatsappNumber: Boolean(active.phone?.trim()),
  });

  res.json({
    activeBusinessId: active.id,
    checkedAt: new Date().toISOString(),
    portfolio,
    locations: sortedLocations,
    activeAlerts: activeReport?.alerts ?? [],
    citations,
  });
});
