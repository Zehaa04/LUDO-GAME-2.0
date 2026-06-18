import { PrismaClient as MainPrismaClient } from "@prisma/client-main";
import { randomUUID } from "crypto";
import { ILobbyRepository, IPlayerRepository, LobbyStatus } from "../../../ports/ILobbyRepository";
import { LobbyState, LobbyPlayer } from "../../../application/services/LobbyService";

// Type definitions for Prisma client models
type PrismaClientWithModels = MainPrismaClient & {
  lobby: any;
  playerLobby: any;
  player: any;
};

export class LobbyRepository implements ILobbyRepository {
  constructor(
    private readonly prisma: MainPrismaClient,
    private readonly playerRepository: IPlayerRepository,
  ) {}

  private get prismaWithModels(): PrismaClientWithModels {
    return this.prisma as PrismaClientWithModels;
  }

  async createLobby(hostName: string): Promise<LobbyState> {
    const lobbyId = randomUUID();
    const lobbyCode = randomUUID();

    const player = await this.playerRepository.findOrCreateByNickname(hostName);

    await this.prismaWithModels.lobby.create({
      data: {
        id: lobbyId,
        lobbyCode,
        lobbyMode: "Online",
        players: {
          create: {
            playerId: player.id,
            host: true,
            joinedAt: new Date(),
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

    const createdLobby = await this.getLobbyByCode(lobbyCode);
    if (!createdLobby) throw new Error("Failed to create lobby");
    return createdLobby;
  }

  async getLobbyByCode(code: string): Promise<LobbyState | null> {
    const lobby = await this.prismaWithModels.lobby.findUnique({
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

  async getLobbyById(id: string): Promise<LobbyState | null> {
    const lobby = await this.prismaWithModels.lobby.findUnique({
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

  async addPlayerToLobby(lobbyId: string, playerId: string): Promise<void> {
    await this.prismaWithModels.playerLobby.create({
      data: {
        lobbyId,
        playerId,
        host: false,
        joinedAt: new Date(),
      },
    });
  }

  async removePlayerFromLobby(
    lobbyId: string,
    playerId: string,
  ): Promise<void> {
    await this.prismaWithModels.playerLobby.delete({
      where: {
        playerId_lobbyId: {
          playerId,
          lobbyId,
        },
      },
    });
  }

  async updateLobbyStatus(
    lobbyId: string,
    status: LobbyStatus,
  ): Promise<void> {
    await this.prismaWithModels.lobby.update({
      where: { id: lobbyId },
      data: {
        currentGameId: status === "STARTED" ? undefined : null,
      },
    });
  }

  async deleteLobby(lobbyId: string): Promise<void> {
    await this.prismaWithModels.lobby.delete({
      where: { id: lobbyId },
    });
  }

  private async _buildLobbyState(lobbyId: string): Promise<LobbyState> {
    const lobby = await this.prismaWithModels.lobby.findUnique({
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
      hostId: host.name,
      players,
      status: this._determineStatus(lobby),
      gameId: lobby.currentGameId ?? undefined,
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
