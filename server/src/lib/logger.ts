import { AsyncLocalStorage } from "node:async_hooks";
import { config } from "../config.js";

type Level = "info" | "warn" | "error";

interface RequestLogContext {
  requestId: string;
}

const requestContext = new AsyncLocalStorage<RequestLogContext>();

const SENSITIVE_KEY_RE =
  /^(password|passwordhash|authorization|cookie|set-cookie|token|accesstoken|refreshtoken|metaaccesstoken|gbprefreshtoken|secret|apikey|razorpay_signature|razorpaysignature)$/i;

/** Recursively redacts sensitive fields before structured log serialization. */
export function redactMeta(value: unknown, depth = 0): unknown {
  if (depth > 6 || value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => redactMeta(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_RE.test(k) || /(secret|token|password|apikey)/i.test(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = redactMeta(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export function getRequestId(): string | undefined {
  return requestContext.getStore()?.requestId;
}

export function runWithRequestContext<T>(requestId: string, fn: () => T): T {
  return requestContext.run({ requestId }, fn);
}

function emit(level: Level, msg: string, meta?: Record<string, unknown>) {
  const reqId = getRequestId();
  const safeMeta = meta ? (redactMeta(meta) as Record<string, unknown>) : undefined;
  const merged = reqId ? { requestId: reqId, ...(safeMeta ?? {}) } : safeMeta;

  if (config.isProd) {
    const line = JSON.stringify({
      ts: new Date().toISOString(),
      level,
      msg,
      ...(merged ?? {}),
    });
    if (level === "error") console.error(line);
    else if (level === "warn") console.warn(line);
    else console.log(line);
    return;
  }
  const suffix = merged ? ` ${JSON.stringify(merged)}` : "";
  if (level === "error") console.error(`[${level}] ${msg}${suffix}`);
  else if (level === "warn") console.warn(`[${level}] ${msg}${suffix}`);
  else console.log(`[${level}] ${msg}${suffix}`);
}

export const logger = {
  info: (msg: string, meta?: Record<string, unknown>) => emit("info", msg, meta),
  warn: (msg: string, meta?: Record<string, unknown>) => emit("warn", msg, meta),
  error: (msg: string, meta?: Record<string, unknown>) => emit("error", msg, meta),
};
