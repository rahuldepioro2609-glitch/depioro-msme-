# DEPIORO AI — Security Architecture & Audit Register

> Last audited: 2026-12-15 (Stage 09 — P081 SEC-01 Resolved)

## 1. Verified Security Controls (Implemented & Tested)

| Control | Implementation Location | Stage / Status |
| :--- | :--- | :--- |
| Production JWT secret length check (`>= 32` chars) | `server/src/config.ts` | Stage 01 — Verified |
| Short-lived 15m Access JWT + Rotating DB `RefreshSession` | `server/src/lib/auth.ts`, `server/src/lib/sessions.ts` | Stage 03 (P021) — Verified |
| OAuth2 Refresh Token Reuse Detection (family revocation + alert) | `server/src/lib/sessions.ts` | Stage 03 (P021) — Verified |
| `HttpOnly; SameSite=Lax` Refresh Cookie + Double-Submit CSRF | `server/src/lib/cookies.ts`, `web/src/lib/api.ts` | Stage 03 (P022) — Verified |
| Transactional Email Engine (Resend + XSS-safe HTML templates) | `server/src/providers/email.ts`, `emailTemplates.ts` | Stage 03 (P023) — Verified |
| Email Verification Guardrails on Billing + Cooldown | `server/src/lib/auth.ts` (`requireVerifiedEmail`) | Stage 03 (P024) — Verified |
| Shared Password Strength Policy + Distributed Brute-Force Lockout | `packages/shared`, `server/src/lib/lockout.ts` | Stage 03 (P025) — Verified |
| Google OAuth Sign-In / Sign-Up (HMAC state + verified-email link) | `server/src/lib/googleAuth.ts`, `server/src/routes/auth.ts` | Stage 03 (P026) — Verified |
| Hardened OTP Login (60s cooldown, flood guard, SMS/WhatsApp failover) | `server/src/lib/otpPolicy.ts`, `server/src/routes/auth.ts` | Stage 03 (P027) — Verified |
| Mobile SecureStore Rotating Refresh Sessions & Remote Revocation | `mobile/src/api.ts`, `mobile/src/screens/Security.tsx` | Stage 03 (P028) — Verified |
| RFC 6238 TOTP 2FA (AES-256-GCM secret + 8 single-use recovery codes) | `server/src/lib/totp.ts`, `web/src/components/TwoFactorCard.tsx` | Stage 03 (P029) — Verified |
| Runtime Auth Security Posture Telemetry (`/api/ready`) | `server/src/lib/authPosture.ts`, `server/src/app.ts` | Stage 03 (P030) — Verified |
| Distributed Rate Limiter (`CacheStore` / Upstash Redis REST) | `server/src/lib/cache.ts`, `server/src/lib/rateLimit.ts` | Stage 01 (P006) — Verified |
| GBP refresh token encryption at rest (AES-256-GCM) | `server/src/routes/googleConnect.ts` | Stage 01 — Verified |
| Secret stripping on business API responses | `server/src/lib/serialize.ts` (`publicBusiness`) | Stage 01 — Verified |
| Timing-safe Razorpay & Meta WhatsApp webhook HMAC verification | `server/src/routes/billing.ts`, `whatsappWebhook.ts` | Stage 01 — Verified |
| Webhook idempotency table | `PaymentWebhookEvent` (`eventId` unique) | Stage 01 — Verified |
| HTTP security headers (`helmet`), CORS allowlist & log redaction | `server/src/app.ts`, `server/src/lib/logger.ts` | Stage 01 — Verified |
| Tenant scoping middleware (`requireAuth`, `requireBusiness`, `requireAdmin`) | `server/src/lib/auth.ts` | Stage 01 — Verified |
| Atomic AI credit deduction + failure refund | `server/src/services/credits.ts` | Stage 01 — Verified |
| 6-Tier Workspace RBAC (`OWNER..VIEWER`) & Anti-Escalation Guards | `packages/shared/src/rbac.ts`, `server/src/lib/rbac.ts` | Stage 04 (P031–P033) — Verified |
| HMAC-Hashed 7-Day Team Invitations & Email-Match Enforcement | `server/src/lib/invites.ts`, `server/src/routes/business.ts` | Stage 04 (P032) — Verified |
| Archived Workspace Isolation & 30-Day Recovery Guardrails | `server/src/lib/workspaceLifecycle.ts`, `server/src/lib/auth.ts` | Stage 04 (P035) — Verified |
| Tenant-Scoped Audit Trail & OWASP Formula-Safe CSV/JSON Export | `server/src/lib/workspaceAudit.ts`, `WorkspaceAuditCard.tsx` | Stage 04 (P036) — Verified |
| Scoped `dp_live_*` Workspace API Keys (Non-Escalating `STAFF` + Rotation) | `server/src/lib/apiKeys.ts`, `server/src/lib/auth.ts` | Stage 04 (P037) — Verified |
| Outbound Webhooks (HTTPS SSRF Guard, AES-256-GCM Secret, HMAC Replay Window) | `server/src/lib/workspaceWebhooks.ts` | Stage 04 (P038) — Verified |
| Plan Entitlements, Feature Overrides & Live HTTP 402 Quota Enforcement | `packages/shared/src/entitlements.ts`, `server/src/lib/entitlements.ts` | Stage 04 (P039) — Verified |
| Multi-Tenancy Isolation Suite & Runtime Posture Telemetry (`/api/ready`) | `server/src/lib/tenancyPosture.ts`, `tenancyPosture.test.ts` | Stage 04 (P040) — Verified |
| Meta access token encryption at rest (AES-256-GCM) & single-use OAuth state nonces | `server/src/lib/metaLifecycle.ts`, `server/src/routes/metaConnect.ts`, `server/src/providers/social.ts` | Stage 09 (P081) — Verified |

## 2. Security Findings Register

| ID | Severity | Finding | Status / Target Phase |
| :--- | :--- | :--- | :--- |
| **SEC-01** | **Critical** | `Business.metaAccessToken` is stored in plaintext in PostgreSQL (unlike `gbpRefreshToken` and `twoFactorSecret`). Encrypt with AES-256-GCM before storing and decrypt only in server-side Meta publish/WA services. | **Resolved** in Phase 81 (`metaLifecycle.ts`, `metaConnect.ts`, `social.ts`, `ai.ts`) |
| **SEC-02** | **High** | Stateless 30-day JWTs cannot be revoked on logout, password reset, or account suspension. | **Resolved** in Phase 21 (`RefreshSession` + 15m JWT) |
| **SEC-03** | **High** | Web client stored auth tokens in `localStorage`, increasing XSS token-theft impact. | **Resolved** in Phase 22 (`HttpOnly` cookie + CSRF) |
| **SEC-04** | **High** | In-memory rate limiter reset on restart and lacked cross-replica enforcement. | **Resolved** in Phase 6 (`UpstashRestCacheStore`) |
| **SEC-05** | **Medium** | Transactional email lacked real provider & verification/reset links. | **Resolved** in Phases 23–25 (Resend + templates + guardrails) |
| **SEC-06** | **Medium** | Single-owner tenancy (`Business.ownerId`) lacks granular workspace RBAC (`OWNER`, `ADMIN`, `MANAGER`, `STAFF`, `VIEWER`) and cross-tenant automated tests. | **Resolved** in Stage 04 (Phases 31–40; `verify:tenancy` suite + `tenancyPosture`) |
| **SEC-07** | **Medium** | `billing.ts` `/verify` grants AI credits outside the Prisma `$transaction` that marks the payment paid. | Open — Target Stage 14 (Phase 131) |
| **SEC-08** | **Low** | Helmet CSP permits `style-src 'unsafe-inline'` and uploads lack strict magic-byte MIME verification. | Open — Target Stage 19 (Phase 183) |

## 3. Mandatory Engineering Security Rules

1. **No Secrets in Code or Logs:** Never commit `.env` files, API keys, OAuth tokens, or database credentials. Redact `authorization`, `cookie`, `password`, and token fields in structured logs.
2. **Raw Body Verification for Webhooks:** Keep `express.json({ verify })` capturing `req.rawBody` for cryptographic HMAC verification on all inbound third-party webhooks.
3. **Zero Trust on Tenant IDs:** Never accept `businessId` or `userId` from request bodies to authorize access; always derive tenant context from verified session + `WorkspaceMember` / `Business.ownerId`.
4. **Parameterized Queries Only:** All database access goes through Prisma Client; any `$queryRaw` must use tagged template parameters (never string interpolation).
5. **Financial Atomicity:** All payment state transitions, subscription activations, and AI credit ledger mutations must execute inside a single Prisma `$transaction`.
