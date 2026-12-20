#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${1:-}"
MAX_ATTEMPTS="${MAX_ATTEMPTS:-12}"
SLEEP_SECONDS="${SLEEP_SECONDS:-10}"

if [ -z "$BASE_URL" ]; then
  echo "Usage: $0 <BASE_URL>"
  exit 1
fi

BASE_URL="${BASE_URL%/}"

for attempt in $(seq 1 "$MAX_ATTEMPTS"); do
  echo "Smoke check attempt $attempt/$MAX_ATTEMPTS against $BASE_URL..."
  if curl -fsS --max-time 10 "$BASE_URL/api/health" >/dev/null && curl -fsS --max-time 10 "$BASE_URL/api/ready" >/dev/null; then
    echo "OK: $BASE_URL/api/health and /api/ready returned 200."
    exit 0
  fi
  sleep "$SLEEP_SECONDS"
done

echo "ERROR: Deployment failed readiness check after $MAX_ATTEMPTS attempts."
exit 1
