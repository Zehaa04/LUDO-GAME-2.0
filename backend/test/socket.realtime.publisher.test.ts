import { GameState } from "@core/game.types";
import { SocketGameRealtimePublisher } from "../src/adapters/out/realtime/SocketGameRealtimePublisher";

describe("SocketGameRealtimePublisher", () => {
  const game: GameState = {
    id: "game-1",
    status: "LOBBY",
    players: [],
    pawnPositions: {},
    currentTurn: "RED",
    level: 2,
  };

  it("does nothing before a socket server is bound", () => {
    const publisher = new SocketGameRealtimePublisher();

    expect(() => publisher.gameCreated(game)).not.toThrow();
    expect(() => publisher.gameUpdated(game)).not.toThrow();
  });

  it("gameCreated emits one global game:created event and one room game:updated event", () => {
    const emit = jest.fn();
    const roomEmit = jest.fn();
    const to = jest.fn().mockReturnValue({ emit: roomEmit });
    const publisher = new SocketGameRealtimePublisher();

    publisher.bind({ emit, to } as any);
    publisher.gameCreated(game);

    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith("game:created", game);
    expect(to).toHaveBeenCalledTimes(1);
    expect(to).toHaveBeenCalledWith("game:game-1");
    expect(roomEmit).toHaveBeenCalledTimes(1);
    expect(roomEmit).toHaveBeenCalledWith("game:updated", game);
  });

  it("gameUpdated emits one global game:updated event and one room game:updated event", () => {
    const emit = jest.fn();
    const roomEmit = jest.fn();
    const to = jest.fn().mockReturnValue({ emit: roomEmit });
    const publisher = new SocketGameRealtimePublisher();

    publisher.bind({ emit, to } as any);
    publisher.gameUpdated(game);

    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith("game:updated", game);
    expect(to).toHaveBeenCalledTimes(1);
    expect(to).toHaveBeenCalledWith("game:game-1");
    expect(roomEmit).toHaveBeenCalledTimes(1);
    expect(roomEmit).toHaveBeenCalledWith("game:updated", game);
  });
});
