import { LobbyState } from "../application/services/LobbyService";

export type LobbyStatus = "WAITING" | "STARTED" | "CANCELLED";

export interface ILobbyRepository {
  createLobby(hostName: string, level: number, tx?: any, hostPlayerId?: string, ownerId?: string): Promise<LobbyState>;
  getLobbyByCode(code: string, tx?: any): Promise<LobbyState | null>;
  getLobbyById(id: string, tx?: any): Promise<LobbyState | null>;
  addPlayerToLobby(lobbyId: string, playerId: string, tx?: any, ownerId?: string): Promise<void>;
  removePlayerFromLobby(lobbyId: string, playerId: string, tx?: any): Promise<void>;
  getLobbyPlayerOwner(lobbyId: string, playerId: string, tx?: any): Promise<string | null>;
  updateLobbyStatus(lobbyId: string, status: LobbyStatus, gameId?: string, tx?: any): Promise<void>;
  deleteLobby(lobbyId: string, tx?: any): Promise<void>;
}
