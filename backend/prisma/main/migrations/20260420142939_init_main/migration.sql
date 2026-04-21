-- CreateEnum
CREATE TYPE "game_format" AS ENUM ('Individual', '1v1', '1vteam', 'teamvteam', '1vAI', '1vAI_team', 'teamvAI_team');

-- CreateEnum
CREATE TYPE "game_status" AS ENUM ('In-progress', 'Completed', 'Cancelled');

-- CreateEnum
CREATE TYPE "mode" AS ENUM ('Offline', 'Online');

-- CreateEnum
CREATE TYPE "played_as" AS ENUM ('Red', 'Blue', 'Green', 'Yellow', 'Alien', 'Magician', 'Robot', 'Ghost', 'Fox', 'Hare', 'Owl', 'Tortoise');

-- CreateTable
CREATE TABLE "player" (
    "id" UUID NOT NULL,
    "nickname" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "player_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lobby" (
    "id" UUID NOT NULL,
    "lobby_code" UUID NOT NULL,
    "current_game_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lobby_mode" "mode" NOT NULL,

    CONSTRAINT "lobby_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "player_lobby" (
    "player_id" UUID NOT NULL,
    "lobby_id" UUID NOT NULL,
    "local_score" INTEGER NOT NULL DEFAULT 0,
    "host" BOOLEAN NOT NULL,
    "joined_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "local_xp" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "player_lobby_pkey" PRIMARY KEY ("player_id","lobby_id")
);

-- CreateTable
CREATE TABLE "stats_player" (
    "player_id" UUID NOT NULL,
    "game_format" "game_format" NOT NULL,
    "level" INTEGER NOT NULL,
    "mode" "mode" NOT NULL,
    "wins" INTEGER NOT NULL DEFAULT 0,
    "losses" INTEGER NOT NULL DEFAULT 0,
    "score" INTEGER NOT NULL DEFAULT 0,
    "xp" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ,

    CONSTRAINT "stats_player_pkey" PRIMARY KEY ("player_id","game_format","level","mode")
);

-- CreateTable
CREATE TABLE "game" (
    "id" UUID NOT NULL,
    "started_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "initial_state" JSONB NOT NULL,
    "duration_seconds" INTEGER,
    "game_format" "game_format" NOT NULL,
    "game_status" "game_status" NOT NULL DEFAULT 'In-progress',
    "level" INTEGER NOT NULL,
    "mode" "mode",

    CONSTRAINT "game_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "player_game" (
    "player_id" UUID NOT NULL,
    "game_id" UUID NOT NULL,
    "game_score" INTEGER NOT NULL DEFAULT 0,
    "played_as" "played_as" NOT NULL,
    "team" INTEGER,
    "won" BOOLEAN NOT NULL DEFAULT false,
    "game_xp" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "player_game_pkey" PRIMARY KEY ("player_id","game_id")
);

-- CreateTable
CREATE TABLE "lobby_game" (
    "lobby_id" UUID,
    "game_id" UUID NOT NULL,

    CONSTRAINT "lobby_game_pkey" PRIMARY KEY ("game_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "player_id_key" ON "player"("id");

-- CreateIndex
CREATE UNIQUE INDEX "player_nickname_key" ON "player"("nickname");

-- CreateIndex
CREATE UNIQUE INDEX "lobby_id_key" ON "lobby"("id");

-- CreateIndex
CREATE UNIQUE INDEX "lobby_lobby_code_key" ON "lobby"("lobby_code");

-- CreateIndex
CREATE UNIQUE INDEX "lobby_current_game_id_key" ON "lobby"("current_game_id");

-- AddForeignKey
ALTER TABLE "lobby" ADD CONSTRAINT "lobby_current_game_id_fkey" FOREIGN KEY ("current_game_id") REFERENCES "game"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_lobby" ADD CONSTRAINT "player_lobby_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_lobby" ADD CONSTRAINT "player_lobby_lobby_id_fkey" FOREIGN KEY ("lobby_id") REFERENCES "lobby"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stats_player" ADD CONSTRAINT "stats_player_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_game" ADD CONSTRAINT "player_game_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "player"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_game" ADD CONSTRAINT "player_game_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "game"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lobby_game" ADD CONSTRAINT "lobby_game_lobby_id_fkey" FOREIGN KEY ("lobby_id") REFERENCES "lobby"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lobby_game" ADD CONSTRAINT "lobby_game_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "game"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
