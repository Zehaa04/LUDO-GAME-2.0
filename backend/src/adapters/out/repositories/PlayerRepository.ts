import { PrismaClient as MainPrismaClient } from "@prisma/client-main";
import { randomUUID } from "crypto";
import { IPlayerRepository, PlayerIdentity } from "../../../ports/IPlayerRepository";

export class PlayerRepository implements IPlayerRepository {
  constructor(private readonly prisma: MainPrismaClient) {}

  async findOrCreateByNickname(nickname: string, tx?: any): Promise<PlayerIdentity> {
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

  async findOrCreateByIdentity(id: string, nickname: string, tx?: any): Promise<PlayerIdentity> {
    const dbClient = tx || this.prisma;
    const existing = await (dbClient as any).player.findUnique({ where: { id } });

    if (existing) {
      return { id: existing.id, nickname: existing.nickname };
    }

    const nicknameOwner = await (dbClient as any).player.findUnique({ where: { nickname } });
    const availableNickname = nicknameOwner
      ? `${nickname}-${id.slice(0, 8)}`.slice(0, 255)
      : nickname;
    const player = await (dbClient as any).player.create({
      data: { id, nickname: availableNickname },
    });

    return { id: player.id, nickname: player.nickname };
  }

  async findById(id: string, tx?: any): Promise<PlayerIdentity | null> {
    const dbClient = tx || this.prisma;
    const player = await (dbClient as any).player.findUnique({
      where: { id },
    });

    if (!player) return null;
    return { id: player.id, nickname: player.nickname };
  }
}
