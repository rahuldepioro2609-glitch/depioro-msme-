import { AsyncLocalStorage } from "node:async_hooks";
import { randomBytes, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { config } from "../config.js";
import { getRequestId, redactMeta } from "./logger.js";

export interface TraceContext {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  sampled: boolean;
}

export interface RecordedSpan {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  kind: "SERVER" | "INTERNAL" | "CLIENT";
  startTimeMs: number;
  endTimeMs: number;
  durationMs: number;
  statusCode: number;
  ok: boolean;
  attributes: Record<string, string | number | boolean>;
}

export interface ParsedSentryDsn {
  publicKey: string;
  host: string;
  projectId: string;
  storeUrl: string;
}

export interface HttpMetricsSnapshot {
  totalRequests: number;
  status2xx: number;
  status3xx: number;
  status4xx: number;
  status5xx: number;
  avgDurationMs: number;
  uptimeSeconds: number;
  routes: Array<{ routeGroup: string; count: number; errors: number; avgDurationMs: number }>;
}

const traceStorage = new AsyncLocalStorage<TraceContext>();
const TRACEPARENT_RE = /^([0-9a-f]{2})-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/i;
const MAX_RECORDED_SPANS = 200;
const recentSpans: RecordedSpan[] = [];

export function generateTraceId(): string {
  return randomBytes(16).toString("hex");
}

export function generateSpanId(): string {
  return randomBytes(8).toString("hex");
}

export function parseTraceparent(header: string | undefined): TraceContext | null {
  if (!header || typeof header !== "string") return null;
  const match = TRACEPARENT_RE.exec(header.trim());
  if (!match) return null;
  const [, version, traceId, parentSpanId, flags] = match;
  if (version.toLowerCase() === "ff") return null;
  if (/^0+$/.test(traceId) || /^0+$/.test(parentSpanId)) return null;
  const sampled = (Number.parseInt(flags, 16) & 0x01) === 1;
  return {
    traceId: traceId.toLowerCase(),
    spanId: generateSpanId(),
    parentSpanId: parentSpanId.toLowerCase(),
    sampled,
  };
}

export function formatTraceparent(ctx: TraceContext): string {
  const flags = ctx.sampled ? "01" : "00";
  return `00-${ctx.traceId}-${ctx.spanId}-${flags}`;
}

export function getActiveTrace(): TraceContext | undefined {
  return traceStorage.getStore();
}

export function normalizeRouteGroup(rawPath: string): string {
  const clean = rawPath.split("?")[0] || "/";
  if (!clean.startsWith("/api")) return "static";
  const parts = clean.split("/").filter(Boolean);
  if (parts.length === 1) return "/api";
  if (parts[1] === "v1" && parts[2]) return `/api/${parts[2]}`;
  return `/api/${parts[1]}`;
}

function recordSpan(span: RecordedSpan): void {
  recentSpans.push(span);
  if (recentSpans.length > MAX_RECORDED_SPANS) {
    recentSpans.splice(0, recentSpans.length - MAX_RECORDED_SPANS);
  }
}

export function getRecentSpans(limit = 50): RecordedSpan[] {
  const safeLimit = Math.max(1, Math.min(MAX_RECORDED_SPANS, Math.floor(limit)));
  return recentSpans.slice(-safeLimit);
}

export function clearRecordedSpans(): void {
  recentSpans.length = 0;
}

export function buildOtlpTracePayload(spans: RecordedSpan[], serviceName: string) {
  return {
    resourceSpans: [
      {
        resource: {
          attributes: [{ key: "service.name", value: { stringValue: serviceName } }],
        },
        scopeSpans: [
          {
            scope: { name: "depioro-observability", version: "1.0.0" },
            spans: spans.map((s) => ({
              traceId: s.traceId,
              spanId: s.spanId,
              ...(s.parentSpanId ? { parentSpanId: s.parentSpanId } : {}),
              name: s.name,
              kind: s.kind === "SERVER" ? 2 : s.kind === "CLIENT" ? 3 : 1,
              startTimeUnixNano: String(Math.round(s.startTimeMs * 1_000_000)),
              endTimeUnixNano: String(Math.round(s.endTimeMs * 1_000_000)),
              attributes: Object.entries(s.attributes).map(([key, val]) => ({
                key,
                value:
                  typeof val === "number"
                    ? { doubleValue: val }
                    : typeof val === "boolean"
                      ? { boolValue: val }
                      : { stringValue: val },
              })),
              status: { code: s.ok ? 1 : 2 },
            })),
          },
        ],
      },
    ],
  };
}

class HttpMetricsCollector {
  private totalRequests = 0;
  private status2xx = 0;
  private status3xx = 0;
  private status4xx = 0;
  private status5xx = 0;
  private totalDurationMs = 0;
  private byGroup = new Map<string, { count: number; errors: number; durationSum: number }>();

  record(routeGroup: string, status: number, durationMs: number): void {
    this.totalRequests += 1;
    this.totalDurationMs += Math.max(0, durationMs);
    if (status >= 200 && status < 300) this.status2xx += 1;
    else if (status >= 300 && status < 400) this.status3xx += 1;
    else if (status >= 400 && status < 500) this.status4xx += 1;
    else if (status >= 500) this.status5xx += 1;

    const current = this.byGroup.get(routeGroup) ?? { count: 0, errors: 0, durationSum: 0 };
    current.count += 1;
    current.durationSum += Math.max(0, durationMs);
    if (status >= 500) current.errors += 1;
    this.byGroup.set(routeGroup, current);
  }

  snapshot(): HttpMetricsSnapshot {
    const routes = Array.from(this.byGroup.entries())
      .map(([routeGroup, v]) => ({
        routeGroup,
        count: v.count,
        errors: v.errors,
        avgDurationMs: v.count > 0 ? Math.round((v.durationSum / v.count) * 100) / 100 : 0,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 30);

    return {
      totalRequests: this.totalRequests,
      status2xx: this.status2xx,
      status3xx: this.status3xx,
      status4xx: this.status4xx,
      status5xx: this.status5xx,
      avgDurationMs:
        this.totalRequests > 0 ? Math.round((this.totalDurationMs / this.totalRequests) * 100) / 100 : 0,
      uptimeSeconds: Math.round(process.uptime()),
      routes,
    };
  }

  reset(): void {
    this.totalRequests = 0;
    this.status2xx = 0;
    this.status3xx = 0;
    this.status4xx = 0;
    this.status5xx = 0;
    this.totalDurationMs = 0;
    this.byGroup.clear();
  }
}

export const httpMetrics = new HttpMetricsCollector();

export function formatPrometheusMetrics(snapshot: HttpMetricsSnapshot = httpMetrics.snapshot()): string {
  const lines: string[] = [
    "# HELP depioro_http_requests_total Total HTTP requests handled.",
    "# TYPE depioro_http_requests_total counter",
    `depioro_http_requests_total{class="2xx"} ${snapshot.status2xx}`,
    `depioro_http_requests_total{class="3xx"} ${snapshot.status3xx}`,
    `depioro_http_requests_total{class="4xx"} ${snapshot.status4xx}`,
    `depioro_http_requests_total{class="5xx"} ${snapshot.status5xx}`,
    "# HELP depioro_http_request_duration_avg_ms Average HTTP request duration in milliseconds.",
    "# TYPE depioro_http_request_duration_avg_ms gauge",
    `depioro_http_request_duration_avg_ms ${snapshot.avgDurationMs}`,
    "# HELP depioro_process_uptime_seconds Node.js process uptime in seconds.",
    "# TYPE depioro_process_uptime_seconds gauge",
    `depioro_process_uptime_seconds ${snapshot.uptimeSeconds}`,
    "# HELP depioro_http_route_requests_total HTTP requests by route group.",
    "# TYPE depioro_http_route_requests_total counter",
  ];
  for (const r of snapshot.routes) {
    const safeGroup = r.routeGroup.replace(/"/g, "");
    lines.push(`depioro_http_route_requests_total{route="${safeGroup}"} ${r.count}`);
  }
  return `${lines.join("\n")}\n`;
}

export function traceContextMiddleware() {
  return (req: Request, res: Response, next: NextFunction) => {
    const parsed = parseTraceparent(req.header("traceparent"));
    const trace: TraceContext = parsed ?? {
      traceId: generateTraceId(),
      spanId: generateSpanId(),
      sampled: true,
    };
    const startTimeMs = Date.now();
    res.setHeader("X-Trace-Id", trace.traceId);
    res.setHeader("traceparent", formatTraceparent(trace));

    traceStorage.run(trace, () => {
      res.on("finish", () => {
        const endTimeMs = Date.now();
        const durationMs = Math.max(0, endTimeMs - startTimeMs);
        const routeGroup = normalizeRouteGroup(req.originalUrl || req.path || "/");
        httpMetrics.record(routeGroup, res.statusCode, durationMs);
        if (req.path !== "/api/health" && req.path !== "/api/metrics") {
          recordSpan({
            traceId: trace.traceId,
            spanId: trace.spanId,
            parentSpanId: trace.parentSpanId,
            name: `${req.method} ${routeGroup}`,
            kind: "SERVER",
            startTimeMs,
            endTimeMs,
            durationMs,
            statusCode: res.statusCode,
            ok: res.statusCode < 500,
            attributes: {
              "http.method": req.method,
              "http.route": routeGroup,
              "http.status_code": res.statusCode,
              ...(getRequestId() ? { "depioro.request_id": getRequestId()! } : {}),
            },
          });
        }
      });
      next();
    });
  };
}

export function parseSentryDsn(dsn: string | undefined): ParsedSentryDsn | null {
  if (!dsn || typeof dsn !== "string") return null;
  try {
    const u = new URL(dsn.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const publicKey = u.username;
    const projectId = u.pathname.replace(/^\/+/, "").split("/").filter(Boolean).pop() ?? "";
    if (!publicKey || !projectId || !u.host) return null;
    return {
      publicKey,
      host: u.host,
      projectId,
      storeUrl: `${u.protocol}//${u.host}/api/${projectId}/store/`,
    };
  } catch {
    return null;
  }
}

export function buildSentryEvent(
  err: unknown,
  context: {
    environment: string;
    serviceName: string;
    requestId?: string;
    traceId?: string;
    method?: string;
    path?: string;
    extra?: Record<string, unknown>;
  },
) {
  const error = err instanceof Error ? err : new Error(String(err));
  const safeExtra = context.extra ? (redactMeta(context.extra) as Record<string, unknown>) : {};
  return {
    event_id: randomBytes(16).toString("hex"),
    timestamp: Math.floor(Date.now() / 1000),
    platform: "node",
    level: "error",
    environment: context.environment,
    logger: context.serviceName,
    exception: {
      values: [
        {
          type: error.name || "Error",
          value: error.message.slice(0, 1024),
        },
      ],
    },
    tags: {
      ...(context.requestId ? { request_id: context.requestId } : {}),
      ...(context.traceId ? { trace_id: context.traceId } : {}),
      ...(context.method ? { http_method: context.method } : {}),
      ...(context.path ? { http_route: normalizeRouteGroup(context.path) } : {}),
    },
    extra: safeExtra,
  };
}

/** Fail-open non-blocking Sentry error reporter using native fetch (zero dependencies). */
export function reportErrorToSentry(
  err: unknown,
  context: {
    requestId?: string;
    method?: string;
    path?: string;
    extra?: Record<string, unknown>;
  } = {},
): void {
  const parsed = parseSentryDsn(config.observability.sentryDsn);
  if (!parsed) return;
  const event = buildSentryEvent(err, {
    environment: config.isProd ? "production" : "development",
    serviceName: config.observability.serviceName,
    requestId: context.requestId ?? getRequestId(),
    traceId: getActiveTrace()?.traceId,
    method: context.method,
    path: context.path,
    extra: context.extra,
  });
  void fetch(parsed.storeUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${parsed.publicKey}, sentry_client=depioro-node/1.0`,
    },
    body: JSON.stringify(event),
    signal: AbortSignal.timeout(3000),
  }).catch(() => {
    // Fail-open: telemetry must never crash request handling.
  });
}

export function verifyMetricsAccess(providedToken: string | undefined, configuredToken: string): boolean {
  if (!configuredToken) return !config.isProd;
  if (!providedToken) return false;
  const a = Buffer.from(providedToken.trim());
  const b = Buffer.from(configuredToken.trim());
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function getObservabilityPosture() {
  const sentryConfigured = Boolean(parseSentryDsn(config.observability.sentryDsn));
  const otelConfigured = Boolean(config.observability.otlpEndpoint);
  const metricsTokenConfigured = Boolean(config.observability.metricsToken);
  return {
    tracing: "w3c_traceparent",
    serviceName: config.observability.serviceName,
    otelExportConfigured: otelConfigured,
    sentryConfigured,
    metricsEndpoint: "/api/metrics",
    metricsAuthConfigured: metricsTokenConfigured,
    recordedSpans: recentSpans.length,
    httpMetrics: httpMetrics.snapshot(),
  };
}
