import { HttpError } from "./http.js";

export const GBP_MEDIA_CATEGORIES = [
  "COVER",
  "PRODUCT",
  "INTERIOR",
  "EXTERIOR",
  "TEAM",
  "ADDITIONAL",
] as const;

export type GbpMediaCategory = (typeof GBP_MEDIA_CATEGORIES)[number];

export const GBP_MIN_BYTES = 10_240; // 10 KB
export const GBP_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
export const GBP_MIN_DIMENSION = 250;
export const GBP_RECOMMENDED_DIMENSION = 720;

export interface ImageDimensions {
  width: number;
  height: number;
  detectedFormat: "png" | "jpeg" | "webp";
}

/**
 * Inspects binary magic bytes and image headers (PNG, JPEG, WebP) without external dependencies.
 * Returns null if the buffer does not match a valid image signature.
 */
export function inspectImageBuffer(buf: Buffer): ImageDimensions | null {
  if (buf.length < 24) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A + IHDR width/height at offset 16..23
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    if (width > 0 && height > 0) {
      return { width, height, detectedFormat: "png" };
    }
    return null;
  }

  // JPEG: FF D8 SOI, scan for SOF0..SOF3 (FF C0..C3)
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buf.length) {
      if (buf[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = buf[offset + 1];
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2 || marker === 0xc3) {
        const height = buf.readUInt16BE(offset + 5);
        const width = buf.readUInt16BE(offset + 7);
        if (width > 0 && height > 0) {
          return { width, height, detectedFormat: "jpeg" };
        }
        return null;
      }
      if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
      const segLen = buf.readUInt16BE(offset + 2);
      if (segLen < 2) break;
      offset += 2 + segLen;
    }
    return null;
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    buf.length >= 30 &&
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP"
  ) {
    const chunk = buf.toString("ascii", 12, 16);
    if (chunk === "VP8X") {
      const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      return { width, height, detectedFormat: "webp" };
    }
    if (chunk === "VP8 " && buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a) {
      const width = buf.readUInt16LE(26) & 0x3fff;
      const height = buf.readUInt16LE(28) & 0x3fff;
      return { width, height, detectedFormat: "webp" };
    }
    if (chunk === "VP8L" && buf[20] === 0x2f) {
      const bits = buf.readUInt32LE(21);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      return { width, height, detectedFormat: "webp" };
    }
  }

  return null;
}

export interface ValidatedGbpMedia {
  mime: string;
  ext: "jpg" | "png" | "webp";
  buffer: Buffer;
  sizeBytes: number;
  width: number;
  height: number;
  qualityWarning: string | null;
}

export function validateGbpMediaUpload(dataUrl: string): ValidatedGbpMedia {
  const m = dataUrl.trim().match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!m) {
    throw new HttpError(400, "Photo must be a JPG, PNG, or WEBP image.");
  }
  const declared = m[1] as "png" | "jpeg" | "webp";
  const buffer = Buffer.from(m[2].replace(/\s+/g, ""), "base64");

  if (buffer.length > GBP_MAX_BYTES) {
    throw new HttpError(400, "Photo is too large (max 5 MB).");
  }
  if (buffer.length < GBP_MIN_BYTES) {
    throw new HttpError(400, "Photo is too small; Google Business Profile requires at least 10 KB.");
  }

  const info = inspectImageBuffer(buffer);
  if (!info) {
    throw new HttpError(400, "File signature is not a valid PNG, JPEG, or WebP image.");
  }
  if (info.detectedFormat !== declared) {
    throw new HttpError(
      400,
      `Image file content (${info.detectedFormat.toUpperCase()}) does not match declared type (${declared.toUpperCase()}).`,
    );
  }
  if (info.width < GBP_MIN_DIMENSION || info.height < GBP_MIN_DIMENSION) {
    throw new HttpError(
      400,
      `Image resolution (${info.width}×${info.height}) is below Google's ${GBP_MIN_DIMENSION}×${GBP_MIN_DIMENSION}px minimum.`,
    );
  }

  const qualityWarning =
    info.width < GBP_RECOMMENDED_DIMENSION || info.height < GBP_RECOMMENDED_DIMENSION
      ? `Resolution is ${info.width}×${info.height}px. Google recommends at least ${GBP_RECOMMENDED_DIMENSION}×${GBP_RECOMMENDED_DIMENSION}px for crisp Maps display.`
      : null;

  return {
    mime: `image/${declared}`,
    ext: declared === "jpeg" ? "jpg" : declared,
    buffer,
    sizeBytes: buffer.length,
    width: info.width,
    height: info.height,
    qualityWarning,
  };
}

export interface MediaCoverageSummary {
  total: number;
  byCategory: Record<GbpMediaCategory, number>;
  missingRecommended: GbpMediaCategory[];
  readinessScore: number;
}

const RECOMMENDED_CATEGORIES: GbpMediaCategory[] = ["COVER", "EXTERIOR", "INTERIOR", "PRODUCT"];

export function summarizeMediaCoverage(
  items: Array<{ category: string; status: string }>,
): MediaCoverageSummary {
  const byCategory: Record<GbpMediaCategory, number> = {
    COVER: 0,
    PRODUCT: 0,
    INTERIOR: 0,
    EXTERIOR: 0,
    TEAM: 0,
    ADDITIONAL: 0,
  };

  let activeCount = 0;
  for (const item of items) {
    if (item.status === "FAILED") continue;
    activeCount++;
    const cat = item.category as GbpMediaCategory;
    if (cat in byCategory) {
      byCategory[cat]++;
    }
  }

  const missingRecommended = RECOMMENDED_CATEGORIES.filter((c) => byCategory[c] === 0);
  const coveredCount = RECOMMENDED_CATEGORIES.length - missingRecommended.length;
  const readinessScore = Math.round((coveredCount / RECOMMENDED_CATEGORIES.length) * 100);

  return {
    total: activeCount,
    byCategory,
    missingRecommended,
    readinessScore,
  };
}
