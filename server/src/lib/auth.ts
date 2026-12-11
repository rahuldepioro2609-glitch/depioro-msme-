import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { Business } from "@prisma/client";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { HttpError } from "./http.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: string;
      userPhone?: string;
      userEmail?: string;
      userRole?: "OWNER" | "ADMIN" | "SUPER_ADMIN";
      business?: Business;
      businesses?: Business[];
    }
  }
}

export function signToken(userId: string): string {
  return jwt.sign({ sub: userId }, config.jwtSecret, { expiresIn: "30d" });
}

/** Requires a valid Bearer token. Attaches req.userId, req.userRole, req.businesses, and active req.business. */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) throw new HttpError(401, "Please log in");
  let sub: string;
  try {
    const payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
    sub = String(payload.sub);
  } catch {
    throw new HttpError(401, "Session expired, please log in again");
  }
  const user = await prisma.user.findUnique({
    where: { id: sub },
    include: { businesses: { orderBy: { createdAt: "asc" } } },
  });
  if (!user) throw new HttpError(401, "Account not found");
  if (user.suspended) throw new HttpError(403, "Account is suspended. Please contact support.");
  req.userId = user.id;
  req.userPhone = user.phone ?? undefined;
  req.userEmail = user.email ?? undefined;
  req.userRole = user.role;
  req.businesses = user.businesses;
  req.business =
    user.businesses.find((b) => b.id === user.activeBusinessId) ??
    user.businesses[0] ??
    undefined;
  next();
}

export const isAdminPhone = (phone?: string | null) => Boolean(phone && config.adminPhones.has(phone));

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
