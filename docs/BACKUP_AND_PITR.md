# DEPIORO AI — Automated Backups, PITR & Restore Drill Runbook

## Recovery Targets (SLA)
- **RPO (Recovery Point Objective)**: `<= 15 minutes` (via PostgreSQL WAL archiving / managed Point-in-Time Recovery).
- **RTO (Recovery Time Objective)**: `<= 60 minutes` (verified via quarterly restore drills).
- **Retention**: `30 days` daily logical dumps (minimum `3` verified snapshots preserved), `7 days` continuous PITR window.

## 1. Automated Daily Logical Backups
Run `scripts/backup-db.sh` via Render Cron Job or CI scheduler against a read replica or primary during low traffic (`03:00 IST`):

```bash
DATABASE_URL="$DATABASE_URL" BACKUP_DIR="/backups" RETENTION_DAYS=30 ./scripts/backup-db.sh
```

Each run writes:
- `depioro_<UTC_STAMP>.dump` (`pg_dump --format=custom --no-owner --no-acl`)
- `depioro_<UTC_STAMP>.dump.sha256` (SHA-256 integrity checksum)

Upload both files to a separate encrypted S3/R2 bucket with object versioning and lifecycle retention enabled.

## 2. Point-in-Time Recovery (PITR)
- On managed PostgreSQL (Render Pro / RDS / Neon), enable continuous WAL archiving with a `>= 7 day` PITR window.
- For an accidental destructive write at timestamp `T`:
  1. Provision a new recovery instance at `recovery_target_time = T - 1 minute`.
  2. Validate critical tables (`User`, `Business`, `Customer`, `Invoice`, `Order`, `Payment`, `AiCreditLedger`, `Subscription`, `AuditLog`).
  3. Reconcile delta rows or promote the recovered instance and rotate `DATABASE_URL`.

## 3. Quarterly Restore Drill Procedure
1. Create an isolated scratch PostgreSQL database (`RESTORE_TARGET_URL`). **Never** point `restore-drill.sh` at production.
2. Execute:
   ```bash
   RESTORE_TARGET_URL="$SCRATCH_DB_URL" ./scripts/restore-drill.sh ./backups/depioro_<STAMP>.dump
   ```
3. Record checksum status, elapsed RTO seconds, PITR lag, and critical table row counts in `evaluateRestoreDrill` (`server/src/lib/backupRecovery.ts`).
4. Confirm `passed: true` and `grade: "A"` before closing the drill ticket.
