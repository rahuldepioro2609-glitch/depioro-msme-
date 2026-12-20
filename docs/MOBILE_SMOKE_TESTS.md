# Mobile Automated Critical-Flow Smoke Tests

> Last updated: 2026-12-20 (Phase P188)

Zero-dependency automated smoke verification for the Expo / React Native mobile app lives in `server/src/lib/mobileSmokeFlows.test.ts`, complementing `npm --prefix server run verify:mobile` and `cd mobile && npx tsc --noEmit`.

## Covered Critical Flows
1. **Screen Inventory**: verifies all 15 mobile screens (`Ai`, `Auth`, `Billing`, `Bills`, `Customers`, `GeoGrid`, `Home`, `Inbox`, `Khata`, `Marketing`, `More`, `PosterStudio`, `ReviewQrStandee`, `Security`, `Support`) exist and are non-empty.
2. **Store & Build Config**: validates `mobile/app.json` and `mobile/eas.json` (`development`, `preview`, `production` profiles).
3. **Deep Linking**: exercises `@depioro/shared` `parseMobileDeepLink` / `buildMobileDeepLink` across Inbox, Poster Studio, QR Standee, Geo-Grid, Billing, and Support while rejecting unsafe schemes and path traversal.
4. **Offline Queue & SWR Cache**: verifies idempotent mutation deduplication, retry backoff, and max-retry drop thresholds.

## Deferred Physical-Device Checks
- Maestro / Detox UI runs on physical iOS and Android EAS preview builds (`development`/`preview` profiles).
