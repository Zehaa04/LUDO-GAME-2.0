import { Prisma, PrismaClient } from "@prisma/client";
import { GameState } from "../../core/game.types";

const prisma = new PrismaClient();

const toGameState = (state: Prisma.JsonValue): GameState => state as unknown as GameState;

export const dbAdapter = {
  getAllGames: async (level?: number): Promise<GameState[]> => {
    const rows = await prisma.game.findMany({
      orderBy: { createdAt: "asc" }
    });

    const games = rows.map(row => toGameState(row.state)).filter(game => game.status === "LOBBY");

    if (level !== undefined && [0, 1, 2, 3, 4].includes(level)) {
      return games.filter(game => game.level === level);
    }

    return games;
  },
  getGameById: async (id: string): Promise<GameState | null> => {
    const row = await prisma.game.findUnique({
      where: { id }
    });

    return row ? toGameState(row.state) : null;
  },
  saveGame: async (game: GameState): Promise<void> => {
    await prisma.game.upsert({
      where: { id: game.id },
      update: {
        state: game as unknown as Prisma.InputJsonValue
      },
      create: {
        id: game.id,
        state: game as unknown as Prisma.InputJsonValue
      }
    });
  }
};
