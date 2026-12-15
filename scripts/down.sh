#!/usr/bin/env bash
# Derruba tudo que o up.sh (e o gates.sh) subiu. Os dados ficam no volume;
# para apagar também os dados: ./scripts/down.sh --volumes
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose --profile gates down --remove-orphans "$@"
