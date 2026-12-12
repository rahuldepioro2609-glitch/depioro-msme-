import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { runWithRequestContext } from "./logger.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}

const VALID_REQUEST_ID_RE = /^[A-Za-z0-9._-]{4,64}$/;

/**
 * Attaches a unique correlation ID to every request (honoring valid incoming X-Request-Id),
 * reflects it on the response header, and binds it to AsyncLocalStorage for all downstream logs.
 */
export function requestIdMiddleware(req: Request, res: Response, next: NextFunction) {
  const incoming = req.headers["x-request-id"];
  const candidate = Array.isArray(incoming) ? incoming[0] : incoming;
  const requestId =
    typeof candidate === "string" && VALID_REQUEST_ID_RE.test(candidate.trim())
      ? candidate.trim()
      : crypto.randomUUID();

  req.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);
  runWithRequestContext(requestId, () => next());
}
