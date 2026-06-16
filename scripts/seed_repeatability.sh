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

# In GitLab CI with docker:dind, localhost refers to the job container.
# The published compose ports are reachable via the dind service host "docker".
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

  echo "[seed] waiting for $svc ($db)"
  for _ in $(seq 1 "$retries"); do
    if docker compose exec -T "$svc" pg_isready -U "$user" -d "$db" >/dev/null 2>&1; then
      echo "[seed] $svc is ready"
      return 0
    fi
    sleep 1
  done

  echo "[seed] ERROR: $svc did not become ready in time" >&2
  return 1
}

echo "[seed] resetting database volumes"
docker compose down -v
docker compose up -d db-main db-game
wait_pg db-main ludo_main ludo
wait_pg db-game ludo_game ludo

echo "[seed] running migrations + seed (1st run)"
(cd backend && npx prisma migrate deploy --schema prisma/main/schema.prisma)
(cd backend && npx prisma migrate deploy --schema prisma/game/schema.prisma)
(cd backend && npx prisma generate --schema prisma/main/schema.prisma)
(cd backend && npx prisma generate --schema prisma/game/schema.prisma)
(cd backend && npx prisma db seed)

echo "[seed] running seed again (2nd run, should be idempotent)"
(cd backend && npx prisma db seed)

echo "[seed] verifying counts in main db"
players_count="$(docker compose exec -T db-main psql -U ludo -d ludo_main -tAc 'SELECT COUNT(*) FROM player;')"
if [[ "$players_count" != "4" ]]; then
  echo "[seed] ERROR: expected 4 players, got $players_count" >&2
  exit 1
fi

echo "[seed] verifying counts in game db"
states_count="$(docker compose exec -T db-game psql -U ludo -d ludo_game -tAc 'SELECT COUNT(*) FROM game_state;')"
if [[ "$states_count" != "4" ]]; then
  echo "[seed] ERROR: expected 4 game_state rows, got $states_count" >&2
  exit 1
fi

echo "[seed] verifying game_event baseline"
events_count="$(docker compose exec -T db-game psql -U ludo -d ludo_game -tAc 'SELECT COUNT(*) FROM game_event;')"
if [[ "$events_count" != "0" ]]; then
  echo "[seed] ERROR: expected 0 game_event rows after repeated seed, got $events_count" >&2
  exit 1
fi

echo "[seed] done"
