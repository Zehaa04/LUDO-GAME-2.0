// core/infrastructure/driven/PrismaGameRepository.ts

import { IGameRepository } from "../../ports/IGameRepository";
import { GameSnapshot }    from "../../models/GameEngine";

// Two separate PrismaClients — one per DB container
// Both are injected — never instantiated inside this class
export class PrismaGameRepository implements IGameRepository {

  constructor(
    private readonly gameDb:      any, // PrismaClient for "game" table DB
    private readonly gameStateDb: any, // PrismaClient for "game_state" table DB
  ) {}

  // -----------------------------------------------------------------------
  // Called once after GameEngine initializes
  // Writes to BOTH databases:
  //   gameDb      → creates the game record (metadata)
  //   gameStateDb → writes serial_no 0 as the initial state
  // -----------------------------------------------------------------------
  async saveInitialState(
    snapshot:    GameSnapshot,
    gameFormat:  string,
    level:       number,
    mode:        string,
  ): Promise<void> {

    // Write game metadata to the less-accessed DB
    await this.gameDb.game.create({
      data: {
        id:            snapshot.gameId,
        initial_state: snapshot,        // JSONB — Prisma serializes automatically
        game_format:   gameFormat,
        game_status:   "In-progress",
        level:         level,
        mode:          mode,
      },
    });

    // Write serial_no 0 as the first state entry to the high-frequency DB
    await this.gameStateDb.game_state.create({
      data: {
        game_id:    snapshot.gameId,
        serial_no:  0,
        game_state: snapshot,           // JSONB
      },
    });
  }

  // -----------------------------------------------------------------------
  // Called after every dice roll and every move
  // Always inserts a NEW row — serial_no increments each time
  // Never updates existing rows — this is an append-only event log
  // -----------------------------------------------------------------------
  async saveStateAfterRoll(snapshot: GameSnapshot): Promise<void> {
    await this.appendState(snapshot);
  }

  async saveStateAfterMove(snapshot: GameSnapshot): Promise<void> {
    await this.appendState(snapshot);
  }

  // -----------------------------------------------------------------------
  // Called by Game.endGame()
  // Updates the game record in the less-accessed DB only
  // -----------------------------------------------------------------------
  async markGameEnded(gameId: string, durationMs: bigint): Promise<void> {
    const durationSeconds = Math.floor(Number(durationMs) / 1000);

    await this.gameDb.game.update({
      where: { id: gameId },
      data: {
        game_status:      "Finished",
        duration_seconds: durationSeconds, // schema stores seconds not ms
      },
    });
  }

  // -----------------------------------------------------------------------
  // Called on reconnect / refresh
  // Fetches the LATEST row by highest serial_no for this gameId
  // -----------------------------------------------------------------------
  async loadLatestState(gameId: string): Promise<GameSnapshot | null> {
    const record = await this.gameStateDb.game_state.findFirst({
      where:   { game_id: gameId },
      orderBy: { serial_no: "desc" },  // highest serial_no = latest state
    });

    if (!record) return null;

    // JSONB comes back as a plain object — cast directly
    return record.game_state as GameSnapshot;
  }

  // =========================================================================
  // PRIVATE
  // =========================================================================

  // Fetches current highest serial_no for this game, then inserts +1
  private async appendState(snapshot: GameSnapshot): Promise<void> {
    const latest = await this.gameStateDb.game_state.findFirst({
      where:   { game_id: snapshot.gameId },
      orderBy: { serial_no: "desc" },
      select:  { serial_no: true },
    });

    const nextSerialNo = latest ? latest.serial_no + 1 : 1;

    await this.gameStateDb.game_state.create({
      data: {
        game_id:    snapshot.gameId,
        serial_no:  nextSerialNo,
        game_state: snapshot,           // JSONB
      },
    });
  }
}