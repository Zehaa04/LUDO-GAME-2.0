import { Server as HttpServer } from "http";
import { Server } from "socket.io";

interface RealtimeServerOptions {
  corsOrigins?: string[];
}

const gameRoom = (gameId: string) => `game:${gameId}`;

const isValidGameId = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

export const configureRealtimeServer = (
  httpServer: HttpServer,
  options: RealtimeServerOptions = {}
): Server => {
  const io = new Server(httpServer, {
    cors: options.corsOrigins ? { origin: options.corsOrigins } : undefined,
  });

  io.on("connection", (socket) => {
    socket.emit("connection:ready", { socketId: socket.id });

    socket.on("game:join", (gameId: unknown) => {
      if (isValidGameId(gameId)) {
        socket.join(gameRoom(gameId));
      }
    });

    socket.on("game:leave", (gameId: unknown) => {
      if (isValidGameId(gameId)) {
        socket.leave(gameRoom(gameId));
      }
    });
  });

  return io;
};

export const getGameRoom = gameRoom;
