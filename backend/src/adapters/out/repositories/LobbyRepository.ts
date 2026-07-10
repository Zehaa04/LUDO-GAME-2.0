import { PrismaClient as MainPrismaClient } from "@prisma/client-main";
import { randomUUID } from "crypto";
import { ILobbyRepository, LobbyStatus } from "../../../ports/ILobbyRepository";
import { IPlayerRepository } from "../../../ports/IPlayerRepository";
import { LobbyState, LobbyPlayer } from "../../../application/services/LobbyService";
import { generateLobbyCode } from "../../../core/utils/generateLobbyCode";

export class LobbyRepository implements ILobbyRepository {
  constructor(
    private readonly prisma: MainPrismaClient,
    private readonly playerRepository: IPlayerRepository,
  ) {}

  async createLobby(hostName: string, level: number, tx?: any, hostPlayerId?: string, ownerId?: string): Promise<LobbyState> {
    const lobbyId = randomUUID();
    const lobbyCode = generateLobbyCode();
    const dbClient = tx || this.prisma;
    
    const player = hostPlayerId
      ? await this.playerRepository.findOrCreateByIdentity(hostPlayerId, hostName, dbClient)
      : await this.playerRepository.findOrCreateByNickname(hostName, dbClient);

    const created = await (dbClient as any).lobby.create({
      data: {
        id: lobbyId,
        lobbyCode,
        lobbyMode: "Online",
        level,
        players: {
          create: {
            playerId: player.id,
            host: true,
            joinedAt: new Date(),
            ...(ownerId && { ownerId }),
          },
        },
      },
      include: {
        players: {
          include: {
            player: true,
          },
        },
      },
    });

    const createdLobby = await this.getLobbyById(created.id, tx);
    if (!createdLobby) throw new Error("Failed to create lobby");
    return createdLobby;
  }

  async getLobbyByCode(code: string, tx?: any): Promise<LobbyState | null> {
    const dbClient = tx || this.prisma;
    const lobby = await (dbClient as any).lobby.findUnique({
      where: { lobbyCode: code },
      include: {
        players: {
          include: {
            player: true,
          },
        },
      },
    });

    if (!lobby) return null;

    return this._mapToLobbyState(lobby);
  }

  async getLobbyById(id: string, tx?: any): Promise<LobbyState | null> {
    const dbClient = tx || this.prisma;
    const lobby = await (dbClient as any).lobby.findUnique({
      where: { id },
      include: {
        players: {
          include: {
            player: true,
          },
        },
      },
    });

    if (!lobby) return null;

    return this._mapToLobbyState(lobby);
  }

  async addPlayerToLobby(lobbyId: string, playerId: string, tx?: any, ownerId?: string): Promise<void> {
    const dbClient = tx || this.prisma;
    await (dbClient as any).playerLobby.create({
      data: {
        lobbyId,
        playerId,
        host: false,
        joinedAt: new Date(),
        ...(ownerId && { ownerId }),
      },
    });
  }

  async removePlayerFromLobby(
    lobbyId: string,
    playerId: string,
    tx?: any,
  ): Promise<void> {
    const dbClient = tx || this.prisma;
    await (dbClient as any).playerLobby.delete({
      where: {
        playerId_lobbyId: {
          playerId,
          lobbyId,
        },
      },
    });
  }

  async getLobbyPlayerOwner(lobbyId: string, playerId: string, tx?: any): Promise<string | null> {
    const dbClient = tx || this.prisma;
    const membership = await (dbClient as any).playerLobby.findUnique({
      where: {
        playerId_lobbyId: {
          playerId,
          lobbyId,
        },
      },
      select: { ownerId: true },
    });

    return membership?.ownerId ?? null;
  }

  async updateLobbyStatus(
    lobbyId: string,
    status: LobbyStatus,
    gameId?: string,
    tx?: any,
  ): Promise<void> {
    const dbClient = tx || this.prisma;
    await (dbClient as any).lobby.update({
      where: { id: lobbyId },
      data: {
        currentGameId: status === "STARTED" && gameId ? gameId : null,
      },
    });
  }

  async deleteLobby(lobbyId: string, tx?: any): Promise<void> {
    const dbClient = tx || this.prisma;
    
    // First, delete all player associations (respect FK constraint)
    await (dbClient as any).playerLobby.deleteMany({
      where: { lobbyId },
    });
    
    // Then delete the lobby
    await (dbClient as any).lobby.delete({
      where: { id: lobbyId },
    });
  }

  private async _buildLobbyState(lobbyId: string): Promise<LobbyState> {
    const lobby = await (this.prisma as any).lobby.findUnique({
      where: { id: lobbyId },
      include: {
        players: {
          include: {
            player: true,
          },
        },
      },
    });

    if (!lobby) throw new Error("Lobby not found");

    return this._mapToLobbyState(lobby);
  }

  private _mapToLobbyState(lobby: any): LobbyState {
    const players: LobbyPlayer[] = lobby.players.map((pl: any) => ({
      id: pl.player.id,
      name: pl.player.nickname,
      isHost: pl.host,
      joinedAt: pl.joinedAt,
    }));

    const host = players.find((p) => p.isHost)!;

    return {
      id: lobby.id,
      code: lobby.lobbyCode,
      hostId: host.id,
      players,
      status: this._determineStatus(lobby),
      gameId: lobby.currentGameId ?? undefined,
      level: lobby.level ?? 0,
      createdAt: lobby.createdAt,
    };
  }

  private _determineStatus(lobby: any): "WAITING" | "STARTED" | "CANCELLED" {
    if (lobby.currentGameId) {
      return "STARTED";
    }
    return "WAITING";
  }

  private _generateCode(): string {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    return Array.from({ length: 6 }, () =>
      chars.charAt(Math.floor(Math.random() * chars.length)),
    ).join("");
  }
}
