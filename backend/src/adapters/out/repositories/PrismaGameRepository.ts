import { PrismaClient as MainPrismaClient, GameStatus } from "@prisma/client-main";
import { PrismaClient as GamePrismaClient } from "@prisma/client-game";

import { GameState } from "@core/game.types";
import { IGameRepository } from "@core/src/ports/IGameRepository";

export class PrismaGameRepository implements IGameRepository {

  constructor(
      private mainDb: MainPrismaClient,
      private gameDb: GamePrismaClient
  ) {}

  async getAllGamesByStatus(status: "LOBBY" | "ACTIVE" | "FINISHED", level?: number): Promise<GameState[]> {
    let dbStatus: GameStatus;
    if (status === "FINISHED") {
      dbStatus = GameStatus.Completed;
    } else {
      dbStatus = GameStatus.InProgress;
    }

    const whereClause: any = { gameStatus: dbStatus };
    if (level !== undefined) {
      whereClause.level = level;
    }

    const games = await this.mainDb.game.findMany({
      where: whereClause,
      include: {
        players: {
          include: {
            player: true
          }
        }
      }
    });

    return games.map((g) => this.mapPrismaGameToGameState(g));
  }

  async getGameById(id: string): Promise<GameState | null> {
    const mainGame = await this.mainDb.game.findUnique({
      where: { id },
      include: {
        players: {
          include: {
            player: true
          }
        }
      }
    });

    if (!mainGame) return null;

    const latestSnapshot = await this.gameDb.gameState.findFirst({
      where: { gameId: id },
      orderBy: { serialNo: "desc" },
    });

    const baseGameState = this.mapPrismaGameToGameState(mainGame);

    if (latestSnapshot && latestSnapshot.gameState) {
      const snapshotData = latestSnapshot.gameState as any;
      return {
        ...baseGameState,
        pawnPositions: snapshotData.pawnPositions || baseGameState.pawnPositions,
        currentTurn: snapshotData.currentTurn || baseGameState.currentTurn
      };
    }

    return baseGameState;
  }

  async saveGame(game: GameState): Promise<void> {
    await this.mainDb.game.create({
      data: {
        id: game.id,
        gameFormat: "Individual",
        level: game.level,
        mode: "Online",
        gameStatus: game.status === "FINISHED" ? GameStatus.Completed : GameStatus.InProgress,
        initialState: game.pawnPositions ? (game.pawnPositions as any) : {},
      }
    });
  }

  async updateGame(game: GameState): Promise<void> {
    await this.mainDb.game.update({
      where: { id: game.id },
      data: {
        gameStatus: game.status === "FINISHED" ? GameStatus.Completed : GameStatus.InProgress,
      }
    });
  }

  async saveGameState(gameId: string, serialNo: number, state: GameState): Promise<void> {
    await this.gameDb.gameState.upsert({
      where: {
        gameId_serialNo: {
          gameId,
          serialNo
        }
      },
      update: {
        gameState: state as any
      },
      create: {
        gameId,
        serialNo,
        gameState: state as any
      }
    });
  }

  private mapPrismaGameToGameState(gameRecord: any): GameState {
    const players = gameRecord.players
        ? gameRecord.players.map((pg: any) => pg.player.id)
        : [];

    let domainStatus: "LOBBY" | "ACTIVE" | "FINISHED" = "ACTIVE";
    if (gameRecord.gameStatus === GameStatus.Completed) {
      domainStatus = "FINISHED";
    } else if (gameRecord.gameStatus === GameStatus.InProgress && players.length === 0) {
      domainStatus = "LOBBY";
    }

    const rawLevel = gameRecord.level;
    const cleanLevel: 0 | 1 | 2 | 3 | 4 = [0, 1, 2, 3, 4].includes(rawLevel)
        ? (rawLevel as 0 | 1 | 2 | 3 | 4)
        : 0;

    return {
      id: gameRecord.id,
      status: domainStatus,
      players: players,
      pawnPositions: gameRecord.initialState || {},
      currentTurn: "RED",
      level: cleanLevel
    };
  }
}