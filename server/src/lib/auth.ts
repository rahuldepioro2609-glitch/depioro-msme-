import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { Business } from "@prisma/client";
import { ERROR_CODES, type WorkspaceRole } from "@depioro/shared";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { HttpError } from "./http.js";
import { ACCESS_TOKEN_TTL_SECONDS, isSessionActive } from "./sessions.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: string;
      sessionId?: string;
      userPhone?: string;
      userEmail?: string;
      userEmailVerified?: boolean;
      userRole?: "OWNER" | "ADMIN" | "SUPER_ADMIN";
      business?: Business;
      businesses?: Business[];
      workspaceRole?: WorkspaceRole;
      workspaceRoles?: Record<string, WorkspaceRole>;
    }
  }
}

export function signToken(userId: string, sessionId?: string): string {
  return jwt.sign(
    { sub: userId, typ: "access", ...(sessionId ? { sid: sessionId } : {}) },
    config.jwtSecret,
    { expiresIn: ACCESS_TOKEN_TTL_SECONDS },
  );
}

/** Verifies an access JWT and explicitly rejects non-access tokens such as 2FA challenge tokens. */
export function verifyAccessToken(token: string): { sub: string; sid?: string } | null {
  try {
    const payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
    if (payload.purpose || (payload.typ && payload.typ !== "access")) return null;
    if (!payload.sub) return null;
    return {
      sub: String(payload.sub),
      sid: typeof payload.sid === "string" ? payload.sid : undefined,
    };
  } catch {
    return null;
  }
}

/** Requires a valid Bearer token. Attaches req.userId, req.sessionId, req.userRole, req.businesses, and active req.business. */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) throw new HttpError(401, "Please log in");
  const verified = verifyAccessToken(token);
  if (!verified) throw new HttpError(401, "Session expired, please log in again");
  const { sub, sid } = verified;
  if (sid) {
    const active = await isSessionActive(sid);
    if (!active) throw new HttpError(401, "Session was signed out. Please log in again.");
  }
  const user = await prisma.user.findUnique({
    where: { id: sub },
    include: {
      businesses: { orderBy: { createdAt: "asc" } },
      memberships: { include: { business: true }, orderBy: { joinedAt: "asc" } },
    },
  });
  if (!user) throw new HttpError(401, "Account not found");
  if (user.suspended) throw new HttpError(403, "Account is suspended. Please contact support.");
  const roleMap: Record<string, WorkspaceRole> = {};
  const byId = new Map<string, Business>();
  for (const b of user.businesses) {
    if (b.archivedAt) continue;
    byId.set(b.id, b);
    roleMap[b.id] = "OWNER";
  }
  for (const m of user.memberships) {
    if (m.business.archivedAt) continue;
    if (!byId.has(m.businessId)) {
      byId.set(m.businessId, m.business);
      roleMap[m.businessId] = m.role as WorkspaceRole;
    } else if (m.business.ownerId !== user.id) {
      roleMap[m.businessId] = m.role as WorkspaceRole;
    }
  }
  const allBusinesses = Array.from(byId.values()).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  req.userId = user.id;
  req.sessionId = sid;
  req.userPhone = user.phone ?? undefined;
  req.userEmail = user.email ?? undefined;
  req.userEmailVerified = user.emailVerified;
  req.userRole = user.role;
  req.businesses = allBusinesses;
  req.workspaceRoles = roleMap;
  req.business =
    allBusinesses.find((b) => b.id === user.activeBusinessId) ??
    allBusinesses[0] ??
    undefined;
  req.workspaceRole = req.business ? (roleMap[req.business.id] ?? (req.business.ownerId === user.id ? "OWNER" : undefined)) : undefined;
  next();
}

export const isAdminPhone = (phone?: string | null) => Boolean(phone && config.adminPhones.has(phone));

/**
 * Use after requireAuth on sensitive actions (billing upgrades, cancellations, etc.).
 * Enforces verified email when an account has an email address, while allowing phone-only MSME accounts.
 */
export function requireVerifiedEmail(req: Request, _res: Response, next: NextFunction) {
  if (req.userEmail && !req.userEmailVerified) {
    throw new HttpError(403, "Please verify your email address before performing this action.", ERROR_CODES.FORBIDDEN);
  }
  next();
}

/** Use after requireAuth. Allows SUPER_ADMIN / ADMIN roles or numbers in ADMIN_PHONES. */
export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  const isRoleAdmin = req.userRole === "ADMIN" || req.userRole === "SUPER_ADMIN";
  if (!isRoleAdmin && !isAdminPhone(req.userPhone)) {
    throw new HttpError(403, "Only the Depioro team can open this page");
  }
  next();
}

/** Use after requireAuth on routes that need a business profile. */
export function requireBusiness(req: Request, _res: Response, next: NextFunction) {
  if (!req.business) throw new HttpError(409, "Please set up your business first");
  next();
}

export function biz(req: Request): Business {
  if (!req.business) throw new HttpError(409, "Please set up your business first");
  return req.business;
}
