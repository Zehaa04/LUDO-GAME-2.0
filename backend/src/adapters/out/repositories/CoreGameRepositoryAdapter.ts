import {
  PrismaClient as MainPrismaClient,
  GameFormat as PrismaGameFormat,
  GameStatus,
  Mode as PrismaMode,
} from "@prisma/client-main";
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
        gameFormat: this.toPrismaGameFormat(gameFormat),
        level,
        mode: this.toPrismaMode(mode),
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

    const game = await (this.mainDb as any).game.findUnique({
      where: { id: gameId },
      select: {
        gameFormat: true,
        level: true,
        mode: true,
      },
    });
    if (!game) {
      throw new Error(`Game ${gameId} not found after completion update`);
    }

    // Persist individual player scores into PlayerGame
    // Sort by score to determine ranking (highest score = rank 1)
    const sortedScores = [...finalScores].sort((a, b) => b.score - a.score);
    const playerGames = await (this.mainDb as any).playerGame.findMany({
      where: {
        gameId,
        player: { nickname: { in: sortedScores.map((score) => score.playerName) } },
      },
      include: { player: true },
    });
    const playerGameByNickname = new Map<string, any>(
      playerGames.map((playerGame: any): [string, any] => [playerGame.player.nickname, playerGame]),
    );
    
    for (let i = 0; i < sortedScores.length; i++) {
      const score = sortedScores[i];
      const rank = i + 1;
      const won = rank === 1;
      
      await (this.mainDb as any).playerGame.updateMany({
        where: { gameId, player: { nickname: score.playerName } },
        data: {
          gameScore: score.score,
          gameXp: score.xp,
          won,
        },
      });

      const playerGame = playerGameByNickname.get(score.playerName);
      if (!playerGame) {
        continue;
      }

      await (this.mainDb as any).statsPlayer.upsert({
        where: {
          playerId_gameFormat_level_mode: {
            playerId: playerGame.playerId,
            gameFormat: game.gameFormat,
            level: game.level,
            mode: game.mode ?? "Online",
          },
        },
        create: {
          playerId: playerGame.playerId,
          gameFormat: game.gameFormat,
          level: game.level,
          mode: game.mode ?? "Online",
          wins: won ? 1 : 0,
          losses: won ? 0 : 1,
          score: score.score,
          xp: score.xp,
          updatedAt: new Date(),
        },
        update: {
          wins: { increment: won ? 1 : 0 },
          losses: { increment: won ? 0 : 1 },
          score: { increment: score.score },
          xp: { increment: score.xp },
          updatedAt: new Date(),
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

  private toPrismaGameFormat(gameFormat: string): PrismaGameFormat {
    const formats: Record<string, PrismaGameFormat> = {
      Individual: PrismaGameFormat.Individual,
      "1v1": PrismaGameFormat.OneVOne,
      "1vteam": PrismaGameFormat.OneVTeam,
      teamvteam: PrismaGameFormat.TeamVTeam,
      "1vAI": PrismaGameFormat.OneVAI,
      "1vAI_team": PrismaGameFormat.OneVAITeam,
      "teamvAI_team": PrismaGameFormat.TeamVAITeam,
    };
    const value = formats[gameFormat];
    if (!value) {
      throw new Error(`Unsupported game format: ${gameFormat}`);
    }
    return value;
  }

  private toPrismaMode(mode: string): PrismaMode {
    if (mode === "Online") return PrismaMode.Online;
    if (mode === "Offline") return PrismaMode.Offline;
    throw new Error(`Unsupported game mode: ${mode}`);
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
