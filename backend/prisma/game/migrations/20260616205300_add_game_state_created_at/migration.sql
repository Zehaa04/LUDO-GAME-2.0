/*
  Warnings:

  - The primary key for the `game_event` table will be changed. If it partially fails, the table could be left without primary key constraint.

*/
-- DropIndex
DROP INDEX "game_event_game_id_idx";

-- AlterTable
ALTER TABLE "game_event" DROP CONSTRAINT "game_event_pkey",
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "id" SET DATA TYPE TEXT,
ADD CONSTRAINT "game_event_pkey" PRIMARY KEY ("id");

-- AlterTable
ALTER TABLE "game_state" ADD COLUMN     "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;
