import { SocketLobbyRealtimePublisher } from "../src/adapters/out/realtime/SocketLobbyRealtimePublisher";
import type { LobbyState } from "../src/application/services/LobbyService";

const lobby: LobbyState = {
  id: "lobby-1",
  code: "ABC123",
  hostId: "host-1",
  players: [],
  status: "WAITING",
  level: 0,
  createdAt: new Date("2026-07-04T10:00:00Z"),
};

describe("SocketLobbyRealtimePublisher", () => {
  it("publishes lobby changes to the lobby room", () => {
    const emit = jest.fn();
    const to = jest.fn().mockReturnValue({ emit });
    const publisher = new SocketLobbyRealtimePublisher();
    publisher.bind({ to } as any);

    publisher.lobbyUpdated(lobby);
    publisher.lobbyDeleted(lobby.id);

    expect(to).toHaveBeenCalledWith("lobby:lobby-1");
    expect(emit).toHaveBeenCalledWith("lobby:updated", lobby);
    expect(emit).toHaveBeenCalledWith("lobby:deleted", { lobbyId: "lobby-1" });
  });
});
