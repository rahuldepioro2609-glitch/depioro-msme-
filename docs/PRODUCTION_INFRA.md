# Production Infrastructure-as-Code

> Last updated: 2026-12-20 (Phase P191)

The production blueprint lives in `render.production.yaml` (keeping `render.yaml` intact for staging).

## Topology
- **`depioro-prod-web`**: stateless Docker web/API service (`WORKER_ENABLED=false`, `healthCheckPath: /api/ready`, `autoDeployTrigger: checksPass`).
- **`depioro-prod-worker`**: dedicated Docker background worker (`dockerCommand: node dist/worker.js`, `WORKER_ENABLED=true`).
- **`depioro-prod-db`**: managed PostgreSQL 17 (`region: singapore`).
- **Managed Redis**: Upstash Redis REST (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`).
- **Object Storage**: Cloudflare R2 / S3 (`S3_ENDPOINT`, `S3_REGION=auto`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_BASE_URL`).

## Secret Separation
- `TOKEN_ENCRYPTION_KEY` is generated independently from `JWT_SECRET` so encryption and session-signing domains stay isolated.
- `METRICS_TOKEN` protects `GET /api/metrics`.
- Copy `JWT_SECRET`, `TOKEN_ENCRYPTION_KEY`, and storage/Redis secrets from the web service to the worker service inside Render's Environment tab (never commit secrets to Git).

## Deferred Live Provisioning
- Apply `render.production.yaml` in Render Blueprints, attach Upstash Redis + Cloudflare R2 credentials, and verify `GET /api/ready` returns `secretsAudit.grade: "A"` and `scalingPosture.multiReplicaReady: true`.
