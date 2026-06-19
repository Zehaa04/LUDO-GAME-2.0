import { randomUUID } from "crypto";
import { IGameManagementRepository } from "../../ports/IGameManagementRepository";
import { ILobbyRepository, IPlayerRepository } from "../../ports/ILobbyRepository";
import { GameState } from "@core/game.types";
import { PrismaClient as MainPrismaClient } from "@prisma/client-main";

export interface LobbyPlayer {
  id: string;
  name: string;
  isHost: boolean;
  joinedAt: Date;
}

export interface LobbyState {
  id: string;
  code: string;
  hostId: string;
  players: LobbyPlayer[];
  status: "WAITING" | "STARTED" | "CANCELLED";
  gameId?: string;
  createdAt: Date;
}

/**
 * Production-ready lobby service with database persistence.
 * Lobbies are pre-game waiting rooms. A lobby transitions to STARTED when
 * the host triggers POST /api/lobby/:id/start, which creates a real game.
 */
export class LobbyService {
  constructor(
    private readonly lobbyRepository: ILobbyRepository,
    private readonly playerRepository: IPlayerRepository,
    private readonly gameRepository: IGameManagementRepository,
    private readonly prisma: MainPrismaClient,
  ) {}

  async createLobby(hostName: string): Promise<LobbyState> {
    return this.lobbyRepository.createLobby(hostName, this.prisma);
  }

  async getLobbyByCode(code: string): Promise<LobbyState | null> {
    return this.lobbyRepository.getLobbyByCode(code);
  }

  async getLobbyById(id: string): Promise<LobbyState | null> {
    return this.lobbyRepository.getLobbyById(id);
  }

  async joinLobby(code: string, playerName: string): Promise<LobbyState> {
    return (this.prisma as any).$transaction(async (tx: any) => {
      const lobby = await this.lobbyRepository.getLobbyByCode(code, tx);
      if (!lobby) throw new Error("Lobby not found");
      if (lobby.status !== "WAITING") throw new Error("Lobby is not accepting players");
      if (lobby.players.length >= 4) throw new Error("Lobby is full");
      if (lobby.players.some((p) => p.name === playerName)) {
        throw new Error("Player already in lobby");
      }

      const player = await this.playerRepository.findOrCreateByNickname(playerName);

      await this.lobbyRepository.addPlayerToLobby(lobby.id, player.id, tx);

      const updatedLobby = await this.lobbyRepository.getLobbyById(lobby.id, tx);
      if (!updatedLobby) throw new Error("Failed to fetch updated lobby after join");

      return updatedLobby;
    });
  }

  async kickPlayer(
    lobbyId: string,
    playerId: string,
    adminId: string,
  ): Promise<LobbyState> {
    return (this.prisma as any).$transaction(async (tx: any) => {
      const lobby = await this._requireLobby(lobbyId, tx);

      const admin = lobby.players.find((p) => p.id === adminId);
      if (!admin?.isHost) throw new Error("Only host can kick players");

      const target = lobby.players.find((p) => p.id === playerId);
      if (!target) throw new Error("Player not found in lobby");
      if (target.isHost) throw new Error("Cannot kick the host");

      await this.lobbyRepository.removePlayerFromLobby(lobbyId, playerId, tx);

      const updatedLobby = await this.lobbyRepository.getLobbyById(lobbyId, tx);
      if (!updatedLobby) throw new Error("Failed to fetch updated lobby after kick");

      return updatedLobby;
    });
  }

  async startLobby(lobbyId: string, adminId: string): Promise<GameState> {
    return (this.prisma as any).$transaction(async (tx: any) => {
      const lobby = await this._requireLobby(lobbyId, tx);

      const admin = lobby.players.find((p) => p.id === adminId);
      if (!admin?.isHost) throw new Error("Only host can start the game");
      if (lobby.status !== "WAITING") throw new Error("Lobby is not in waiting state");
      if (lobby.players.length < 2) throw new Error("Need at least 2 players to start");

      const game: GameState = {
        id: randomUUID(),
        status: "ACTIVE",
        players: lobby.players.map((p) => p.name),
        pawnPositions: {},
        currentTurn: lobby.players[0].name,
        level: 0,
      };

      await this.gameRepository.saveGame(game);

      await this.lobbyRepository.updateLobbyStatus(lobbyId, "STARTED", game.id, tx);

      return game;
    });
  }

  async deleteLobby(lobbyId: string, adminId: string): Promise<void> {
    return (this.prisma as any).$transaction(async (tx: any) => {
      const lobby = await this._requireLobby(lobbyId, tx);

      const admin = lobby.players.find((p) => p.id === adminId);
      if (!admin?.isHost) throw new Error("Only host can delete the lobby");

      await this.lobbyRepository.deleteLobby(lobbyId, tx);
    });
  }

  // ── Private ───────────────────────────────────────────────────────────────

  private async _requireLobby(id: string, tx?: any): Promise<LobbyState> {
    const lobby = await this.lobbyRepository.getLobbyById(id, tx);
    if (!lobby) throw new Error("Lobby not found");
    return lobby;
  }
}
