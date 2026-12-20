# Dependency Vulnerability Scanning & SBOM Generation

> Last updated: 2026-12-20 (Phase P189)

DEPIORO AI uses a zero-dependency **CycloneDX 1.5 JSON** SBOM generator (`scripts/generate-sbom.mjs`) wired into CI alongside the `verify:security` suite.

## Commands
- `node scripts/generate-sbom.mjs --check` — prints CycloneDX 1.5 summary, counts lockfile entries and SHA-512 integrity coverage, and fails on any insecure non-HTTPS tarball URL.
- `node scripts/generate-sbom.mjs --out sbom.cdx.json` — writes the full CycloneDX 1.5 JSON SBOM artifact.
- `npm --prefix server audit --omit=dev` (live registry) — run during CI or release prep when connected to the npm advisory database.

## Supply-Chain Policy
- Zero new third-party runtime npm dependencies added across Stages 01–19.
- All CI installs use locked `npm ci` (`server`, `web`, `mobile`).
- Deferred live registry step: run `npm audit --omit=dev` against `server/`, `web/`, and `mobile/` in online CI before public launch (**P200**).
