import { io } from "socket.io-client";

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || "http://localhost:3000";

export const gameSocket = io(SOCKET_URL, {
  autoConnect: false,
  transports: ["websocket"],
});

export function connectGameSocket() {
  if (!gameSocket.connected) {
    gameSocket.connect();
  }
}

export function joinGameRoom(gameId: string) {
  connectGameSocket();
  gameSocket.emit("game:join", gameId);
}

export function subscribeToGameUpdates(onUpdate: (game: any) => void) {
  gameSocket.on("game:state:update", onUpdate);
  gameSocket.on("game:updated", onUpdate);
}

export function removeGameSocketListeners() {
  gameSocket.off("game:state:update");
  gameSocket.off("game:updated");
}
