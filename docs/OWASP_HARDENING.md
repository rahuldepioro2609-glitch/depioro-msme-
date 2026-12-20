# OWASP Top 10 (2021) Application Hardening

> Last updated: 2026-12-20 (Phase P181)

DEPIORO AI enforces baseline OWASP Top 10 (2021) controls in `server/src/app.ts` and `server/src/lib/owaspHardening.ts`, surfaced live on `GET /api/ready` under `owaspPosture`.

## Control Matrix

| ID | Category | Implemented Controls |
| :--- | :--- | :--- |
| **A01** | Broken Access Control | Workspace RBAC matrix (`OWNER`–`VIEWER`), tenant-scoped Prisma queries, `requireAdmin`, `isSafeRedirectUrl()` open-redirect guard |
| **A02** | Cryptographic Failures | AES-256-GCM token/secret encryption at rest, HMAC-SHA256 webhooks & API keys, HSTS header in production |
| **A03** | Injection | Parameterized Prisma queries, Zod validation, `sanitizePayload()` stripping `__proto__`/`constructor`/`prototype` & null bytes, OWASP CSV formula escaping |
| **A04** | Insecure Design | Atomic `$transaction` payment/credit settlement, distributed rate limiting (`auth`/`public`/`ai`), `MAX_JSON_NESTING_DEPTH = 12` |
| **A05** | Security Misconfiguration | `helmet` CSP, `app.disable("x-powered-by")`, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, CORS allowlist |
| **A06** | Vulnerable Components | Zero new runtime npm dependencies policy; automated dependency audit & SBOM scheduled in P189 |
| **A07** | Auth & Identification Failures | 15m access JWT + rotating `RefreshSession` with reuse detection, `HttpOnly` cookie + CSRF double-submit, brute-force lockout, optional TOTP 2FA |
| **A08** | Software & Data Integrity | Constant-time webhook signature verification, SHA-256 backup manifests, idempotency keys |
| **A09** | Logging & Monitoring | Redacted structured logger, tenant `AuditLog`, W3C `traceparent`, token-protected `/api/metrics`, fail-open Sentry reporting |
| **A10** | SSRF | HTTPS-only outbound webhook guard + `isBlockedSsrfHost()` blocking loopback, RFC-1918, link-local, and cloud metadata endpoints |

## Runtime Middleware

`securityHardeningMiddleware()` executes immediately after `express.json()` in `server/src/app.ts`:
- Removes `X-Powered-By` and enforces `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and production HSTS.
- Recursively strips prototype-pollution keys and ASCII null bytes from `req.body` and `req.query`.
- Rejects JSON payloads nested deeper than 12 levels with HTTP `400`.

## Deferred Live Verification
- Automated DAST scan (e.g., OWASP ZAP baseline) against a live staging deployment (`<STAGING_URL>`).
- Full dependency vulnerability scan and SBOM generation (scheduled for **P189**).
