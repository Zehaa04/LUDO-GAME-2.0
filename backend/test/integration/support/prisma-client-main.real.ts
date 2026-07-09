import { PrismaClient as BasePrismaClient } from "@prisma/client";

export const GameStatus = {
  InProgress: "InProgress",
  Completed: "Completed",
  Cancelled: "Cancelled",
} as const;

// Keep the mapped integration client compatible with the generated Prisma
// module used by production adapters.
export const GameFormat = {
  Individual: "Individual",
  OneVOne: "OneVOne",
  OneVTeam: "OneVTeam",
  TeamVTeam: "TeamVTeam",
  OneVAI: "OneVAI",
  OneVAITeam: "OneVAITeam",
  TeamVAITeam: "TeamVAITeam",
} as const;

export const Mode = {
  Offline: "Offline",
  Online: "Online",
} as const;

const toDbGameStatus = (status: string) => (status === GameStatus.InProgress ? "In-progress" : status);
const fromDbGameStatus = (status: string) => (status === "In-progress" ? GameStatus.InProgress : status);

export class PrismaClient {
  private readonly prisma: BasePrismaClient;

  readonly player = {
    upsert: async ({ where, create }: any) => {
      const existing = await this.findPlayerByNickname(where.nickname);
      if (existing) {
        return existing;
      }

      await this.prisma.$executeRawUnsafe(
        'INSERT INTO "player" ("id", "nickname") VALUES ($1::uuid, $2)',
        create.id,
        create.nickname,
      );

      return this.findPlayerByNickname(create.nickname);
    },
    findUnique: async ({ where }: any) => {
      if (where.id) {
        return this.findPlayerById(where.id);
      }

      if (where.nickname) {
        return this.findPlayerByNickname(where.nickname);
      }

      return null;
    },
  };

  readonly lobby = {
    create: async ({ data }: any) => {
      await this.prisma.$executeRawUnsafe(
        'INSERT INTO "lobby" ("id", "lobby_code", "lobby_mode", "level") VALUES ($1::uuid, $2, $3::mode, $4)',
        data.id,
        data.lobbyCode,
        data.lobbyMode,
        data.level,
      );

      if (data.players?.create) {
        await this.prisma.$executeRawUnsafe(
          'INSERT INTO "player_lobby" ("player_id", "lobby_id", "host", "joined_at", "owner_id") VALUES ($1::uuid, $2::uuid, $3, $4, $5)',
          data.players.create.playerId,
          data.id,
          data.players.create.host,
          data.players.create.joinedAt,
          data.players.create.ownerId ?? null,
        );
      }

      return this.findLobbyById(data.id);
    },
    findUnique: async ({ where }: any) => {
      if (where.id) {
        return this.findLobbyById(where.id);
      }

      if (where.lobbyCode) {
        return this.findLobbyByCode(where.lobbyCode);
      }

      return null;
    },
    update: async ({ where, data }: any) => {
      await this.prisma.$executeRawUnsafe(
        'UPDATE "lobby" SET "current_game_id" = $2::uuid WHERE "id" = $1::uuid',
        where.id,
        data.currentGameId ?? null,
      );

      return this.findLobbyById(where.id);
    },
    delete: async ({ where }: any) => {
      await this.prisma.$executeRawUnsafe('DELETE FROM "lobby" WHERE "id" = $1::uuid', where.id);
    },
  };

  readonly playerLobby = {
    create: async ({ data }: any) => {
      await this.prisma.$executeRawUnsafe(
        'INSERT INTO "player_lobby" ("player_id", "lobby_id", "host", "joined_at", "owner_id") VALUES ($1::uuid, $2::uuid, $3, $4, $5)',
        data.playerId,
        data.lobbyId,
        data.host,
        data.joinedAt,
        data.ownerId ?? null,
      );
    },
    findUnique: async ({ where, select }: any) => {
      const rows = await this.prisma.$queryRawUnsafe<any[]>(
        'SELECT "owner_id" FROM "player_lobby" WHERE "player_id" = $1::uuid AND "lobby_id" = $2::uuid LIMIT 1',
        where.playerId_lobbyId.playerId,
        where.playerId_lobbyId.lobbyId,
      );

      if (!rows[0]) {
        return null;
      }

      if (select?.ownerId) {
        return { ownerId: rows[0].owner_id };
      }

      return { ownerId: rows[0].owner_id };
    },
    delete: async ({ where }: any) => {
      await this.prisma.$executeRawUnsafe(
        'DELETE FROM "player_lobby" WHERE "player_id" = $1::uuid AND "lobby_id" = $2::uuid',
        where.playerId_lobbyId.playerId,
        where.playerId_lobbyId.lobbyId,
      );
    },
  };

  readonly game = {
    create: async ({ data }: any) => {
      await this.prisma.$executeRawUnsafe(
        'INSERT INTO "game" ("id", "initial_state", "game_format", "game_status", "level", "mode") VALUES ($1::uuid, $2::jsonb, $3::game_format, $4::game_status, $5, $6::mode)',
        data.id,
        JSON.stringify(data.initialState ?? {}),
        data.gameFormat,
        toDbGameStatus(data.gameStatus),
        data.level,
        data.mode
      );
    },
    update: async ({ where, data }: any) => {
      await this.prisma.$executeRawUnsafe(
        'UPDATE "game" SET "game_status" = COALESCE($2::game_status, "game_status"), "duration_seconds" = COALESCE($3, "duration_seconds") WHERE "id" = $1::uuid',
        where.id,
        data.gameStatus ? toDbGameStatus(data.gameStatus) : null,
        data.durationSeconds ?? null,
      );
    },
    findUnique: async ({ where }: any) => {
      const rows = await this.prisma.$queryRawUnsafe<any[]>(
        'SELECT "id", "initial_state", "game_format", "game_status", "level", "mode", "duration_seconds" FROM "game" WHERE "id" = $1::uuid',
        where.id
      );
      const row = rows[0];

      if (!row) {
        return null;
      }

      return {
        id: row.id,
        initialState: row.initial_state,
        gameFormat: row.game_format,
        gameStatus: fromDbGameStatus(row.game_status),
        level: row.level,
        mode: row.mode,
        durationSeconds: row.duration_seconds,
        players: await this.findPlayerGamesByGameId(row.id),
      };
    },
    findMany: async ({ where }: any = {}) => {
      const clauses: string[] = [];
      const values: unknown[] = [];

      if (where?.gameStatus) {
        values.push(toDbGameStatus(where.gameStatus));
        clauses.push(`"game_status" = $${values.length}::game_status`);
      }

      if (where?.level !== undefined) {
        values.push(where.level);
        clauses.push(`"level" = $${values.length}`);
      }

      const rows = await this.prisma.$queryRawUnsafe<any[]>(
        `
          SELECT "id", "initial_state", "game_format", "game_status", "level", "mode", "duration_seconds"
          FROM "game"
          ${clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""}
          ORDER BY "started_at" ASC
        `,
        ...values,
      );

      return Promise.all(rows.map(async (row) => ({
        id: row.id,
        initialState: row.initial_state,
        gameFormat: row.game_format,
        gameStatus: fromDbGameStatus(row.game_status),
        level: row.level,
        mode: row.mode,
        durationSeconds: row.duration_seconds,
        players: await this.findPlayerGamesByGameId(row.id),
      })));
    },
  };

  readonly playerGame = {
    findMany: async ({ where }: any) => {
      const names = where?.player?.nickname?.in ?? null;
      const rows = names
        ? await this.prisma.$queryRawUnsafe<any[]>(
            `
              SELECT pg."player_id", pg."game_id", pg."game_score", pg."played_as", pg."team", pg."won", pg."game_xp", p."nickname"
              FROM "player_game" pg
              INNER JOIN "player" p ON p."id" = pg."player_id"
              WHERE pg."game_id" = $1::uuid AND p."nickname" = ANY($2::text[])
              ORDER BY p."nickname" ASC
            `,
            where.gameId,
            names,
          )
        : await this.prisma.$queryRawUnsafe<any[]>(
            `
              SELECT pg."player_id", pg."game_id", pg."game_score", pg."played_as", pg."team", pg."won", pg."game_xp", p."nickname"
              FROM "player_game" pg
              INNER JOIN "player" p ON p."id" = pg."player_id"
              WHERE pg."game_id" = $1::uuid
              ORDER BY p."nickname" ASC
            `,
            where.gameId,
          );

      return rows.map((row) => this.mapPlayerGame(row));
    },
    updateMany: async ({ where, data }: any) => {
      await this.prisma.$executeRawUnsafe(
        `
          UPDATE "player_game" pg
          SET "game_score" = $3, "game_xp" = $4, "won" = $5
          FROM "player" p
          WHERE pg."player_id" = p."id"
            AND pg."game_id" = $1::uuid
            AND p."nickname" = $2
        `,
        where.gameId,
        where.player.nickname,
        data.gameScore,
        data.gameXp,
        data.won,
      );
    },
  };

  readonly statsPlayer = {
    upsert: async ({ where, create, update }: any) => {
      const key = where.playerId_gameFormat_level_mode;
      const winsIncrement = update.wins?.increment ?? create.wins ?? 0;
      const lossesIncrement = update.losses?.increment ?? create.losses ?? 0;
      const scoreIncrement = update.score?.increment ?? create.score ?? 0;
      const xpIncrement = update.xp?.increment ?? create.xp ?? 0;

      await this.prisma.$executeRawUnsafe(
        `
          INSERT INTO "stats_player" ("player_id", "game_format", "level", "mode", "wins", "losses", "score", "xp", "updated_at")
          VALUES ($1::uuid, $2::game_format, $3, $4::mode, $5, $6, $7, $8, $9)
          ON CONFLICT ("player_id", "game_format", "level", "mode")
          DO UPDATE SET
            "wins" = "stats_player"."wins" + $10,
            "losses" = "stats_player"."losses" + $11,
            "score" = "stats_player"."score" + $12,
            "xp" = "stats_player"."xp" + $13,
            "updated_at" = $14
        `,
        key.playerId,
        key.gameFormat,
        key.level,
        key.mode,
        create.wins ?? 0,
        create.losses ?? 0,
        create.score ?? 0,
        create.xp ?? 0,
        create.updatedAt ?? new Date(),
        winsIncrement,
        lossesIncrement,
        scoreIncrement,
        xpIncrement,
        update.updatedAt ?? new Date(),
      );
    },
  };

  constructor(options: Record<string, unknown> = {}) {
    this.prisma = new BasePrismaClient(options as any);
  }

  $queryRawUnsafe<T = unknown>(query: string, ...values: unknown[]) {
    return this.prisma.$queryRawUnsafe<T>(query, ...values);
  }

  $executeRawUnsafe(query: string, ...values: unknown[]) {
    return this.prisma.$executeRawUnsafe(query, ...values);
  }

  $transaction<T>(callback: (tx: this) => Promise<T>): Promise<T> {
    return callback(this);
  }

  $disconnect() {
    return this.prisma.$disconnect();
  }

  private async findPlayerById(id: string) {
    const rows = await this.prisma.$queryRawUnsafe<any[]>(
      'SELECT "id", "nickname", "created_at" FROM "player" WHERE "id" = $1::uuid',
      id,
    );

    return rows[0] ? this.mapPlayer(rows[0]) : null;
  }

  private async findPlayerByNickname(nickname: string) {
    const rows = await this.prisma.$queryRawUnsafe<any[]>(
      'SELECT "id", "nickname", "created_at" FROM "player" WHERE "nickname" = $1',
      nickname,
    );

    return rows[0] ? this.mapPlayer(rows[0]) : null;
  }

  private async findLobbyById(id: string) {
    const rows = await this.prisma.$queryRawUnsafe<any[]>(
      'SELECT "id", "lobby_code", "current_game_id", "created_at", "lobby_mode", "level" FROM "lobby" WHERE "id" = $1::uuid',
      id,
    );

    return rows[0] ? this.mapLobby(rows[0]) : null;
  }

  private async findLobbyByCode(lobbyCode: string) {
    const rows = await this.prisma.$queryRawUnsafe<any[]>(
      'SELECT "id", "lobby_code", "current_game_id", "created_at", "lobby_mode", "level" FROM "lobby" WHERE "lobby_code" = $1',
      lobbyCode,
    );

    return rows[0] ? this.mapLobby(rows[0]) : null;
  }

  private async findPlayerGamesByGameId(gameId: string) {
    const rows = await this.prisma.$queryRawUnsafe<any[]>(
      `
        SELECT pg."player_id", pg."game_id", pg."game_score", pg."played_as", pg."team", pg."won", pg."game_xp", p."nickname"
        FROM "player_game" pg
        INNER JOIN "player" p ON p."id" = pg."player_id"
        WHERE pg."game_id" = $1::uuid
        ORDER BY p."nickname" ASC
      `,
      gameId,
    );

    return rows.map((row) => this.mapPlayerGame(row));
  }

  private async mapLobby(row: any) {
    const playerRows = await this.prisma.$queryRawUnsafe<any[]>(
      `
        SELECT pl."player_id", pl."lobby_id", pl."local_score", pl."host", pl."joined_at", pl."local_xp",
               p."id", p."nickname", p."created_at"
        FROM "player_lobby" pl
        INNER JOIN "player" p ON p."id" = pl."player_id"
        WHERE pl."lobby_id" = $1::uuid
        ORDER BY pl."joined_at" ASC
      `,
      row.id,
    );

    return {
      id: row.id,
      lobbyCode: row.lobby_code,
      currentGameId: row.current_game_id,
      createdAt: row.created_at,
      lobbyMode: row.lobby_mode,
      level: row.level,
      players: playerRows.map((playerRow) => ({
        playerId: playerRow.player_id,
        lobbyId: playerRow.lobby_id,
        localScore: playerRow.local_score,
        host: playerRow.host,
        joinedAt: playerRow.joined_at,
        localXp: playerRow.local_xp,
        player: this.mapPlayer(playerRow),
      })),
    };
  }

  private mapPlayer(row: any) {
    return {
      id: row.id,
      nickname: row.nickname,
      createdAt: row.created_at,
    };
  }

  private mapPlayerGame(row: any) {
    return {
      playerId: row.player_id,
      gameId: row.game_id,
      gameScore: row.game_score,
      playedAs: row.played_as,
      team: row.team,
      won: row.won,
      gameXp: row.game_xp,
      player: {
        id: row.player_id,
        nickname: row.nickname,
      },
    };
  }
}
