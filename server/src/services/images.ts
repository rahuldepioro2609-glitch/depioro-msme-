import { access } from "node:fs/promises";
import path from "node:path";
import type { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { HttpError } from "../lib/http.js";
import { isSafeUploadPath, validateUploadPayload } from "../lib/httpSecurityPolicy.js";
import { logger } from "../lib/logger.js";
import { objectStorage } from "../lib/objectStorage.js";

/** Older images may still be on disk here; new ones go to S3/R2 when configured, else PostgreSQL StoredImage. */
export const UPLOAD_DIR = path.resolve(config.uploadDir);

/** Room for one business, so a single shop cannot fill storage. */
const MAX_BYTES_PER_BUSINESS = 100_000_000;

export interface NewImage {
  path: string;
  businessId: string;
  mime: string;
  data: Buffer;
  postId?: string;
  mediaId?: string;
}

function objectKeyFromPath(publicPath: string): string {
  return publicPath.replace(/^\/uploads\//, "").replace(/^\/+/, "");
}

/** Saves an image. Offloads binary payload to S3/R2 when configured, keeping a metadata row in StoredImage for quota & cleanup. */
export async function storeImage(tx: Prisma.TransactionClient, img: NewImage) {
  const validation = validateUploadPayload({ buffer: img.data, declaredMime: img.mime });
  if (!validation.ok) {
    throw new HttpError(400, validation.reason ?? "Invalid uploaded image.");
  }
  if (img.postId) await tx.storedImage.deleteMany({ where: { postId: img.postId } });
  const used = (await tx.storedImage.aggregate({ where: { businessId: img.businessId }, _sum: { size: true } }))._sum.size ?? 0;
  if (used + img.data.length > MAX_BYTES_PER_BUSINESS) {
    throw new HttpError(400, "Image storage is full (100 MB). Delete some old posts or photos first.");
  }

  let dbBytes: Uint8Array<ArrayBuffer> = new Uint8Array(img.data);
  if (objectStorage.isEnabled) {
    await objectStorage.putObject(objectKeyFromPath(img.path), img.data, img.mime);
    dbBytes = new Uint8Array(0);
  }

  await tx.storedImage.create({
    data: { ...img, data: dbBytes, size: img.data.length },
  });
}

/** GET /uploads/… serves from PostgreSQL for legacy rows or streams/redirects from S3/R2 when offloaded. */
export async function serveStoredImage(req: Request, res: Response) {
  if (req.method !== "GET" && req.method !== "HEAD") throw new HttpError(404, "Not found");
  if (!isSafeUploadPath(req.path)) throw new HttpError(400, "Invalid image path");
  const publicPath = `/uploads${req.path}`;
  const img = await prisma.storedImage.findUnique({ where: { path: publicPath }, select: { mime: true, data: true } });
  if (!img) throw new HttpError(404, "Not found");

  res.setHeader("Cache-Control", "public, max-age=604800, immutable");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Disposition", "inline");
  if (img.data.length > 0) {
    return res.type(img.mime).send(Buffer.from(img.data));
  }

  if (objectStorage.isEnabled) {
    const key = objectKeyFromPath(publicPath);
    if (objectStorage.publicBaseUrl) {
      return res.redirect(302, `${objectStorage.publicBaseUrl}/${key}`);
    }
    const obj = await objectStorage.getObject(key);
    if (obj) {
      return res.type(obj.contentType || img.mime).send(obj.body);
    }
    logger.warn("object_storage_missing_blob", { path: publicPath, key });
  }

  throw new HttpError(404, "Not found");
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
