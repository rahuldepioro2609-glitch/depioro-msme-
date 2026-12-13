# DEPIORO AI — Master Phase Tracker

> Last updated: 2026-12-13
> Rule: Never mark a phase `Verified` or `Production-Ready` without direct command/test evidence.

## Stage 01: Product Audit & Architecture (P001–P010)

| Phase | Title | Implemented | Tested | Verified | Prod-Ready | Evidence / Notes |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **P001** | Complete Existing Repository Audit | Yes | N/A | Yes | N/A | Audited `server/`, `web/`, `mobile/`, 33 Prisma models, 17 routes, live Render `/api/health` 200. |
| **P002** | Engineering Governance (`/docs` Foundation) | Yes | N/A | Yes | Yes | Created `ARCHITECTURE.md`, `SECURITY.md`, `API.md`, `ROADMAP_200.md`, `PHASE_TRACKER.md`. |
| **P003** | Monorepo Workspace & `packages/shared` | Yes | Yes | Yes | Yes | Created `@depioro/shared` (enums, DTOs, error codes, brand tokens, validators), wired into `server`, `web`, `mobile`, `Dockerfile`, and passed 4/4 unit tests + full `typecheck`. |
| **P004** | Automated Test Harness & GitHub Actions CI | Yes | Yes | Yes | Yes | Fixed `server` test runner (`node --import tsx/esm --test`), added 6 backend unit tests + 4 shared tests (10/10 passing), root `npm test`, and `.github/workflows/ci.yml`. |
| **P005** | Structured Logging, Correlation IDs & Errors | Yes | Yes | Yes | Yes | Upgraded `logger.ts` with recursive redaction & `AsyncLocalStorage` `requestId`, added `requestIdMiddleware`, standardized `HttpError`/`errorHandler` with `@depioro/shared` `ERROR_CODES`, and passed 13/13 tests. |
| **P006** | Redis Layer (Distributed Rate Limit & Cache) | Yes | Yes | Yes | Yes | Built pluggable `CacheStore` (`MemoryCacheStore` + zero-dependency `UpstashRestCacheStore` with fail-open fallback), upgraded `createRateLimiter` with `X-RateLimit-*` + `ERROR_CODES.RATE_LIMITED`, added `render.yaml` vars, 16/16 tests passing. |
| **P007** | BullMQ / Idempotent Worker Architecture | Yes | Yes | Yes | Yes | Added distributed `acquireLock`/`releaseLock` to `CacheStore`, built `JobQueue` with retries & dead-letter ring buffer, refactored `server/src/index.ts` with `WORKER_ENABLED` toggle + graceful stop, 20/20 tests passing. |
| **P008** | Object Storage Migration (S3 / Cloudflare R2) | Yes | Yes | Yes | Yes | Built zero-dependency AWS SigV4 `S3ObjectStorage` (`objectStorage.ts`), wired `images.ts` to offload blobs to S3/R2 with DB quota metadata & legacy fallback, added `render.yaml` vars, 21/21 tests passing. |
| **P009** | OpenAPI 3.1 Spec & `/api/v1` Versioning | Yes | Yes | Yes | Yes | Added `/api/v1/*` alias + `X-API-Version: 1` header, `GET /api/openapi.json` (OpenAPI 3.1.0), enriched `/api/health` runtime telemetry, and passed 23/23 tests. |
| **P010** | Staging/Prod Parity, DB Seeding & Probes | Yes | Yes | Yes | Yes | Created idempotent `server/prisma/seed-prod.ts` (`db:seed:prod`), added `GET /api/ready` readiness probe (DB, plan count, AI, cache, storage, jobQueue stats), updated OpenAPI spec, 23/23 tests passing. **Stage 01 Complete.** |

## Stage 02: UI/UX & Design System (P011–P020)

| Phase | Title | Implemented | Tested | Verified | Prod-Ready | Evidence / Notes |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **P011** | Unified DEPIORO AI Design Tokens | Yes | Yes | Yes | Yes | Synced `DEPIORO_BRAND`, `DEPIORO_DARK_COLORS`, `DEPIORO_RADII`, `DEPIORO_SPACING` across `@depioro/shared`, `web/src/index.css` (Tailwind v4 + dark vars), and `mobile/src/ui.tsx`. |
| **P012** | Core UI Primitives Library | Yes | Yes | Yes | Yes | Added `Drawer`, `Skeleton`, `SkeletonCard`, `Tabs`, `Alert`, `Kbd`, and `brand` gradient `Button` variant in `web/src/components/ui.tsx`; verified with Vite production build & fixed `mobile/metro.config.js` for `@depioro/shared`. |
| **P013** | Enterprise App Shell & Theme Toggle | Yes | Yes | Yes | Yes | Upgraded `Layout.tsx` with persistent collapsible sidebar (`⌘B`), compact workspace switcher, sticky glassmorphic top bar with dynamic breadcrumbs, `⌘K` search trigger, and Light/Dark theme engine (`web/src/lib/theme.ts` + `index.css`). |
| **P014** | Global `⌘K` Command Palette & Quick Actions | Yes | Yes | Yes | Yes | Built zero-dependency `CommandPalette.tsx` (`⌘K` / `Ctrl+K` + topbar trigger) with multi-token fuzzy search, keyboard navigation, Quick Actions, full route/tab navigation, and instant workspace switching; mounted in `Layout.tsx`. |
| **P015** | Data Visualization & Enterprise `DataTable` | Yes | Yes | Yes | Yes | Added `Sparkline` + trend `delta` pills to `StatCard` (`ui.tsx`), created generic `DataTable.tsx` (search, sort, filter pills, pagination, RFC-4180 CSV export, skeleton states), and upgraded `Customers.tsx` live. |
| **P016** | Error Boundaries, Offline Banner & Skeletons | Yes | Yes | Yes | Yes | Built `ErrorBoundary.tsx` (root + route-scoped auto-reset), `OfflineBanner.tsx` (live offline/reconnect status), and `PageSkeleton` Suspense transitions in `App.tsx` + `Layout.tsx`. |
| **P017** | Mobile UI Primitives & Resilience Parity | Yes | Yes | Yes | Yes | Added `Skeleton`, `SkeletonCard`, `Alert`, `StatCard` (with trend deltas), and `Tabs` to `mobile/src/ui.tsx`, plus React Native `ErrorBoundary` wrapped around `mobile/App.tsx`; verified with Expo Metro web bundle & `tsc`. |
| **P018** | Full-Stack Guided Onboarding & Launch Readiness | Yes | Yes | Yes | Yes | Built weighted activation engine (`server/src/lib/activation.ts` + 3 unit tests), live `GET /api/business/activation` endpoint, and interactive `ActivationChecklist.tsx` mounted on Home Overview. |
| **P019** | Full-Stack Workspace Activity & Audit Feed | Yes | Yes | Yes | Yes | Built activity aggregation engine (`server/src/lib/activity.ts` + 3 unit tests), live `GET /api/business/activity` endpoint across 6 Prisma tables, slide-over `ActivityDrawer.tsx`, and wired into `Layout.tsx` + `CommandPalette.tsx`. |
| **P020** | Accessibility Polish, `?` Shortcuts & OpenAPI Sync | Yes | Yes | Yes | Yes | Added WCAG skip-to-content link, global `?` `ShortcutsModal.tsx` (also in `⌘K`), documented `/business/activation` & `/business/activity` in OpenAPI 3.1, verified 29/29 tests + full builds. **Stage 02 Complete.** |

## Stage 03: Authentication & Identity (P021–P030)

| Phase | Title | Implemented | Tested | Verified | Prod-Ready | Evidence / Notes |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **P021** | Short-Lived Access JWT & Rotating `RefreshSession` | Yes | Yes | Yes | Yes | Added `RefreshSession` Prisma model, `sessions.ts` rotating token engine with OAuth2 reuse detection & audit logs, 15m access JWT + instant session check, `/auth/refresh`, `/auth/logout`, `/auth/sessions*` routes + OpenAPI, Web silent refresh retry (`api.ts`), and `ActiveSessionsCard.tsx` in Settings; 33/33 tests passing. |
| **P022** | `HttpOnly` Cookie Auth for Web + CSRF Protection | Yes | Yes | Yes | Yes | Built zero-dependency `cookies.ts` (`depioro_rt` `HttpOnly; SameSite=Lax; Path=/api` + `depioro_csrf` double-submit CSRF middleware + `GET /api/auth/csrf`), enabled CORS `credentials: true`, removed refresh tokens from Web `localStorage` (in-memory 15m JWT + cookie silent boot), kept Mobile Bearer compatibility, 37/37 tests passing. |
| **P023** | Transactional Email Engine (Resend + Templates) | Yes | Yes | Yes | Yes | Built zero-dependency Resend/mock `providers/email.ts` + 4 XSS-safe branded HTML templates (`emailTemplates.ts`), wired into register, `/auth/resend-verification`, forgot/reset password, and token-reuse security alerts, exposed `emailProvider` on `/api/ready`, added `EmailVerifyBanner.tsx` + `Login.tsx` token links, 40/40 tests passing. |
| **P024** | Email Verification Guardrails & Account Security UI | Yes | Yes | Yes | Yes | Added `requireVerifiedEmail` middleware (enforced on billing subscribe/cancel with phone-only MSME fallback), 60s `cacheStore` cooldown on `/resend-verification`, auto email-verify & other-session revocation on `/auth/profile` updates, `AccountSecurityCard.tsx` in Settings, 41/41 tests passing. |
| **P025** | Brute-Force Lockout, Password Policy & Security Trail | Yes | Yes | Yes | Yes | Added shared `evaluatePasswordStrength` policy in `@depioro/shared`, distributed `loginLockout` guard (`lockout.ts`, 5 attempts -> 15m lock + alert email + `AuditLog`), `GET /api/auth/security-events` + OpenAPI, live `PasswordStrengthMeter.tsx` on Login & Settings, and Recent Security Activity feed in `ActiveSessionsCard.tsx`; 43/43 tests passing. |
| **P026** | Google OAuth Sign-In / Sign-Up (Web + Mobile) | Yes | Yes | Yes | Yes | Added `googleId` & `avatarUrl` on Prisma `User` (pushed to Postgres), built zero-dependency `googleAuth.ts` (HMAC-signed state, OAuth2 code exchange, ID-token verification) + 2 unit tests, added `/auth/providers`, `/auth/google/start`, `/auth/google/callback`, `POST /auth/google` with verified-email account linking & `AuditLog`, exposed `googleAuth` on `/api/ready`, updated OpenAPI, and built `GoogleSignInButton` on Web + mobile Google OAuth API helpers; 45/45 tests passing. |
| **P027** | Hardened OTP Login (Cooldown, Lockout & Multi-Channel) | Yes | Yes | Yes | Yes | Built `otpPolicy.ts` (60s distributed `cacheStore` resend cooldown, per-phone & per-IP flood guard, `otpVerifyLockout` 5-attempt 15m lock, SMS <-> WhatsApp automatic failover) + 2 unit tests, upgraded `/auth/otp/request` & `/auth/otp/verify` with prior-OTP invalidation, suspended-user check & `AuditLog` (`AUTH_OTP_FAILED`/`AUTH_OTP_LOCKED`), updated OpenAPI, and added SMS/WhatsApp toggle + 60s countdown timer on Web Login; 47/47 tests passing. |
| **P028** | Mobile Rotating Refresh Sessions & Active Devices | Yes | Yes | Yes | Yes | Upgraded `mobile/src/api.ts` & `mobile/src/context.tsx` with `SecureStore` rotating `refreshToken` storage, single-flight silent 401 refresh retry, cold-start refresh hydration, and remote `/auth/logout` revocation; passed `refreshToken` in `mobile/src/screens/Auth.tsx`; built native `mobile/src/screens/Security.tsx` (account badges, active device revocation, sign-out-others, security activity feed) wired into `More.tsx` & `App.tsx`; 47/47 tests + full server/web/mobile builds passing. |
| **P029** | Optional TOTP Two-Factor Authentication (2FA) & Recovery | Yes | Yes | Yes | Yes | Added `twoFactorEnabled`, `twoFactorSecret`, `twoFactorRecoveryHashes` to Prisma `User` (pushed to Postgres), built zero-dependency RFC 6238 `totp.ts` (AES-256-GCM secret encryption, single-use recovery codes, challenge JWT, brute-force lockout) + 2 unit tests, added `/auth/2fa/setup`, `/enable`, `/disable`, `/verify` + OpenAPI, built `TwoFactorCard.tsx` in Web Settings, wired 2FA challenge step in Web Login, and added 2FA status/events in Mobile Security; 49/49 tests passing. |
| **P030** | Auth Verification Suite, Posture Audit & Stage 03 Sign-off | Yes | Yes | Yes | Yes | Built `authPosture.ts` runtime security posture scoring exposed on `GET /api/ready`, added `authPosture.test.ts` (token-isolation + TOTP/recovery lifecycle + posture checks), added `verify:auth` suite script, updated `docs/SECURITY.md` closing SEC-02/03/04/05, verified 51/51 tests + full server/web/mobile builds. **Stage 03 Complete.** |

## Stage 04: Business Management & Multi-Tenancy (P031–P040)

| Phase | Title | Implemented | Tested | Verified | Prod-Ready | Evidence / Notes |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **P031** | Workspace Membership & Granular RBAC (`OWNER`..`VIEWER`) | Yes | Yes | Yes | Yes | Added `WorkspaceRole` enum & `WorkspaceMember` Prisma model (synced to Postgres), shared RBAC permission matrix (`packages/shared/src/rbac.ts`), `requireWorkspaceRole`/`requireWorkspacePermission` middleware (`server/src/lib/rbac.ts`), upgraded `requireAuth` for multi-member workspaces, enforced `workspace.edit` & `workspace.billing` guards, added `/business/permissions` & `/business/members*` + OpenAPI, built `TeamMembersCard.tsx` in Settings; 54/54 tests passing. |
| **P032** | Team Invitations (Email + Shareable Links & Acceptance) | Yes | Yes | Yes | Yes | Added `InviteStatus` enum & `WorkspaceInvite` Prisma model (synced to Postgres), built HMAC-hashed 7-day invite engine (`invites.ts`) + `workspaceInviteTemplate` email, added `/business/invites*`, `/business/invites/accept`, and `/public/invites/:token` + OpenAPI, upgraded `TeamMembersCard.tsx` with invite form/copy-link/revoke, built `/invite/:token` (`AcceptInvite.tsx`) with post-login `returnTo`; 55/55 tests passing. |
| **P033** | Multi-Business Switcher, Role Badges & Role-Aware UI Guards | Yes | Yes | Yes | Yes | Added client RBAC helpers (`web/src/lib/rbac.ts`, `mobile/src/rbac.ts`), exposed `workspaceRole` & `can(permission)` on Web & Mobile `useAuth()`, upgraded Workspace Switcher (Owned vs Shared grouping + role badges + switch toast), added role-aware sidebar/CommandPalette (`⌘K`) nav filtering & topbar role pill, guarded Business Settings (`workspace.edit`) & Billing (`workspace.billing`) with read-only banners, and added Mobile `More.tsx` parity; 56/56 tests + full builds passing. |
| **P034** | Workspace Profile, Brand Kit, Hours & Multi-Branch Metadata | Yes | Yes | Yes | Yes | Added `description`, `websiteUrl`, `branchCode`, `branchLabel`, `timezone`, `businessHours`, and `socialLinks` to Prisma `Business` (synced to Postgres), built `businessProfile.ts` + 4 unit tests (hours normalization, live IST open/closed status, URL/social sanitization, 2 MB PNG/JPEG/WebP brand-asset validator), added `POST/DELETE /business/brand-asset` + OpenAPI, built `BrandProfileCard.tsx` in Settings, and upgraded `PublicStore.tsx` with logo, cover banner, branch label, live open status, and social links; 60/60 tests + full builds passing. |
| **P035** | Workspace Ownership Transfer, Leave & Archive Guardrails | Yes | Yes | Yes | Yes | Added `archivedAt`, `archivedById`, and `archiveReason` (+ composite index) to Prisma `Business`, built `workspaceLifecycle.ts` + 4 unit tests (name confirmation, ownership transfer, leave guard, 30-day archive/restore window), filtered archived workspaces across `requireAuth`, `/auth/*`, `/public/store/*`, `/public/invites/*`, and plan quotas, added `/business/transfer-ownership`, `/business/leave`, `/business/archive`, `/business/archived`, and `/business/:id/restore` + OpenAPI, and built `WorkspaceLifecycleCard.tsx` in Settings; 64/64 tests + full builds passing. |
| **P036** | Workspace Audit Trail, Activity Filters & Compliance Export | Yes | Yes | Yes | Yes | Built `workspaceAudit.ts` + 4 unit tests (action categorization, severity mapping, human-readable summaries, date-range validation, RFC-4180 CSV export with OWASP formula-injection protection), logged `WORKSPACE_PROFILE_UPDATED` on `PUT /business`, added tenant-scoped `GET /business/audit-logs` (cursor pagination + filters, `workspace.team.view`) and `GET /business/audit-logs/export` (CSV/JSON + `WORKSPACE_AUDIT_EXPORTED` logging, `workspace.team.manage`) + OpenAPI 3.1, and built `WorkspaceAuditCard.tsx` in Settings; 68/68 tests + full builds passing. |

## Stage Overview (Stages 02–20)

| Stage | Phases | Focus Area | Status |
| :--- | :--- | :--- | :--- |
| Stage 02 | P011–P020 | UI/UX & Design System | Complete (10/10) |
| Stage 03 | P021–P030 | Authentication & Identity | Complete (10/10) |
| Stage 04 | P031–P040 | Business Management & Multi-Tenancy | In Progress (6/10) |
| Stage 05 | P041–P050 | Google Business Profile Ecosystem | Not Started |
| Stage 06 | P051–P060 | Local SEO & Geo-Grid Intelligence | Not Started |
| Stage 07 | P061–P070 | Reviews & Reputation Management | Not Started |
| Stage 08 | P071–P080 | AI Content Studio | Not Started |
| Stage 09 | P081–P090 | Social Media Publishing | Not Started |
| Stage 10 | P091–P100 | WhatsApp & Communication Engine | Not Started |
| Stage 11 | P101–P110 | CRM & Lead Management | Not Started |
| Stage 12 | P111–P120 | Marketing Automation | Not Started |
| Stage 13 | P121–P130 | AI Agents & Business Intelligence | Not Started |
| Stage 14 | P131–P140 | Subscription, Billing & Credits | Not Started |
| Stage 15 | P141–P150 | Agency & Multi-Branch Management | Not Started |
| Stage 16 | P151–P160 | Super Admin & Customer Support | Not Started |
| Stage 17 | P161–P170 | Mobile Experience & PWA | Not Started |
| Stage 18 | P171–P180 | Performance & Scalability | Not Started |
| Stage 19 | P181–P190 | Security, Accessibility & Quality Assurance | Not Started |
| Stage 20 | P191–P200 | Production Deployment & Launch | Not Started |
