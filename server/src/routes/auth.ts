import { createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";
import { ERROR_CODES, evaluatePasswordStrength, type WorkspaceRole } from "@depioro/shared";
import { Router, type Request, type Response } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { isAdminPhone, requireAuth, signToken } from "../lib/auth.js";
import { cacheStore } from "../lib/cache.js";
import {
  clearAuthCookies,
  CSRF_COOKIE_NAME,
  parseCookies,
  REFRESH_COOKIE_NAME,
  setAuthCookies,
  setCsrfCookie,
} from "../lib/cookies.js";
import {
  buildGoogleAuthUrl,
  createGoogleAuthState,
  exchangeGoogleAuthCode,
  isGoogleAuthConfigured,
  isGoogleWebRedirectConfigured,
  verifyGoogleAuthState,
  verifyGoogleIdToken,
  type GoogleIdentity,
} from "../lib/googleAuth.js";
import { HttpError } from "../lib/http.js";
import { loginLockout } from "../lib/lockout.js";
import {
  deliverOtp,
  OTP_COOLDOWN_SECONDS,
  otpRequestGuard,
  otpVerifyLockout,
} from "../lib/otpPolicy.js";
import { normalizePhone } from "../lib/phone.js";
import { publicBusiness } from "../lib/serialize.js";
import {
  buildOtpAuthUri,
  consumeRecoveryCode,
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  signTwoFactorChallenge,
  twoFactorLockout,
  verifyTotpCode,
  verifyTwoFactorChallenge,
} from "../lib/totp.js";
import {
  ACCESS_TOKEN_TTL_SECONDS,
  issueSession,
  listActiveSessions,
  revokeAllUserSessions,
  revokeSessionById,
  revokeSessionByToken,
  rotateRefreshSession,
} from "../lib/sessions.js";
import {
  passwordChangedTemplate,
  passwordResetTemplate,
  securityAlertTemplate,
  verifyEmailTemplate,
} from "../lib/emailTemplates.js";
import { email } from "../providers/email.js";

export const authRouter = Router();

const OTP_TTL_MS = 5 * 60 * 1000;
const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 60 * 60 * 1000;
const MAX_REQUESTS_PER_15_MIN = 5;
const MAX_ATTEMPTS = 5;

const hashOtp = (phone: string, code: string) =>
  createHmac("sha256", config.jwtSecret).update(`${phone}:${code}`).digest("hex");

const hashToken = (raw: string) =>
  createHmac("sha256", config.jwtSecret).update(raw).digest("hex");

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, hex] = stored.split(":");
  if (!salt || !hex) return false;
  const expected = Buffer.from(hex, "hex");
  const actual = scryptSync(password, salt, 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function sessionMeta(req?: Request) {
  if (!req) return {};
  const forwarded = req.headers["x-forwarded-for"];
  const ip = typeof forwarded === "string" ? forwarded.split(",")[0]?.trim() : req.ip;
  return {
    userAgent: typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : null,
    ip: ip ?? null,
  };
}

async function buildAuthResponse(userId: string, opts: { includeToken?: boolean; req?: Request; res?: Response } = {}) {
  const includeToken = opts.includeToken ?? true;
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: {
      businesses: { orderBy: { createdAt: "asc" } },
      memberships: { include: { business: true }, orderBy: { joinedAt: "asc" } },
    },
  });
  const roleMap: Record<string, WorkspaceRole> = {};
  const byId = new Map<string, (typeof user.businesses)[number]>();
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
  const activeBiz = allBusinesses.find((b) => b.id === user.activeBusinessId) ?? allBusinesses[0] ?? null;
  const isAdmin = user.role === "ADMIN" || user.role === "SUPER_ADMIN" || isAdminPhone(user.phone);

  let tokenPayload: { token?: string; refreshToken?: string; sessionId?: string; expiresIn?: number; csrfToken?: string } = {};
  if (includeToken) {
    const issued = await issueSession(user.id, sessionMeta(opts.req));
    const csrfToken = opts.res ? setAuthCookies(opts.res, issued.refreshToken) : undefined;
    tokenPayload = {
      token: signToken(user.id, issued.sessionId),
      refreshToken: issued.refreshToken,
      sessionId: issued.sessionId,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      ...(csrfToken ? { csrfToken } : {}),
    };
  }

  return {
    ...tokenPayload,
    user: {
      id: user.id,
      phone: user.phone,
      email: user.email,
      emailVerified: user.emailVerified,
      hasPassword: Boolean(user.passwordHash),
      googleLinked: Boolean(user.googleId),
      twoFactorEnabled: user.twoFactorEnabled,
      recoveryCodesRemaining: user.twoFactorRecoveryHashes.length,
      avatarUrl: user.avatarUrl,
      name: user.name,
      role: user.role,
      isAdmin,
      activeBusinessId: activeBiz?.id ?? null,
    },
    business: activeBiz ? publicBusiness(activeBiz, roleMap[activeBiz.id]) : null,
    businesses: allBusinesses.map((b) => publicBusiness(b, roleMap[b.id])),
  };
}

// ---------- Phone OTP Auth ----------

authRouter.post("/otp/request", async (req, res) => {
  const body = z
    .object({
      phone: z.string().min(10),
      channel: z.enum(["auto", "sms", "whatsapp"]).optional(),
    })
    .parse(req.body);
  const phone = normalizePhone(body.phone);
  const meta = sessionMeta(req);

  const lockStatus = await otpVerifyLockout.checkLocked(phone);
  if (lockStatus.locked) {
    const mins = Math.max(1, Math.ceil(lockStatus.retryAfterSeconds / 60));
    throw new HttpError(
      429,
      `Too many failed OTP attempts. Try again in ${mins} minute${mins > 1 ? "s" : ""}.`,
      ERROR_CODES.RATE_LIMITED,
      { retryAfterSeconds: lockStatus.retryAfterSeconds },
    );
  }

  const quota = await otpRequestGuard.checkAndConsume(phone, meta.ip);
  if (!quota.allowed) {
    const msg =
      quota.reason === "cooldown"
        ? `Please wait ${quota.retryAfterSeconds}s before requesting another OTP.`
        : "Too many OTP requests. Please wait 15 minutes.";
    throw new HttpError(429, msg, ERROR_CODES.RATE_LIMITED, { retryAfterSeconds: quota.retryAfterSeconds });
  }

  const recent = await prisma.otp.count({
    where: { phone, createdAt: { gt: new Date(Date.now() - 15 * 60 * 1000) } },
  });
  if (recent >= MAX_REQUESTS_PER_15_MIN) {
    throw new HttpError(429, "Too many OTP requests. Please wait 15 minutes.", ERROR_CODES.RATE_LIMITED);
  }

  const code = String(randomInt(100000, 1000000));
  await prisma.$transaction([
    prisma.otp.updateMany({ where: { phone, consumed: false }, data: { consumed: true } }),
    prisma.otp.create({ data: { phone, codeHash: hashOtp(phone, code), expiresAt: new Date(Date.now() + OTP_TTL_MS) } }),
  ]);

  const delivery = await deliverOtp(phone, code, body.channel ?? "auto");
  if (!delivery.ok) throw new HttpError(502, `Could not send OTP: ${delivery.error}`);

  const devOtp = !config.isProd && delivery.provider === "mock" ? code : undefined;
  res.json({
    ok: true,
    phone,
    channelUsed: delivery.channelUsed,
    fallbackUsed: delivery.fallbackUsed,
    cooldownSeconds: OTP_COOLDOWN_SECONDS,
    devOtp,
  });
});

authRouter.post("/otp/verify", async (req, res) => {
  const body = z.object({ phone: z.string().min(10), code: z.string().regex(/^\d{6}$/, "OTP must be 6 digits") }).parse(req.body);
  const phone = normalizePhone(body.phone);
  const meta = sessionMeta(req);

  const lockStatus = await otpVerifyLockout.checkLocked(phone);
  if (lockStatus.locked) {
    const mins = Math.max(1, Math.ceil(lockStatus.retryAfterSeconds / 60));
    throw new HttpError(
      429,
      `Too many wrong OTP attempts. Try again in ${mins} minute${mins > 1 ? "s" : ""}.`,
      ERROR_CODES.RATE_LIMITED,
      { retryAfterSeconds: lockStatus.retryAfterSeconds },
    );
  }

  const otp = await prisma.otp.findFirst({
    where: { phone, consumed: false, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (!otp) throw new HttpError(400, "OTP expired. Please request a new one.");
  if (otp.attempts >= MAX_ATTEMPTS) {
    throw new HttpError(429, "Too many wrong attempts. Please request a new OTP.", ERROR_CODES.RATE_LIMITED);
  }

  const expected = Buffer.from(otp.codeHash, "hex");
  const actual = Buffer.from(hashOtp(phone, body.code), "hex");
  if (!timingSafeEqual(expected, actual)) {
    await prisma.otp.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
    const failure = await otpVerifyLockout.recordFailure(phone);
    const existingUser = await prisma.user.findUnique({ where: { phone }, select: { id: true } });
    if (existingUser) {
      void prisma.auditLog
        .create({
          data: {
            actorId: existingUser.id,
            action: failure.justLocked ? "AUTH_OTP_LOCKED" : "AUTH_OTP_FAILED",
            targetType: "User",
            targetId: existingUser.id,
            ip: meta.ip ?? null,
            meta: JSON.stringify({ attempts: failure.attempts, locked: failure.locked }),
          },
        })
        .catch(() => {});
    }
    if (failure.locked) {
      const mins = Math.max(1, Math.ceil(failure.retryAfterSeconds / 60));
      throw new HttpError(
        429,
        `Phone login temporarily locked after repeated wrong OTP attempts. Try again in ${mins} minute${mins > 1 ? "s" : ""}.`,
        ERROR_CODES.RATE_LIMITED,
        { retryAfterSeconds: failure.retryAfterSeconds },
      );
    }
    throw new HttpError(400, "Wrong OTP. Please try again.");
  }

  await prisma.otp.update({ where: { id: otp.id }, data: { consumed: true } });
  await Promise.all([otpVerifyLockout.clearFailures(phone), otpRequestGuard.clearCooldown(phone)]);

  const user = await prisma.user.upsert({
    where: { phone },
    update: {},
    create: { phone },
  });
  if (user.suspended) throw new HttpError(403, "Account is suspended or unavailable");
  res.json(await buildAuthResponse(user.id, { includeToken: true, req, res }));
});

// ---------- Email & Password Auth ----------

authRouter.post("/register", async (req, res) => {
  const body = z
    .object({
      name: z.string().trim().min(2).max(80),
      email: z.string().trim().toLowerCase().email().max(120),
      password: z.string().min(8, "Password must be at least 8 characters").max(128),
      phone: z.string().trim().optional(),
    })
    .parse(req.body);

  const strength = evaluatePasswordStrength(body.password);
  if (!strength.valid) {
    throw new HttpError(400, strength.feedback[0] ?? "Password does not meet security requirements");
  }

  const existing = await prisma.user.findUnique({ where: { email: body.email } });
  if (existing) throw new HttpError(409, "An account with this email already exists");

  const phone = body.phone ? normalizePhone(body.phone) : null;
  if (phone) {
    const phoneTaken = await prisma.user.findUnique({ where: { phone } });
    if (phoneTaken) throw new HttpError(409, "An account with this phone number already exists");
  }

  const user = await prisma.user.create({
    data: {
      name: body.name,
      email: body.email,
      passwordHash: hashPassword(body.password),
      phone,
    },
  });

  const rawToken = randomBytes(24).toString("hex");
  await prisma.authToken.create({
    data: {
      userId: user.id,
      type: "EMAIL_VERIFY",
      tokenHash: hashToken(rawToken),
      expiresAt: new Date(Date.now() + VERIFY_TTL_MS),
    },
  });

  const verifyTpl = verifyEmailTemplate({
    name: user.name,
    verifyUrl: `${config.webUrl}/login?verifyToken=${encodeURIComponent(rawToken)}`,
  });
  void email.send({ to: body.email, ...verifyTpl, tags: [{ name: "category", value: "email_verify" }] });

  const payload = await buildAuthResponse(user.id, { includeToken: true, req, res });
  res.status(201).json({ ...payload, devVerifyToken: !config.isProd ? rawToken : undefined });
});

authRouter.post("/login", async (req, res) => {
  const body = z
    .object({
      email: z.string().trim().toLowerCase().email(),
      password: z.string().min(1),
    })
    .parse(req.body);

  const lockStatus = await loginLockout.checkLocked(body.email);
  if (lockStatus.locked) {
    const mins = Math.max(1, Math.ceil(lockStatus.retryAfterSeconds / 60));
    throw new HttpError(
      429,
      `Too many failed login attempts. Try again in ${mins} minute${mins > 1 ? "s" : ""} or reset your password.`,
      ERROR_CODES.RATE_LIMITED,
      { retryAfterSeconds: lockStatus.retryAfterSeconds },
    );
  }

  const user = await prisma.user.findUnique({ where: { email: body.email } });
  if (!user || !user.passwordHash || !verifyPassword(body.password, user.passwordHash)) {
    const failure = await loginLockout.recordFailure(body.email);
    const meta = sessionMeta(req);
    if (user) {
      void prisma.auditLog
        .create({
          data: {
            actorId: user.id,
            action: failure.justLocked ? "AUTH_LOGIN_LOCKED" : "AUTH_LOGIN_FAILED",
            targetType: "User",
            targetId: user.id,
            ip: meta.ip ?? null,
            meta: JSON.stringify({ attempts: failure.attempts, locked: failure.locked }),
          },
        })
        .catch(() => {});
      if (failure.justLocked && user.email) {
        const alertTpl = securityAlertTemplate({
          name: user.name,
          eventTitle: "Account temporarily locked for 15 minutes after 5 failed password sign-in attempts",
          ip: meta.ip,
          settingsUrl: `${config.webUrl}/settings`,
        });
        void email.send({ to: user.email, ...alertTpl, tags: [{ name: "category", value: "security_alert" }] });
      }
    }
    if (failure.locked) {
      const mins = Math.max(1, Math.ceil(failure.retryAfterSeconds / 60));
      throw new HttpError(
        429,
        `Account temporarily locked after repeated failed attempts. Try again in ${mins} minute${mins > 1 ? "s" : ""} or reset your password.`,
        ERROR_CODES.RATE_LIMITED,
        { retryAfterSeconds: failure.retryAfterSeconds },
      );
    }
    throw new HttpError(401, "Invalid email or password");
  }

  await loginLockout.clearFailures(body.email);
  if (user.suspended) throw new HttpError(403, "Account is suspended or unavailable");
  if (user.twoFactorEnabled && user.twoFactorSecret) {
    res.json({
      requiresTwoFactor: true,
      challengeToken: signTwoFactorChallenge(user.id),
    });
    return;
  }
  res.json(await buildAuthResponse(user.id, { includeToken: true, req, res }));
});

authRouter.post("/verify-email", async (req, res) => {
  const { token } = z.object({ token: z.string().min(10) }).parse(req.body);
  const record = await prisma.authToken.findFirst({
    where: {
      tokenHash: hashToken(token),
      type: "EMAIL_VERIFY",
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
  });
  if (!record) throw new HttpError(400, "Verification link is invalid or expired");

  await prisma.$transaction([
    prisma.authToken.update({ where: { id: record.id }, data: { consumedAt: new Date() } }),
    prisma.user.update({ where: { id: record.userId }, data: { emailVerified: true } }),
  ]);
  res.json({ ok: true });
});

authRouter.post("/resend-verification", requireAuth, async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId } });
  if (!user.email) throw new HttpError(400, "Add an email address to your account first");
  if (user.emailVerified) {
    res.json({ ok: true, alreadyVerified: true });
    return;
  }
  const cooldownKey = `email_verify_cooldown:${user.id}`;
  if (await cacheStore.get(cooldownKey)) {
    throw new HttpError(429, "Please wait 60 seconds before requesting another verification email.");
  }
  await cacheStore.set(cooldownKey, "1", 60_000);
  const rawToken = randomBytes(24).toString("hex");
  await prisma.authToken.create({
    data: {
      userId: user.id,
      type: "EMAIL_VERIFY",
      tokenHash: hashToken(rawToken),
      expiresAt: new Date(Date.now() + VERIFY_TTL_MS),
    },
  });
  const verifyTpl = verifyEmailTemplate({
    name: user.name,
    verifyUrl: `${config.webUrl}/login?verifyToken=${encodeURIComponent(rawToken)}`,
  });
  const sent = await email.send({ to: user.email, ...verifyTpl, tags: [{ name: "category", value: "email_verify" }] });
  res.json({
    ok: sent.ok,
    provider: sent.provider,
    devVerifyToken: !config.isProd ? rawToken : undefined,
  });
});

authRouter.post("/forgot-password", async (req, res) => {
  const { email: targetEmail } = z.object({ email: z.string().trim().toLowerCase().email() }).parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: targetEmail } });
  if (!user) {
    res.json({ ok: true });
    return;
  }
  const rawToken = randomBytes(24).toString("hex");
  await prisma.authToken.create({
    data: {
      userId: user.id,
      type: "PASSWORD_RESET",
      tokenHash: hashToken(rawToken),
      expiresAt: new Date(Date.now() + RESET_TTL_MS),
    },
  });
  const resetTpl = passwordResetTemplate({
    name: user.name,
    resetUrl: `${config.webUrl}/login?resetToken=${encodeURIComponent(rawToken)}`,
  });
  void email.send({ to: targetEmail, ...resetTpl, tags: [{ name: "category", value: "password_reset" }] });
  res.json({ ok: true, devResetToken: !config.isProd ? rawToken : undefined });
});

authRouter.post("/reset-password", async (req, res) => {
  const body = z
    .object({
      token: z.string().min(10),
      password: z.string().min(8, "Password must be at least 8 characters").max(128),
    })
    .parse(req.body);

  const strength = evaluatePasswordStrength(body.password);
  if (!strength.valid) {
    throw new HttpError(400, strength.feedback[0] ?? "Password does not meet security requirements");
  }

  const record = await prisma.authToken.findFirst({
    where: {
      tokenHash: hashToken(body.token),
      type: "PASSWORD_RESET",
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
  });
  if (!record) throw new HttpError(400, "Reset token is invalid or expired");

  const now = new Date();
  const meta = sessionMeta(req);
  const [, updatedUser] = await prisma.$transaction([
    prisma.authToken.update({ where: { id: record.id }, data: { consumedAt: now } }),
    prisma.user.update({
      where: { id: record.userId },
      data: { passwordHash: hashPassword(body.password) },
      select: { email: true, name: true },
    }),
    prisma.refreshSession.updateMany({
      where: { userId: record.userId, revokedAt: null },
      data: { revokedAt: now },
    }),
  ]);
  if (updatedUser.email) {
    await loginLockout.clearFailures(updatedUser.email);
    const changedTpl = passwordChangedTemplate({
      name: updatedUser.name,
      ip: meta.ip,
      settingsUrl: `${config.webUrl}/settings`,
    });
    void email.send({ to: updatedUser.email, ...changedTpl, tags: [{ name: "category", value: "password_changed" }] });
  }
  void prisma.auditLog
    .create({
      data: {
        actorId: record.userId,
        action: "AUTH_PASSWORD_RESET",
        targetType: "User",
        targetId: record.userId,
        ip: meta.ip ?? null,
      },
    })
    .catch(() => {});
  res.json({ ok: true });
});

// ---------- Google OAuth Sign-In / Sign-Up (Web + Mobile) ----------

async function resolveOrCreateGoogleUser(identity: GoogleIdentity, ip?: string | null) {
  let user = await prisma.user.findUnique({ where: { googleId: identity.googleId } });
  let action = "AUTH_GOOGLE_LOGIN";

  if (!user) {
    const byEmail = await prisma.user.findUnique({ where: { email: identity.email } });
    if (byEmail) {
      if (byEmail.suspended) throw new HttpError(403, "Account is suspended or unavailable");
      user = await prisma.user.update({
        where: { id: byEmail.id },
        data: {
          googleId: identity.googleId,
          emailVerified: true,
          name: byEmail.name ?? identity.name,
          avatarUrl: byEmail.avatarUrl ?? identity.avatarUrl,
        },
      });
      action = "AUTH_GOOGLE_LINKED";
    } else {
      user = await prisma.user.create({
        data: {
          googleId: identity.googleId,
          email: identity.email,
          emailVerified: true,
          name: identity.name,
          avatarUrl: identity.avatarUrl,
        },
      });
      action = "AUTH_GOOGLE_LINKED";
    }
  } else if (user.suspended) {
    throw new HttpError(403, "Account is suspended or unavailable");
  } else if (!user.avatarUrl && identity.avatarUrl) {
    user = await prisma.user.update({ where: { id: user.id }, data: { avatarUrl: identity.avatarUrl } });
  }

  await loginLockout.clearFailures(identity.email);
  void prisma.auditLog
    .create({
      data: {
        actorId: user.id,
        action,
        targetType: "User",
        targetId: user.id,
        ip: ip ?? null,
        meta: JSON.stringify({ provider: "google" }),
      },
    })
    .catch(() => {});

  return user;
}

authRouter.get("/providers", (_req, res) => {
  res.json({
    google: {
      enabled: isGoogleAuthConfigured(),
      webRedirectEnabled: isGoogleWebRedirectConfigured(),
      clientId: config.google.clientId || null,
    },
  });
});

authRouter.get("/google/start", (req, res) => {
  const returnTo = typeof req.query.returnTo === "string" ? req.query.returnTo : "/";
  const state = createGoogleAuthState({ returnTo });
  res.redirect(302, buildGoogleAuthUrl(state));
});

authRouter.get("/google/callback", async (req, res) => {
  const oauthError = typeof req.query.error === "string" ? req.query.error : "";
  const code = typeof req.query.code === "string" ? req.query.code : "";
  const stateParam = typeof req.query.state === "string" ? req.query.state : "";
  const failRedirect = (msg: string) =>
    res.redirect(302, `${config.webUrl}/login?oauthError=${encodeURIComponent(msg)}`);

  if (oauthError) {
    failRedirect(oauthError === "access_denied" ? "Google sign-in was cancelled." : `Google sign-in failed (${oauthError}).`);
    return;
  }
  if (!code || !stateParam) {
    failRedirect("Missing Google sign-in authorization code.");
    return;
  }
  try {
    const state = verifyGoogleAuthState(stateParam);
    const identity = await exchangeGoogleAuthCode(code);
    const user = await resolveOrCreateGoogleUser(identity, sessionMeta(req).ip);
    await buildAuthResponse(user.id, { includeToken: true, req, res });
    const target = state.returnTo && state.returnTo !== "/" ? `&returnTo=${encodeURIComponent(state.returnTo)}` : "";
    res.redirect(302, `${config.webUrl}/login?oauth=google${target}`);
  } catch (err) {
    const msg = err instanceof HttpError ? err.message : "Google sign-in failed. Please try again.";
    failRedirect(msg);
  }
});

authRouter.post("/google", async (req, res) => {
  const { idToken } = z.object({ idToken: z.string().min(20) }).parse(req.body);
  const identity = await verifyGoogleIdToken(idToken);
  const user = await resolveOrCreateGoogleUser(identity, sessionMeta(req).ip);
  res.json(await buildAuthResponse(user.id, { includeToken: true, req, res }));
});

// ---------- Refresh Token Rotation, HttpOnly Cookies & Session Management ----------

authRouter.get("/csrf", (req, res) => {
  const cookies = parseCookies(req.headers.cookie);
  const csrfToken = setCsrfCookie(res, cookies[CSRF_COOKIE_NAME]);
  res.json({ csrfToken });
});

authRouter.post("/refresh", async (req, res) => {
  const body = z.object({ refreshToken: z.string().min(20).optional() }).parse(req.body ?? {});
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[REFRESH_COOKIE_NAME];
  const rawToken = body.refreshToken ?? cookieToken;
  if (!rawToken) {
    clearAuthCookies(res);
    throw new HttpError(401, "Refresh token missing. Please sign in again.");
  }

  let rotated: Awaited<ReturnType<typeof rotateRefreshSession>>;
  try {
    rotated = await rotateRefreshSession(rawToken, sessionMeta(req));
  } catch (err) {
    clearAuthCookies(res);
    throw err;
  }

  const user = await prisma.user.findUnique({ where: { id: rotated.userId }, select: { id: true, suspended: true } });
  if (!user || user.suspended) {
    await revokeSessionById(rotated.userId, rotated.session.sessionId);
    clearAuthCookies(res);
    throw new HttpError(403, "Account is suspended or unavailable");
  }

  const csrfToken = setAuthCookies(res, rotated.session.refreshToken);
  res.json({
    token: signToken(rotated.userId, rotated.session.sessionId),
    ...(body.refreshToken ? { refreshToken: rotated.session.refreshToken } : {}),
    sessionId: rotated.session.sessionId,
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    csrfToken,
  });
});

authRouter.post("/logout", async (req, res) => {
  const body = z.object({ refreshToken: z.string().min(10).optional() }).parse(req.body ?? {});
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = body.refreshToken ?? cookies[REFRESH_COOKIE_NAME];
  let revoked = false;
  if (rawToken) {
    revoked = await revokeSessionByToken(rawToken);
  }
  const header = req.headers.authorization ?? "";
  if (!revoked && header.startsWith("Bearer ")) {
    try {
      const payload = jwt.verify(header.slice(7), config.jwtSecret) as jwt.JwtPayload;
      if (typeof payload.sub === "string" && typeof payload.sid === "string") {
        revoked = await revokeSessionById(payload.sub, payload.sid);
      }
    } catch {
      /* ignore expired access token on logout */
    }
  }
  clearAuthCookies(res);
  res.json({ ok: true, revoked });
});

authRouter.get("/sessions", requireAuth, async (req, res) => {
  const sessions = await listActiveSessions(req.userId!, req.sessionId);
  res.json({ sessions, total: sessions.length });
});

authRouter.delete("/sessions/:id", requireAuth, async (req, res) => {
  const sessionId = String(req.params.id ?? "").trim();
  if (!sessionId) throw new HttpError(400, "Session ID is required");
  const revoked = await revokeSessionById(req.userId!, sessionId);
  if (!revoked) throw new HttpError(404, "Active session not found");
  res.json({ ok: true, revokedId: sessionId });
});

authRouter.post("/sessions/revoke-others", requireAuth, async (req, res) => {
  const { includeCurrent } = z.object({ includeCurrent: z.boolean().optional() }).parse(req.body ?? {});
  const count = await revokeAllUserSessions(req.userId!, {
    exceptSessionId: includeCurrent ? undefined : req.sessionId,
    ip: sessionMeta(req).ip,
    reason: includeCurrent ? "sign_out_all" : "sign_out_others",
  });
  if (includeCurrent) clearAuthCookies(res);
  res.json({ ok: true, revokedCount: count });
});

authRouter.get("/security-events", requireAuth, async (req, res) => {
  const rows = await prisma.auditLog.findMany({
    where: {
      actorId: req.userId!,
      action: { startsWith: "AUTH_" },
    },
    orderBy: { createdAt: "desc" },
    take: 15,
    select: { id: true, action: true, ip: true, createdAt: true },
  });
  res.json({
    events: rows.map((r) => ({
      id: r.id,
      action: r.action,
      ip: r.ip,
      createdAt: r.createdAt.toISOString(),
    })),
  });
});

// ---------- Optional TOTP Two-Factor Authentication (2FA) ----------

authRouter.post("/2fa/setup", requireAuth, async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId } });
  if (user.twoFactorEnabled) {
    throw new HttpError(409, "Two-factor authentication is already enabled on this account");
  }
  const secret = generateTotpSecret();
  const encrypted = encryptTotpSecret(secret);
  await cacheStore.set(`auth_2fa_setup:${user.id}`, encrypted, 10 * 60_000);
  const accountLabel = user.email ?? user.phone ?? user.id;
  res.json({
    secret,
    otpauthUrl: buildOtpAuthUri({ secret, accountLabel }),
    issuer: "DEPIORO AI",
    accountLabel,
  });
});

authRouter.post("/2fa/enable", requireAuth, async (req, res) => {
  const { code } = z.object({ code: z.string().trim().min(6).max(8) }).parse(req.body);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId } });
  if (user.twoFactorEnabled) {
    throw new HttpError(409, "Two-factor authentication is already enabled");
  }
  const pendingEncrypted = await cacheStore.get<string>(`auth_2fa_setup:${user.id}`);
  if (!pendingEncrypted) {
    throw new HttpError(400, "2FA setup session expired. Please generate a new setup key.");
  }
  const secret = decryptTotpSecret(pendingEncrypted);
  if (!verifyTotpCode(secret, code)) {
    throw new HttpError(400, "Invalid 6-digit authenticator code. Check your device clock and try again.");
  }
  const { codes, hashes } = generateRecoveryCodes(8);
  await prisma.user.update({
    where: { id: user.id },
    data: {
      twoFactorEnabled: true,
      twoFactorSecret: pendingEncrypted,
      twoFactorRecoveryHashes: hashes,
    },
  });
  await cacheStore.del(`auth_2fa_setup:${user.id}`);
  void prisma.auditLog
    .create({
      data: {
        actorId: user.id,
        action: "AUTH_2FA_ENABLED",
        targetType: "User",
        targetId: user.id,
        ip: sessionMeta(req).ip ?? null,
      },
    })
    .catch(() => {});
  res.json({ ok: true, recoveryCodes: codes });
});

authRouter.post("/2fa/disable", requireAuth, async (req, res) => {
  const body = z
    .object({
      code: z.string().trim().min(6).max(20),
      currentPassword: z.string().optional(),
    })
    .parse(req.body);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId } });
  if (!user.twoFactorEnabled || !user.twoFactorSecret) {
    throw new HttpError(400, "Two-factor authentication is not enabled");
  }
  if (user.passwordHash && (!body.currentPassword || !verifyPassword(body.currentPassword, user.passwordHash))) {
    throw new HttpError(400, "Current password is incorrect");
  }
  const secret = decryptTotpSecret(user.twoFactorSecret);
  const totpOk = verifyTotpCode(secret, body.code);
  const recovery = totpOk ? null : consumeRecoveryCode(body.code, user.twoFactorRecoveryHashes);
  if (!totpOk && !recovery?.matched) {
    throw new HttpError(400, "Invalid authenticator or recovery code");
  }
  await prisma.user.update({
    where: { id: user.id },
    data: {
      twoFactorEnabled: false,
      twoFactorSecret: null,
      twoFactorRecoveryHashes: [],
    },
  });
  void prisma.auditLog
    .create({
      data: {
        actorId: user.id,
        action: "AUTH_2FA_DISABLED",
        targetType: "User",
        targetId: user.id,
        ip: sessionMeta(req).ip ?? null,
      },
    })
    .catch(() => {});
  res.json({ ok: true });
});

authRouter.post("/2fa/verify", async (req, res) => {
  const body = z
    .object({
      challengeToken: z.string().min(20),
      code: z.string().trim().min(6).max(20),
    })
    .parse(req.body);
  const userId = verifyTwoFactorChallenge(body.challengeToken);
  const lockStatus = await twoFactorLockout.checkLocked(userId);
  if (lockStatus.locked) {
    const mins = Math.max(1, Math.ceil(lockStatus.retryAfterSeconds / 60));
    throw new HttpError(
      429,
      `Too many invalid 2FA attempts. Try again in ${mins} minute${mins > 1 ? "s" : ""}.`,
      ERROR_CODES.RATE_LIMITED,
      { retryAfterSeconds: lockStatus.retryAfterSeconds },
    );
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || user.suspended || !user.twoFactorEnabled || !user.twoFactorSecret) {
    throw new HttpError(401, "Two-factor verification is no longer valid. Please sign in again.");
  }

  const secret = decryptTotpSecret(user.twoFactorSecret);
  const totpOk = verifyTotpCode(secret, body.code);
  let usedRecovery = false;
  if (!totpOk) {
    const recovery = consumeRecoveryCode(body.code, user.twoFactorRecoveryHashes);
    if (!recovery.matched) {
      await twoFactorLockout.recordFailure(userId);
      throw new HttpError(401, "Invalid authenticator or recovery code");
    }
    usedRecovery = true;
    await prisma.user.update({
      where: { id: user.id },
      data: { twoFactorRecoveryHashes: recovery.remainingHashes },
    });
    void prisma.auditLog
      .create({
        data: {
          actorId: user.id,
          action: "AUTH_2FA_RECOVERY_USED",
          targetType: "User",
          targetId: user.id,
          ip: sessionMeta(req).ip ?? null,
          meta: JSON.stringify({ remaining: recovery.remainingHashes.length }),
        },
      })
      .catch(() => {});
  }

  await twoFactorLockout.clearFailures(userId);
  const payload = await buildAuthResponse(user.id, { includeToken: true, req, res });
  res.json({ ...payload, usedRecovery });
});

// ---------- Session & Profile ----------

authRouter.get("/me", requireAuth, async (req, res) => {
  res.json(await buildAuthResponse(req.userId!, { includeToken: false }));
});

authRouter.put("/profile", requireAuth, async (req, res) => {
  const body = z
    .object({
      name: z.string().trim().min(2).max(80).optional(),
      email: z.string().trim().toLowerCase().email().max(120).optional(),
      currentPassword: z.string().optional(),
      newPassword: z.string().min(8).max(128).optional(),
    })
    .parse(req.body);

  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId } });
  const data: { name?: string; email?: string; emailVerified?: boolean; passwordHash?: string } = {};

  const emailChanged = Boolean(body.email && body.email !== user.email);
  if (body.name !== undefined) data.name = body.name;
  if (emailChanged && body.email) {
    const taken = await prisma.user.findUnique({ where: { email: body.email } });
    if (taken) throw new HttpError(409, "This email is already in use");
    data.email = body.email;
    data.emailVerified = false;
  }
  if (body.newPassword) {
    const strength = evaluatePasswordStrength(body.newPassword);
    if (!strength.valid) {
      throw new HttpError(400, strength.feedback[0] ?? "Password does not meet security requirements");
    }
    if (user.passwordHash && (!body.currentPassword || !verifyPassword(body.currentPassword, user.passwordHash))) {
      throw new HttpError(400, "Current password is incorrect");
    }
    data.passwordHash = hashPassword(body.newPassword);
  }

  await prisma.user.update({ where: { id: user.id }, data });

  let devVerifyToken: string | undefined;
  if (emailChanged && body.email) {
    const rawToken = randomBytes(24).toString("hex");
    await prisma.authToken.create({
      data: {
        userId: user.id,
        type: "EMAIL_VERIFY",
        tokenHash: hashToken(rawToken),
        expiresAt: new Date(Date.now() + VERIFY_TTL_MS),
      },
    });
    const verifyTpl = verifyEmailTemplate({
      name: body.name ?? user.name,
      verifyUrl: `${config.webUrl}/login?verifyToken=${encodeURIComponent(rawToken)}`,
    });
    void email.send({ to: body.email, ...verifyTpl, tags: [{ name: "category", value: "email_verify" }] });
    if (!config.isProd) devVerifyToken = rawToken;
  }

  let revokedOtherSessions = 0;
  if (body.newPassword) {
    revokedOtherSessions = await revokeAllUserSessions(user.id, {
      exceptSessionId: req.sessionId,
      ip: sessionMeta(req).ip,
      reason: "password_change",
    });
    const targetEmail = body.email ?? user.email;
    if (targetEmail) {
      const changedTpl = passwordChangedTemplate({
        name: body.name ?? user.name,
        ip: sessionMeta(req).ip,
        settingsUrl: `${config.webUrl}/settings`,
      });
      void email.send({ to: targetEmail, ...changedTpl, tags: [{ name: "category", value: "password_changed" }] });
    }
  }

  const payload = await buildAuthResponse(user.id, { includeToken: false });
  res.json({ ...payload, revokedOtherSessions, ...(devVerifyToken ? { devVerifyToken } : {}) });
});
