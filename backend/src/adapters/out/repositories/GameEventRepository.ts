import { PrismaClient as GamePrismaClient } from "@prisma/client-game";
import { GameEvent } from "@core/domain/GameEvent";
import { IGameEventRepository } from "../../../ports/IGameEventRepository";

export class GameEventRepository implements IGameEventRepository {
  constructor(private gameDb: GamePrismaClient) {}

  async saveEvent(event: GameEvent): Promise<void> {
    await this.gameDb.gameEvent.create({
      data: {
        gameId: event.gameId,
        type: event.type,
        payload: event.payload as any,
        createdAt: event.timestamp
      }
    });
  }

  async getEventsByGameId(gameId: string): Promise<GameEvent[]> {
    const events = await this.gameDb.gameEvent.findMany({
      where: { gameId },
      orderBy: { createdAt: "asc" }
    });

    return events.map((e: any) => ({
      gameId: e.gameId,
      type: e.type,
      timestamp: e.createdAt,
      payload: e.payload
    })) as GameEvent[];
  }

  async getAllEvents(): Promise<GameEvent[]> {
    const events = await this.gameDb.gameEvent.findMany({
      orderBy: { createdAt: "asc" }
    });

    return events.map((e: any) => ({
      gameId: e.gameId,
      type: e.type,
      timestamp: e.createdAt,
      payload: e.payload
    })) as GameEvent[];
  }
}
