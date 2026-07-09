import { randomUUID } from "crypto";
import { IGameManagementRepository } from "../../ports/IGameManagementRepository";
import { ILobbyRepository } from "../../ports/ILobbyRepository";
import { IPlayerRepository } from "../../ports/IPlayerRepository";
import { GameState } from "@core/game.types";
import { PrismaClient as MainPrismaClient } from "@prisma/client-main";
import { GameService } from "./GameService";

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

export interface LobbyActor {
  playerId?: string;
  ownerId?: string;
}

/**
 * Production-ready lobby service with database persistence.
 * Lobbies are pre-game waiting rooms. A lobby transitions to STARTED when
 * the host triggers POST /api/lobby/:id/start, which creates a real game.
 */
export class LobbyService {
  private readonly lobbyPlayerOwners = new Map<string, Map<string, string>>();

  constructor(
    private readonly lobbyRepository: ILobbyRepository,
    private readonly playerRepository: IPlayerRepository,
    private readonly gameRepository: IGameManagementRepository,
    private readonly prisma: MainPrismaClient,
    private readonly gameService: GameService,
  ) {}

  async createLobby(
    hostName: string,
    level: number = 0,
    hostPlayerId?: string,
    ownerId?: string,
  ): Promise<LobbyState> {
    const lobby = await this.lobbyRepository.createLobby(
      hostName,
      level,
      this.prisma,
      hostPlayerId || undefined,
      ownerId,
    );
    this.rememberLobbyOwner(lobby.id, hostName, ownerId);
    return lobby;
  }

  async getLobbyByCode(code: string): Promise<LobbyState | null> {
    return this.lobbyRepository.getLobbyByCode(code);
  }

  async getLobbyById(id: string): Promise<LobbyState | null> {
    return this.lobbyRepository.getLobbyById(id);
  }

  async joinLobby(
    code: string,
    playerName: string,
    playerId?: string,
    ownerId?: string,
  ): Promise<LobbyState> {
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

      await this.lobbyRepository.addPlayerToLobby(lobby.id, player.id, tx, ownerId);

      const updatedLobby = await this.lobbyRepository.getLobbyById(lobby.id, tx);
      if (!updatedLobby) throw new Error("Failed to fetch updated lobby after join");

      this.rememberLobbyOwner(updatedLobby.id, playerName, ownerId);
      return updatedLobby;
    });
  }

  async kickPlayer(
    lobbyId: string,
    playerId: string,
    actor: LobbyActor | string,
  ): Promise<LobbyState> {
    const lobby = await this._requireLobby(lobbyId);

    await this.requireHost(lobby, actor, "Only host can kick players");

    const target = lobby.players.find((p) => p.id === playerId || p.name === playerId);
    if (!target) throw new Error("Player not found in lobby");
    if (target.isHost) throw new Error("Cannot kick the host");

    await this.lobbyRepository.removePlayerFromLobby(lobbyId, target.id, this.prisma);

    const updatedLobby = await this.lobbyRepository.getLobbyById(lobbyId, this.prisma);
    if (!updatedLobby) throw new Error("Failed to fetch updated lobby after kick");

    return updatedLobby;
  }

  async leaveLobby(
    lobbyId: string,
    playerIdentifier: string,
    actor: LobbyActor | string = playerIdentifier,
  ): Promise<LobbyState | null> {
    const lobby = await this._requireLobby(lobbyId);
    if (lobby.status !== "WAITING") throw new Error("Lobby is not accepting players");

    const target = lobby.players.find((p) => p.id === playerIdentifier || p.name === playerIdentifier);
    if (!target) throw new Error("Player not found in lobby");
    if (!(await this.actorOwnsPlayer(lobbyId, target, actor))) {
      throw new Error("Only the player can leave the lobby");
    }

    if (target.isHost) {
      await this.lobbyRepository.deleteLobby(lobbyId, this.prisma);
      this.lobbyPlayerOwners.delete(lobbyId);
      return null;
    }

    await this.lobbyRepository.removePlayerFromLobby(lobbyId, target.id, this.prisma);
    this.lobbyPlayerOwners.get(lobbyId)?.delete(target.name);

    const updatedLobby = await this.lobbyRepository.getLobbyById(lobbyId, this.prisma);
    if (!updatedLobby) throw new Error("Failed to fetch updated lobby after leave");

    return updatedLobby;
  }

  async addBotToLobby(lobbyId: string, actor: LobbyActor | string): Promise<LobbyState> {
    return (this.prisma as any).$transaction(async (tx: any) => {
      const lobby = await this.lobbyRepository.getLobbyById(lobbyId, tx);
      if (!lobby) throw new Error("Lobby not found");
      if (lobby.status !== "WAITING") throw new Error("Lobby is not accepting players");
      if (lobby.players.length >= 4) throw new Error("Lobby is full");

      await this.requireHost(lobby, actor, "Only host can add bots", tx);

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

      const botPlayer = await this.playerRepository.findOrCreateByNickname(botName, tx);

      await this.lobbyRepository.addPlayerToLobby(lobbyId, botPlayer.id, tx);

      const updatedLobby = await this.lobbyRepository.getLobbyById(lobbyId, tx);
      if (!updatedLobby) throw new Error("Failed to fetch updated lobby");

      return updatedLobby;
    });
  }

  async startLobby(lobbyId: string, actor: LobbyActor | string): Promise<GameState> {
    const lobby = await this._requireLobby(lobbyId);

    await this.requireHost(lobby, actor, "Only host can start the game");
    if (lobby.status !== "WAITING") throw new Error("Lobby is not in waiting state");
    if (lobby.players.length < 2) throw new Error("Need at least 2 players to start");

    const humanPlayers = lobby.players.filter((p) => !p.name.startsWith("AI_"));
    const botPlayers = lobby.players.filter((p) => p.name.startsWith("AI_"));

    if (humanPlayers.length === 0) {
      throw new Error("At least one human player required");
    }

    const playerNames = humanPlayers.map((p) => p.name);
    const botPlayerNames = botPlayers.map((p) => p.name);

    const level = lobby.level as 0 | 1 | 2 | 3 | 4;
    const game = botPlayerNames.length > 0
      ? await this.gameService.createGameWithBots(playerNames, botPlayerNames, level)
      : await this.gameService.createGame(playerNames, level);

    const playerOwners = await Promise.all(
      humanPlayers.map(async (player) => ({
        playerName: player.name,
        ownerId: await this.getKnownLobbyOwner(lobbyId, player),
      })),
    );
    const registeredOwners = playerOwners.filter(
      (owner): owner is { playerName: string; ownerId: string } => Boolean(owner.ownerId),
    );
    if (registeredOwners.length > 0) {
      this.gameService.registerPlayerOwners(game.id, registeredOwners);
    }
    this.lobbyPlayerOwners.delete(lobbyId);

    await (this.prisma as any).$transaction(async (tx: any) => {
      await this.lobbyRepository.updateLobbyStatus(lobbyId, "STARTED", game.id, tx);
    });

    return game;
  }

  async deleteLobby(lobbyId: string, actor: LobbyActor | string): Promise<void> {
    const lobby = await this._requireLobby(lobbyId);

    await this.requireHost(lobby, actor, "Only host can delete the lobby");

    await this.lobbyRepository.deleteLobby(lobbyId, this.prisma);
    this.lobbyPlayerOwners.delete(lobbyId);
  }

  // ── Private ───────────────────────────────────────────────────────────────

  private async _requireLobby(id: string): Promise<LobbyState> {
    const lobby = await this.lobbyRepository.getLobbyById(id, this.prisma);
    if (!lobby) throw new Error("Lobby not found");
    return lobby;
  }

  private normalizeActor(actor: LobbyActor | string): LobbyActor {
    return typeof actor === "string" ? { playerId: actor } : actor;
  }

  private async requireHost(
    lobby: LobbyState,
    actor: LobbyActor | string,
    message: string,
    tx?: any,
  ): Promise<LobbyPlayer> {
    const player = await this.findActorPlayer(lobby, actor, tx);
    if (!player?.isHost) throw new Error(message);
    return player;
  }

  private async findActorPlayer(
    lobby: LobbyState,
    actorInput: LobbyActor | string,
    tx?: any,
  ): Promise<LobbyPlayer | undefined> {
    const actor = this.normalizeActor(actorInput);

    if (actor.playerId) {
      const directPlayer = lobby.players.find((p) => p.id === actor.playerId || p.name === actor.playerId);
      if (directPlayer && (await this.actorOwnsPlayer(lobby.id, directPlayer, actor, tx))) {
        return directPlayer;
      }
    }

    if (actor.ownerId) {
      for (const player of lobby.players) {
        if (await this.playerOwnerMatches(lobby.id, player, actor.ownerId, tx)) {
          return player;
        }
      }
    }

    return undefined;
  }

  private async actorOwnsPlayer(
    lobbyId: string,
    player: LobbyPlayer,
    actorInput: LobbyActor | string,
    tx?: any,
  ): Promise<boolean> {
    const actor = this.normalizeActor(actorInput);
    const matchesPlayerId = actor.playerId === player.id || actor.playerId === player.name;
    if (!matchesPlayerId && !actor.ownerId) {
      return false;
    }

    if (!actor.ownerId) {
      return matchesPlayerId;
    }

    const expectedOwnerId = await this.getKnownLobbyOwner(lobbyId, player, tx);
    if (expectedOwnerId) {
      return expectedOwnerId === actor.ownerId;
    }

    return matchesPlayerId;
  }

  private async playerOwnerMatches(
    lobbyId: string,
    player: LobbyPlayer,
    ownerId: string,
    tx?: any,
  ): Promise<boolean> {
    const expectedOwnerId = await this.getKnownLobbyOwner(lobbyId, player, tx);
    return expectedOwnerId === ownerId;
  }

  private async getKnownLobbyOwner(lobbyId: string, player: LobbyPlayer, tx?: any): Promise<string | null> {
    const rememberedOwnerId = this.lobbyPlayerOwners.get(lobbyId)?.get(player.name);
    if (rememberedOwnerId) {
      return rememberedOwnerId;
    }

    return this.lobbyRepository.getLobbyPlayerOwner(lobbyId, player.id, tx);
  }

  private rememberLobbyOwner(lobbyId: string, playerName: string, ownerId?: string): void {
    if (!ownerId) {
      return;
    }

    const owners = this.lobbyPlayerOwners.get(lobbyId) ?? new Map<string, string>();
    owners.set(playerName, ownerId);
    this.lobbyPlayerOwners.set(lobbyId, owners);
  }
}
