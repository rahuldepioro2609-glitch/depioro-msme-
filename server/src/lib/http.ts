import { ERROR_CODES, type ApiErrorCode } from "@depioro/shared";
import type { NextFunction, Request, Response } from "express";
import { ZodError, type ZodTypeAny, type z } from "zod";
import { getRequestId, logger } from "./logger.js";
import { reportErrorToSentry } from "./observability.js";

function defaultCodeForStatus(status: number): ApiErrorCode {
  switch (status) {
    case 400:
      return ERROR_CODES.VALIDATION_ERROR;
    case 401:
      return ERROR_CODES.UNAUTHORIZED;
    case 402:
      return ERROR_CODES.INSUFFICIENT_CREDITS;
    case 403:
      return ERROR_CODES.FORBIDDEN;
    case 404:
      return ERROR_CODES.NOT_FOUND;
    case 409:
      return ERROR_CODES.CONFLICT;
    case 429:
      return ERROR_CODES.RATE_LIMITED;
    default:
      return ERROR_CODES.INTERNAL_ERROR;
  }
}

export class HttpError extends Error {
  public code: ApiErrorCode;

  constructor(
    public status: number,
    message: string,
    code?: ApiErrorCode,
    public details?: unknown,
  ) {
    super(message);
    this.code = code ?? defaultCodeForStatus(status);
  }
}

export const notFound = (what = "Record") => new HttpError(404, `${what} not found`, ERROR_CODES.NOT_FOUND);

export function parse<T extends ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  return schema.parse(data);
}

/** Read a route param as a string (Express 5 types params as string | string[]). */
export function param(req: Request, name: string): string {
  const v = req.params[name];
  return Array.isArray(v) ? v[0] : String(v);
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  const requestId = req.requestId ?? getRequestId();
  const withReqId = <T extends Record<string, unknown>>(payload: T) =>
    requestId ? { ...payload, requestId } : payload;

  if (err instanceof ZodError) {
    const first = err.issues[0];
    const field = first?.path.join(".");
    return res.status(400).json(
      withReqId({
        error: field ? `${field}: ${first.message}` : first?.message ?? "Invalid input",
        code: ERROR_CODES.VALIDATION_ERROR,
        issues: err.issues,
      }),
    );
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json(
      withReqId({
        error: err.message,
        code: err.code,
        ...(err.details !== undefined ? { details: err.details } : {}),
      }),
    );
  }
  // errors from Express itself carry a status: missing poster file (404), bad JSON (400), too large (413)
  const status =
    (err as { status?: unknown; statusCode?: unknown } | null)?.status ??
    (err as { statusCode?: unknown } | null)?.statusCode;
  if (typeof status === "number" && status >= 400 && status < 500) {
    return res.status(status).json(
      withReqId({
        error: status === 404 ? "Not found" : status === 413 ? "File is too large" : "Bad request",
        code: defaultCodeForStatus(status),
      }),
    );
  }
  logger.error("unhandled_error", {
    message: err instanceof Error ? err.message : String(err),
    stack: err instanceof Error ? err.stack : undefined,
  });
  reportErrorToSentry(err, {
    requestId,
    method: req.method,
    path: req.originalUrl || req.path,
  });
  return res.status(500).json(
    withReqId({
      error: "Something went wrong",
      code: ERROR_CODES.INTERNAL_ERROR,
    }),
  );
}
