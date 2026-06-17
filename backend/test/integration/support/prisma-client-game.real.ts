import { PrismaClient as BasePrismaClient } from "@prisma/client";
import { randomUUID } from "crypto";

export class PrismaClient {
  private readonly prisma: BasePrismaClient;

  readonly gameState = {
    create: async ({ data }: any) => {
      await this.prisma.$executeRawUnsafe(
        'INSERT INTO "game_state" ("game_id", "serial_no", "game_state") VALUES ($1::uuid, $2, $3::jsonb)',
        data.gameId,
        data.serialNo,
        JSON.stringify(data.gameState)
      );
    },
    aggregate: async ({ where }: any) => {
      const rows = await this.prisma.$queryRawUnsafe<any[]>(
        'SELECT MAX("serial_no") AS "maxSerial" FROM "game_state" WHERE "game_id" = $1::uuid',
        where.gameId
      );

      return {
        _max: {
          serialNo: rows[0]?.maxSerial ?? null,
        },
      };
    },
    findFirst: async ({ where }: any) => {
      const rows = await this.prisma.$queryRawUnsafe<any[]>(
        'SELECT "game_state" FROM "game_state" WHERE "game_id" = $1::uuid ORDER BY "serial_no" DESC LIMIT 1',
        where.gameId
      );
      const row = rows[0];

      return row ? { gameState: row.game_state } : null;
    },
  };

  readonly gameEvent = {
    create: async ({ data }: any) => {
      await this.prisma.$executeRawUnsafe(
        'INSERT INTO "game_event" ("id", "game_id", "event_type", "event_payload", "created_at") VALUES ($1, $2::uuid, $3, $4::jsonb, $5)',
        randomUUID(),
        data.gameId,
        data.type,
        JSON.stringify(data.payload),
        data.createdAt
      );
    },
    findMany: async ({ where, orderBy }: any) => {
      const hasGameId = Boolean(where?.gameId);
      const order = orderBy?.createdAt === "asc" ? "ASC" : "DESC";

      const rows = hasGameId
        ? await this.prisma.$queryRawUnsafe<any[]>(
            `SELECT "game_id", "event_type", "event_payload", "created_at" FROM "game_event" WHERE "game_id" = $1::uuid ORDER BY "created_at" ${order}`,
            where.gameId
          )
        : await this.prisma.$queryRawUnsafe<any[]>(
            `SELECT "game_id", "event_type", "event_payload", "created_at" FROM "game_event" ORDER BY "created_at" ${order}`
          );

      return rows.map((row) => ({
        gameId: row.game_id,
        type: row.event_type,
        payload: row.event_payload,
        createdAt: row.created_at,
      }));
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

  $disconnect() {
    return this.prisma.$disconnect();
  }
}
