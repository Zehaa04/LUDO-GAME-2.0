#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
README_FILE="$ROOT_DIR/README.md"
COMPOSE_FILE="$ROOT_DIR/docker-compose.yml"
PIPELINE_FILE="$ROOT_DIR/.gitlab-ci.yml"
E2E_TEST_FILE="$ROOT_DIR/tests/acceptance/HomeCest.php"
PACKAGE_FILE="$ROOT_DIR/package.json"

failures=0

if ! command -v rg >/dev/null 2>&1; then
  echo "[doc-check] FAIL: required tool 'rg' (ripgrep) is not installed"
  exit 1
fi

pass() {
  echo "[doc-check] PASS: $1"
}

fail() {
  echo "[doc-check] FAIL: $1"
  failures=$((failures + 1))
}

check_contains() {
  local file="$1"
  local pattern="$2"
  local description="$3"
  if rg -q --pcre2 "$pattern" "$file"; then
    pass "$description"
  else
    fail "$description"
  fi
}

check_not_contains() {
  local file="$1"
  local pattern="$2"
  local description="$3"
  if rg -q --pcre2 "$pattern" "$file"; then
    fail "$description"
  else
    pass "$description"
  fi
}

check_not_contains_multiline() {
  local file="$1"
  local pattern="$2"
  local description="$3"
  if rg -U -q --pcre2 "$pattern" "$file"; then
    fail "$description"
  else
    pass "$description"
  fi
}

echo "[doc-check] validating compose service naming"
check_contains "$COMPOSE_FILE" '^\s{2}db-main:\s*$' "compose contains db-main service"
check_contains "$COMPOSE_FILE" '^\s{2}db-game:\s*$' "compose contains db-game service"
check_not_contains "$README_FILE" 'docker compose exec db\s' "README does not reference removed db service alias"
check_not_contains "$README_FILE" '\bdb_data\b' "README does not reference removed db_data volume"
check_contains "$README_FILE" '\bdb_main_data\b' "README references db_main_data volume"
check_contains "$README_FILE" '\bdb_game_data\b' "README references db_game_data volume"
check_contains "$README_FILE" '\bludo_main\b' "README references ludo_main db name"
check_contains "$README_FILE" '\bludo_game\b' "README references ludo_game db name"

echo "[doc-check] validating e2e marker text"
check_contains "$E2E_TEST_FILE" "waitForText\\('Welcome back'" "E2E test marker is Welcome back"
check_contains "$README_FILE" 'Welcome back' "README documents current E2E marker text"

echo "[doc-check] validating dice-service docs"
check_contains "$README_FILE" 'dice-service.*not part of the default Docker Compose stack' \
  "README states current dice-service compose status"

echo "[doc-check] validating mobile status"
check_contains "$README_FILE" '(?i)mobile.*not currently active' \
  "README marks the mobile client as not currently active"
check_not_contains "$README_FILE" '^\| Mobile \| React Native \|$' \
  "README does not claim an active React Native module"

echo "[doc-check] validating npm script references in README"
missing_scripts="$(node -e '
const fs = require("fs");
const readme = fs.readFileSync(process.argv[1], "utf8");
const pkg = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const commands = [...readme.matchAll(/npm run ([a-zA-Z0-9:_-]+)/g)].map((m) => m[1]);
const uniqueCommands = [...new Set(commands)];
const missing = uniqueCommands.filter((name) => !pkg.scripts || !pkg.scripts[name]);
process.stdout.write(missing.join(","));
' "$README_FILE" "$PACKAGE_FILE")"
if [[ -n "$missing_scripts" ]]; then
  fail "README references missing npm scripts: $missing_scripts"
else
  pass "all npm run commands in README exist in root package.json"
fi

echo "[doc-check] validating CI job presence"
check_contains "$PIPELINE_FILE" '^docs_consistency:\s*$' "pipeline contains docs_consistency job"
check_contains "$PIPELINE_FILE" 'npm run test:docs' "docs_consistency job runs npm run test:docs"
check_contains "$PIPELINE_FILE" '^e2e_codeception:\s*$' "pipeline contains e2e_codeception job"

echo "[doc-check] validating e2e CI behavior"
check_contains "$README_FILE" 'automatic \+ blocking' "README documents current automatic blocking E2E behavior"
check_not_contains_multiline "$PIPELINE_FILE" '(?ms)^e2e_codeception:\s*\n(?:\s+.*\n)*?\s+when:\s+manual\s*$' \
  "e2e_codeception job is not manual"
check_not_contains_multiline "$PIPELINE_FILE" '(?ms)^e2e_codeception:\s*\n(?:\s+.*\n)*?\s+allow_failure:\s+true\s*$' \
  "e2e_codeception job is not allow_failure"

if [[ "$failures" -gt 0 ]]; then
  echo "[doc-check] completed with $failures failure(s)"
  exit 1
fi

echo "[doc-check] all consistency checks passed"
