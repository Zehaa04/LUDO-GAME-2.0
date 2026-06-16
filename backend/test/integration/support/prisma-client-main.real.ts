import { PrismaClient as BasePrismaClient } from "@prisma/client";

export const GameStatus = {
  InProgress: "InProgress",
  Completed: "Completed",
  Cancelled: "Cancelled",
} as const;

const toDbGameStatus = (status: string) => (status === GameStatus.InProgress ? "In-progress" : status);
const fromDbGameStatus = (status: string) => (status === "In-progress" ? GameStatus.InProgress : status);

export class PrismaClient {
  private readonly prisma: BasePrismaClient;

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
        'UPDATE "game" SET "game_status" = $2::game_status WHERE "id" = $1::uuid',
        where.id,
        toDbGameStatus(data.gameStatus)
      );
    },
    findUnique: async ({ where }: any) => {
      const rows = await this.prisma.$queryRawUnsafe<any[]>(
        'SELECT "id", "initial_state", "game_status", "level" FROM "game" WHERE "id" = $1::uuid',
        where.id
      );
      const row = rows[0];

      if (!row) {
        return null;
      }

      return {
        id: row.id,
        initialState: row.initial_state,
        gameStatus: fromDbGameStatus(row.game_status),
        level: row.level,
        players: [],
      };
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
