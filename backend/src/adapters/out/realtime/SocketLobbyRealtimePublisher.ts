import { Server } from "socket.io";
import type { LobbyState } from "../../../application/services/LobbyService";
import type { ILobbyRealtimePublisher } from "../../../ports/ILobbyRealtimePublisher";
import { getLobbyRoom } from "../../in/realtime/configureRealtimeServer";

export class SocketLobbyRealtimePublisher implements ILobbyRealtimePublisher {
  private io?: Server;

  bind(io: Server): void {
    this.io = io;
  }

  lobbyUpdated(lobby: LobbyState): void {
    this.io?.to(getLobbyRoom(lobby.id)).emit("lobby:updated", lobby);
  }

  lobbyDeleted(lobbyId: string): void {
    this.io?.to(getLobbyRoom(lobbyId)).emit("lobby:deleted", { lobbyId });
  }
}
