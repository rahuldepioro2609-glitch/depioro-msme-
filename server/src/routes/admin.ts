import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { notFound, param } from "../lib/http.js";
import { pageQuery } from "../lib/validate.js";
import type { Prisma } from "@prisma/client";

/**
 * Read-only overview for the Depioro team (ADMIN_PHONES). Every query picks its fields by name, so tokens,
 * customer lists, message texts and billing details of a business never leave the server.
 */
export const adminRouter = Router();

const DAY = 86400_000;
const published = { posts: { where: { status: "PUBLISHED" } } } satisfies Prisma.BusinessCountOutputTypeSelect;
const summary = {
  id: true,
  name: true,
  category: true,
  city: true,
  phone: true,
  storeSlug: true,
  createdAt: true,
  owner: { select: { name: true, phone: true } },
  gbpRefreshToken: true,
  gbpAccount: true,
  gbpLocation: true,
  metaAccessToken: true,
  metaPageId: true,
  metaIgUserId: true,
  _count: { select: { customers: true, products: true, orders: true, reviews: true, messages: true, ...published } },
} satisfies Prisma.BusinessSelect;

/** Replaces the stored tokens with yes/no flags. */
function toRow(b: Prisma.BusinessGetPayload<{ select: typeof summary }>) {
  const { gbpRefreshToken, gbpAccount, gbpLocation, metaAccessToken, metaPageId, metaIgUserId, _count, ...rest } = b;
  return {
    ...rest,
    googleConnected: Boolean(gbpRefreshToken && gbpAccount && gbpLocation),
    facebookConnected: Boolean(metaAccessToken && metaPageId),
    instagramConnected: Boolean(metaAccessToken && metaIgUserId),
    counts: _count,
  };
}

adminRouter.get("/overview", async (_req, res) => {
  const week = new Date(Date.now() - 7 * DAY);
  const [users, businesses, newBusinesses, postsWeek, pendingPosts, failedPosts, messagesWeek, failedMessages, ordersWeek] = await Promise.all([
    prisma.user.count(),
    prisma.business.count(),
    prisma.business.count({ where: { createdAt: { gte: week } } }),
    prisma.socialPost.count({ where: { status: "PUBLISHED", publishedAt: { gte: week } } }),
    prisma.socialPost.count({ where: { status: "SCHEDULED", approval: "PENDING" } }),
    prisma.socialPost.count({ where: { status: "FAILED", updatedAt: { gte: week } } }),
    prisma.messageLog.count({ where: { createdAt: { gte: week } } }),
    prisma.messageLog.count({ where: { status: "FAILED", createdAt: { gte: week } } }),
    prisma.order.count({ where: { createdAt: { gte: week } } }),
  ]);
  res.json({ users, businesses, newBusinesses, postsWeek, pendingPosts, failedPosts, messagesWeek, failedMessages, ordersWeek });
});

adminRouter.get("/businesses", async (req, res) => {
  const { q, take, skip } = pageQuery.parse(req.query);
  const text = q?.trim();
  const contains = { contains: text, mode: "insensitive" as const };
  const where: Prisma.BusinessWhereInput = text ? { OR: [{ name: contains }, { city: contains }, { category: contains }, { phone: contains }, { owner: { is: { phone: contains } } }] } : {};
  const [total, rows] = await Promise.all([
    prisma.business.count({ where }),
    prisma.business.findMany({ where, select: summary, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take, skip }),
  ]);
  res.json({ total, rows: rows.map(toRow) });
});

adminRouter.get("/businesses/:id", async (req, res) => {
  const id = z.string().max(60).parse(param(req, "id"));
  const b = await prisma.business.findUnique({
    where: { id },
    select: {
      ...summary,
      aiLanguage: true,
      posts: { select: { id: true, headline: true, status: true, approval: true, scheduledAt: true, publishedAt: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 10 },
      audits: { select: { score: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  if (!b) throw notFound("Business");
  const { posts, audits, ...rest } = b;
  res.json({ ...toRow(rest), aiLanguage: b.aiLanguage, posts, score: audits[0] ?? null });
});
