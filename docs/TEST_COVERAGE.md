# Backend Critical-Path Test Coverage Report

> Last updated: 2026-12-20 (Phase P186)

Measured directly via Node's built-in `--experimental-test-coverage` runner (`npm --prefix server run verify:security` with coverage enabled, zero extra devDependencies).

## Verified Critical-Path Line Coverage

| Module | Line % | Branch % | Function % |
| :--- | ---: | ---: | ---: |
| `src/lib/keyRotation.ts` | 100.00% | 71.43% | 100.00% |
| `src/lib/rbac.ts` | 100.00% | 84.21% | 100.00% |
| `src/lib/cookies.ts` | 99.42% | 77.50% | 100.00% |
| `src/lib/dataPrivacy.ts` | 99.40% | 75.86% | 85.71% |
| `src/lib/httpSecurityPolicy.ts` | 98.76% | 89.83% | 100.00% |
| `src/lib/rateLimit.ts` | 97.96% | 63.64% | 80.00% |
| `src/lib/owaspHardening.ts` | 97.53% | 78.87% | 92.31% |
| `src/lib/accessibilityAudit.ts` | 97.46% | 85.00% | 90.91% |
| `src/lib/tenancyPosture.ts` | 92.65% | 50.00% | 100.00% |
| `src/lib/atomicBilling.ts` | 92.26% | 60.53% | 91.67% |
| `src/lib/totp.ts` | 92.06% | 82.35% | 88.24% |
| `src/config.ts` | 91.67% | 57.14% | 75.00% |
| `src/lib/apiKeys.ts` | 86.87% | 90.91% | 57.14% |
| `src/lib/invites.ts` | 81.97% | 84.62% | 57.14% |

Every core security, encryption, access-control, privacy, accessibility, and atomic billing domain module exceeds the **80% critical-path line coverage target**.

## Commands
- `npm --prefix server run verify:security` — runs the 12 critical-path security/auth/tenancy/billing test suites.
- `npm --prefix server run test:coverage` — runs the full server test suite with Node's native coverage report.
- `npm test` — runs the complete monorepo test suite.

## Deferred Live Integration Coverage
- Live PostgreSQL-backed integration tests for Prisma transaction rollbacks, `auth.ts` middleware DB lookups, and `sessions.ts` refresh reuse detection against an ephemeral CI Postgres container.
