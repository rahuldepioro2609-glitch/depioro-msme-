import { createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { isAdminPhone, requireAuth, signToken } from "../lib/auth.js";
import { HttpError } from "../lib/http.js";
import { normalizePhone } from "../lib/phone.js";
import { publicBusiness } from "../lib/serialize.js";
import { sms } from "../providers/sms.js";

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

async function buildAuthResponse(userId: string, includeToken = true) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: { businesses: { orderBy: { createdAt: "asc" } } },
  });
  const activeBiz = user.businesses.find((b) => b.id === user.activeBusinessId) ?? user.businesses[0] ?? null;
  const isAdmin = user.role === "ADMIN" || user.role === "SUPER_ADMIN" || isAdminPhone(user.phone);
  return {
    ...(includeToken ? { token: signToken(user.id) } : {}),
    user: {
      id: user.id,
      phone: user.phone,
      email: user.email,
      emailVerified: user.emailVerified,
      name: user.name,
      role: user.role,
      isAdmin,
      activeBusinessId: activeBiz?.id ?? null,
    },
    business: activeBiz ? publicBusiness(activeBiz) : null,
    businesses: user.businesses.map(publicBusiness),
  };
}

// ---------- Phone OTP Auth ----------

authRouter.post("/otp/request", async (req, res) => {
  const { phone: input } = z.object({ phone: z.string().min(10) }).parse(req.body);
  const phone = normalizePhone(input);

  const recent = await prisma.otp.count({
    where: { phone, createdAt: { gt: new Date(Date.now() - 15 * 60 * 1000) } },
  });
  if (recent >= MAX_REQUESTS_PER_15_MIN) throw new HttpError(429, "Too many OTP requests. Please wait 15 minutes.");

  const code = String(randomInt(100000, 1000000));
  await prisma.otp.create({ data: { phone, codeHash: hashOtp(phone, code), expiresAt: new Date(Date.now() + OTP_TTL_MS) } });

  const result = await sms.send(phone, `${code} is your Depioro login OTP. Valid for 5 minutes. Do not share it with anyone.`);
  if (!result.ok) throw new HttpError(502, `Could not send OTP: ${result.error}`);

  const devOtp = !config.isProd && sms.name === "mock" ? code : undefined;
  res.json({ ok: true, phone, devOtp });
});

authRouter.post("/otp/verify", async (req, res) => {
  const body = z.object({ phone: z.string().min(10), code: z.string().regex(/^\d{6}$/, "OTP must be 6 digits") }).parse(req.body);
  const phone = normalizePhone(body.phone);

  const otp = await prisma.otp.findFirst({
    where: { phone, consumed: false, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (!otp) throw new HttpError(400, "OTP expired. Please request a new one.");
  if (otp.attempts >= MAX_ATTEMPTS) throw new HttpError(429, "Too many wrong attempts. Please request a new OTP.");

  const expected = Buffer.from(otp.codeHash, "hex");
  const actual = Buffer.from(hashOtp(phone, body.code), "hex");
  if (!timingSafeEqual(expected, actual)) {
    await prisma.otp.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
    throw new HttpError(400, "Wrong OTP. Please try again.");
  }
  await prisma.otp.update({ where: { id: otp.id }, data: { consumed: true } });

  const user = await prisma.user.upsert({
    where: { phone },
    update: {},
    create: { phone },
  });
  res.json(await buildAuthResponse(user.id));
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

  const payload = await buildAuthResponse(user.id);
  res.status(201).json({ ...payload, devVerifyToken: !config.isProd ? rawToken : undefined });
});

authRouter.post("/login", async (req, res) => {
  const body = z
    .object({
      email: z.string().trim().toLowerCase().email(),
      password: z.string().min(1),
    })
    .parse(req.body);

  const user = await prisma.user.findUnique({ where: { email: body.email } });
  if (!user || !user.passwordHash || !verifyPassword(body.password, user.passwordHash)) {
    throw new HttpError(401, "Invalid email or password");
  }
  res.json(await buildAuthResponse(user.id));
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

authRouter.post("/forgot-password", async (req, res) => {
  const { email } = z.object({ email: z.string().trim().toLowerCase().email() }).parse(req.body);
  const user = await prisma.user.findUnique({ where: { email } });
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
  res.json({ ok: true, devResetToken: !config.isProd ? rawToken : undefined });
});

authRouter.post("/reset-password", async (req, res) => {
  const body = z
    .object({
      token: z.string().min(10),
      password: z.string().min(8, "Password must be at least 8 characters").max(128),
    })
    .parse(req.body);

  const record = await prisma.authToken.findFirst({
    where: {
      tokenHash: hashToken(body.token),
      type: "PASSWORD_RESET",
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
  });
  if (!record) throw new HttpError(400, "Reset token is invalid or expired");

  await prisma.$transaction([
    prisma.authToken.update({ where: { id: record.id }, data: { consumedAt: new Date() } }),
    prisma.user.update({ where: { id: record.userId }, data: { passwordHash: hashPassword(body.password) } }),
  ]);
  res.json({ ok: true });
});

// ---------- Session & Profile ----------

authRouter.get("/me", requireAuth, async (req, res) => {
  res.json(await buildAuthResponse(req.userId!, false));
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

  if (body.name !== undefined) data.name = body.name;
  if (body.email && body.email !== user.email) {
    const taken = await prisma.user.findUnique({ where: { email: body.email } });
    if (taken) throw new HttpError(409, "This email is already in use");
    data.email = body.email;
    data.emailVerified = false;
  }
  if (body.newPassword) {
    if (user.passwordHash && (!body.currentPassword || !verifyPassword(body.currentPassword, user.passwordHash))) {
      throw new HttpError(400, "Current password is incorrect");
    }
    data.passwordHash = hashPassword(body.newPassword);
  }

  await prisma.user.update({ where: { id: user.id }, data });
  res.json(await buildAuthResponse(user.id, false));
});
