import { PrismaClient as MainPrismaClient, GameStatus } from "@prisma/client-main";
import { PrismaClient as GamePrismaClient } from "@prisma/client-game";
import { IGameRepository } from "@core/ports/IGameRepository";
import { GameSnapshot } from "@core/models/GameEngine";
import { PlayerScore } from "@core/models/ScoreCalculator";

/**
 * Adapter that bridges the core IGameRepository port to the two Prisma databases.
 *
 * ludo_main (mainDb) — stores game metadata, players, scores
 * ludo_game (gameDb) — stores state snapshots after each dice roll / move
 *
 * ARCHITECTURAL NOTE:
 * This adapter implements markGameEnded() which persists application-level concerns
 * (PlayerGame scores, wins/losses) because the core Game engine calls this method
 * directly when a game ends.
 *
 * This is a deliberate pragmatic compromise:
 * - Pure hexagonal architecture would have the domain emit an event that the
 *   application layer handles separately
 * - However, the approved core domain design has Game.endGame() call the repository
 *   directly, so we handle both domain state (game status) and application analytics
 *   (player scores) in this single method
 * - Trade-off accepted to avoid modifying the approved core domain
 */
export class CoreGameRepositoryAdapter implements IGameRepository {
  constructor(
    private readonly mainDb: MainPrismaClient,
    private readonly gameDb: GamePrismaClient,
  ) {}

  async saveInitialState(
    snapshot: GameSnapshot,
    gameFormat: string,
    level: number,
    mode: string,
  ): Promise<void> {
    await this.mainDb.game.create({
      data: {
        id: snapshot.gameId,
        gameFormat: gameFormat as any,
        level,
        mode: mode as any,
        gameStatus: GameStatus.InProgress,
        initialState: snapshot as any,
      },
    });

    await this.gameDb.gameState.create({
      data: {
        gameId: snapshot.gameId,
        serialNo: 1,
        gameState: snapshot as any,
      },
    });
  }

  async saveStateAfterRoll(snapshot: GameSnapshot): Promise<void> {
    await this._appendSnapshot(snapshot);
  }

  async saveStateAfterMove(snapshot: GameSnapshot): Promise<void> {
    await this._appendSnapshot(snapshot);
  }

  async markGameEnded(
    gameId: string,
    durationMs: bigint,
    finalScores: PlayerScore[],
  ): Promise<void> {
    const durationSeconds = Number(durationMs / 1000n);

    await this.mainDb.game.update({
      where: { id: gameId },
      data: {
        gameStatus: GameStatus.Completed,
        durationSeconds,
      },
    });

    // Persist individual player scores into PlayerGame
    // Sort by score to determine ranking (highest score = rank 1)
    const sortedScores = [...finalScores].sort((a, b) => b.score - a.score);
    
    for (let i = 0; i < sortedScores.length; i++) {
      const score = sortedScores[i];
      const rank = i + 1;
      
      await (this.mainDb as any).playerGame.updateMany({
        where: { gameId, player: { nickname: score.playerName } },
        data: {
          gameScore: score.score,
          won: rank === 1,
        },
      });
    }
  }

  async loadLatestState(gameId: string): Promise<GameSnapshot | null> {
    const row = await this.gameDb.gameState.findFirst({
      where: { gameId },
      orderBy: { serialNo: "desc" },
    });

    return row ? (row.gameState as unknown as GameSnapshot) : null;
  }

  // -----------------------------------------------------------------------
  private async _appendSnapshot(snapshot: GameSnapshot): Promise<void> {
    const agg = await this.gameDb.gameState.aggregate({
      where: { gameId: snapshot.gameId },
      _max: { serialNo: true },
    });

    const nextSerial = (agg._max.serialNo ?? 0) + 1;

    await this.gameDb.gameState.create({
      data: {
        gameId: snapshot.gameId,
        serialNo: nextSerial,
        gameState: snapshot as any,
      },
    });
  }
}
