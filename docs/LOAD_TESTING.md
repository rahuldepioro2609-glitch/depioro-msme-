# DEPIORO AI — Load & Stress Testing Guide (Phase 179)

## Overview
Load testing uses k6 with a parameterized scenario runner at `load-tests/depioro-api.k6.js` and an SLO evaluator at `server/src/lib/loadTestConfig.ts`.

## Scenarios
| Scenario | Max VUs | Goal |
| :--- | :---: | :--- |
| `smoke` | 2 | Quick sanity check on `/api/health`, `/api/ready`, `/api/meta` |
| `load` | 25 | Sustained peak Indian MSME traffic profile (5m) |
| `stress` | 120 | Ramp past nominal capacity to surface DB pool / CPU limits (6m) |
| `spike` | 150 | Sudden festival-campaign burst testing rate limits & recovery (2m45s) |

## SLO Thresholds
- `http_req_duration`: `p(95) < 400ms`, `p(99) < 900ms`
- `http_req_failed`: `< 1.00%`
- Minimum steady throughput: `>= 20 req/s` (evaluator default)

## Running Locally or Against Staging
```bash
k6 run -e SCENARIO=smoke load-tests/depioro-api.k6.js
k6 run -e SCENARIO=load  -e BASE_URL=<STAGING_URL> load-tests/depioro-api.k6.js
k6 run -e SCENARIO=stress -e BASE_URL=<STAGING_URL> load-tests/depioro-api.k6.js
k6 run -e SCENARIO=spike -e BASE_URL=<STAGING_URL> load-tests/depioro-api.k6.js
```

## Safety Guardrails
- Never run `stress` or `spike` against production without prior approval and read-replica isolation.
- Watch `GET /api/ready` (`dbPool`, `dbQueries`, `cacheStats`, `observability`) during ramps.
- Use `METRICS_TOKEN` when scraping `GET /api/metrics` during tests.
