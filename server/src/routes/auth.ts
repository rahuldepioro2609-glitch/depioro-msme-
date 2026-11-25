import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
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
const MAX_REQUESTS_PER_15_MIN = 5;
const MAX_ATTEMPTS = 5;

const hashOtp = (phone: string, code: string) => createHmac("sha256", config.jwtSecret).update(`${phone}:${code}`).digest("hex");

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

  // In development with the mock SMS provider, return the OTP so the app can show it.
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
    include: { business: true },
  });
  res.json({ token: signToken(user.id), user: { id: user.id, phone: user.phone, name: user.name, isAdmin: isAdminPhone(user.phone) }, business: user.business ? publicBusiness(user.business) : null });
});

authRouter.get("/me", requireAuth, async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.userId }, include: { business: true } });
  res.json({ user: { id: user.id, phone: user.phone, name: user.name, isAdmin: isAdminPhone(user.phone) }, business: user.business ? publicBusiness(user.business) : null });
});
