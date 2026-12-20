#!/usr/bin/env bash
set -euo pipefail

# DEPIORO AI — Automated PostgreSQL Logical Backup Script (Phase 177)
# Usage: DATABASE_URL=... BACKUP_DIR=/backups RETENTION_DAYS=30 ./scripts/backup-db.sh

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERROR: DATABASE_URL is required." >&2
  exit 1
fi

BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/depioro_${STAMP}.dump"
SHA_FILE="${OUT_FILE}.sha256"

mkdir -p "${BACKUP_DIR}"

echo "[backup] Dumping PostgreSQL database to ${OUT_FILE}..."
pg_dump --format=custom --no-owner --no-acl --file="${OUT_FILE}" "${DATABASE_URL}"

if command -v sha256sum >/dev/null 2>&1; then
  sha256sum "${OUT_FILE}" > "${SHA_FILE}"
else
  shasum -a 256 "${OUT_FILE}" > "${SHA_FILE}"
fi

SIZE_BYTES="$(wc -c < "${OUT_FILE}" | tr -d ' ')"
echo "[backup] Completed: ${OUT_FILE} (${SIZE_BYTES} bytes)"
echo "[backup] Checksum:  $(cat "${SHA_FILE}")"

# Prune older dumps beyond retention while always keeping at least 3 newest dumps
TOTAL_DUMPS="$(find "${BACKUP_DIR}" -maxdepth 1 -name 'depioro_*.dump' | wc -l | tr -d ' ')"
if [[ "${TOTAL_DUMPS}" -gt 3 ]]; then
  find "${BACKUP_DIR}" -maxdepth 1 -name 'depioro_*.dump' -mtime +"${RETENTION_DAYS}" -print -delete
  find "${BACKUP_DIR}" -maxdepth 1 -name 'depioro_*.dump.sha256' -mtime +"${RETENTION_DAYS}" -delete
fi
