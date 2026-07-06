import { API_BASE_URL } from "../config";

const API_URL = API_BASE_URL.replace(/\/$/, "").endsWith("/api")
  ? API_BASE_URL.replace(/\/$/, "")
  : `${API_BASE_URL.replace(/\/$/, "")}/api`;

export type LobbyStatus = "WAITING" | "STARTED" | "CANCELLED";

export type LobbyPlayer = {
  id: string;
  name: string;
  isHost?: boolean;
};

export type LobbyState = {
  id: string;
  code: string;
  hostId?: string;
  players: LobbyPlayer[];
  status: LobbyStatus;
  gameId?: string;
  level: 0 | 1 | 2 | 3 | 4;
  createdAt?: string;
};

type ApiErrorBody = {
  error?: string;
  message?: string;
};

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (!response.ok) {
    let body: ApiErrorBody | null = null;

    try {
      body = await response.json();
    } catch {
      body = null;
    }

    const message =
      body?.error ||
      body?.message ||
      `Request failed with status ${response.status}`;

    throw new Error(message);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json();
}

export function createLobby(hostName: string, level: number) {
  return request<LobbyState>("/lobby", {
    method: "POST",
    body: JSON.stringify({
      hostName,
      level,
    }),
  });
}

export function getLobbyByCode(code: string) {
  return request<LobbyState>(`/lobby/${encodeURIComponent(code)}`);
}

export function joinLobby(code: string, playerName: string) {
  return request<LobbyState>(`/lobby/${encodeURIComponent(code)}/join`, {
    method: "POST",
    body: JSON.stringify({
      playerName,
    }),
  });
}

export function leaveLobby(lobbyId: string) {
  return request<LobbyState>(`/lobby/${encodeURIComponent(lobbyId)}/leave`, {
    method: "DELETE",
  });
}

export function kickPlayer(lobbyId: string, playerId: string) {
  return request<LobbyState>(
    `/lobby/${encodeURIComponent(lobbyId)}/player/${encodeURIComponent(playerId)}`,
    {
      method: "DELETE",
    }
  );
}

export function startLobby(lobbyId: string) {
  return request<{ id: string }>(`/lobby/${encodeURIComponent(lobbyId)}/start`, {
    method: "POST",
  });
}

export function deleteLobby(lobbyId: string) {
  return request<void>(`/lobby/${encodeURIComponent(lobbyId)}`, {
    method: "DELETE",
  });
}
