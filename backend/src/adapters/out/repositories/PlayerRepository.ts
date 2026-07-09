import { PrismaClient as MainPrismaClient } from "@prisma/client-main";
import { randomUUID } from "crypto";
import { IPlayerDeletionRepository } from "../../../ports/IPlayerDeletionRepository";
import { IPlayerRepository, PlayerIdentity } from "../../../ports/IPlayerRepository";

export class PlayerRepository implements IPlayerRepository, IPlayerDeletionRepository {
  private static readonly MAX_NICKNAME_LENGTH = 255;

  constructor(private readonly prisma: MainPrismaClient) {}

  private buildCollisionNickname(nickname: string, id: string): string {
    const suffix = `-${id.slice(0, 8)}`;
    const baseMaxLength = PlayerRepository.MAX_NICKNAME_LENGTH - suffix.length;
    return `${nickname.slice(0, baseMaxLength)}${suffix}`;
  }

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
      ? this.buildCollisionNickname(nickname, id)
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

  async deleteById(id: string): Promise<void> {
    await (this.prisma as any).$transaction(async (tx: any) => {
      const hostedLobbies = await tx.playerLobby.findMany({
        where: { playerId: id, host: true },
        select: { lobbyId: true },
      });
      const lobbyIds = hostedLobbies.map((entry: { lobbyId: string }) => entry.lobbyId);

      if (lobbyIds.length > 0) {
        await tx.lobbyGame.updateMany({
          where: { lobbyId: { in: lobbyIds } },
          data: { lobbyId: null },
        });
        await tx.playerLobby.deleteMany({ where: { lobbyId: { in: lobbyIds } } });
        await tx.lobby.deleteMany({ where: { id: { in: lobbyIds } } });
      }

      await tx.playerLobby.deleteMany({ where: { playerId: id } });
      await tx.statsPlayer.deleteMany({ where: { playerId: id } });
      await tx.playerGame.deleteMany({ where: { playerId: id } });
      await tx.player.deleteMany({ where: { id } });
    });
  }
}
