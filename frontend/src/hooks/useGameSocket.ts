import { useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";

type GameSocketEvent = {
  type: string;
  message?: string;
  playerName?: string;
};

type UseGameSocketProps = {
  gameId?: string;
  playerName?: string;
  enabled?: boolean;
};

export function useGameSocket({
  gameId,
  playerName,
  enabled = true,
}: UseGameSocketProps) {
  const socketRef = useRef<Socket | null>(null);

  const [isConnected, setIsConnected] = useState(false);
  const [gameState, setGameState] = useState<any>(null);
  const [events, setEvents] = useState<GameSocketEvent[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || !gameId || !playerName) return;

    const socketUrl =
      import.meta.env.VITE_SOCKET_URL ||
      import.meta.env.VITE_API_URL ||
      "http://localhost:3000";

    const socket = io(socketUrl, {
      transports: ["websocket"],
    });

    socketRef.current = socket;

    socket.on("connect", () => {
      setIsConnected(true);
      setError(null);

      socket.emit("game:join", {
        gameId,
        playerName,
      });
    });

    socket.on("disconnect", () => {
      setIsConnected(false);
    });

    socket.on("game:state", (data) => {
      setGameState(data.game ?? data);
    });

    socket.on("game:updated", (data) => {
      setGameState(data.game ?? data);
    });

    socket.on("game:event", (event: GameSocketEvent) => {
      setEvents((prev) => [event, ...prev].slice(0, 5));
    });

    socket.on("connect_error", () => {
      setError("Could not connect to game server.");
    });

    socket.on("error", (err: any) => {
      const code = err?.code;

      if (code === "INVALID_GAME_ID") {
        setError("Invalid invite code.");
      } else if (code === "GAME_NOT_FOUND") {
        setError("Game not found.");
      } else {
        setError(err?.message || "Something went wrong.");
      }
    });

    return () => {
      socket.emit("game:leave", { gameId });

      socket.off("connect");
      socket.off("disconnect");
      socket.off("game:state");
      socket.off("game:updated");
      socket.off("game:event");
      socket.off("connect_error");
      socket.off("error");

      socket.disconnect();
      socketRef.current = null;
    };
  }, [gameId, playerName, enabled]);

  const sendChatMessage = (lobbyId: string, message: string) => {
    if (!socketRef.current) return;

    socketRef.current.emit("chat:send", {
      lobbyId,
      message,
    });
  };

  return {
    socket: socketRef.current,
    isConnected,
    gameState,
    events,
    error,
    sendChatMessage,
  };
}
