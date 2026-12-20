# DEPIORO AI — Global Launch Review & v2 Handoff (P200)

## 200-Phase Roadmap Status

- **Stages 01–20 (P001–P200)**: **200 / 200 phases implemented in repository**, tested via native `node:test`, TypeScript server/web/mobile builds, CI performance budgets, and CycloneDX SBOM checks.
- **Zero New Dependencies**: All Stage 18–20 engines, security policies, SBOM generator, and launch evaluators use built-in Node/Web primitives.

## Post-Launch SLA Targets

| Metric | Target | Reference |
| :--- | :--- | :--- |
| Availability | `>= 99.9%` | `docs/INCIDENT_RUNBOOK.md` |
| API P95 Latency | `<= 500 ms` | `docs/LOAD_TESTING.md` |
| 5xx Error Rate | `<= 1.0%` | `docs/CLOSED_BETA_PLAYBOOK.md` |
| RPO / RTO | `<= 15m` / `<= 60m` | `docs/BACKUP_AND_PITR.md` |
| SEV1 Acknowledge | `<= 15m` | `docs/INCIDENT_RUNBOOK.md` |

## Operational Runbooks

- Infrastructure Blueprint: `render.production.yaml`, `docs/PRODUCTION_INFRA.md`
- Deployment & Rollback: `.github/workflows/deploy.yml`, `scripts/smoke-deploy.sh`, `docs/DEPLOYMENT_PIPELINE.md`
- Edge TLS / WAF: `server/src/lib/edgeWafPolicy.ts`, `docs/DOMAIN_SSL_WAF.md`
- Provider Certification: `server/src/lib/providerCertification.ts`, `docs/PROVIDER_CERTIFICATION.md`
- Incident Response: `server/src/lib/incidentAlerts.ts`, `docs/INCIDENT_RUNBOOK.md`
- Activation & Growth Loops: `server/src/lib/activationDrip.ts`, `docs/ACTIVATION_GROWTH_LOOPS.md`
- Beta Telemetry & Funnel: `server/src/lib/betaTelemetry.ts`, `server/src/lib/conversionFunnel.ts`

## Remaining Live Cloud & Vendor Actions (External Consoles)

Before switching real customer traffic, complete these operator actions outside this repository:
1. Apply `render.production.yaml` in Render and configure managed PostgreSQL 17, Upstash Redis REST, Cloudflare R2/S3, and independent production secrets.
2. Configure Cloudflare DNS CNAMEs, Full (Strict) TLS 1.3, HSTS preload, and WAF rules (`docs/DOMAIN_SSL_WAF.md`).
3. Complete external approvals: Meta App Review (Social + WhatsApp), Google GBP API quota, Razorpay live KYC (`rzp_live_*`), and Resend domain verification.
4. Wire PagerDuty/Slack alert routing, Sentry DSN, and OpenTelemetry collector endpoints.
5. Run live staging gates: `e2e/` Playwright Chromium suite, Maestro mobile smoke flows, k6 load ramp, `pg_dump`/`pg_restore` drill, and online `npm audit --omit=dev`.
6. Execute the 10–25 business closed beta (`docs/CLOSED_BETA_PLAYBOOK.md`) and tune onboarding/pricing from live funnel telemetry.

## Recommended v2 Roadmap Priorities

- Native push-triggered WhatsApp/CRM inbox live sync via WebSockets or Server-Sent Events.
- Multi-region read replicas and automated CDN edge caching for public storefronts.
- Self-serve marketplace of vertical-specific AI workflow recipes and agency templates.
- Automated monthly GST filing export integrations (GSTR-1/GSTR-3B).
- Dedicated iOS App Store and Google Play Store public releases via EAS Submit.

## Post-P200 Addendum: 5,000+ Scale, ₹899 Pricing & 1-Year Bonus

- **Pricing & Render Scale Blueprint (`3a45d51`)**:
  - `STARTER` (`Growth`): ₹899/mo (`89900` paise) / ₹8,990/yr (`899000` paise), `600` AI credits/mo.
  - `PROFESSIONAL` (`Pro`): ₹1,499/mo (`149900` paise) / ₹14,990/yr (`1499000` paise), `1,500` AI credits/mo.
  - `BUSINESS` (`Agency`): ₹2,999/mo (`299900` paise) / ₹29,990/yr (`2999000` paise), `5,000` AI credits/mo.
  - `render.production.yaml`: `depioro-prod-web` (`pro`, autoscale `3`–`6` instances), `depioro-prod-worker` (`standard`, `2` instances), `depioro-prod-db` (Postgres 17, `pro-4gb`).
- **Annual Perk & Cost Guardrail Engines (`cdccab8`)**:
  - `server/src/lib/annualBundlePerk.ts`: unlocks DEPIORO SEO Storefront (`/s/:storeSlug`), custom domain, and installable PWA/mobile app access only on active/trialing paid `ANNUAL` plans (scalable model — not 5,000 bespoke native app store binaries).
  - `server/src/lib/scaleCostGuardrails.ts`: `SCALE_GUARDRAILS_5K` per-plan limits (`FREE`: `50 cr / 4 AI rpm / 40 API rpm`, `STARTER`: `600 / 12 / 120`, `PROFESSIONAL`: `1500 / 25 / 240`, `BUSINESS`: `5000 / 50 / 480`).
- **Backend Route Wiring (`7e16886`)**:
  - `GET /api/billing/portal` now returns `annualWebsiteAppPerk` and `scaleGuardrails` alongside `snapshot`.
  - `GET /api/billing/annual-perk` provides a lightweight entitlement & guardrail check.
- **Web & Mobile Billing UI (`5ab2339`)**:
  - `web/src/components/BillingPortalSummaryCard.tsx` and `mobile/src/screens/Billing.tsx` render the 1-year Website/PWA bonus state and active plan limits directly from `/billing/portal` with zero extra API round-trips.
  - Verified: web build (`1.80s`), perf budgets (`entryRawKb: 368.24 / 420`, `entryGzipKb: 110.11 / 140`, `maxChunkRawKb: 575.81 / 650`, `totalCssRawKb: 109.25 / 140`, `violations: []`), server `tsc`, mobile `tsc --noEmit`, unit tests (`4/4` passed).
