import { GameManagementRepository } from "../../src/adapters/out/repositories/GameManagementRepository";
import { GameEventRepository } from "../../src/adapters/out/repositories/GameEventRepository";
import { GameEventType } from "@core/domain/GameEventType";
import type { GameState } from "@core/game.types";
import { PrismaClient as MainPrismaClient } from "@prisma/client-main";
import { PrismaClient as GamePrismaClient } from "@prisma/client-game";

const databaseUrl = process.env.DATABASE_URL;
const gameDatabaseUrl = process.env.GAME_DATABASE_URL;

if (!databaseUrl || !gameDatabaseUrl) {
  throw new Error("DB integration tests require DATABASE_URL and GAME_DATABASE_URL");
}

describe("DB-010 repository integration", () => {
  const mainDb = new MainPrismaClient({ datasources: { db: { url: databaseUrl } } } as any);
  const gameDb = new GamePrismaClient({ datasources: { db: { url: gameDatabaseUrl } } } as any);
  const gameRepository = new GameManagementRepository(mainDb as any, gameDb as any);
  const eventRepository = new GameEventRepository(gameDb as any);

  const cleanupGame = async (gameId: string) => {
    await gameDb.$executeRawUnsafe('DELETE FROM "game_event" WHERE "game_id" = $1::uuid', gameId);
    await gameDb.$executeRawUnsafe('DELETE FROM "game_state" WHERE "game_id" = $1::uuid', gameId);
    await mainDb.$executeRawUnsafe('DELETE FROM "game" WHERE "id" = $1::uuid', gameId);
  };

  afterAll(async () => {
    await Promise.all([mainDb.$disconnect(), gameDb.$disconnect()]);
  });

  it("round-trips game metadata, latest snapshot, and ordered events through the real databases", async () => {
    const gameId = `00000000-0000-0000-0000-${Date.now().toString().slice(-12)}`;
    const initialGame: GameState = {
      id: gameId,
      status: "LOBBY",
      players: [],
      pawnPositions: { RED_1: 0 },
      currentTurn: "RED",
      level: 2,
    };
    const updatedGame: GameState = {
      id: gameId,
      status: "FINISHED",
      players: ["alice", "bob"],
      pawnPositions: { RED_1: 4, BLUE_1: 6 },
      currentTurn: "BLUE",
      level: 4,
    };
    const firstEvent = {
      gameId,
      type: GameEventType.GAME_STARTED,
      timestamp: new Date("2026-06-16T10:00:00.000Z"),
      payload: { level: 2, createdBy: "system" },
    };
    const secondEvent = {
      gameId,
      type: GameEventType.GAME_FINISHED,
      timestamp: new Date("2026-06-16T10:01:00.000Z"),
      payload: { winner: "alice" },
    };

    await cleanupGame(gameId);

    try {
      await gameRepository.saveGame(initialGame);
      await gameRepository.updateGame(updatedGame);
      await eventRepository.saveEvent(firstEvent);
      await eventRepository.saveEvent(secondEvent);

      const reloadedGame = await gameRepository.getGameById(gameId);
      const gameEvents = await eventRepository.getEventsByGameId(gameId);
      const allEvents = await eventRepository.getAllEvents();
      const snapshotRows = await gameDb.$queryRawUnsafe<any[]>(
        'SELECT "serial_no" FROM "game_state" WHERE "game_id" = $1::uuid ORDER BY "serial_no" ASC',
        gameId
      );
      const mainGameRows = await mainDb.$queryRawUnsafe<any[]>(
        'SELECT "level", "game_status" FROM "game" WHERE "id" = $1::uuid',
        gameId
      );

      expect(reloadedGame).toEqual(updatedGame);
      expect(snapshotRows.map((row: any) => row.serial_no)).toEqual([1, 2]);
      expect(mainGameRows[0]).toMatchObject({
        level: 2,
        game_status: "Completed",
      });
      expect(gameEvents).toEqual([firstEvent, secondEvent]);
      expect(allEvents.filter((event) => event.gameId === gameId)).toEqual([firstEvent, secondEvent]);
    } finally {
      await cleanupGame(gameId);
    }
  });

  it("returns null for an unknown game id", async () => {
    await expect(gameRepository.getGameById("00000000-0000-0000-0000-999999999999")).resolves.toBeNull();
  });
});
