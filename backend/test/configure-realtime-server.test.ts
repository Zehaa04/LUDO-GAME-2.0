import type { GameState } from "@core/game.types";

const mockRoomEmitter = {
  emit: jest.fn(),
};

const mockServerInstance = {
  on: jest.fn(),
  to: jest.fn(() => mockRoomEmitter),
};

const mockSocketIoServerCalls: Array<{ httpServer: unknown; options: unknown }> = [];

jest.mock("socket.io", () => ({
  Server: class MockSocketIoServer {
    constructor(httpServer: unknown, options: unknown) {
      mockSocketIoServerCalls.push({ httpServer, options });
      return mockServerInstance;
    }
  },
}));

import { configureRealtimeServer } from "../src/adapters/in/realtime/configureRealtimeServer";

type SocketHandler = (payload: unknown, ack?: unknown) => void;

const flushSocketTasks = () => new Promise((resolve) => setImmediate(resolve));

const buildSocket = () => {
  const handlers = new Map<string, SocketHandler>();

  return {
    id: "socket-123",
    emit: jest.fn(),
    join: jest.fn(),
    leave: jest.fn(),
    on: jest.fn((event: string, handler: SocketHandler) => {
      handlers.set(event, handler);
    }),
    trigger: async (event: string, payload: unknown, ack?: unknown) => {
      const handler = handlers.get(event);
      if (!handler) {
        throw new Error(`No handler registered for ${event}`);
      }
      handler(payload, ack);
      await flushSocketTasks();
    },
  };
};

const connectSocket = (socket: ReturnType<typeof buildSocket>) => {
  const connectionHandler = mockServerInstance.on.mock.calls[0][1];
  connectionHandler(socket);
};

describe("configureRealtimeServer", () => {
  const game: GameState = {
    id: "game-42",
    status: "LOBBY",
    players: [],
    pawnPositions: {},
    currentTurn: "RED",
    level: 2,
  };

  beforeEach(() => {
    mockServerInstance.on.mockClear();
    mockServerInstance.to.mockClear();
    mockServerInstance.to.mockImplementation(() => mockRoomEmitter);
    mockRoomEmitter.emit.mockClear();
    mockSocketIoServerCalls.length = 0;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("configures cors and emits connection:ready", () => {
    const httpServer = {} as any;
    const socket = buildSocket();

    configureRealtimeServer(httpServer, { corsOrigins: ["http://localhost:5173"] });
    connectSocket(socket);

    expect(mockSocketIoServerCalls).toEqual([
      {
        httpServer,
        options: {
          cors: { origin: ["http://localhost:5173"], credentials: true },
        },
      },
    ]);
    expect(mockServerInstance.on).toHaveBeenCalledWith("connection", expect.any(Function));
    expect(socket.emit).toHaveBeenCalledWith("connection:ready", { socketId: "socket-123" });
  });

  it("joins and leaves the expected game room for valid string and object payloads", async () => {
    const socket = buildSocket();
    const joinAck = jest.fn();
    const leaveAck = jest.fn();

    configureRealtimeServer({} as any);
    connectSocket(socket);

    await socket.trigger("game:join", { gameId: "game-42", playerName: "Emrah" }, joinAck);
    await socket.trigger("game:leave", { gameId: " game-42 " }, leaveAck);

    expect(socket.join).toHaveBeenCalledWith("game:game-42");
    expect(socket.leave).toHaveBeenCalledWith("game:game-42");
    expect(socket.emit).toHaveBeenCalledWith("game:joined", { ok: true, gameId: "game-42" });
    expect(socket.emit).toHaveBeenCalledWith("game:left", {
      gameId: "game-42",
      socketId: "socket-123",
    });
    expect(mockServerInstance.to).toHaveBeenCalledWith("game:game-42");
    expect(mockRoomEmitter.emit).toHaveBeenCalledWith("game:event", {
      type: "PLAYER_JOINED",
      gameId: "game-42",
      playerName: "Emrah",
      sentAt: expect.any(String),
    });
    expect(mockRoomEmitter.emit).toHaveBeenCalledWith("game:event", {
      type: "PLAYER_LEFT",
      gameId: "game-42",
      playerName: "Emrah",
      sentAt: expect.any(String),
    });
    expect(joinAck).toHaveBeenCalledWith({ ok: true, gameId: "game-42" });
    expect(leaveAck).toHaveBeenCalledWith({ ok: true, gameId: "game-42" });
  });

  it("keeps game join acknowledgements stable without duplicating PLAYER_JOINED events", async () => {
    const socket = buildSocket();
    const ack = jest.fn();

    configureRealtimeServer({} as any);
    connectSocket(socket);

    await socket.trigger("game:join", { gameId: "game-42", playerName: "Emrah" }, ack);
    await socket.trigger("game:join", { gameId: "game-42", playerName: "Emrah" }, ack);

    const joinedEvents = mockRoomEmitter.emit.mock.calls.filter(
      ([event, payload]) => event === "game:event" && payload.type === "PLAYER_JOINED",
    );
    expect(joinedEvents).toHaveLength(1);
    expect(ack.mock.calls).toEqual([
      [{ ok: true, gameId: "game-42" }],
      [{ ok: true, gameId: "game-42" }],
    ]);
  });

  it("emits current game state when joining or requesting state", async () => {
    const socket = buildSocket();
    const joinAck = jest.fn();
    const stateAck = jest.fn();
    const gameStateReader = {
      getGameViewById: jest.fn().mockResolvedValue(game),
    };

    configureRealtimeServer({} as any, { gameStateReader });
    connectSocket(socket);

    await socket.trigger("game:join", { gameId: "game-42" }, joinAck);
    await socket.trigger("game:state:get", "game-42", stateAck);

    expect(gameStateReader.getGameViewById).toHaveBeenCalledTimes(2);
    expect(gameStateReader.getGameViewById).toHaveBeenCalledWith("game-42");
    expect(socket.join).toHaveBeenCalledWith("game:game-42");
    expect(socket.emit).toHaveBeenCalledWith("game:joined", {
      ok: true,
      gameId: "game-42",
      game,
    });
    const stateEvents = socket.emit.mock.calls.filter(([event]) => event === "game:state");
    expect(stateEvents).toEqual([
      ["game:state", { ok: true, gameId: "game-42", game }],
      ["game:state", { ok: true, gameId: "game-42", game }],
    ]);
    expect(joinAck).toHaveBeenCalledWith({ ok: true, gameId: "game-42", game });
    expect(stateAck).toHaveBeenCalledWith({ ok: true, gameId: "game-42", game });
  });

  it("does not join a room when the game id is invalid", async () => {
    const socket = buildSocket();
    const ack = jest.fn();

    configureRealtimeServer({} as any);
    connectSocket(socket);

    await socket.trigger("game:join", "", ack);
    await socket.trigger("game:leave", { gameId: "   " }, ack);
    await socket.trigger("game:state:get", null, ack);

    expect(socket.join).not.toHaveBeenCalled();
    expect(socket.leave).not.toHaveBeenCalled();
    expect(socket.emit).toHaveBeenCalledWith("game:error", {
      code: "INVALID_GAME_ID",
      message: "A valid gameId is required",
    });
    expect(ack).toHaveBeenCalledWith({
      ok: false,
      error: {
        code: "INVALID_GAME_ID",
        message: "A valid gameId is required",
      },
    });
  });

  it("does not join a room when a configured game reader cannot find the game", async () => {
    const socket = buildSocket();
    const ack = jest.fn();
    const gameStateReader = {
      getGameViewById: jest.fn().mockResolvedValue(null),
    };

    configureRealtimeServer({} as any, { gameStateReader });
    connectSocket(socket);

    await socket.trigger("game:join", "missing-game", ack);

    expect(socket.join).not.toHaveBeenCalled();
    expect(socket.emit).toHaveBeenCalledWith("game:error", {
      code: "GAME_NOT_FOUND",
      message: "Game not found",
      gameId: "missing-game",
    });
    expect(ack).toHaveBeenCalledWith({
      ok: false,
      error: {
        code: "GAME_NOT_FOUND",
        message: "Game not found",
        gameId: "missing-game",
      },
    });
  });

  it("returns a stable error contract when the game state reader fails", async () => {
    const socket = buildSocket();
    const ack = jest.fn();
    const gameStateReader = {
      getGameViewById: jest.fn().mockRejectedValue(new Error("database unavailable")),
    };

    configureRealtimeServer({} as any, { gameStateReader });
    connectSocket(socket);

    await socket.trigger("game:join", { gameId: "game-42" }, ack);

    const error = {
      code: "GAME_STATE_UNAVAILABLE",
      message: "Game state is not available",
      gameId: "game-42",
    };
    expect(socket.join).not.toHaveBeenCalled();
    expect(socket.emit).toHaveBeenCalledWith("game:error", error);
    expect(ack).toHaveBeenCalledWith({ ok: false, error });
  });

  it("joins and leaves lobby rooms and broadcasts lobby events", async () => {
    const socket = buildSocket();
    const joinAck = jest.fn();
    const leaveAck = jest.fn();

    configureRealtimeServer({} as any);
    connectSocket(socket);

    await socket.trigger("lobby:join", { lobbyId: " lobby-7 ", playerName: "Emrah" }, joinAck);
    await socket.trigger("lobby:leave", { lobbyId: "lobby-7" }, leaveAck);

    expect(socket.join).toHaveBeenCalledWith("lobby:lobby-7");
    expect(socket.leave).toHaveBeenCalledWith("lobby:lobby-7");
    expect(socket.emit).toHaveBeenCalledWith("lobby:joined", { ok: true, lobbyId: "lobby-7" });
    expect(socket.emit).toHaveBeenCalledWith("lobby:left", { ok: true, lobbyId: "lobby-7" });
    expect(mockServerInstance.to).toHaveBeenCalledWith("lobby:lobby-7");
    expect(mockRoomEmitter.emit).toHaveBeenCalledWith("lobby:event", {
      type: "PLAYER_JOINED",
      lobbyId: "lobby-7",
      playerName: "Emrah",
      sentAt: expect.any(String),
    });
    expect(mockRoomEmitter.emit).toHaveBeenCalledWith("lobby:event", {
      type: "PLAYER_LEFT",
      lobbyId: "lobby-7",
      playerName: "Emrah",
      sentAt: expect.any(String),
    });
    expect(joinAck).toHaveBeenCalledWith({ ok: true, lobbyId: "lobby-7" });
    expect(leaveAck).toHaveBeenCalledWith({ ok: true, lobbyId: "lobby-7" });
  });

  it("keeps lobby join acknowledgements stable without duplicating PLAYER_JOINED events", async () => {
    const socket = buildSocket();
    const ack = jest.fn();

    configureRealtimeServer({} as any);
    connectSocket(socket);

    await socket.trigger("lobby:join", { lobbyId: "lobby-7", playerName: "Emrah" }, ack);
    await socket.trigger("lobby:join", { lobbyId: "lobby-7", playerName: "Emrah" }, ack);

    const joinedEvents = mockRoomEmitter.emit.mock.calls.filter(
      ([event, payload]) => event === "lobby:event" && payload.type === "PLAYER_JOINED",
    );
    expect(joinedEvents).toHaveLength(1);
    expect(ack.mock.calls).toEqual([
      [{ ok: true, lobbyId: "lobby-7" }],
      [{ ok: true, lobbyId: "lobby-7" }],
    ]);
  });

  it("does not duplicate PLAYER_LEFT events when game and lobby leave are repeated", async () => {
    const socket = buildSocket();
    const gameAck = jest.fn();
    const lobbyAck = jest.fn();

    configureRealtimeServer({} as any);
    connectSocket(socket);

    await socket.trigger("game:join", { gameId: "game-42", playerName: "Emrah" });
    await socket.trigger("lobby:join", { lobbyId: "lobby-7", playerName: "Emrah" });
    mockRoomEmitter.emit.mockClear();

    await socket.trigger("game:leave", { gameId: "game-42" }, gameAck);
    await socket.trigger("game:leave", { gameId: "game-42" }, gameAck);
    await socket.trigger("lobby:leave", { lobbyId: "lobby-7" }, lobbyAck);
    await socket.trigger("lobby:leave", { lobbyId: "lobby-7" }, lobbyAck);

    const leftEvents = mockRoomEmitter.emit.mock.calls.filter(
      ([event, payload]) =>
        (event === "game:event" || event === "lobby:event") && payload.type === "PLAYER_LEFT",
    );
    expect(leftEvents).toHaveLength(2);
    expect(gameAck.mock.calls).toEqual([
      [{ ok: true, gameId: "game-42" }],
      [{ ok: true, gameId: "game-42" }],
    ]);
    expect(lobbyAck.mock.calls).toEqual([
      [{ ok: true, lobbyId: "lobby-7" }],
      [{ ok: true, lobbyId: "lobby-7" }],
    ]);
  });

  it("broadcasts disconnect events for joined game and lobby rooms", async () => {
    const socket = buildSocket();

    configureRealtimeServer({} as any);
    connectSocket(socket);

    await socket.trigger("game:join", { gameId: "game-42", playerName: "Emrah" });
    await socket.trigger("lobby:join", { lobbyId: "lobby-7", playerName: "Emrah" });
    mockRoomEmitter.emit.mockClear();

    await socket.trigger("disconnect", undefined);

    expect(mockRoomEmitter.emit).toHaveBeenCalledWith("game:event", {
      type: "PLAYER_DISCONNECTED",
      gameId: "game-42",
      playerName: "Emrah",
      sentAt: expect.any(String),
    });
    expect(mockRoomEmitter.emit).toHaveBeenCalledWith("lobby:event", {
      type: "PLAYER_DISCONNECTED",
      lobbyId: "lobby-7",
      playerName: "Emrah",
      sentAt: expect.any(String),
    });
  });

  it("does not join a lobby room when the lobby id is invalid", async () => {
    const socket = buildSocket();
    const ack = jest.fn();

    configureRealtimeServer({} as any);
    connectSocket(socket);

    await socket.trigger("lobby:join", { lobbyId: " " }, ack);

    expect(socket.join).not.toHaveBeenCalled();
    expect(socket.emit).toHaveBeenCalledWith("lobby:error", {
      code: "INVALID_LOBBY_ID",
      message: "A valid lobbyId is required",
    });
    expect(ack).toHaveBeenCalledWith({
      ok: false,
      error: {
        code: "INVALID_LOBBY_ID",
        message: "A valid lobbyId is required",
      },
    });
  });

  it("broadcasts sanitized chat messages to the lobby room", async () => {
    const socket = buildSocket();
    const ack = jest.fn();
    jest.spyOn(Date, "now").mockReturnValue(1700000000000);

    configureRealtimeServer({} as any);
    connectSocket(socket);

    await socket.trigger("lobby:join", { lobbyId: "lobby-7", playerName: "Emrah" });
    mockRoomEmitter.emit.mockClear();

    await socket.trigger("chat:send", {
      lobbyId: "lobby-7",
      playerName: "Emrah",
      message: "hello fuck",
    }, ack);

    const expectedMessage = {
      lobbyId: "lobby-7",
      playerName: "Emrah",
      message: "hello ***",
      sentAt: "2023-11-14T22:13:20.000Z",
    };
    expect(mockServerInstance.to).toHaveBeenCalledWith("lobby:lobby-7");
    expect(mockRoomEmitter.emit).toHaveBeenCalledWith("chat:message", expectedMessage);
    expect(ack).toHaveBeenCalledWith({
      ok: true,
      lobbyId: "lobby-7",
      message: expectedMessage,
    });
  });

  it("rejects chat messages before the socket joins the lobby", async () => {
    const socket = buildSocket();
    const ack = jest.fn();

    configureRealtimeServer({} as any);
    connectSocket(socket);

    await socket.trigger("chat:send", {
      lobbyId: "lobby-7",
      playerName: "Emrah",
      message: "hello",
    }, ack);

    expect(mockRoomEmitter.emit).not.toHaveBeenCalledWith("chat:message", expect.any(Object));
    expect(ack).toHaveBeenCalledWith({
      ok: false,
      error: {
        code: "LOBBY_NOT_JOINED",
        message: "Join the lobby before sending chat messages",
        lobbyId: "lobby-7",
      },
    });
  });

  it("returns a stable error contract for an empty chat message", async () => {
    const socket = buildSocket();
    const ack = jest.fn();

    configureRealtimeServer({} as any);
    connectSocket(socket);
    await socket.trigger("lobby:join", { lobbyId: "lobby-7", playerName: "Emrah" });

    await socket.trigger("chat:send", {
      lobbyId: "lobby-7",
      playerName: "Emrah",
      message: "   ",
    }, ack);

    const error = {
      code: "INVALID_CHAT_MESSAGE",
      message: "A message is required",
      lobbyId: "lobby-7",
    };
    expect(socket.emit).toHaveBeenCalledWith("chat:error", error);
    expect(ack).toHaveBeenCalledWith({ ok: false, error });
    expect(mockRoomEmitter.emit).not.toHaveBeenCalledWith("chat:message", expect.any(Object));
  });

  it("rejects too long and too frequent chat messages", async () => {
    const socket = buildSocket();
    const ack = jest.fn();
    jest.spyOn(Date, "now").mockReturnValue(1700000000000);

    configureRealtimeServer({} as any);
    connectSocket(socket);

    await socket.trigger("lobby:join", { lobbyId: "lobby-7", playerName: "Emrah" });

    await socket.trigger("chat:send", {
      lobbyId: "lobby-7",
      playerName: "Emrah",
      message: "x".repeat(201),
    }, ack);

    expect(socket.emit).toHaveBeenCalledWith("chat:error", {
      code: "CHAT_MESSAGE_TOO_LONG",
      message: "Chat messages cannot exceed 200 characters",
      lobbyId: "lobby-7",
    });

    ack.mockClear();

    for (let i = 0; i < 4; i += 1) {
      await socket.trigger("chat:send", {
        lobbyId: "lobby-7",
        playerName: "Emrah",
        message: `message ${i}`,
      }, ack);
    }

    expect(ack).toHaveBeenLastCalledWith({
      ok: false,
      error: {
        code: "CHAT_RATE_LIMITED",
        message: "Zu schnelles Senden",
        lobbyId: "lobby-7",
      },
    });
  });
});
