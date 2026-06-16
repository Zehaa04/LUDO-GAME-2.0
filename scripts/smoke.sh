#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
COMPOSE_FILES=(-f docker-compose.yml -f docker-compose.smoke.yml)
STACK_NETWORK="${COMPOSE_PROJECT_NAME:-ludo-game-isep01}_default"

function net_curl() {
  docker run --rm --network "$STACK_NETWORK" curlimages/curl:8.8.0 "$@"
}

function wait_http() {
  local url="$1"
  local name="$2"
  local retries="${3:-60}"
  local sleep_s="${4:-2}"

  echo "[smoke] waiting for $name: $url"
  for _ in $(seq 1 "$retries"); do
    if net_curl -fsS "$url" >/dev/null 2>&1; then
      echo "[smoke] $name is up"
      return 0
    fi
    sleep "$sleep_s"
  done

  echo "[smoke] ERROR: $name did not become ready: $url" >&2
  return 1
}

function dump_docker_debug() {
  echo "[smoke] docker compose ps"
  docker compose "${COMPOSE_FILES[@]}" ps || true
  echo "[smoke] docker compose logs (backend)"
  docker compose "${COMPOSE_FILES[@]}" logs --no-color --tail=200 backend || true
  echo "[smoke] docker compose logs (keycloak)"
  docker compose "${COMPOSE_FILES[@]}" logs --no-color --tail=120 keycloak || true
}

echo "[smoke] starting docker compose stack (smoke overrides: no bind mounts)"
docker compose "${COMPOSE_FILES[@]}" down --remove-orphans -v >/dev/null 2>&1 || true
docker compose "${COMPOSE_FILES[@]}" up -d --build

wait_http "http://keycloak:8080/realms/isep-01" "keycloak" 180 2 || { dump_docker_debug; exit 1; }
wait_http "http://backend:3000/health" "backend" || { dump_docker_debug; exit 1; }
wait_http "http://frontend:5173" "frontend" || { dump_docker_debug; exit 1; }

echo "[smoke] backend /protected without token should be 401"
status="$(net_curl -sS -o /dev/null -w '%{http_code}' http://backend:3000/protected || true)"
if [[ "$status" != "401" ]]; then
  echo "[smoke] ERROR: expected 401, got $status" >&2
  exit 1
fi

echo "[smoke] obtaining Keycloak token for testuser"
token_resp="$(net_curl -sS -X POST 'http://keycloak:8080/realms/isep-01/protocol/openid-connect/token' \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  --data-urlencode 'grant_type=password' \
  --data-urlencode 'client_id=backend' \
  --data-urlencode 'username=testuser' \
  --data-urlencode 'password=testpass' \
  -w $'\n%{http_code}')"

token_status="${token_resp##*$'\n'}"
token_json="${token_resp%$'\n'*}"

if [[ "$token_status" != "200" ]]; then
  echo "[smoke] ERROR: token endpoint returned $token_status" >&2
  echo "$token_json" >&2
  dump_docker_debug
  exit 1
fi

access_token="$(python3 -c 'import json,sys; print(json.load(sys.stdin).get("access_token",""))' <<<"$token_json")"
if [[ -z "$access_token" ]]; then
  echo "[smoke] ERROR: failed to obtain access token" >&2
  echo "$token_json" >&2
  exit 1
fi

echo "[smoke] backend /protected with token should be 200"
status="$(net_curl -sS -o /dev/null -w '%{http_code}' \
  -H "Authorization: Bearer $access_token" \
  http://backend:3000/protected || true)"
if [[ "$status" != "200" ]]; then
  echo "[smoke] ERROR: expected 200, got $status" >&2
  exit 1
fi

echo "[smoke] done"
