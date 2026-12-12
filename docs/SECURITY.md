# DEPIORO AI — Security Architecture & Audit Register

> Last audited: 2026-12-12 (Baseline commit `62f26c4`)

## 1. Verified Security Controls (Already Implemented)

| Control | Implementation Location | Status |
| :--- | :--- | :--- |
| Production JWT secret length check (`>= 32` chars) | `server/src/config.ts` | Verified |
| GBP refresh token encryption at rest (AES-256-GCM) | `server/src/routes/googleConnect.ts` / crypto lib | Verified |
| Secret stripping on business API responses | `server/src/lib/serialize.ts` (`publicBusiness`) | Verified |
| Timing-safe Razorpay webhook HMAC verification | `server/src/routes/billing.ts` (`x-razorpay-signature`) | Verified |
| Timing-safe Meta WhatsApp webhook HMAC verification | `server/src/routes/whatsappWebhook.ts` (`x-hub-signature-256`) | Verified |
| Webhook idempotency table | `PaymentWebhookEvent` (`eventId` unique) | Verified |
| HTTP security headers (`helmet`) & explicit CORS allowlist | `server/src/app.ts` | Verified |
| Tenant scoping middleware (`requireAuth`, `requireBusiness`, `requireAdmin`) | `server/src/lib/auth.ts` | Verified |
| Atomic AI credit deduction + failure refund | `server/src/services/credits.ts` | Verified |

## 2. Open Security Findings & Remediation Plan

| ID | Severity | Finding | Target Phase |
| :--- | :--- | :--- | :--- |
| **SEC-01** | **Critical** | `Business.metaAccessToken` is stored in plaintext in PostgreSQL (unlike `gbpRefreshToken`). Must encrypt with AES-256-GCM before storing and decrypt only in server-side Meta publish/WA services. | Phase 81 (or expedited in Stage 03) |
| **SEC-02** | **High** | Stateless 30-day JWTs cannot be revoked on logout, password reset, or account suspension. Migrate to short-lived access tokens (15m) + rotating DB-backed `RefreshSession` tokens. | Phase 21 |
| **SEC-03** | **High** | Web client stores auth tokens in `localStorage`, increasing XSS token-theft impact. Migrate web sessions to `HttpOnly; Secure; SameSite=Lax` cookies with CSRF double-submit protection. | Phase 22 |
| **SEC-04** | **High** | In-memory rate limiter (`server/src/lib/rateLimit.ts`) resets on restart and does not enforce limits across multiple server replicas, weakening brute-force defense on `/api/auth`. | Phase 6 |
| **SEC-05** | **Medium** | Transactional email defaults to `"mock"`; `/register` and `/forgot-password` do not send real verification/reset links in production. | Phase 23–25 |
| **SEC-06** | **Medium** | Single-owner tenancy (`Business.ownerId`) lacks granular workspace RBAC (`OWNER`, `ADMIN`, `MANAGER`, `STAFF`, `VIEWER`) and cross-tenant automated penetration tests. | Phase 31–32, 40 |
| **SEC-07** | **Medium** | `billing.ts` `/verify` grants AI credits outside the Prisma `$transaction` that marks the payment paid; crash between statements causes financial/credit state divergence. | Phase 131 |
| **SEC-08** | **Low** | Helmet CSP permits `style-src 'unsafe-inline'` and uploads lack strict magic-byte MIME verification. | Phase 183 |

## 3. Mandatory Engineering Security Rules

1. **No Secrets in Code or Logs:** Never commit `.env` files, API keys, OAuth tokens, or database credentials. Redact `authorization`, `cookie`, `password`, and token fields in structured logs.
2. **Raw Body Verification for Webhooks:** Keep `express.json({ verify })` capturing `req.rawBody` for cryptographic HMAC verification on all inbound third-party webhooks.
3. **Zero Trust on Tenant IDs:** Never accept `businessId` or `userId` from request bodies to authorize access; always derive tenant context from verified session + `WorkspaceMember` / `Business.ownerId`.
4. **Parameterized Queries Only:** All database access goes through Prisma Client; any `$queryRaw` must use tagged template parameters (never string interpolation).
5. **Financial Atomicity:** All payment state transitions, subscription activations, and AI credit ledger mutations must execute inside a single Prisma `$transaction`.
