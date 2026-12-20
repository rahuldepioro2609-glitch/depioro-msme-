# Secrets Encryption Audit & Key Rotation Runbook

> Last updated: 2026-12-20 (Phase P182)

DEPIORO AI encrypts stored third-party credentials (Google refresh tokens, Meta access tokens, WhatsApp Cloud tokens, webhook HMAC secrets, TOTP secrets) using **AES-256-GCM** with random 96-bit IVs and authenticated tags.

## Key Inventory & Rotation Cadence

| Env Variable | Purpose | Recommended Cadence |
| :--- | :--- | :--- |
| `TOKEN_ENCRYPTION_KEY` | Primary AES-256-GCM key for DB-stored secrets (`>= 32` chars, distinct from `JWT_SECRET`) | Every 90–180 days (or immediately on suspected exposure) |
| `TOKEN_ENCRYPTION_KEY_PREVIOUS` | Previous key kept temporarily for zero-downtime decryption & re-encryption | Cleared after re-encryption completes |
| `JWT_SECRET` | Signs 15-minute access JWTs & OAuth state tokens (`>= 32` chars) | Every 90 days (forces re-auth via refresh flow) |
| `RAZORPAY_WEBHOOK_SECRET` | HMAC-SHA256 verification of Razorpay billing webhooks | Every 180 days |
| `STRIPE_WEBHOOK_SECRET` | HMAC-SHA256 verification of Stripe webhooks (supports multi-`v1` rotation) | Every 180 days |
| `WHATSAPP_APP_SECRET` | HMAC-SHA256 verification of Meta WhatsApp webhooks | Every 180 days |
| `METRICS_TOKEN` | Bearer / `X-Metrics-Token` protection for `GET /api/metrics` | Every 90 days |

## Zero-Downtime `TOKEN_ENCRYPTION_KEY` Rotation

1. **Generate a new 32+ byte secret**:
   `openssl rand -base64 36`
2. **Stage dual-key environment**:
   - Copy current `TOKEN_ENCRYPTION_KEY` into `TOKEN_ENCRYPTION_KEY_PREVIOUS`.
   - Set `TOKEN_ENCRYPTION_KEY` to the newly generated value.
   - Deploy across web and worker replicas.
3. **Verify health**:
   - Call `GET /api/ready` and confirm `secretsAudit.primaryKeyId` matches the new fingerprint and `secretsAudit.rotationKeyConfigured` is `true`.
4. **Re-encrypt stored ciphertexts**:
   - Run a one-off maintenance pass using `reencryptIfNeeded()` (`server/src/lib/keyRotation.ts`) over encrypted columns (`metaAccessToken`, WhatsApp token, webhook secrets, TOTP secrets).
5. **Finalize cutover**:
   - Confirm zero records require the previous key.
   - Remove `TOKEN_ENCRYPTION_KEY_PREVIOUS` and redeploy.

## Rollback
If decryption failures occur before step 4 completes, swap `TOKEN_ENCRYPTION_KEY_PREVIOUS` back into `TOKEN_ENCRYPTION_KEY` and redeploy immediately.

## Audit Visibility
`GET /api/ready` exposes `secretsAudit` with non-sensitive metadata only (`score`, `grade`, `primaryKeyId`, `rotationKeyConfigured`, `checks`, `warnings`) — raw secret values are never returned or logged.
