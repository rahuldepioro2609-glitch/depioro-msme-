# Data Privacy & Compliance (DPDP Act 2023 / GDPR)

> Last updated: 2026-12-20 (Phase P184)

DEPIORO AI provides built-in data portability, consent audit logging, and safe deletion-cascade planning via `server/src/lib/dataPrivacy.ts` and `server/src/routes/privacy.ts`.

## Endpoints (`/api/privacy`, authenticated)
- `GET /api/privacy/export`: downloads a SHA-256-checksummed `depioro-privacy-export-v1` JSON bundle containing the caller's user profile, workspace memberships, and consent logs. All sensitive credentials (`passwordHash`, `twoFactorSecret`, OAuth/Meta/WhatsApp tokens, and secret hashes) are stripped recursively.
- `GET /api/privacy/consents`: lists recorded consent audit entries.
- `POST /api/privacy/consents`: records consent state (`TERMS_OF_SERVICE`, `PRIVACY_POLICY`, `MARKETING_EMAIL`, `WHATSAPP_ALERTS`, `ANALYTICS_TELEMETRY`) with `policyVersion`, source, and non-reversible `ipHash` (raw client IPs are not stored in consent logs).
- `POST /api/privacy/deletion-plan`: non-destructive dry-run returning the deletion cascade mode:
  - `BLOCKED_TRANSFER_OWNERSHIP` when the user owns active shared workspaces.
  - `SOFT_DELETE_ARCHIVE` for solo workspace owners (30-day recovery window).
  - `ANONYMIZE_USER` for non-owners.

## Statutory Retention
GST tax invoices and payment ledgers are flagged for **8-financial-year** retention in compliance with Indian tax law even after account anonymization.
