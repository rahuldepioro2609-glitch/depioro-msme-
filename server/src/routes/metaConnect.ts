import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { biz } from "../lib/auth.js";
import { HttpError } from "../lib/http.js";
import {
  computeMetaConnectionState,
  consumeMetaStateNonce,
  createMetaOAuthState,
  encryptMetaToken,
  filterMetaPages,
  getMetaTokenEncryptionState,
  META_REQUIRED_SCOPES,
  verifyMetaOAuthState,
} from "../lib/metaLifecycle.js";
import { requireWorkspacePermission } from "../lib/rbac.js";
import { publicBusiness } from "../lib/serialize.js";
import { optional } from "../lib/validate.js";
import {
  buildMetaOAuthUrl,
  exchangeMetaCodeForLongLivedToken,
  listMetaPagesWithIg,
  metaOAuthConfigured,
  verifyMetaTokenHealth,
} from "../providers/social.js";

/**
 * Public Meta OAuth callback router (mounted at /api/meta-social before requireAuth).
 * Validates signed JWT state + single-use nonce before persisting AES-256-GCM encrypted token.
 */
export const metaPublicRouter = Router();

const redirectToSettings = (status: string, message?: string) => {
  const qs = new URLSearchParams({ tab: "settings", meta: status });
  if (message) qs.set("meta_msg", message.slice(0, 140));
  return `${config.webUrl}/ai?${qs.toString()}`;
};

metaPublicRouter.get("/oauth/callback", async (req, res) => {
  const code = typeof req.query.code === "string" ? req.query.code : "";
  const rawState = typeof req.query.state === "string" ? req.query.state : "";
  const oauthErr = typeof req.query.error_message === "string"
    ? req.query.error_message
    : typeof req.query.error === "string"
      ? req.query.error
      : "";

  if (oauthErr) {
    return res.redirect(redirectToSettings("error", oauthErr));
  }
  if (!code || !rawState) {
    return res.redirect(redirectToSettings("error", "Missing OAuth code or state"));
  }
  if (!metaOAuthConfigured()) {
    return res.redirect(redirectToSettings("error", "Meta OAuth is not configured on this server"));
  }

  const state = verifyMetaOAuthState(rawState);
  if (!state) {
    return res.redirect(redirectToSettings("error", "Invalid or expired Meta OAuth state"));
  }

  const nonceFresh = await consumeMetaStateNonce(state.nonce);
  if (!nonceFresh) {
    return res.redirect(redirectToSettings("error", "Meta OAuth state was already used"));
  }

  const business = await prisma.business.findFirst({
    where: { id: state.bid, archivedAt: null },
  });
  if (!business) {
    return res.redirect(redirectToSettings("error", "Workspace not found or archived"));
  }

  try {
    const exchanged = await exchangeMetaCodeForLongLivedToken(code);
    const encrypted = encryptMetaToken(exchanged.accessToken);
    await prisma.business.update({
      where: { id: business.id },
      data: { metaAccessToken: encrypted },
    });

    await prisma.auditLog.create({
      data: {
        actorId: state.uid,
        businessId: business.id,
        action: "META_OAUTH_CONNECTED",
        targetType: "Business",
        targetId: business.id,
        meta: { encrypted: true, expiresInSec: exchanged.expiresInSec },
        ip: req.ip ?? null,
      },
    });

    return res.redirect(redirectToSettings("connected"));
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Meta OAuth exchange failed";
    return res.redirect(redirectToSettings("error", msg));
  }
});

/**
 * Authenticated Meta Social Publishing connection router (mounted at /api/meta-social).
 */
export const metaRouter = Router();

metaRouter.get("/status", (req, res) => {
  const b = biz(req);
  const encryptionState = getMetaTokenEncryptionState(b.metaAccessToken);
  const hasToken = encryptionState !== "NONE";
  const connectionState = computeMetaConnectionState({
    provider: config.social.provider,
    hasToken,
    hasPageId: Boolean(b.metaPageId),
    hasIgUserId: Boolean(b.metaIgUserId),
  });

  res.json({
    provider: config.social.provider,
    graphVersion: config.social.graphVersion,
    oauthConfigured: metaOAuthConfigured(),
    connectionState,
    tokenEncryption: encryptionState,
    facebookConnected: Boolean(hasToken && b.metaPageId),
    instagramConnected: Boolean(hasToken && b.metaIgUserId),
    metaPageId: b.metaPageId ?? null,
    metaIgUserId: b.metaIgUserId ?? null,
    requiredScopes: META_REQUIRED_SCOPES,
  });
});

metaRouter.post("/oauth/start", requireWorkspacePermission("workspace.marketing.manage"), (req, res) => {
  const b = biz(req);
  if (!metaOAuthConfigured()) {
    throw new HttpError(400, "Meta OAuth is not configured on this server. Paste a Page access token manually or set META_APP_ID & META_APP_SECRET.");
  }
  const { state } = createMetaOAuthState(b.id, req.userId ?? b.ownerId);
  res.json({ url: buildMetaOAuthUrl(state) });
});

metaRouter.post("/health/check", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const health = await verifyMetaTokenHealth(b);

  // Lazy SEC-01 migration: if a legacy plaintext token was read, encrypt it in place automatically.
  let migratedToEncrypted = false;
  if (health.wasPlaintext && b.metaAccessToken) {
    await prisma.business.update({
      where: { id: b.id },
      data: { metaAccessToken: encryptMetaToken(b.metaAccessToken) },
    });
    migratedToEncrypted = true;
  }

  const connectionState = computeMetaConnectionState({
    provider: config.social.provider,
    hasToken: Boolean(b.metaAccessToken),
    hasPageId: Boolean(b.metaPageId),
    hasIgUserId: Boolean(b.metaIgUserId),
    tokenExpired: health.reconnectRequired && health.code === "TOKEN_EXPIRED",
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: migratedToEncrypted ? "META_TOKEN_ENCRYPTED_MIGRATION" : "META_HEALTH_CHECKED",
      targetType: "Business",
      targetId: b.id,
      meta: {
        valid: health.valid,
        code: health.code ?? null,
        reconnectRequired: health.reconnectRequired,
        migratedToEncrypted,
      },
      ip: req.ip ?? null,
    },
  });

  res.json({
    ...health,
    connectionState,
    tokenEncryption: b.metaAccessToken ? "ENCRYPTED" : "NONE",
    migratedToEncrypted,
  });
});

metaRouter.get("/pages", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  if (!b.metaAccessToken) {
    throw new HttpError(400, "Connect Meta or save a Page access token first to discover Pages & Instagram accounts.");
  }
  const q = typeof req.query.q === "string" ? req.query.q : "";
  const { provider, pages } = await listMetaPagesWithIg(b);
  const filtered = filterMetaPages(pages, q).map(({ pageAccessToken: _strip, ...safePage }) => safePage);
  res.json({
    provider,
    total: pages.length,
    pages: filtered,
  });
});

metaRouter.post("/select-page", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const body = z
    .object({
      metaPageId: z.string().regex(/^\d{5,25}$/, "Facebook Page ID must be numeric"),
      metaIgUserId: optional(z.string().regex(/^\d{5,25}$/, "Instagram account ID must be numeric")),
    })
    .parse(req.body ?? {});

  // If live Meta mode and we have a connected user token, fetch page-scoped access token if available and encrypt it.
  let nextEncryptedToken: string | undefined;
  if (b.metaAccessToken && config.social.provider === "meta") {
    try {
      const { pages } = await listMetaPagesWithIg(b);
      const match = pages.find((p) => p.pageId === body.metaPageId);
      if (match?.pageAccessToken) {
        nextEncryptedToken = encryptMetaToken(match.pageAccessToken);
      }
    } catch {
      // Keep existing encrypted token if /me/accounts is unavailable for a direct Page token
    }
  }

  const updated = await prisma.business.update({
    where: { id: b.id },
    data: {
      metaPageId: body.metaPageId,
      metaIgUserId: body.metaIgUserId ?? null,
      ...(nextEncryptedToken ? { metaAccessToken: nextEncryptedToken } : {}),
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "META_PAGE_SELECTED",
      targetType: "Business",
      targetId: b.id,
      meta: {
        metaPageId: body.metaPageId,
        hasIgUserId: Boolean(body.metaIgUserId),
        pageTokenEncrypted: Boolean(nextEncryptedToken),
      },
      ip: req.ip ?? null,
    },
  });

  res.json({ ok: true, business: publicBusiness(updated) });
});

metaRouter.post("/disconnect", requireWorkspacePermission("workspace.marketing.manage"), async (req, res) => {
  const b = biz(req);
  const updated = await prisma.business.update({
    where: { id: b.id },
    data: {
      metaAccessToken: null,
      metaPageId: null,
      metaIgUserId: null,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: req.userId ?? null,
      businessId: b.id,
      action: "META_DISCONNECTED",
      targetType: "Business",
      targetId: b.id,
      meta: {},
      ip: req.ip ?? null,
    },
  });

  res.json({ ok: true, business: publicBusiness(updated) });
});
