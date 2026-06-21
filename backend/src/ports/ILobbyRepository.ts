import { PrismaClient as MainPrismaClient } from "@prisma/client-main";
import { LobbyState } from "../application/services/LobbyService";

export type LobbyStatus = "WAITING" | "STARTED" | "CANCELLED";

export interface IPlayerRepository {
  findOrCreateByNickname(nickname: string, tx?: any): Promise<{ id: string; nickname: string }>;
  findById(id: string, tx?: any): Promise<{ id: string; nickname: string } | null>;
}

export interface ILobbyRepository {
  createLobby(hostName: string, level: number, tx?: any, hostPlayerId?: string): Promise<LobbyState>;
  getLobbyByCode(code: string, tx?: any): Promise<LobbyState | null>;
  getLobbyById(id: string, tx?: any): Promise<LobbyState | null>;
  addPlayerToLobby(lobbyId: string, playerId: string, tx?: any): Promise<void>;
  removePlayerFromLobby(lobbyId: string, playerId: string, tx?: any): Promise<void>;
  updateLobbyStatus(lobbyId: string, status: LobbyStatus, gameId?: string, tx?: any): Promise<void>;
  deleteLobby(lobbyId: string, tx?: any): Promise<void>;
}
