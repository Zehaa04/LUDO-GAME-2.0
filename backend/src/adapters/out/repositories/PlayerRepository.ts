import { PrismaClient as MainPrismaClient } from "@prisma/client-main";
import { randomUUID } from "crypto";
import { IPlayerRepository } from "../../../ports/ILobbyRepository";

export class PlayerRepository implements IPlayerRepository {
  constructor(private readonly prisma: MainPrismaClient) {}

  async findOrCreateByNickname(nickname: string): Promise<{ id: string; nickname: string }> {
    const player = await (this.prisma as any).player.upsert({
      where: { nickname },
      create: {
        id: randomUUID(),
        nickname,
      },
      update: {},
    });

    return { id: player.id, nickname: player.nickname };
  }
}
