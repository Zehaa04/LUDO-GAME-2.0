#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

COMPOSE_FILES=(-f docker-compose.yml -f docker-compose.db-test.yml)
TEST_PROJECT_NAME="${DB_INTEGRATION_PROJECT_NAME:-ludo-db-integration-test}"

run_compose() {
  docker compose --project-name "$TEST_PROJECT_NAME" "${COMPOSE_FILES[@]}" "$@"
}

cleanup() {
  local exit_code=$?
  trap - EXIT INT TERM
  set +e
  echo "[db-int] cleaning up isolated database stack"
  run_compose down -v --remove-orphans
  exit "$exit_code"
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [[ -f backend/.env ]]; then
  set -a
  # shellcheck disable=SC1091
  source backend/.env
  set +a
fi

port_in_use() {
  local port="$1"
  if command -v ss >/dev/null 2>&1; then
    ss -ltn "sport = :$port" | awk 'NR > 1 { found = 1 } END { exit !found }'
    return
  fi
  docker ps --format '{{.Ports}}' | grep -Eq "(0.0.0.0|\\[::\\]):${port}->"
}

default_test_port() {
  local preferred="$1"
  local fallback="$2"
  if [[ "${CI:-}" != "true" ]] && port_in_use "$preferred"; then
    echo "$fallback"
    return
  fi
  echo "$preferred"
}

: "${MAIN_DB_PORT:=$(default_test_port 5433 15433)}"
: "${GAME_DB_PORT:=$(default_test_port 5434 15434)}"
export MAIN_DB_PORT
export GAME_DB_PORT

if [[ "${CI:-}" == "true" ]]; then
  : "${DATABASE_URL:=postgresql://ludo:ludo@docker:${MAIN_DB_PORT}/ludo_main?schema=public}"
  : "${GAME_DATABASE_URL:=postgresql://ludo:ludo@docker:${GAME_DB_PORT}/ludo_game?schema=public}"
else
  : "${DATABASE_URL:=postgresql://ludo:ludo@localhost:${MAIN_DB_PORT}/ludo_main?schema=public}"
  : "${GAME_DATABASE_URL:=postgresql://ludo:ludo@localhost:${GAME_DB_PORT}/ludo_game?schema=public}"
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
    if run_compose exec -T "$svc" pg_isready -U "$user" -d "$db" >/dev/null 2>&1; then
      echo "[db-int] $svc is ready"
      return 0
    fi
    sleep 1
  done

  echo "[db-int] ERROR: $svc did not become ready in time" >&2
  return 1
}

echo "[db-int] resetting database volumes"
run_compose down -v --remove-orphans
run_compose up -d db-main db-game
wait_pg db-main ludo_main ludo
wait_pg db-game ludo_game ludo

echo "[db-int] applying migrations"
(cd backend && npx prisma migrate deploy --schema prisma/main/schema.prisma)
(cd backend && npx prisma migrate deploy --schema prisma/game/schema.prisma)

echo "[db-int] running repository integration tests"
npm --prefix backend run test:integration:db

echo "[db-int] done"
