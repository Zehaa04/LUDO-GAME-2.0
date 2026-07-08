import { Server as HttpServer } from "http";
import { Server } from "socket.io";
import type { IGameStateReader } from "../../../ports/IGameStateReader";
import type { RealtimeGameState } from "../../../ports/IGameStateReader";

interface RealtimeServerOptions {
  corsOrigins?: string[];
  gameStateReader?: IGameStateReader;
}

type RealtimeAck = (response: RealtimeAckResponse) => void;

type RealtimeAckResponse =
  | { ok: true; gameId: string; game?: RealtimeGameState }
  | { ok: true; lobbyId: string }
  | { ok: true; lobbyId: string; message: ChatMessage }
  | { ok: false; error: RealtimeError };

interface RealtimeError {
  code: string;
  message: string;
  gameId?: string;
  lobbyId?: string;
}

interface ChatMessage {
  lobbyId: string;
  playerName: string;
  message: string;
  sentAt: string;
}

const gameRoom = (gameId: string) => `game:${gameId}`;
const lobbyRoom = (lobbyId: string) => `lobby:${lobbyId}`;

const isValidGameId = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

const getStringValue = (payload: unknown, key: string): string | null => {
  if (isValidGameId(payload)) {
    return payload.trim();
  }

  if (payload && typeof payload === "object" && key in payload) {
    const value = (payload as Record<string, unknown>)[key];
    return isValidGameId(value) ? value.trim() : null;
  }

  return null;
};

const getGameId = (payload: unknown): string | null => getStringValue(payload, "gameId");
const getLobbyId = (payload: unknown): string | null => getStringValue(payload, "lobbyId");
const getPlayerName = (payload: unknown): string =>
  getStringValue(payload, "playerName") ?? "Player";
const getChatMessage = (payload: unknown): string | null =>
  getStringValue(payload, "message");

const sanitizeChatMessage = (message: string): string =>
  message.replace(/\b(fuck|shit|bitch)\b/gi, "***");

const isAck = (value: unknown): value is RealtimeAck => typeof value === "function";
const timestamp = () => new Date().toISOString();

export const configureRealtimeServer = (
  httpServer: HttpServer,
  options: RealtimeServerOptions = {}
): Server => {
  const io = new Server(httpServer, {
    cors: options.corsOrigins
      ? { origin: options.corsOrigins, credentials: true }
      : undefined,
  });

  io.on("connection", (socket) => {
    socket.emit("connection:ready", { socketId: socket.id });
    const chatTimestamps: number[] = [];
    const joinedGames = new Map<string, string>();
    const joinedLobbies = new Map<string, string>();

    const emitError = (event: "game:error" | "lobby:error" | "chat:error", error: RealtimeError, ack?: unknown) => {
      socket.emit(event, error);
      if (isAck(ack)) {
        ack({ ok: false, error });
      }
    };

    const readGame = async (gameId: string) => {
      if (!options.gameStateReader) {
        return undefined;
      }

      return options.gameStateReader.getGameViewById(gameId);
    };

    const emitGameEvent = (gameId: string, type: string, playerName: string) => {
      io.to(gameRoom(gameId)).emit("game:event", {
        type,
        gameId,
        playerName,
        sentAt: timestamp(),
      });
    };

    const emitLobbyEvent = (lobbyId: string, type: string, playerName: string) => {
      io.to(lobbyRoom(lobbyId)).emit("lobby:event", {
        type,
        lobbyId,
        playerName,
        sentAt: timestamp(),
      });
    };

    socket.on("game:join", (payload: unknown, ack?: unknown) => {
      void (async () => {
        const gameId = getGameId(payload);
        if (!gameId) {
          emitError("game:error", { code: "INVALID_GAME_ID", message: "A valid gameId is required" }, ack);
          return;
        }

        try {
          const game = await readGame(gameId);
          if (game === null) {
            emitError("game:error", { code: "GAME_NOT_FOUND", message: "Game not found", gameId }, ack);
            return;
          }

          socket.join(gameRoom(gameId));
          const playerName = getPlayerName(payload);
          const alreadyJoined = joinedGames.has(gameId);
          joinedGames.set(gameId, playerName);
          const response = { ok: true as const, gameId, ...(game ? { game } : {}) };
          socket.emit("game:joined", response);
          if (!alreadyJoined) {
            emitGameEvent(gameId, "PLAYER_JOINED", playerName);
          }
          if (game) {
            socket.emit("game:state", response);
          }
          if (isAck(ack)) {
            ack(response);
          }
        } catch {
          emitError("game:error", { code: "GAME_STATE_UNAVAILABLE", message: "Game state is not available", gameId }, ack);
        }
      })();
    });

    socket.on("game:leave", (payload: unknown, ack?: unknown) => {
      const gameId = getGameId(payload);
      if (!gameId) {
        emitError("game:error", { code: "INVALID_GAME_ID", message: "A valid gameId is required" }, ack);
        return;
      }

      socket.leave(gameRoom(gameId));
      const playerName = joinedGames.get(gameId) ?? getPlayerName(payload);
      const wasJoined = joinedGames.delete(gameId);
      const response = { ok: true as const, gameId };
      socket.emit("game:left", { gameId, socketId: socket.id });
      if (wasJoined) {
        emitGameEvent(gameId, "PLAYER_LEFT", playerName);
      }
      if (isAck(ack)) {
        ack(response);
      }
    });

    socket.on("game:state:get", (payload: unknown, ack?: unknown) => {
      void (async () => {
        const gameId = getGameId(payload);
        if (!gameId) {
          emitError("game:error", { code: "INVALID_GAME_ID", message: "A valid gameId is required" }, ack);
          return;
        }

        try {
          const game = await readGame(gameId);
          if (game === null) {
            emitError("game:error", { code: "GAME_NOT_FOUND", message: "Game not found", gameId }, ack);
            return;
          }

          const response = { ok: true as const, gameId, ...(game ? { game } : {}) };
          socket.emit("game:state", response);
          if (isAck(ack)) {
            ack(response);
          }
        } catch {
          emitError("game:error", { code: "GAME_STATE_UNAVAILABLE", message: "Game state is not available", gameId }, ack);
        }
      })();
    });

    socket.on("lobby:join", (payload: unknown, ack?: unknown) => {
      const lobbyId = getLobbyId(payload);
      if (!lobbyId) {
        emitError("lobby:error", { code: "INVALID_LOBBY_ID", message: "A valid lobbyId is required" }, ack);
        return;
      }

      const playerName = getPlayerName(payload);
      socket.join(lobbyRoom(lobbyId));
      const alreadyJoined = joinedLobbies.has(lobbyId);
      joinedLobbies.set(lobbyId, playerName);
      const response = { ok: true as const, lobbyId };
      socket.emit("lobby:joined", response);
      if (!alreadyJoined) {
        emitLobbyEvent(lobbyId, "PLAYER_JOINED", playerName);
      }
      if (isAck(ack)) {
        ack(response);
      }
    });

    socket.on("lobby:leave", (payload: unknown, ack?: unknown) => {
      const lobbyId = getLobbyId(payload);
      if (!lobbyId) {
        emitError("lobby:error", { code: "INVALID_LOBBY_ID", message: "A valid lobbyId is required" }, ack);
        return;
      }

      const playerName = joinedLobbies.get(lobbyId) ?? getPlayerName(payload);
      socket.leave(lobbyRoom(lobbyId));
      const wasJoined = joinedLobbies.delete(lobbyId);
      const response = { ok: true as const, lobbyId };
      socket.emit("lobby:left", response);
      if (wasJoined) {
        emitLobbyEvent(lobbyId, "PLAYER_LEFT", playerName);
      }
      if (isAck(ack)) {
        ack(response);
      }
    });

    socket.on("chat:send", (payload: unknown, ack?: unknown) => {
      const lobbyId = getLobbyId(payload);
      if (!lobbyId) {
        emitError("chat:error", { code: "INVALID_LOBBY_ID", message: "A valid lobbyId is required" }, ack);
        return;
      }

      if (!joinedLobbies.has(lobbyId)) {
        emitError("chat:error", { code: "LOBBY_NOT_JOINED", message: "Join the lobby before sending chat messages", lobbyId }, ack);
        return;
      }

      const rawMessage = getChatMessage(payload);
      if (!rawMessage) {
        emitError("chat:error", { code: "INVALID_CHAT_MESSAGE", message: "A message is required", lobbyId }, ack);
        return;
      }

      if (rawMessage.length > 200) {
        emitError("chat:error", { code: "CHAT_MESSAGE_TOO_LONG", message: "Chat messages cannot exceed 200 characters", lobbyId }, ack);
        return;
      }

      const now = Date.now();
      while (chatTimestamps.length > 0 && now - chatTimestamps[0] >= 5000) {
        chatTimestamps.shift();
      }

      if (chatTimestamps.length >= 3) {
        emitError("chat:error", { code: "CHAT_RATE_LIMITED", message: "Zu schnelles Senden", lobbyId }, ack);
        return;
      }

      chatTimestamps.push(now);
      const message: ChatMessage = {
        lobbyId,
        playerName: getPlayerName(payload),
        message: sanitizeChatMessage(rawMessage),
        sentAt: new Date(now).toISOString(),
      };
      const response = { ok: true as const, lobbyId, message };
      io.to(lobbyRoom(lobbyId)).emit("chat:message", message);
      if (isAck(ack)) {
        ack(response);
      }
    });

    socket.on("disconnect", () => {
      for (const [gameId, playerName] of joinedGames) {
        emitGameEvent(gameId, "PLAYER_DISCONNECTED", playerName);
      }

      for (const [lobbyId, playerName] of joinedLobbies) {
        emitLobbyEvent(lobbyId, "PLAYER_DISCONNECTED", playerName);
      }

      joinedGames.clear();
      joinedLobbies.clear();
    });
  });

  return io;
};

export const getGameRoom = gameRoom;
export const getLobbyRoom = lobbyRoom;
