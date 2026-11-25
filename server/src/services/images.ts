import { access } from "node:fs/promises";
import path from "node:path";
import type { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { HttpError } from "../lib/http.js";

/** Older images may still be on disk here; new ones are stored in the database. */
export const UPLOAD_DIR = path.resolve(config.uploadDir);

/** Room for one business, so a single shop cannot fill the whole database. */
const MAX_BYTES_PER_BUSINESS = 100_000_000;

export interface NewImage {
  path: string;
  businessId: string;
  mime: string;
  data: Buffer;
  postId?: string;
  mediaId?: string;
}

/** Saves an image. A post keeps only its newest poster. Call it inside the transaction that stores the path. */
export async function storeImage(tx: Prisma.TransactionClient, img: NewImage) {
  if (img.postId) await tx.storedImage.deleteMany({ where: { postId: img.postId } });
  const used = (await tx.storedImage.aggregate({ where: { businessId: img.businessId }, _sum: { size: true } }))._sum.size ?? 0;
  if (used + img.data.length > MAX_BYTES_PER_BUSINESS) throw new HttpError(400, "Image storage is full (100 MB). Delete some old posts or photos first.");
  await tx.storedImage.create({ data: { ...img, data: new Uint8Array(img.data), size: img.data.length } });
}

/** GET /uploads/… for images kept in the database. */
export async function serveStoredImage(req: Request, res: Response) {
  if (req.method !== "GET" && req.method !== "HEAD") throw new HttpError(404, "Not found");
  const img = await prisma.storedImage.findUnique({ where: { path: `/uploads${req.path}` }, select: { mime: true, data: true } });
  if (!img) throw new HttpError(404, "Not found");
  // every upload gets a new file name, so the content of a path never changes
  res.setHeader("Cache-Control", "public, max-age=604800, immutable");
  res.type(img.mime).send(Buffer.from(img.data));
}

/** Posters lost with a wiped disk: forget the dead path, so the app draws and saves the poster again. */
export async function forgetLostPosters() {
  const posts = await prisma.socialPost.findMany({ where: { imagePath: { not: null }, image: null }, select: { id: true, imagePath: true } });
  const lost: string[] = [];
  for (const p of posts) {
    const onDisk = await access(path.join(UPLOAD_DIR, p.imagePath!.replace(/^\/uploads\//, ""))).then(
      () => true,
      () => false,
    );
    if (!onDisk) lost.push(p.id);
  }
  if (lost.length) await prisma.socialPost.updateMany({ where: { id: { in: lost }, image: null }, data: { imagePath: null } });
  return lost.length;
}
