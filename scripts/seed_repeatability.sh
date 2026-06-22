#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

COMPOSE_FILES=(-f docker-compose.yml -f docker-compose.db-test.yml)
TEST_PROJECT_NAME="${SEED_TEST_PROJECT_NAME:-ludo-seed-test}"

run_compose() {
  docker compose --project-name "$TEST_PROJECT_NAME" "${COMPOSE_FILES[@]}" "$@"
}

cleanup() {
  local exit_code=$?
  trap - EXIT INT TERM
  set +e
  echo "[seed] cleaning up isolated database stack"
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

# In GitLab CI with docker:dind, localhost refers to the job container.
# The published compose ports are reachable via the dind service host "docker".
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

  echo "[seed] waiting for $svc ($db)"
  for _ in $(seq 1 "$retries"); do
    if run_compose exec -T "$svc" pg_isready -U "$user" -d "$db" >/dev/null 2>&1; then
      echo "[seed] $svc is ready"
      return 0
    fi
    sleep 1
  done

  echo "[seed] ERROR: $svc did not become ready in time" >&2
  return 1
}

echo "[seed] resetting database volumes"
run_compose down -v --remove-orphans
run_compose up -d db-main db-game
wait_pg db-main ludo_main ludo
wait_pg db-game ludo_game ludo

echo "[seed] running migrations + seed (1st run)"
(cd backend && npx prisma migrate deploy --schema prisma/main/schema.prisma)
(cd backend && npx prisma migrate deploy --schema prisma/game/schema.prisma)
(cd backend && npx prisma generate --schema prisma/main/schema.prisma)
(cd backend && npx prisma generate --schema prisma/game/schema.prisma)
(cd backend && npx prisma db seed)

main_count() {
  run_compose exec -T db-main psql -U ludo -d ludo_main -tAc "SELECT COUNT(*) FROM \"$1\";"
}

game_count() {
  run_compose exec -T db-game psql -U ludo -d ludo_game -tAc "SELECT COUNT(*) FROM \"$1\";"
}

assert_count() {
  local label="$1"
  local actual="$2"
  local expected="$3"
  if [[ "$actual" != "$expected" ]]; then
    echo "[seed] ERROR: expected $expected $label rows, got $actual" >&2
    exit 1
  fi
}

assert_unchanged() {
  local label="$1"
  local first="$2"
  local second="$3"
  if [[ "$first" != "$second" ]]; then
    echo "[seed] ERROR: $label count changed after second seed: $first -> $second" >&2
    exit 1
  fi
}

echo "[seed] recording and validating first-run baseline"
players_first="$(main_count player)"
lobbies_first="$(main_count lobby)"
player_lobbies_first="$(main_count player_lobby)"
games_first="$(main_count game)"
player_games_first="$(main_count player_game)"
stats_first="$(main_count stats_player)"
states_first="$(game_count game_state)"
events_first="$(game_count game_event)"
lobby_code_first="$(run_compose exec -T db-main psql -U ludo -d ludo_main -tAc 'SELECT lobby_code FROM lobby LIMIT 1;')"

assert_count player "$players_first" 4
assert_count lobby "$lobbies_first" 1
assert_count player_lobby "$player_lobbies_first" 4
assert_count game "$games_first" 1
assert_count player_game "$player_games_first" 4
assert_count stats_player "$stats_first" 4
assert_count game_state "$states_first" 4
assert_count game_event "$events_first" 0
if [[ ! "$lobby_code_first" =~ ^[[:alnum:]]{5}$ ]]; then
  echo "[seed] ERROR: expected one five-character alphanumeric lobby code, got '$lobby_code_first'" >&2
  exit 1
fi

echo "[seed] running seed again (2nd run, should be idempotent)"
(cd backend && npx prisma db seed)

echo "[seed] verifying second-run idempotence for every seeded table"
assert_unchanged player "$players_first" "$(main_count player)"
assert_unchanged lobby "$lobbies_first" "$(main_count lobby)"
assert_unchanged player_lobby "$player_lobbies_first" "$(main_count player_lobby)"
assert_unchanged game "$games_first" "$(main_count game)"
assert_unchanged player_game "$player_games_first" "$(main_count player_game)"
assert_unchanged stats_player "$stats_first" "$(main_count stats_player)"
assert_unchanged game_state "$states_first" "$(game_count game_state)"
assert_unchanged game_event "$events_first" "$(game_count game_event)"

lobby_code_second="$(run_compose exec -T db-main psql -U ludo -d ludo_main -tAc 'SELECT lobby_code FROM lobby LIMIT 1;')"
if [[ "$lobby_code_second" != "$lobby_code_first" ]]; then
  echo "[seed] ERROR: lobby code changed after second seed: '$lobby_code_first' -> '$lobby_code_second'" >&2
  exit 1
fi

echo "[seed] done"
