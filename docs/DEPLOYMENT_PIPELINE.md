# Zero-Downtime Deployment Pipeline

> Last updated: 2026-12-20 (Phase P192)

`.github/workflows/deploy.yml` enforces a **Pre-Flight → Staging → Production** promotion gate using GitHub Environments.

## Required Secrets & Variables
- **Staging Environment**: `RENDER_STAGING_DEPLOY_HOOK` (secret), `STAGING_API_URL` (variable).
- **Production Environment** (enable Required Reviewers in GitHub Settings): `RENDER_PROD_WEB_DEPLOY_HOOK`, `RENDER_PROD_WORKER_DEPLOY_HOOK` (secrets), `PROD_API_URL` (variable).

## Expand-and-Contract DB Migrations
1. Add nullable columns/new tables first (`prisma migrate deploy` runs before app traffic shifts).
2. Deploy application code writing both old and new fields if renaming.
3. Drop deprecated columns only in a subsequent release after verifying zero references.

## Smoke Verification & Rollback
- `scripts/smoke-deploy.sh <BASE_URL>` polls `/api/health` and `/api/ready` (`12` attempts × `10s`).
- On failure, roll back to the previous Render deploy in the Render dashboard and pause worker deploys until DB health is confirmed.
