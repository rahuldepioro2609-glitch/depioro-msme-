# DEPIORO AI — Observability, Tracing & Uptime Runbook (Phase 178)

## Overview
Phase 178 adds zero-dependency observability across the Express API:
- **W3C Trace Context (`traceparent` / `X-Trace-Id`)**: Every request propagates or generates a trace ID, exposes `X-Trace-Id` and `traceparent` headers, and records spans in a bounded in-memory ring buffer with OTLP JSON export formatting (`buildOtlpTracePayload`).
- **Sentry-Compatible Error Reporting**: Unhandled 5xx errors in `errorHandler` trigger non-blocking, fail-open event reporting to `SENTRY_DSN` with recursive secret/token redaction via `redactMeta`.
- **Prometheus / OpenMetrics Scraping**: `GET /api/metrics` emits `depioro_http_requests_total`, `depioro_http_request_duration_avg_ms`, `depioro_process_uptime_seconds`, and per-route-group counters.
- **Health & Readiness Probes**: `GET /api/health` (liveness) and `GET /api/ready` (readiness including `observability` posture, DB pool, cache stats, scaling posture, and job queue stats).

## Environment Variables
| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `OTEL_SERVICE_NAME` | `depioro-api` | Service name attached to spans and Sentry events |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | *(unset)* | Optional OTLP/HTTP collector endpoint for trace export |
| `SENTRY_DSN` | *(unset)* | Optional Sentry DSN for non-blocking 5xx error reporting |
| `METRICS_TOKEN` | *(unset)* | Bearer / `X-Metrics-Token` secret required for `GET /api/metrics` in production |

## Uptime Monitoring & Alerting Thresholds
1. **Liveness Probe**: Poll `GET /api/health` every `30s` (timeout `5s`). Page if 3 consecutive checks fail (`HTTP != 200` or `ok !== true`).
2. **Readiness Probe**: Poll `GET /api/ready` every `60s`. Alert if `ready !== true`, `plansSeeded !== true`, or `db !== "ok"`.
3. **5xx Error Rate**: Alert warning at `> 1%` over 5m; page critical at `> 5%` over 5m (tracked via `depioro_http_requests_total{class="5xx"}` and Sentry).
4. **Latency SLO**: Alert warning when average API latency exceeds `500ms` over 5m.
5. **Security**: Never expose `GET /api/metrics` publicly in production without `METRICS_TOKEN`.
