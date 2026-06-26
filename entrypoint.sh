#!/bin/sh
set -e

echo "Running database migrations..."

# Baseline ONLY main DB — its tables already exist
npx prisma migrate resolve \
  --applied 20260420142939_init_main \
  --schema prisma/main/schema.prisma 2>/dev/null || true

# Resolve the failed migration record so Prisma retries it
# Do NOT baseline init_game — game_state does not exist yet, let it run
npx prisma migrate resolve \
  --rolled-back 20260616205300_add_game_state_created_at \
  --schema prisma/game/schema.prisma 2>/dev/null || true

# Deploy all migrations for game DB in order:
# 1. init_game           → creates game_state table
# 2. add_game_state_...  → creates game_event table + adds created_at to game_state
# 3. third migration     → alters game_event primary key
npx prisma migrate deploy --schema prisma/main/schema.prisma
npx prisma migrate deploy --schema prisma/game/schema.prisma

echo "Migrations complete. Starting server..."
exec node dist/index.js