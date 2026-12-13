import crypto from "node:crypto";
import { config } from "../config.js";

export interface S3Config {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBaseUrl?: string;
}

export interface ObjectStorage {
  readonly isEnabled: boolean;
  readonly publicBaseUrl: string;
  putObject(key: string, body: Buffer, contentType: string): Promise<string>;
  getObject(key: string): Promise<{ body: Buffer; contentType: string } | null>;
  deleteObject(key: string): Promise<void>;
  getSignedGetUrl(key: string, expiresInSeconds?: number): string;
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data).digest();
}

function signingKey(secretAccessKey: string, dateStamp: string, region: string, service = "s3"): Buffer {
  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  return hmacSha256(kService, "aws4_request");
}

function encodeS3Path(key: string): string {
  return key
    .replace(/^\/+/, "")
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

function formatAmzDate(now: Date): { amzDate: string; dateStamp: string } {
  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  return { amzDate: iso, dateStamp: iso.slice(0, 8) };
}

/**
 * Zero-dependency S3-compatible / Cloudflare R2 client using AWS Signature V4.
 */
export class S3ObjectStorage implements ObjectStorage {
  readonly isEnabled = true;
  readonly publicBaseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(
    private readonly cfg: S3Config,
    fetchImpl: typeof fetch = fetch,
  ) {
    this.publicBaseUrl = (cfg.publicBaseUrl ?? "").replace(/\/$/, "");
    this.fetchImpl = fetchImpl;
  }

  private objectUrl(key: string): URL {
    const cleanKey = encodeS3Path(key);
    return new URL(`${this.cfg.endpoint.replace(/\/$/, "")}/${encodeURIComponent(this.cfg.bucket)}/${cleanKey}`);
  }

  private signHeaders(
    method: "GET" | "PUT" | "DELETE",
    url: URL,
    payloadHash: string,
    extraHeaders: Record<string, string> = {},
    now = new Date(),
  ): Record<string, string> {
    const { amzDate, dateStamp } = formatAmzDate(now);
    const baseHeaders: Record<string, string> = {
      host: url.host,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      ...Object.fromEntries(Object.entries(extraHeaders).map(([k, v]) => [k.toLowerCase(), v.trim()])),
    };

    const sortedKeys = Object.keys(baseHeaders).sort();
    const canonicalHeaders = sortedKeys.map((k) => `${k}:${baseHeaders[k]}\n`).join("");
    const signedHeaders = sortedKeys.join(";");
    const canonicalRequest = [method, url.pathname, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");

    const credentialScope = `${dateStamp}/${this.cfg.region}/s3/aws4_request`;
    const stringToSign = ["AWS4-HMAC-SHA256", amzDate, credentialScope, sha256Hex(canonicalRequest)].join("\n");
    const key = signingKey(this.cfg.secretAccessKey, dateStamp, this.cfg.region);
    const signature = hmacSha256(key, stringToSign).toString("hex");

    return {
      ...baseHeaders,
      authorization: `AWS4-HMAC-SHA256 Credential=${this.cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    };
  }

  async putObject(key: string, body: Buffer, contentType: string): Promise<string> {
    const url = this.objectUrl(key);
    const headers = this.signHeaders("PUT", url, sha256Hex(body), { "content-type": contentType });
    const res = await this.fetchImpl(url, { method: "PUT", headers, body: new Uint8Array(body) });
    if (!res.ok) {
      throw new Error(`Object storage PUT failed with HTTP ${res.status}`);
    }
    return this.publicBaseUrl ? `${this.publicBaseUrl}/${key.replace(/^\/+/, "")}` : `/uploads/${key.replace(/^\/+/, "")}`;
  }

  async getObject(key: string): Promise<{ body: Buffer; contentType: string } | null> {
    const url = this.objectUrl(key);
    const headers = this.signHeaders("GET", url, sha256Hex(""));
    const res = await this.fetchImpl(url, { method: "GET", headers });
    if (res.status === 404) return null;
    if (!res.ok) {
      throw new Error(`Object storage GET failed with HTTP ${res.status}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    return { body: buf, contentType: res.headers.get("content-type") ?? "application/octet-stream" };
  }

  async deleteObject(key: string): Promise<void> {
    const url = this.objectUrl(key);
    const headers = this.signHeaders("DELETE", url, sha256Hex(""));
    const res = await this.fetchImpl(url, { method: "DELETE", headers });
    if (!res.ok && res.status !== 404) {
      throw new Error(`Object storage DELETE failed with HTTP ${res.status}`);
    }
  }

  getSignedGetUrl(key: string, expiresInSeconds = 3600, now = new Date()): string {
    const url = this.objectUrl(key);
    const { amzDate, dateStamp } = formatAmzDate(now);
    const credentialScope = `${dateStamp}/${this.cfg.region}/s3/aws4_request`;
    const params = new URLSearchParams([
      ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
      ["X-Amz-Credential", `${this.cfg.accessKeyId}/${credentialScope}`],
      ["X-Amz-Date", amzDate],
      ["X-Amz-Expires", String(Math.max(1, Math.min(604800, Math.floor(expiresInSeconds))))],
      ["X-Amz-SignedHeaders", "host"],
    ]);
    params.sort();

    const canonicalQuery = params.toString().replace(/\+/g, "%20");
    const canonicalRequest = ["GET", url.pathname, canonicalQuery, `host:${url.host}\n`, "host", "UNSIGNED-PAYLOAD"].join("\n");
    const stringToSign = ["AWS4-HMAC-SHA256", amzDate, credentialScope, sha256Hex(canonicalRequest)].join("\n");
    const signature = hmacSha256(signingKey(this.cfg.secretAccessKey, dateStamp, this.cfg.region), stringToSign).toString("hex");

    return `${url.origin}${url.pathname}?${canonicalQuery}&X-Amz-Signature=${signature}`;
  }
}

class DisabledObjectStorage implements ObjectStorage {
  readonly isEnabled = false;
  readonly publicBaseUrl = "";
  async putObject(): Promise<string> {
    throw new Error("Object storage is not configured");
  }
  async getObject(): Promise<null> {
    return null;
  }
  async deleteObject(): Promise<void> {}
  getSignedGetUrl(): string {
    throw new Error("Object storage is not configured");
  }
}

export function createObjectStorage(): ObjectStorage {
  const s = config.storage;
  if (s.endpoint && s.bucket && s.accessKeyId && s.secretAccessKey) {
    return new S3ObjectStorage({
      endpoint: s.endpoint,
      region: s.region,
      bucket: s.bucket,
      accessKeyId: s.accessKeyId,
      secretAccessKey: s.secretAccessKey,
      publicBaseUrl: s.publicBaseUrl,
    });
  }
  return new DisabledObjectStorage();
}

export const objectStorage: ObjectStorage = createObjectStorage();
