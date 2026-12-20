export const ALLOWED_IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
export const DEFAULT_MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export interface UploadValidationResult {
  ok: boolean;
  detectedMime: string | null;
  reason?: string;
}

/**
 * Returns strict Helmet-compatible CSP directives for DEPIORO AI web + API responses.
 */
export function buildStrictCspDirectives(isProd: boolean): Record<string, string[] | null> {
  const directives: Record<string, string[] | null> = {
    "default-src": ["'self'"],
    "base-uri": ["'self'"],
    "object-src": ["'none'"],
    "frame-ancestors": ["'none'"],
    "script-src": ["'self'"],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", "https:"],
    "font-src": ["'self'", "data:", "https:"],
    "connect-src": ["'self'", "https:"],
    "form-action": ["'self'"],
  };
  if (isProd) {
    directives["upgrade-insecure-requests"] = [];
  }
  return directives;
}

export function buildHstsHeader(isProd: boolean): string {
  return isProd ? "max-age=31536000; includeSubDomains; preload" : "";
}

/**
 * Normalizes a CORS origin allowlist, rejecting wildcards (`*`) and malformed URLs.
 */
export function normalizeCorsAllowlist(rawOrigins: readonly (string | undefined | null)[]): string[] {
  const out = new Set<string>();
  for (const entry of rawOrigins) {
    if (!entry) continue;
    const trimmed = entry.trim();
    if (!trimmed || trimmed === "*" || trimmed.includes("*")) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") continue;
      out.add(parsed.origin);
    } catch {
      continue;
    }
  }
  return [...out];
}

export function isOriginAllowed(origin: string | undefined, allowlist: ReadonlySet<string>, isProd: boolean): boolean {
  // Mobile apps, server-to-server calls, and curl omit Origin
  if (!origin) return true;
  if (allowlist.has(origin)) return true;
  if (!isProd && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  return false;
}

/**
 * Detects raster image MIME type strictly from binary magic bytes.
 * Returns null for SVG, HTML, JS, executables, or unrecognized payloads.
 */
export function detectImageMimeFromMagicBytes(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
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
    return "image/png";
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  // GIF: GIF87a / GIF89a
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38 && (buf[4] === 0x37 || buf[4] === 0x39) && buf[5] === 0x61) {
    return "image/gif";
  }
  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

export function validateUploadPayload(input: {
  buffer: Buffer;
  declaredMime: string;
  maxBytes?: number;
}): UploadValidationResult {
  const maxBytes = input.maxBytes ?? DEFAULT_MAX_UPLOAD_BYTES;
  const declared = input.declaredMime.split(";")[0].trim().toLowerCase();

  if (!input.buffer || input.buffer.length === 0) {
    return { ok: false, detectedMime: null, reason: "Uploaded file is empty." };
  }
  if (input.buffer.length > maxBytes) {
    return {
      ok: false,
      detectedMime: null,
      reason: `Uploaded file exceeds maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))} MB.`,
    };
  }
  if (!ALLOWED_IMAGE_MIMES.has(declared)) {
    return {
      ok: false,
      detectedMime: null,
      reason: `Unsupported MIME type '${declared}'. Only PNG, JPEG, WebP, and GIF images are allowed.`,
    };
  }
  const detectedMime = detectImageMimeFromMagicBytes(input.buffer);
  if (!detectedMime) {
    return {
      ok: false,
      detectedMime: null,
      reason: "File contents do not match a valid PNG, JPEG, WebP, or GIF image signature.",
    };
  }
  if (detectedMime !== declared) {
    return {
      ok: false,
      detectedMime,
      reason: `MIME mismatch: declared '${declared}' but binary signature is '${detectedMime}'.`,
    };
  }
  return { ok: true, detectedMime };
}

export function isSafeUploadPath(reqPath: string): boolean {
  if (!reqPath || typeof reqPath !== "string") return false;
  if (reqPath.includes("\0") || reqPath.includes("\\")) return false;
  let decoded = reqPath;
  try {
    decoded = decodeURIComponent(reqPath);
  } catch {
    return false;
  }
  if (decoded.includes("..") || decoded.includes("\0") || decoded.includes("\\")) return false;
  return /^\/[a-zA-Z0-9._\-\/]+$/.test(decoded);
}
