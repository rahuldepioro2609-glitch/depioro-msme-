# Production Monitoring & Incident Alerting Runbooks

> Last updated: 2026-12-20 (Phase P195)

Builds on P178 observability (`/api/health`, `/api/ready`, token-protected `/api/metrics`, Sentry, OTel traces) and defines SEV1–SEV3 alerting and incident response.

## Alert Thresholds

| Alert ID | Condition | Severity | First Action |
| :--- | :--- | :--- | :--- |
| `api_down` | `/api/health` fails 2 consecutive checks | **SEV1** | Check Render web logs & Postgres status; roll back last deploy |
| `error_rate_high` | 5xx error rate `> 1.0%` over 5m | **SEV1** | Inspect Sentry top issue & `X-Trace-Id`; rollback if deploy-correlated |
| `p95_latency_high` | p95 API latency `> 400ms` over 10m | **SEV2** | Inspect `dbQueries` slow-query count & `cacheStats` hit rate on `/api/ready` |
| `worker_stalled` | `jobQueue` dead-letters rising or no tick in 30m | **SEV2** | Check `depioro-prod-worker` logs & Upstash Redis lock state |
| `webhook_failures` | Razorpay/WhatsApp webhook failure rate `> 5%` | **SEV2** | Verify HMAC secrets, check Admin Ops Health dead-letter replay |
| `credit_burn_spike` | Daily AI spend `> 2x` baseline | **SEV3** | Review Admin AI Monitor & cap runaway tenant via override |

## Triage Sequence
1. Check `GET /api/health` and `GET /api/ready` (verify `db`, `cacheBackend`, `secretsAudit`, `scalingPosture`, `dbPool`).
2. Pull Prometheus counters from `GET /api/metrics` using `X-Metrics-Token`.
3. Correlate failing requests via `X-Request-Id` / W3C `traceparent` in structured logs and Sentry.
4. For bad releases, revert to the previous Render deploy before debugging forward.

## Post-Mortem Template
- **Incident ID & Severity**:
- **Timeline (IST)**: Detection → Triage → Mitigation → Resolution
- **Root Cause**:
- **Customer Impact**:
- **Follow-Up Action Items** (owner + due date):
