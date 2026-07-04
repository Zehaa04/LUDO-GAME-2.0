import type { LobbyState } from "../application/services/LobbyService";

export interface ILobbyRealtimePublisher {
  lobbyUpdated(lobby: LobbyState): void;
  lobbyDeleted(lobbyId: string): void;
}
