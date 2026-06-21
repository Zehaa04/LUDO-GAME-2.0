import { PrismaClient as MainPrismaClient } from "@prisma/client-main";
import { randomUUID } from "crypto";
import { IPlayerRepository } from "../../../ports/ILobbyRepository";

export class PlayerRepository implements IPlayerRepository {
  constructor(private readonly prisma: MainPrismaClient) {}

  async findOrCreateByNickname(nickname: string, tx?: any): Promise<{ id: string; nickname: string }> {
    const dbClient = tx || this.prisma;
    const player = await (dbClient as any).player.upsert({
      where: { nickname },
      create: {
        id: randomUUID(),
        nickname,
      },
      update: {},
    });

    return { id: player.id, nickname: player.nickname };
  }

  async findById(id: string, tx?: any): Promise<{ id: string; nickname: string } | null> {
    const dbClient = tx || this.prisma;
    const player = await (dbClient as any).player.findUnique({
      where: { id },
    });

    if (!player) return null;
    return { id: player.id, nickname: player.nickname };
  }
}
