import { LobbyState } from "../application/services/LobbyService";

export type LobbyStatus = "WAITING" | "STARTED" | "CANCELLED";

export interface IPlayerRepository {
  findOrCreateByNickname(nickname: string): Promise<{ id: string; nickname: string }>;
}

export interface ILobbyRepository {
  createLobby(hostName: string): Promise<LobbyState>;
  getLobbyByCode(code: string): Promise<LobbyState | null>;
  getLobbyById(id: string): Promise<LobbyState | null>;
  addPlayerToLobby(lobbyId: string, playerId: string): Promise<void>;
  removePlayerFromLobby(lobbyId: string, playerId: string): Promise<void>;
  updateLobbyStatus(lobbyId: string, status: LobbyStatus): Promise<void>;
  deleteLobby(lobbyId: string): Promise<void>;
}
