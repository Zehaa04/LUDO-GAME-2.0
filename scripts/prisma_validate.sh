#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR/backend"

if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

: "${DATABASE_URL:=postgresql://ludo:ludo@localhost:5433/ludo_main?schema=public}"
: "${GAME_DATABASE_URL:=postgresql://ludo:ludo@localhost:5434/ludo_game?schema=public}"
export DATABASE_URL
export GAME_DATABASE_URL

echo "[prisma] validate main schema"
npx prisma validate --schema prisma/main/schema.prisma

echo "[prisma] validate game schema"
npx prisma validate --schema prisma/game/schema.prisma

echo "[prisma] done"
