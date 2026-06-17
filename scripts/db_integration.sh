#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ -f backend/.env ]]; then
  set -a
  # shellcheck disable=SC1091
  source backend/.env
  set +a
fi

if [[ "${CI:-}" == "true" ]]; then
  : "${DATABASE_URL:=postgresql://ludo:ludo@docker:5433/ludo_main?schema=public}"
  : "${GAME_DATABASE_URL:=postgresql://ludo:ludo@docker:5434/ludo_game?schema=public}"
else
  : "${DATABASE_URL:=postgresql://ludo:ludo@localhost:5433/ludo_main?schema=public}"
  : "${GAME_DATABASE_URL:=postgresql://ludo:ludo@localhost:5434/ludo_game?schema=public}"
fi
export DATABASE_URL
export GAME_DATABASE_URL

wait_pg() {
  local svc="$1"
  local db="$2"
  local user="$3"
  local retries=40

  echo "[db-int] waiting for $svc ($db)"
  for _ in $(seq 1 "$retries"); do
    if docker compose exec -T "$svc" pg_isready -U "$user" -d "$db" >/dev/null 2>&1; then
      echo "[db-int] $svc is ready"
      return 0
    fi
    sleep 1
  done

  echo "[db-int] ERROR: $svc did not become ready in time" >&2
  return 1
}

echo "[db-int] resetting database volumes"
docker compose down -v
docker compose up -d db-main db-game
wait_pg db-main ludo_main ludo
wait_pg db-game ludo_game ludo

echo "[db-int] applying migrations"
(cd backend && npx prisma migrate deploy --schema prisma/main/schema.prisma)
(cd backend && npx prisma migrate deploy --schema prisma/game/schema.prisma)

echo "[db-int] running repository integration tests"
npm --prefix backend run test:integration:db

echo "[db-int] done"
