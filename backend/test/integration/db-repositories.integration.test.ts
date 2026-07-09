import { GameManagementRepository } from "../../src/adapters/out/repositories/GameManagementRepository";
import { GameEventRepository } from "../../src/adapters/out/repositories/GameEventRepository";
import { LeaderboardRepository } from "../../src/adapters/out/repositories/LeaderboardRepository";
import { LobbyRepository } from "../../src/adapters/out/repositories/LobbyRepository";
import { PlayerRepository } from "../../src/adapters/out/repositories/PlayerRepository";
import { CoreGameRepositoryAdapter } from "../../src/adapters/out/repositories/CoreGameRepositoryAdapter";
import { LobbyService } from "../../src/application/services/LobbyService";
import { GameService } from "../../src/application/services/GameService";
import { GameEventType } from "@core/domain/GameEventType";
import type { GameState } from "@core/game.types";
import { PrismaClient as MainPrismaClient } from "@prisma/client-main";
import { PrismaClient as GamePrismaClient } from "@prisma/client-game";
import { randomUUID } from "crypto";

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
  const leaderboardRepository = new LeaderboardRepository(mainDb as any);
  const coreGameRepository = new CoreGameRepositoryAdapter(mainDb as any, gameDb as any);
  const playerRepository = new PlayerRepository(mainDb as any);
  const lobbyRepository = new LobbyRepository(mainDb as any, playerRepository);
  const eventPublisher = { publish: jest.fn().mockResolvedValue(undefined) };
  const gameService = new GameService(gameRepository, eventRepository, eventPublisher, mainDb as any, gameDb as any);
  const lobbyService = new LobbyService(lobbyRepository, playerRepository, gameRepository, mainDb as any, gameService);

  const cleanupGame = async (gameId: string) => {
    await gameDb.$executeRawUnsafe('DELETE FROM "game_event" WHERE "game_id" = $1::uuid', gameId);
    await gameDb.$executeRawUnsafe('DELETE FROM "game_state" WHERE "game_id" = $1::uuid', gameId);
    await mainDb.$executeRawUnsafe('DELETE FROM "player_game" WHERE "game_id" = $1::uuid', gameId);
    await mainDb.$executeRawUnsafe('DELETE FROM "lobby_game" WHERE "game_id" = $1::uuid', gameId);
    await mainDb.$executeRawUnsafe('DELETE FROM "game" WHERE "id" = $1::uuid', gameId);
  };

  const cleanupLobby = async (lobbyId: string, gameId: string | null, nicknames: string[]) => {
    await mainDb.$executeRawUnsafe('DELETE FROM "player_lobby" WHERE "lobby_id" = $1::uuid', lobbyId);
    await mainDb.$executeRawUnsafe('DELETE FROM "lobby" WHERE "id" = $1::uuid', lobbyId);
    if (gameId) {
      await cleanupGame(gameId);
    }
    await mainDb.$executeRawUnsafe('DELETE FROM "stats_player" WHERE "player_id" IN (SELECT "id" FROM "player" WHERE "nickname" = ANY($1::text[]))', nicknames);
    await mainDb.$executeRawUnsafe('DELETE FROM "player" WHERE "nickname" = ANY($1::text[])', nicknames);
  };

  const cleanupPlayersByNickname = async (nicknames: string[]) => {
    await mainDb.$executeRawUnsafe('DELETE FROM "stats_player" WHERE "player_id" IN (SELECT "id" FROM "player" WHERE "nickname" = ANY($1::text[]))', nicknames);
    await mainDb.$executeRawUnsafe('DELETE FROM "player_game" WHERE "player_id" IN (SELECT "id" FROM "player" WHERE "nickname" = ANY($1::text[]))', nicknames);
    await mainDb.$executeRawUnsafe('DELETE FROM "player" WHERE "nickname" = ANY($1::text[])', nicknames);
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

  it("aggregates leaderboard stats, orders ties, and hides player ids through the real database", async () => {
    const players = [
      { id: "00000000-0000-0000-0000-000000300001", nickname: "HardAlice", xp: 100, score: 40 },
      { id: "00000000-0000-0000-0000-000000300002", nickname: "HardBob", xp: 100, score: 60 },
      { id: "00000000-0000-0000-0000-000000300003", nickname: "HardCarol", xp: 90, score: 80 },
      { id: "00000000-0000-0000-0000-000000300004", nickname: "HardDenny", xp: 80, score: 30 },
      { id: "00000000-0000-0000-0000-000000300005", nickname: "HardEmma", xp: 70, score: 20 },
      { id: "00000000-0000-0000-0000-000000300006", nickname: "HardZoe", xp: 10, score: 5 },
    ];
    const ids = players.map((player) => player.id);

    await mainDb.$executeRawUnsafe('DELETE FROM "stats_player" WHERE "player_id" = ANY($1::uuid[])', ids);
    await mainDb.$executeRawUnsafe('DELETE FROM "player" WHERE "id" = ANY($1::uuid[])', ids);

    try {
      for (const player of players) {
        await mainDb.$executeRawUnsafe(
          'INSERT INTO "player" ("id", "nickname") VALUES ($1::uuid, $2)',
          player.id,
          player.nickname,
        );
        await mainDb.$executeRawUnsafe(
          'INSERT INTO "stats_player" ("player_id", "game_format", "level", "mode", "wins", "losses", "score", "xp") VALUES ($1::uuid, $2::game_format, $3, $4::mode, 0, 0, $5, $6)',
          player.id,
          "Individual",
          0,
          "Online",
          player.score,
          player.xp,
        );
      }

      const guestResult = await leaderboardRepository.getGlobalLeaderboard(null);
      expect(guestResult.top5.map((entry) => entry.nickname)).toEqual([
        "HardBob",
        "HardAlice",
        "HardCarol",
        "HardDenny",
        "HardEmma",
      ]);
      expect(guestResult.requestingPlayer).toBeNull();
      expect(JSON.stringify(guestResult)).not.toContain("000000300");

      const authenticatedResult = await leaderboardRepository.getGlobalLeaderboard("HardZoe");
      expect(authenticatedResult.requestingPlayer).toEqual({
        rank: 6,
        nickname: "HardZoe",
        xp: 10,
        score: 5,
      });
      expect(JSON.stringify(authenticatedResult)).not.toContain("000000300006");
    } finally {
      await mainDb.$executeRawUnsafe('DELETE FROM "stats_player" WHERE "player_id" = ANY($1::uuid[])', ids);
      await mainDb.$executeRawUnsafe('DELETE FROM "player" WHERE "id" = ANY($1::uuid[])', ids);
    }
  });

  it("creates, joins, and starts a lobby while preserving level and current game references in the real database", async () => {
    const suffix = Date.now().toString();
    const hostName = `DbHost${suffix}`;
    const guestName = `DbGuest${suffix}`;
    let lobbyId = "";
    let gameId: string | null = null;

    try {
      const createdLobby = await lobbyService.createLobby(hostName, 3);
      lobbyId = createdLobby.id;

      expect(createdLobby.code).toMatch(/^[0-9A-Z]{5}$/);
      expect(createdLobby).toMatchObject({
        status: "WAITING",
        level: 3,
        players: [{ name: hostName, isHost: true }],
      });

      const joinedLobby = await lobbyService.joinLobby(createdLobby.code, guestName);
      expect(joinedLobby.players.map((player) => player.name).sort()).toEqual([guestName, hostName].sort());

      const startedGame = await lobbyService.startLobby(joinedLobby.id, joinedLobby.hostId);
      gameId = startedGame.id;

      expect(startedGame).toMatchObject({
        status: "ACTIVE",
        level: 3,
        players: expect.arrayContaining([hostName, guestName]),
      });

      const lobbyRows = await mainDb.$queryRawUnsafe<any[]>(
        'SELECT "current_game_id", "level" FROM "lobby" WHERE "id" = $1::uuid',
        lobbyId,
      );
      const gameRows = await mainDb.$queryRawUnsafe<any[]>(
        'SELECT "level", "game_status" FROM "game" WHERE "id" = $1::uuid',
        gameId,
      );
      const reloadedLobby = await lobbyRepository.getLobbyById(lobbyId);

      expect(lobbyRows[0]).toMatchObject({
        current_game_id: gameId,
        level: 3,
      });
      expect(gameRows[0]).toMatchObject({
        level: 3,
        game_status: "In-progress",
      });
      expect(reloadedLobby).toMatchObject({
        id: lobbyId,
        gameId,
        status: "STARTED",
        level: 3,
      });
    } finally {
      if (lobbyId) {
        await cleanupLobby(lobbyId, gameId, [hostName, guestName]);
      } else {
        await mainDb.$executeRawUnsafe('DELETE FROM "player" WHERE "nickname" = ANY($1::text[])', [hostName, guestName]);
      }
    }
  });

  it.skip("DB-040 creates player-game relations through the normal lobby start flow and updates final statistics", async () => {
    const suffix = Date.now().toString();
    const hostName = `LifecycleHost${suffix}`;
    const guestName = `LifecycleGuest${suffix}`;
    let lobbyId = "";
    let gameId: string | null = null;

    try {
      const createdLobby = await lobbyService.createLobby(hostName, 2);
      lobbyId = createdLobby.id;
      const joinedLobby = await lobbyService.joinLobby(createdLobby.code, guestName);
      const startedGame = await lobbyService.startLobby(joinedLobby.id, joinedLobby.hostId);
      gameId = startedGame.id;

      const playerGames = await mainDb.$queryRawUnsafe<any[]>(
        'SELECT p.nickname, pg.played_as FROM "player_game" pg INNER JOIN "player" p ON p.id = pg.player_id WHERE pg.game_id = $1::uuid ORDER BY p.nickname',
        gameId,
      );
      expect(playerGames).toHaveLength(2);

      await coreGameRepository.markGameEnded(gameId, 60_000n, [
        { playerName: hostName, score: 20, xp: 5 },
        { playerName: guestName, score: 10, xp: 2 },
      ]);

      const stats = await mainDb.$queryRawUnsafe<any[]>(
        'SELECT COUNT(*)::int AS count FROM "stats_player" s INNER JOIN "player" p ON p.id = s.player_id WHERE p.nickname = ANY($1::text[])',
        [hostName, guestName],
      );
      expect(stats[0].count).toBe(2);
    } finally {
      if (lobbyId) {
        await cleanupLobby(lobbyId, gameId, [hostName, guestName]);
      }
    }
  });

  it("marks a real completed game and persists player-game and aggregate stat updates", async () => {
    const gameId = randomUUID();
    const aliceId = randomUUID();
    const bobId = randomUUID();
    const suffix = Date.now().toString();
    const aliceName = `EndAlice${suffix}`;
    const bobName = `EndBob${suffix}`;
    const snapshot = {
      gameId,
      currentPlayerName: aliceName,
      lastDiceValue: null,
      consecutiveSixes: 0,
      isGameOver: false,
      winnerId: null,
      players: [
        { name: aliceName, color: "Red", isAI: false, figures: [] },
        { name: bobName, color: "Blue", isAI: false, figures: [] },
      ],
    };

    await cleanupGame(gameId);
    await cleanupPlayersByNickname([aliceName, bobName]);

    try {
      await mainDb.$executeRawUnsafe(
        'INSERT INTO "player" ("id", "nickname") VALUES ($1::uuid, $2), ($3::uuid, $4)',
        aliceId,
        aliceName,
        bobId,
        bobName,
      );
      await coreGameRepository.saveInitialState(snapshot as any, "Individual", 4, "Online");
      await mainDb.$executeRawUnsafe(
        'INSERT INTO "player_game" ("player_id", "game_id", "played_as") VALUES ($1::uuid, $2::uuid, $3::played_as), ($4::uuid, $2::uuid, $5::played_as)',
        aliceId,
        gameId,
        "Fox",
        bobId,
        "Owl",
      );

      await coreGameRepository.markGameEnded(gameId, 65_000n, [
        { playerName: aliceName, score: 120, xp: 30 },
        { playerName: bobName, score: 50, xp: 10 },
      ]);

      const gameRows = await mainDb.$queryRawUnsafe<any[]>(
        'SELECT "game_status", "duration_seconds" FROM "game" WHERE "id" = $1::uuid',
        gameId,
      );
      const playerRows = await mainDb.$queryRawUnsafe<any[]>(
        `
          SELECT p.nickname, pg.game_score, pg.game_xp, pg.won, s.wins, s.losses, s.score, s.xp
          FROM "player_game" pg
          INNER JOIN "player" p ON p.id = pg.player_id
          INNER JOIN "stats_player" s ON s.player_id = pg.player_id
          WHERE pg.game_id = $1::uuid
          ORDER BY p.nickname ASC
        `,
        gameId,
      );

      expect(gameRows[0]).toEqual({
        game_status: "Completed",
        duration_seconds: 65,
      });
      expect(playerRows).toEqual([
        {
          nickname: aliceName,
          game_score: 120,
          game_xp: 30,
          won: true,
          wins: 1,
          losses: 0,
          score: 120,
          xp: 30,
        },
        {
          nickname: bobName,
          game_score: 50,
          game_xp: 10,
          won: false,
          wins: 0,
          losses: 1,
          score: 50,
          xp: 10,
        },
      ]);
    } finally {
      await cleanupGame(gameId);
      await cleanupPlayersByNickname([aliceName, bobName]);
    }
  });
});
