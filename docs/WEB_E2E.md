# Playwright Web E2E Regression Suite

> Last updated: 2026-12-20 (Phase P187)

End-to-end browser regression tests live in `e2e/depioro-regression.spec.ts` with config at `e2e/playwright.config.ts`. No Playwright packages were added to runtime app dependencies (`server/`, `web/`, or `mobile/`).

## Covered Flows
- App shell integrity, WCAG `<html lang="en">`, `<title>`, zoom-safe viewport, and zero uncaught page errors.
- PWA manifest (`/manifest.webmanifest`) and offline fallback (`/offline.html`) availability.
- Protected route handling (`/billing`, `/settings`, `/ai`, `/marketing`) when unauthenticated.
- Mobile viewport (`390×844`) responsive check verifying zero horizontal overflow and visible interactive controls on `/login`.

## Running Against Local or Staging
```bash
# Optional: run without modifying workspace package.json
E2E_BASE_URL=<WEB_URL> npx --yes @playwright/test test -c e2e/playwright.config.ts
```

## Deferred Live Execution
- Live Chromium execution against a running staging deployment (`<WEB_URL>`) and authenticated E2E flows (checkout, campaign approval, review reply) with seeded test credentials.
