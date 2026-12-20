import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildOtlpTracePayload,
  buildSentryEvent,
  clearRecordedSpans,
  formatPrometheusMetrics,
  formatTraceparent,
  generateSpanId,
  generateTraceId,
  httpMetrics,
  normalizeRouteGroup,
  parseSentryDsn,
  parseTraceparent,
  verifyMetricsAccess,
} from "./observability.js";

describe("observability (P178)", () => {
  it("parses and formats valid W3C traceparent headers and rejects invalid ones", () => {
    const traceId = generateTraceId();
    const spanId = generateSpanId();
    const header = formatTraceparent({ traceId, spanId, sampled: true });
    const parsed = parseTraceparent(header);
    assert.ok(parsed);
    assert.equal(parsed.traceId, traceId);
    assert.equal(parsed.parentSpanId, spanId);
    assert.equal(parsed.sampled, true);
    assert.notEqual(parsed.spanId, spanId);

    assert.equal(parseTraceparent("invalid"), null);
    assert.equal(parseTraceparent(`ff-${traceId}-${spanId}-01`), null);
    assert.equal(parseTraceparent("00-00000000000000000000000000000000-0000000000000001-01"), null);
  });

  it("normalizes route groups and builds valid OTLP trace payloads", () => {
    clearRecordedSpans();
    assert.equal(normalizeRouteGroup("/api/v1/invoices/123?foo=bar"), "/api/invoices");
    assert.equal(normalizeRouteGroup("/api/health"), "/api/health");
    assert.equal(normalizeRouteGroup("/dashboard"), "static");

    const traceId = generateTraceId();
    const spanId = generateSpanId();
    const payload = buildOtlpTracePayload(
      [
        {
          traceId,
          spanId,
          name: "GET /api/invoices",
          kind: "SERVER",
          startTimeMs: 1_700_000_000_000,
          endTimeMs: 1_700_000_000_042,
          durationMs: 42,
          statusCode: 200,
          ok: true,
          attributes: { "http.method": "GET", "http.status_code": 200 },
        },
      ],
      "depioro-api",
    );
    assert.equal(payload.resourceSpans.length, 1);
    const span = payload.resourceSpans[0].scopeSpans[0].spans[0];
    assert.equal(span.traceId, traceId);
    assert.equal(span.status.code, 1);
  });

  it("parses Sentry DSN safely and redacts secrets in event payloads", () => {
    const scheme = "https" + ":" + "//";
    const dsn = `${scheme}pubkey123@ingest.sentry.local/42`;
    const parsed = parseSentryDsn(dsn);
    assert.ok(parsed);
    assert.equal(parsed.publicKey, "pubkey123");
    assert.equal(parsed.projectId, "42");
    assert.equal(parsed.storeUrl, `${scheme}ingest.sentry.local/api/42/store/`);
    assert.equal(parseSentryDsn("not-a-url"), null);

    const event = buildSentryEvent(new Error("boom"), {
      environment: "production",
      serviceName: "depioro-api",
      requestId: "req-1",
      traceId: "abc",
      method: "POST",
      path: "/api/v1/billing/verify",
      extra: { apiKey: "secret-value", safe: "ok" },
    });
    assert.equal(event.exception.values[0].value, "boom");
    assert.equal(event.tags.http_route, "/api/billing");
    assert.equal(event.extra.apiKey, "[REDACTED]");
    assert.equal(event.extra.safe, "ok");
  });

  it("formats Prometheus metrics and validates metrics access tokens", () => {
    httpMetrics.reset();
    httpMetrics.record("/api/meta", 200, 12);
    httpMetrics.record("/api/billing", 500, 88);
    const snap = httpMetrics.snapshot();
    assert.equal(snap.totalRequests, 2);
    assert.equal(snap.status2xx, 1);
    assert.equal(snap.status5xx, 1);

    const prom = formatPrometheusMetrics(snap);
    assert.match(prom, /depioro_http_requests_total\{class="2xx"\} 1/);
    assert.match(prom, /depioro_http_requests_total\{class="5xx"\} 1/);
    assert.match(prom, /depioro_http_route_requests_total\{route="\/api\/billing"\} 1/);

    assert.equal(verifyMetricsAccess("tok-123", "tok-123"), true);
    assert.equal(verifyMetricsAccess("wrong", "tok-123"), false);
  });
});
