import { createHmac, randomBytes } from "node:crypto";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { email } from "../providers/email.js";
import { securityAlertTemplate } from "./emailTemplates.js";
import { HttpError } from "./http.js";

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60; // 15 minutes
export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export interface SessionMeta {
  userAgent?: string | null;
  ip?: string | null;
}

export interface IssuedSession {
  sessionId: string;
  familyId: string;
  refreshToken: string;
  expiresAt: Date;
}

export interface PublicSession {
  id: string;
  deviceLabel: string;
  ip: string | null;
  userAgent: string | null;
  lastUsedAt: string;
  createdAt: string;
  expiresAt: string;
  current: boolean;
}

export function hashRefreshToken(rawToken: string): string {
  return createHmac("sha256", config.jwtSecret).update(`refresh:${rawToken}`).digest("hex");
}

export function generateOpaqueToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/** Parses a User-Agent header into a clean, human-readable device label. */
export function parseDeviceLabel(userAgent?: string | null): string {
  if (!userAgent || !userAgent.trim()) return "Unknown device";
  const ua = userAgent.trim();

  if (/Expo|ReactNative|DepioroMobile|CFNetwork|okhttp/i.test(ua)) {
    if (/iPhone|iPad|iOS|CFNetwork/i.test(ua)) return "DEPIORO Mobile on iOS";
    if (/Android|okhttp/i.test(ua)) return "DEPIORO Mobile on Android";
    return "DEPIORO Mobile App";
  }

  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/OPR\/|Opera/i.test(ua)) browser = "Opera";
  else if (/Chrome\/|CriOS\//i.test(ua)) browser = "Chrome";
  else if (/Firefox\/|FxiOS\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua)) browser = "Safari";
  else if (/curl\//i.test(ua)) return "cURL CLI";

  let os = "";
  if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/Windows/i.test(ua)) os = "Windows";
  else if (/Linux/i.test(ua)) os = "Linux";

  return os ? `${browser} on ${os}` : browser;
}

export function evaluateSessionState(
  session: { revokedAt: Date | null; expiresAt: Date } | null,
  now = new Date(),
): "VALID" | "MISSING" | "REUSED" | "EXPIRED" {
  if (!session) return "MISSING";
  if (session.revokedAt) return "REUSED";
  if (session.expiresAt.getTime() <= now.getTime()) return "EXPIRED";
  return "VALID";
}

export async function issueSession(
  userId: string,
  meta: SessionMeta = {},
  familyId?: string,
): Promise<IssuedSession> {
  const rawToken = generateOpaqueToken(36);
  const tokenHash = hashRefreshToken(rawToken);
  const resolvedFamily = familyId ?? generateOpaqueToken(16);
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);
  const userAgent = meta.userAgent ? meta.userAgent.slice(0, 300) : null;
  const ip = meta.ip ? meta.ip.slice(0, 64) : null;

  const created = await prisma.refreshSession.create({
    data: {
      userId,
      familyId: resolvedFamily,
      tokenHash,
      userAgent,
      deviceLabel: parseDeviceLabel(userAgent),
      ip,
      expiresAt,
    },
  });

  return {
    sessionId: created.id,
    familyId: created.familyId,
    refreshToken: rawToken,
    expiresAt: created.expiresAt,
  };
}

/**
 * Rotates a refresh token atomically.
 * If an already-revoked token is replayed, revokes the entire token family
 * (OAuth 2.0 / RFC 6819 reuse detection) and logs a security audit event.
 */
export async function rotateRefreshSession(
  rawToken: string,
  meta: SessionMeta = {},
): Promise<{ userId: string; session: IssuedSession }> {
  const tokenHash = hashRefreshToken(rawToken);
  const existing = await prisma.refreshSession.findUnique({ where: { tokenHash } });
  const now = new Date();
  const state = evaluateSessionState(existing, now);

  if (state === "MISSING") {
    throw new HttpError(401, "Session not found. Please sign in again.");
  }

  if (state === "REUSED" && existing) {
    const [, , affectedUser] = await prisma.$transaction([
      prisma.refreshSession.updateMany({
        where: { userId: existing.userId, familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: now },
      }),
      prisma.auditLog.create({
        data: {
          actorId: existing.userId,
          action: "AUTH_TOKEN_REUSE_DETECTED",
          targetType: "RefreshSession",
          targetId: existing.id,
          ip: meta.ip?.slice(0, 64) ?? null,
          meta: { familyId: existing.familyId, deviceLabel: existing.deviceLabel },
        },
      }),
      prisma.user.findUnique({
        where: { id: existing.userId },
        select: { email: true, name: true },
      }),
    ]);
    if (affectedUser?.email) {
      const tpl = securityAlertTemplate({
        name: affectedUser.name,
        eventTitle: "Suspicious session token reuse detected",
        deviceLabel: existing.deviceLabel,
        ip: meta.ip ?? existing.ip,
        settingsUrl: `${config.webUrl}/settings`,
      });
      void email.send({ to: affectedUser.email, ...tpl, tags: [{ name: "category", value: "security_alert" }] });
    }
    throw new HttpError(401, "Security alert: session was revoked due to token reuse. Please sign in again.");
  }

  if (state === "EXPIRED" && existing) {
    await prisma.refreshSession.update({
      where: { id: existing.id },
      data: { revokedAt: now },
    });
    throw new HttpError(401, "Session expired. Please sign in again.");
  }

  const active = existing!;
  const nextRaw = generateOpaqueToken(36);
  const nextHash = hashRefreshToken(nextRaw);
  const expiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_MS);
  const userAgent = meta.userAgent ? meta.userAgent.slice(0, 300) : active.userAgent;
  const ip = meta.ip ? meta.ip.slice(0, 64) : active.ip;

  const next = await prisma.$transaction(async (tx) => {
    const created = await tx.refreshSession.create({
      data: {
        userId: active.userId,
        familyId: active.familyId,
        tokenHash: nextHash,
        userAgent,
        deviceLabel: parseDeviceLabel(userAgent),
        ip,
        lastUsedAt: now,
        expiresAt,
      },
    });
    await tx.refreshSession.update({
      where: { id: active.id },
      data: { revokedAt: now, replacedById: created.id, lastUsedAt: now },
    });
    return created;
  });

  return {
    userId: active.userId,
    session: {
      sessionId: next.id,
      familyId: next.familyId,
      refreshToken: nextRaw,
      expiresAt: next.expiresAt,
    },
  };
}

export async function isSessionActive(sessionId: string): Promise<boolean> {
  const row = await prisma.refreshSession.findUnique({
    where: { id: sessionId },
    select: { revokedAt: true, expiresAt: true },
  });
  return evaluateSessionState(row) === "VALID";
}

export async function listActiveSessions(
  userId: string,
  currentSessionId?: string,
): Promise<PublicSession[]> {
  const now = new Date();
  const rows = await prisma.refreshSession.findMany({
    where: {
      userId,
      revokedAt: null,
      expiresAt: { gt: now },
    },
    orderBy: { lastUsedAt: "desc" },
    take: 25,
  });

  return rows.map((row) => ({
    id: row.id,
    deviceLabel: row.deviceLabel ?? parseDeviceLabel(row.userAgent),
    ip: row.ip,
    userAgent: row.userAgent,
    lastUsedAt: row.lastUsedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    current: Boolean(currentSessionId && row.id === currentSessionId),
  }));
}

export async function revokeSessionById(userId: string, sessionId: string): Promise<boolean> {
  const res = await prisma.refreshSession.updateMany({
    where: { id: sessionId, userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return res.count > 0;
}

export async function revokeSessionByToken(rawToken: string): Promise<boolean> {
  const tokenHash = hashRefreshToken(rawToken);
  const res = await prisma.refreshSession.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return res.count > 0;
}

export async function revokeAllUserSessions(
  userId: string,
  options: { exceptSessionId?: string; ip?: string | null; reason?: string } = {},
): Promise<number> {
  const now = new Date();
  const where = {
    userId,
    revokedAt: null,
    ...(options.exceptSessionId ? { id: { not: options.exceptSessionId } } : {}),
  };

  const [res] = await prisma.$transaction([
    prisma.refreshSession.updateMany({ where, data: { revokedAt: now } }),
    prisma.auditLog.create({
      data: {
        actorId: userId,
        action: options.exceptSessionId ? "AUTH_REVOKE_OTHER_SESSIONS" : "AUTH_REVOKE_ALL_SESSIONS",
        targetType: "User",
        targetId: userId,
        ip: options.ip?.slice(0, 64) ?? null,
        meta: { reason: options.reason ?? "user_action" },
      },
    }),
  ]);
  return res.count;
}
