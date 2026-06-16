import { PrismaClient as MainPrismaClient, GameStatus } from "@prisma/client-main";
import { PrismaClient as GamePrismaClient } from "@prisma/client-game";
import { GameState } from "@core/game.types";
import { IGameManagementRepository } from "../../../ports/IGameManagementRepository";

export class GameManagementRepository implements IGameManagementRepository {
  constructor(
    private mainDb: MainPrismaClient,
    private gameDb: GamePrismaClient
  ) {}

  async getAllGamesByStatus(status: "LOBBY" | "ACTIVE" | "FINISHED", level?: number): Promise<GameState[]> {
    const dbStatus = status === "FINISHED" ? GameStatus.Completed : GameStatus.InProgress;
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

    const gameIds = games.map((game: any) => game.id);
    const snapshots = await this.gameDb.gameState.findMany({
      where: { gameId: { in: gameIds } },
      orderBy: [{ gameId: "asc" }, { serialNo: "desc" }]
    });

    const latestSnapshotMap = new Map<string, any>();
    for (const snapshot of snapshots) {
      if (!latestSnapshotMap.has(snapshot.gameId)) {
        latestSnapshotMap.set(snapshot.gameId, snapshot.gameState);
      }
    }

    const mappedGames = games.map((game: any) =>
      this.mapPrismaGameToGameState(game, latestSnapshotMap.get(game.id))
    );

    return mappedGames.filter((game: GameState) => game.status === status);
  }

  async getGameById(id: string): Promise<GameState | null> {
    const game = await this.mainDb.game.findUnique({
      where: { id },
      include: {
        players: {
          include: {
            player: true
          }
        }
      }
    });

    if (!game) {
      return null;
    }

    const latestSnapshot = await this.gameDb.gameState.findFirst({
      where: { gameId: game.id },
      orderBy: { serialNo: "desc" }
    });

    return this.mapPrismaGameToGameState(game, latestSnapshot?.gameState);
  }

  async saveGame(game: GameState): Promise<void> {
    await this.mainDb.game.create({
      data: {
        id: game.id,
        gameFormat: "Individual",
        level: game.level,
        mode: "Online",
        gameStatus: GameStatus.InProgress,
        initialState: game.pawnPositions ? (game.pawnPositions as any) : {},
      }
    });

    await this.gameDb.gameState.create({
      data: {
        gameId: game.id,
        serialNo: 1,
        gameState: game as any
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

    const maxSerial = await this.gameDb.gameState.aggregate({
      where: { gameId: game.id },
      _max: { serialNo: true }
    });

    const nextSerial = (maxSerial._max.serialNo || 0) + 1;

    await this.gameDb.gameState.create({
      data: {
        gameId: game.id,
        serialNo: nextSerial,
        gameState: game as any
      }
    });
  }

  private mapPrismaGameToGameState(gameRecord: any, latestSnapshotData?: any): GameState {
    const players = gameRecord.players.map((pg: any) => pg.player.nickname);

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
      status: latestSnapshotData?.status ?? domainStatus,
      players: latestSnapshotData?.players ?? players,
      pawnPositions: latestSnapshotData?.pawnPositions ?? gameRecord.initialState ?? {},
      currentTurn: latestSnapshotData?.currentTurn ?? "RED",
      level: latestSnapshotData?.level ?? cleanLevel
    };
  }
}
