#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
STACK_NETWORK="${COMPOSE_PROJECT_NAME:-ludo-game-isep01}_default"

down_test_stacks() {
  docker ps -aq \
    --filter "network=$STACK_NETWORK" \
    --filter "ancestor=curlimages/curl:8.8.0" \
    | xargs -r docker rm -f || true
  docker compose -f docker-compose.yml -f docker-compose.smoke.yml down -v --remove-orphans || true
  docker compose -f docker-compose.yml -f docker-compose.test.yml down -v --remove-orphans || true
  docker compose down -v --remove-orphans || true
}

cleanup() {
  local exit_code=$?
  trap - EXIT
  set +e
  echo "[test:all] cleaning up Docker test resources"
  down_test_stacks
  exit "$exit_code"
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

echo "[test:all] removing stale test resources"
down_test_stacks

npm run test:docs
npm run test:prisma:validate
npm run test:compose:prod
npm run test:builds
npm run test:core
npm run test:dice
npm run test:backend
npm run test:frontend
npm run test:smoke

# The following suites use different Compose configurations and must not share
# containers or volumes left by the smoke stack.
docker compose -f docker-compose.yml -f docker-compose.smoke.yml down -v --remove-orphans

npm run test:seed
npm run test:db:integration
npm run test:e2e

echo "[test:all] all test suites passed"
