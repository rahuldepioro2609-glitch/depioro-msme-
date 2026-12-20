#!/usr/bin/env bash
set -euo pipefail

# DEPIORO AI — Isolated PostgreSQL Restore Drill Script (Phase 177)
# Usage: RESTORE_TARGET_URL=... ./scripts/restore-drill.sh ./backups/depioro_YYYYMMDDTHHMMSSZ.dump

DUMP_FILE="${1:-}"
if [[ -z "${DUMP_FILE}" || ! -f "${DUMP_FILE}" ]]; then
  echo "Usage: RESTORE_TARGET_URL=<isolated-db-url> $0 <backup.dump>" >&2
  exit 1
fi

if [[ -z "${RESTORE_TARGET_URL:-}" ]]; then
  echo "ERROR: RESTORE_TARGET_URL (isolated scratch DB) is required." >&2
  exit 1
fi

SHA_FILE="${DUMP_FILE}.sha256"
if [[ -f "${SHA_FILE}" ]]; then
  echo "[drill] Verifying SHA-256 checksum..."
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum -c "${SHA_FILE}"
  else
    shasum -a 256 -c "${SHA_FILE}"
  fi
fi

START_TS="$(date +%s)"
echo "[drill] Restoring ${DUMP_FILE} into isolated target database..."
pg_restore --clean --if-exists --no-owner --no-acl --dbname="${RESTORE_TARGET_URL}" "${DUMP_FILE}"

echo "[drill] Running critical table row-count verification..."
psql "${RESTORE_TARGET_URL}" -v ON_ERROR_STOP=1 -c '
SELECT table_name, (xpath('\''/row/cnt/text()'\'', query_to_xml(format('\''SELECT count(*) AS cnt FROM %I.%I'\'', table_schema, table_name), false, true, '\'''\'')))[1]::text::int AS row_count
FROM information_schema.tables
WHERE table_schema = '\''public'\''
  AND table_name IN ('\''User'\'', '\''Business'\'', '\''Customer'\'', '\''Invoice'\'', '\''Order'\'', '\''Payment'\'', '\''AiCreditLedger'\'', '\''Subscription'\'', '\''AuditLog'\'')
ORDER BY table_name;
'

END_TS="$(date +%s)"
DURATION="$((END_TS - START_TS))"
echo "[drill] Restore drill completed in ${DURATION}s."
