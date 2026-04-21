-- CreateTable
CREATE TABLE "game_state" (
    "game_id" UUID NOT NULL,
    "serial_no" INTEGER NOT NULL,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "game_state" JSONB NOT NULL,

    CONSTRAINT "game_state_pkey" PRIMARY KEY ("game_id","serial_no")
);
