import { randomUUID } from "crypto";
import { IGameManagementRepository } from "../../ports/IGameManagementRepository";
import { GameState } from "@core/game.types";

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
 * In-memory lobby service.
 * Lobbies are pre-game waiting rooms. A lobby transitions to STARTED when
 * the host triggers POST /api/lobby/:id/start, which creates a real game.
 */
export class LobbyService {
  private readonly lobbies = new Map<string, LobbyState>();
  private readonly codeToId = new Map<string, string>();

  constructor(private readonly gameRepository: IGameManagementRepository) {}

  async createLobby(hostName: string): Promise<LobbyState> {
    const lobby: LobbyState = {
      id: randomUUID(),
      code: this._generateCode(),
      hostId: hostName,
      players: [
        {
          id: randomUUID(),
          name: hostName,
          isHost: true,
          joinedAt: new Date(),
        },
      ],
      status: "WAITING",
      createdAt: new Date(),
    };

    this.lobbies.set(lobby.id, lobby);
    this.codeToId.set(lobby.code, lobby.id);

    return lobby;
  }

  async getLobbyByCode(code: string): Promise<LobbyState | null> {
    const id = this.codeToId.get(code);
    return id ? (this.lobbies.get(id) ?? null) : null;
  }

  async getLobbyById(id: string): Promise<LobbyState | null> {
    return this.lobbies.get(id) ?? null;
  }

  async joinLobby(code: string, playerName: string): Promise<LobbyState> {
    const lobby = await this.getLobbyByCode(code);
    if (!lobby) throw new Error("Lobby not found");
    if (lobby.status !== "WAITING") throw new Error("Lobby is not accepting players");
    if (lobby.players.length >= 4) throw new Error("Lobby is full");
    if (lobby.players.some((p) => p.name === playerName)) {
      throw new Error("Player already in lobby");
    }

    lobby.players.push({
      id: randomUUID(),
      name: playerName,
      isHost: false,
      joinedAt: new Date(),
    });

    return lobby;
  }

  async kickPlayer(
    lobbyId: string,
    playerId: string,
    adminId: string,
  ): Promise<LobbyState> {
    const lobby = this._requireLobby(lobbyId);

    const admin = lobby.players.find((p) => p.id === adminId);
    if (!admin?.isHost) throw new Error("Only host can kick players");

    const target = lobby.players.find((p) => p.id === playerId);
    if (!target) throw new Error("Player not found in lobby");
    if (target.isHost) throw new Error("Cannot kick the host");

    lobby.players = lobby.players.filter((p) => p.id !== playerId);
    return lobby;
  }

  async startLobby(lobbyId: string, adminId: string): Promise<GameState> {
    const lobby = this._requireLobby(lobbyId);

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

    lobby.gameId = game.id;
    lobby.status = "STARTED";

    return game;
  }

  async deleteLobby(lobbyId: string, adminId: string): Promise<void> {
    const lobby = this._requireLobby(lobbyId);

    const admin = lobby.players.find((p) => p.id === adminId);
    if (!admin?.isHost) throw new Error("Only host can delete the lobby");

    this.lobbies.delete(lobbyId);
    this.codeToId.delete(lobby.code);
  }

  // ── Private ───────────────────────────────────────────────────────────────

  private _requireLobby(id: string): LobbyState {
    const lobby = this.lobbies.get(id);
    if (!lobby) throw new Error("Lobby not found");
    return lobby;
  }

  private _generateCode(): string {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    return Array.from({ length: 6 }, () =>
      chars.charAt(Math.floor(Math.random() * chars.length)),
    ).join("");
  }
}
