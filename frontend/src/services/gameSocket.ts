import { io } from "socket.io-client";
import { API_BASE_URL } from "../config";

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || API_BASE_URL;

export const gameSocket = io(SOCKET_URL, {
  autoConnect: false,
  transports: ["websocket", "polling"],
  withCredentials: true,
});

const joinedGameRooms = new Map<string, string | undefined>();

function unwrapGamePayload(data: any) {
  return data?.gameState ?? data?.snapshot ?? data?.game ?? data?.data ?? data;
}

function getPayloadGameId(data: any, game: any) {
  return String(
    game?.gameId ??
      game?.id ??
      data?.gameId ??
      data?.id ??
      data?.game?.gameId ??
      data?.game?.id ??
      ""
  );
}

function emitWithAck<TResponse>(
  event: string,
  payload: object,
  fallback: TResponse,
  timeoutMs = 5000,
): Promise<TResponse> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(fallback), timeoutMs);

    gameSocket.emit(event, payload, (response: TResponse) => {
      window.clearTimeout(timer);
      resolve(response ?? fallback);
    });
  });
}

gameSocket.on("connect", () => {
  for (const [gameId, playerName] of joinedGameRooms.entries()) {
    gameSocket.emit("game:join", { gameId, playerName });
    gameSocket.emit("game:state:get", { gameId });
  }
});

export function connectGameSocket() {
  if (!gameSocket.connected) {
    gameSocket.connect();
  }
}

export async function joinGameRoom(gameId: string, playerName?: string) {
  connectGameSocket();
  joinedGameRooms.set(gameId, playerName);

  const response = await emitWithAck("game:join", { gameId, playerName }, {
    ok: false,
    error: { message: "Realtime game join timed out." },
  });

  gameSocket.emit("game:state:get", { gameId });
  return response;
}

export function leaveGameRoom(gameId: string) {
  joinedGameRooms.delete(gameId);
  if (!gameSocket.connected) return;
  gameSocket.emit("game:leave", { gameId });
}

export function joinLobbyRoom(lobbyId: string, playerName: string) {
  connectGameSocket();
  gameSocket.emit("lobby:join", { lobbyId, playerName });
}

export function leaveLobbyRoom(lobbyId: string) {
  if (!gameSocket.connected) return;
  gameSocket.emit("lobby:leave", { lobbyId });
}

export function subscribeToLobbyUpdates(
  onUpdate: (lobby: any) => void,
  onDeleted: (lobbyId: string) => void,
) {
  const handleDeleted = (data: { lobbyId?: string }) => {
    if (data?.lobbyId) onDeleted(data.lobbyId);
  };

  gameSocket.on("lobby:updated", onUpdate);
  gameSocket.on("lobby:deleted", handleDeleted);

  return () => {
    gameSocket.off("lobby:updated", onUpdate);
    gameSocket.off("lobby:deleted", handleDeleted);
  };
}

export function subscribeToGameUpdates(onUpdate: (game: any) => void, expectedGameId?: string) {
  const handleGameState = (data: any) => {
    const game = unwrapGamePayload(data);
    const incomingGameId = getPayloadGameId(data, game);

    if (expectedGameId && incomingGameId !== expectedGameId) {
      return;
    }

    if (game) {
      onUpdate(game);
    }
  };

  gameSocket.on("game:state", handleGameState);
  gameSocket.on("game:updated", handleGameState);
  gameSocket.on("game:update", handleGameState);
  gameSocket.on("gameUpdated", handleGameState);
  gameSocket.on("gameCreated", handleGameState);

  return () => {
    gameSocket.off("game:state", handleGameState);
    gameSocket.off("game:updated", handleGameState);
    gameSocket.off("game:update", handleGameState);
    gameSocket.off("gameUpdated", handleGameState);
    gameSocket.off("gameCreated", handleGameState);
  };
}

export function subscribeToGameEvents(onEvent: (event: any) => void, expectedGameId?: string) {
  const handleEvent = (event: any) => {
    if (expectedGameId && event?.gameId && event.gameId !== expectedGameId) {
      return;
    }

    onEvent(event);
  };

  gameSocket.on("game:event", handleEvent);

  return () => {
    gameSocket.off("game:event", handleEvent);
  };
}

export function subscribeToGameErrors(onError: (error: any) => void) {
  gameSocket.on("game:error", onError);
  gameSocket.on("connect_error", onError);

  return () => {
    gameSocket.off("game:error", onError);
    gameSocket.off("connect_error", onError);
  };
}

export function sendLobbyChatMessage(lobbyId: string, message: string) {
  if (!gameSocket.connected) {
    connectGameSocket();
  }

  gameSocket.emit("lobby:join", {
    lobbyId,
    playerName: localStorage.getItem("ludo-user") || "Player",
  });
  gameSocket.emit("chat:send", {
    lobbyId,
    message,
  });
}

export function subscribeToLobbyChat(onMessage: (message: any) => void) {
  gameSocket.on("chat:message", onMessage);

  return () => {
    gameSocket.off("chat:message", onMessage);
  };
}

export function removeGameSocketListeners() {
  gameSocket.off("game:state");
  gameSocket.off("game:updated");
  gameSocket.off("game:update");
  gameSocket.off("gameUpdated");
  gameSocket.off("gameCreated");
  gameSocket.off("game:event");
  gameSocket.off("game:error");
  gameSocket.off("connect_error");
  gameSocket.off("chat:message");
}
