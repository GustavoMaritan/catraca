#!/usr/bin/env bash
# Gates: typecheck + testes automatizados, num container efêmero ligado ao
# Postgres do compose, usando o banco catraca_test (recriado pelos testes).
set -euo pipefail
cd "$(dirname "$0")/.."

db_was_running="$(docker compose ps -q --status running db)"

set +e
docker compose --profile gates run --rm --build gates
status=$?
set -e

# se o banco foi subido só para os gates, desce de novo
if [ -z "$db_was_running" ]; then
  docker compose stop db >/dev/null
  docker compose rm -f db >/dev/null
fi

exit $status
