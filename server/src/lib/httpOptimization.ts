import { createHash } from "node:crypto";
import { brotliCompressSync, constants as zlibConstants, gzipSync } from "node:zlib";
import type { NextFunction, Request, Response } from "express";

export interface CompressionOptions {
  thresholdBytes?: number;
  enableBrotli?: boolean;
}

const COMPRESSIBLE_CONTENT_TYPE = /^(text\/|application\/(json|javascript|xml|x-javascript|manifest\+json|ld\+json)|image\/svg\+xml)/i;

export function computeWeakEtag(payload: string | Buffer): string {
  const buf = typeof payload === "string" ? Buffer.from(payload, "utf8") : payload;
  const hash = createHash("sha1").update(buf).digest("hex").slice(0, 16);
  return `W/"${buf.byteLength.toString(16)}-${hash}"`;
}

export function matchesIfNoneMatch(headerValue: string | undefined, etag: string): boolean {
  if (!headerValue) return false;
  const normalizedTarget = etag.replace(/^W\//i, "").trim();
  const candidates = headerValue.split(",").map((c) => c.trim());
  for (const c of candidates) {
    if (c === "*") return true;
    if (c === etag || c.replace(/^W\//i, "") === normalizedTarget) return true;
  }
  return false;
}

export function negotiateEncoding(acceptEncoding: string | undefined, enableBrotli = true): "br" | "gzip" | null {
  if (!acceptEncoding) return null;
  const lower = acceptEncoding.toLowerCase();
  if (enableBrotli && /\bbr\b/.test(lower)) return "br";
  if (/\bgzip\b/.test(lower)) return "gzip";
  return null;
}

export function compressPayload(buf: Buffer, encoding: "br" | "gzip"): Buffer {
  if (encoding === "br") {
    return brotliCompressSync(buf, {
      params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 },
    });
  }
  return gzipSync(buf, { level: 6 });
}

/**
 * Zero-dependency Express middleware adding Brotli/Gzip compression and weak ETag
 * conditional 304 responses for compressible JSON/text payloads.
 */
export function responseOptimizationMiddleware(options: CompressionOptions = {}) {
  const thresholdBytes = options.thresholdBytes ?? 1024;
  const enableBrotli = options.enableBrotli ?? true;

  return (req: Request, res: Response, next: NextFunction) => {
    const originalSend = res.send.bind(res);

    res.send = ((body?: unknown) => {
      if (res.headersSent) return originalSend(body as never);

      const contentType = String(res.getHeader("Content-Type") ?? "");
      const isBuffer = Buffer.isBuffer(body);
      const isString = typeof body === "string";
      const buf = isBuffer ? body : isString ? Buffer.from(body, "utf8") : null;

      if (!buf) {
        return originalSend(body as never);
      }

      const isGetOrHead = req.method === "GET" || req.method === "HEAD";
      const isOk = res.statusCode === 200;

      // Conditional ETag handling for cacheable GET/HEAD 200 responses
      if (isGetOrHead && isOk && COMPRESSIBLE_CONTENT_TYPE.test(contentType)) {
        const existingEtag = res.getHeader("ETag");
        const etag = typeof existingEtag === "string" ? existingEtag : computeWeakEtag(buf);
        res.setHeader("ETag", etag);
        const ifNoneMatch = typeof req.headers["if-none-match"] === "string" ? req.headers["if-none-match"] : undefined;
        if (matchesIfNoneMatch(ifNoneMatch, etag)) {
          res.status(304);
          res.removeHeader("Content-Length");
          return originalSend(undefined as never);
        }
      }

      // Skip compression when already encoded, no-transform, small, or non-compressible
      const alreadyEncoded = Boolean(res.getHeader("Content-Encoding"));
      const cacheControl = String(res.getHeader("Cache-Control") ?? "");
      const encoding = negotiateEncoding(
        typeof req.headers["accept-encoding"] === "string" ? req.headers["accept-encoding"] : undefined,
        enableBrotli,
      );

      if (
        !encoding ||
        alreadyEncoded ||
        req.method === "HEAD" ||
        buf.byteLength < thresholdBytes ||
        /\bno-transform\b/i.test(cacheControl) ||
        !COMPRESSIBLE_CONTENT_TYPE.test(contentType)
      ) {
        return originalSend(body as never);
      }

      const compressed = compressPayload(buf, encoding);
      // Only send compressed bytes if they are strictly smaller
      if (compressed.byteLength >= buf.byteLength) {
        return originalSend(body as never);
      }

      res.setHeader("Vary", "Accept-Encoding");
      res.setHeader("Content-Encoding", encoding);
      res.setHeader("Content-Length", String(compressed.byteLength));
      return originalSend(compressed as never);
    }) as Response["send"];

    next();
  };
}

// ---------- Cursor Pagination Helpers ----------

export interface CursorPayload {
  id: string;
  v?: string | number | null;
}

export interface CursorPageParams {
  limit: number;
  cursor: CursorPayload | null;
}

export interface CursorPageResult<T> {
  items: T[];
  hasMore: boolean;
  nextCursor: string | null;
  limit: number;
}

export function encodeCursor(payload: CursorPayload): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

export function decodeCursor(raw: string | undefined | null): CursorPayload | null {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const id = (parsed as { id?: unknown }).id;
    if (typeof id !== "string" || !id.trim()) return null;
    const v = (parsed as { v?: unknown }).v;
    const sortVal = typeof v === "string" || typeof v === "number" || v === null ? v : undefined;
    return { id: id.trim(), ...(sortVal !== undefined ? { v: sortVal } : {}) };
  } catch {
    return null;
  }
}

export function parseCursorPageParams(
  query: { limit?: unknown; cursor?: unknown },
  options: { defaultLimit?: number; maxLimit?: number } = {},
): CursorPageParams {
  const defaultLimit = options.defaultLimit ?? 25;
  const maxLimit = options.maxLimit ?? 100;
  const rawLimit = Number.parseInt(String(query.limit ?? ""), 10);
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(maxLimit, rawLimit)) : defaultLimit;
  const cursor = typeof query.cursor === "string" ? decodeCursor(query.cursor) : null;
  return { limit, cursor };
}

export function buildCursorPage<T extends { id: string }>(
  rows: T[],
  limit: number,
  getSortValue?: (item: T) => string | number | null,
): CursorPageResult<T> {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];
  const nextCursor =
    hasMore && last
      ? encodeCursor({
          id: last.id,
          ...(getSortValue ? { v: getSortValue(last) } : {}),
        })
      : null;
  return { items, hasMore, nextCursor, limit };
}
