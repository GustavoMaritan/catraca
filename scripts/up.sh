#!/usr/bin/env bash
# Sobe banco + app (migrações e seed rodam no start do app).
set -euo pipefail
cd "$(dirname "$0")/.."

PORT="${CATRACA_PORT:-3100}"
docker compose up -d --build --wait

for _ in $(seq 1 60); do
  if curl -fs "http://localhost:${PORT}/health" >/dev/null; then
    echo "Catraca no ar: http://localhost:${PORT}"
    exit 0
  fi
  sleep 1
done

echo "app não respondeu em http://localhost:${PORT}/health" >&2
docker compose logs --tail 50 app >&2
exit 1
