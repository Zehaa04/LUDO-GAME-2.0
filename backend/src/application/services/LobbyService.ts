import { randomUUID } from "crypto";
import { IGameManagementRepository } from "../../ports/IGameManagementRepository";
import { ILobbyRepository } from "../../ports/ILobbyRepository";
import { IPlayerRepository } from "../../ports/IPlayerRepository";
import { GameState } from "@core/game.types";
import { PrismaClient as MainPrismaClient } from "@prisma/client-main";
import { GameService } from "./GameService";
import { BotService } from "./BotService";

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
  level: number;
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
    private readonly gameService: GameService,
    private readonly botService: BotService,
  ) {}

  async createLobby(hostName: string, level: number = 0, hostPlayerId?: string): Promise<LobbyState> {
    return this.lobbyRepository.createLobby(hostName, level, this.prisma, hostPlayerId || undefined);
  }

  async getLobbyByCode(code: string): Promise<LobbyState | null> {
    return this.lobbyRepository.getLobbyByCode(code);
  }

  async getLobbyById(id: string): Promise<LobbyState | null> {
    return this.lobbyRepository.getLobbyById(id);
  }

  async joinLobby(code: string, playerName: string, playerId?: string): Promise<LobbyState> {
    return (this.prisma as any).$transaction(async (tx: any) => {
      const lobby = await this.lobbyRepository.getLobbyByCode(code, tx);
      if (!lobby) throw new Error("Lobby not found");
      if (lobby.status !== "WAITING") throw new Error("Lobby is not accepting players");
      if (lobby.players.length >= 4) throw new Error("Lobby is full");
      if (lobby.players.some((p) => p.name === playerName)) {
        throw new Error("Player already in lobby");
      }

      let player;
      if (playerId) {
        player = await this.playerRepository.findOrCreateByIdentity(playerId, playerName, tx);
      } else {
        player = await this.playerRepository.findOrCreateByNickname(playerName, tx);
      }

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
    const lobby = await this._requireLobby(lobbyId);

    const admin = lobby.players.find((p) => p.id === adminId);
    if (!admin?.isHost) throw new Error("Only host can kick players");

    const target = lobby.players.find((p) => p.id === playerId);
    if (!target) throw new Error("Player not found in lobby");
    if (target.isHost) throw new Error("Cannot kick the host");

    await this.lobbyRepository.removePlayerFromLobby(lobbyId, playerId, this.prisma);

    const updatedLobby = await this.lobbyRepository.getLobbyById(lobbyId, this.prisma);
    if (!updatedLobby) throw new Error("Failed to fetch updated lobby after kick");

    return updatedLobby;
  }

  async addBotToLobby(lobbyId: string, hostPlayerId?: string): Promise<LobbyState> {
    return (this.prisma as any).$transaction(async (tx: any) => {
      const lobby = await this.lobbyRepository.getLobbyById(lobbyId, tx);
      if (!lobby) throw new Error("Lobby not found");
      if (lobby.status !== "WAITING") throw new Error("Lobby is not accepting players");
      if (lobby.players.length >= 4) throw new Error("Lobby is full");

      // Verify host if playerId provided; guests can add bots without verification
      if (hostPlayerId) {
        const host = lobby.players.find((p) => p.id === hostPlayerId);
        if (!host?.isHost) throw new Error("Only host can add bots");
      }

      // Determine next available color for bot name
      const usedColors = lobby.players
        .map((p) => p.name.split("_")[1]?.toUpperCase())
        .filter(Boolean);

      const availableColors = ["RED", "BLUE", "GREEN", "YELLOW"].filter(
        (c) => !usedColors.includes(c),
      );

      if (availableColors.length === 0) {
        throw new Error("No available colors for bot");
      }

      const botColor = availableColors[0];
      const botName = `AI_${botColor.toUpperCase()}`;

      // Create bot player record (stored like a normal player)
      const botPlayer = await this.playerRepository.findOrCreateByNickname(botName, tx);

      // Add bot to lobby as a regular player
      await this.lobbyRepository.addPlayerToLobby(lobbyId, botPlayer.id, tx);

      const updatedLobby = await this.lobbyRepository.getLobbyById(lobbyId, tx);
      if (!updatedLobby) throw new Error("Failed to fetch updated lobby");

      return updatedLobby;
    });
  }

  async startLobby(lobbyId: string, adminId: string): Promise<GameState> {
    const lobby = await this._requireLobby(lobbyId);

    const admin = lobby.players.find((p) => p.id === adminId);
    if (!admin?.isHost) throw new Error("Only host can start the game");
    if (lobby.status !== "WAITING") throw new Error("Lobby is not in waiting state");
    if (lobby.players.length < 2) throw new Error("Need at least 2 players to start");

    // Separate humans and bots using naming convention
    const humanPlayers = lobby.players.filter((p) => !p.name.startsWith("AI_"));
    const botPlayers = lobby.players.filter((p) => p.name.startsWith("AI_"));

    if (humanPlayers.length === 0) {
      throw new Error("At least one human player required");
    }

    const playerNames = humanPlayers.map((p) => p.name);
    const numOfAiPlayers = botPlayers.length;

    // GameService.createGame automatically registers bots with BotService
    const game = await this.gameService.createGame(
      playerNames,
      lobby.level as 0 | 1 | 2 | 3 | 4,
      numOfAiPlayers,
    );

    await (this.prisma as any).$transaction(async (tx: any) => {
      await this.lobbyRepository.updateLobbyStatus(lobbyId, "STARTED", game.id, tx);
    });

    return game;
  }

  async deleteLobby(lobbyId: string, adminId: string): Promise<void> {
    const lobby = await this._requireLobby(lobbyId);

    const admin = lobby.players.find((p) => p.id === adminId);
    if (!admin?.isHost) throw new Error("Only host can delete the lobby");

    await this.lobbyRepository.deleteLobby(lobbyId, this.prisma);
  }

  // ── Private ───────────────────────────────────────────────────────────────

  private async _requireLobby(id: string): Promise<LobbyState> {
    const lobby = await this.lobbyRepository.getLobbyById(id, this.prisma);
    if (!lobby) throw new Error("Lobby not found");
    return lobby;
  }
}
