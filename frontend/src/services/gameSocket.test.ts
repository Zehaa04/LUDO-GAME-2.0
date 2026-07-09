import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const socketMock = vi.hoisted(() => {
  const handlers = new Map<string, (...args: any[]) => void>();
  const socket = {
    connected: false,
    connect: vi.fn(),
    emit: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
  };
  return { handlers, socket };
});

vi.mock("socket.io-client", () => ({
  io: vi.fn(() => socketMock.socket),
}));

describe("FE-041 game socket lifecycle", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useRealTimers();
    socketMock.handlers.clear();
    socketMock.socket.connected = false;
    socketMock.socket.connect.mockReset();
    socketMock.socket.emit.mockReset();
    socketMock.socket.on.mockReset();
    socketMock.socket.off.mockReset();
    socketMock.socket.on.mockImplementation((event: string, listener: (...args: any[]) => void) => {
      socketMock.handlers.set(event, listener);
      return socketMock.socket;
    });
    socketMock.socket.off.mockImplementation(() => socketMock.socket);
    socketMock.socket.emit.mockImplementation((event: string, _payload: unknown, ack?: unknown) => {
      if (event === "game:join" && typeof ack === "function") {
        (ack as (value: unknown) => void)({ ok: true, gameId: "game-1" });
      }
      return socketMock.socket;
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("rejoins each retained game once after reconnecting and asks for the latest state", async () => {
    const socket = await import("./gameSocket");

    await expect(socket.joinGameRoom("game-1", "Alice")).resolves.toEqual({ ok: true, gameId: "game-1" });
    expect(socketMock.socket.connect).toHaveBeenCalledTimes(1);
    expect(socketMock.socket.emit).toHaveBeenCalledWith("game:state:get", { gameId: "game-1" });

    socketMock.socket.connected = true;
    socketMock.handlers.get("connect")?.();

    const reconnectJoins = socketMock.socket.emit.mock.calls.filter(
      ([event]) => event === "game:join",
    );
    expect(reconnectJoins).toEqual([
      ["game:join", { gameId: "game-1", playerName: "Alice" }, expect.any(Function)],
      ["game:join", { gameId: "game-1", playerName: "Alice" }],
    ]);
    expect(socketMock.socket.emit).toHaveBeenCalledWith("game:state:get", { gameId: "game-1" });

    socket.leaveGameRoom("game-1");
    expect(socketMock.socket.emit).toHaveBeenCalledWith("game:leave", { gameId: "game-1" });
  });

  it("filters stale game updates and removes only its own listeners on unsubscribe", async () => {
    const socket = await import("./gameSocket");
    const onUpdate = vi.fn();
    const unsubscribe = socket.subscribeToGameUpdates(onUpdate, "game-1");

    socketMock.handlers.get("game:updated")?.({ game: { id: "other-game", currentTurn: "Bob" } });
    socketMock.handlers.get("game:state")?.({ snapshot: { gameId: "game-1", currentPlayerName: "Alice" } });

    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate).toHaveBeenCalledWith({ gameId: "game-1", currentPlayerName: "Alice" });

    unsubscribe();
    expect(socketMock.socket.off).toHaveBeenCalledWith("game:state", expect.any(Function));
    expect(socketMock.socket.off).toHaveBeenCalledWith("game:updated", expect.any(Function));
    expect(socketMock.socket.off).toHaveBeenCalledWith("game:update", expect.any(Function));
  });

  it("returns a safe acknowledgement error when the server does not respond", async () => {
    vi.useFakeTimers();
    socketMock.socket.emit.mockImplementation(() => socketMock.socket);
    const socket = await import("./gameSocket");

    const pending = socket.joinGameRoom("game-timeout", "Alice");
    await vi.advanceTimersByTimeAsync(5000);

    await expect(pending).resolves.toEqual({
      ok: false,
      error: { message: "Realtime game join timed out." },
    });
  });

  it("subscribes and unsubscribes connection errors without touching game state listeners", async () => {
    const socket = await import("./gameSocket");
    const onError = vi.fn();
    const unsubscribe = socket.subscribeToGameErrors(onError);

    const error = { message: "transport failed" };
    socketMock.handlers.get("connect_error")?.(error);
    expect(onError).toHaveBeenCalledWith(error);

    unsubscribe();
    expect(socketMock.socket.off).toHaveBeenCalledWith("game:error", onError);
    expect(socketMock.socket.off).toHaveBeenCalledWith("connect_error", onError);
  });
});
