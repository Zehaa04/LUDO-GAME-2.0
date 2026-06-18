import { PrismaClient as MainPrismaClient } from "@prisma/client-main";
import { randomUUID } from "crypto";
import { IPlayerRepository } from "../../../ports/ILobbyRepository";

type PrismaClientWithModels = MainPrismaClient & {
  player: any;
};

export class PlayerRepository implements IPlayerRepository {
  constructor(private readonly prisma: MainPrismaClient) {}

  private get prismaWithModels(): PrismaClientWithModels {
    return this.prisma as PrismaClientWithModels;
  }

  async findOrCreateByNickname(nickname: string): Promise<{ id: string; nickname: string }> {
    const player = await this.prismaWithModels.player.upsert({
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
