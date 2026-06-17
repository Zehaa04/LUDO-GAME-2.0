const mockServerInstance = {
  on: jest.fn(),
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

type SocketHandler = (payload: unknown) => void;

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
    trigger: (event: string, payload: unknown) => {
      const handler = handlers.get(event);
      if (!handler) {
        throw new Error(`No handler registered for ${event}`);
      }
      handler(payload);
    },
  };
};

describe("configureRealtimeServer", () => {
  beforeEach(() => {
    mockServerInstance.on.mockClear();
    mockSocketIoServerCalls.length = 0;
  });

  it("emits connection:ready and joins/leaves the expected game room for valid ids", () => {
    const httpServer = {} as any;
    const socket = buildSocket();

    configureRealtimeServer(httpServer, { corsOrigins: ["http://localhost:5173"] });

    expect(mockSocketIoServerCalls).toEqual([
      {
        httpServer,
        options: { cors: { origin: ["http://localhost:5173"] } },
      },
    ]);
    expect(mockServerInstance.on).toHaveBeenCalledWith("connection", expect.any(Function));

    const connectionHandler = mockServerInstance.on.mock.calls[0][1];
    connectionHandler(socket);

    expect(socket.emit).toHaveBeenCalledWith("connection:ready", { socketId: "socket-123" });

    socket.trigger("game:join", "game-42");
    socket.trigger("game:leave", "game-42");

    expect(socket.join).toHaveBeenCalledWith("game:game-42");
    expect(socket.leave).toHaveBeenCalledWith("game:game-42");
  });

  it("does not join or leave when the game id is invalid", () => {
    const socket = buildSocket();

    configureRealtimeServer({} as any);
    const connectionHandler = mockServerInstance.on.mock.calls[0][1];
    connectionHandler(socket);

    socket.trigger("game:join", "");
    socket.trigger("game:join", "   ");
    socket.trigger("game:join", null);
    socket.trigger("game:leave", "");
    socket.trigger("game:leave", "   ");
    socket.trigger("game:leave", 42);

    expect(socket.join).not.toHaveBeenCalled();
    expect(socket.leave).not.toHaveBeenCalled();
  });
});
