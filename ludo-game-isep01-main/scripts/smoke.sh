#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
COMPOSE_FILES=(-f docker-compose.yml -f docker-compose.smoke.yml)
STACK_NETWORK="${COMPOSE_PROJECT_NAME:-ludo-game-isep01}_default"
KEYCLOAK_URL="${KEYCLOAK_URL:-http://192.168.64.139:8080}"
SMOKE_AUTH_MODE="${SMOKE_AUTH_MODE:-local-jwt}"
SMOKE_JWT_SECRET="${SMOKE_JWT_SECRET:-smoke-test-secret-with-sufficient-length}"
export SMOKE_JWT_SECRET

function net_curl() {
  docker run --rm --network "$STACK_NETWORK" curlimages/curl:8.8.0 \
    --connect-timeout "${SMOKE_CURL_CONNECT_TIMEOUT:-3}" \
    --max-time "${SMOKE_CURL_MAX_TIME:-8}" \
    "$@"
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

function expect_http_status() {
  local url="$1"
  local expected="$2"
  local label="$3"
  local auth_header="${4:-}"

  echo "[smoke] $label"
  local args=(-sS -o /dev/null -w '%{http_code}')
  if [[ -n "$auth_header" ]]; then
    args+=(-H "$auth_header")
  fi

  local status
  status="$(net_curl "${args[@]}" "$url" || true)"
  if [[ "$status" != "$expected" ]]; then
    echo "[smoke] ERROR: expected $expected from $url, got $status" >&2
    dump_docker_debug
    exit 1
  fi
}

function dump_docker_debug() {
  echo "[smoke] docker compose ps"
  docker compose "${COMPOSE_FILES[@]}" ps || true
  echo "[smoke] docker compose logs (backend)"
  docker compose "${COMPOSE_FILES[@]}" logs --no-color --tail=200 backend || true
}

echo "[smoke] starting docker compose stack (smoke overrides: no bind mounts)"
docker compose "${COMPOSE_FILES[@]}" down --remove-orphans -v >/dev/null 2>&1 || true
docker compose "${COMPOSE_FILES[@]}" up -d --build

if [[ "$SMOKE_AUTH_MODE" == "keycloak" ]]; then
  wait_http "$KEYCLOAK_URL/realms/isep-01" "keycloak" 30 2 || { dump_docker_debug; exit 1; }
fi
wait_http "http://backend:3000/health" "backend" || { dump_docker_debug; exit 1; }
if [[ "$SMOKE_AUTH_MODE" == "keycloak" ]]; then
  wait_http "http://backend:3000/ready" "backend readiness" || { dump_docker_debug; exit 1; }
else
  echo "[smoke] skipping /ready in local-jwt mode; external Keycloak readiness is covered by keycloak mode"
fi
wait_http "http://frontend:5173" "frontend" || { dump_docker_debug; exit 1; }

expect_http_status "http://backend:3000/api/games" "200" "backend /api/games should be reachable inside the container network"
expect_http_status "http://backend:3000/protected" "401" "backend /protected without token should be 401"

if [[ "$SMOKE_AUTH_MODE" == "keycloak" ]]; then
  echo "[smoke] obtaining Keycloak token for testuser"
  token_resp="$(net_curl -sS -X POST "$KEYCLOAK_URL/realms/isep-01/protocol/openid-connect/token" \
    -H 'Content-Type: application/x-www-form-urlencoded' \
    --data-urlencode 'grant_type=password' \
    --data-urlencode 'client_id=backend' \
    --data-urlencode 'username=testuser' \
    --data-urlencode 'password=test' \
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
else
  echo "[smoke] generating local JWT for protected-route check"
  access_token="$(python3 - "$SMOKE_JWT_SECRET" <<'PY'
import base64
import hashlib
import hmac
import json
import sys
import time

secret = sys.argv[1].encode("utf-8")

def b64url(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")

header = {"alg": "HS256", "typ": "JWT"}
payload = {"sub": "smoke-test-user", "exp": int(time.time()) + 300}
signing_input = ".".join([
    b64url(json.dumps(header, separators=(",", ":")).encode("utf-8")),
    b64url(json.dumps(payload, separators=(",", ":")).encode("utf-8")),
])
signature = hmac.new(secret, signing_input.encode("ascii"), hashlib.sha256).digest()
print(f"{signing_input}.{b64url(signature)}")
PY
)"
fi

expect_http_status \
  "http://backend:3000/protected" \
  "200" \
  "backend /protected with token should be 200" \
  "Authorization: Bearer $access_token"

echo "[smoke] done"
