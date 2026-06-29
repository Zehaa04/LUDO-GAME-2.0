import type { GameSnapshot, MoveResponse } from "../types/gameSnapshot";

const API_BASE_URL =
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_BACKEND_URL ||
  "http://localhost:3000";

type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

function buildUrl(path: string) {
  const base = String(API_BASE_URL).replace(/\/$/, "");
  const cleanPath = path.startsWith("/") ? path : `/${path}`;

  return `${base}${cleanPath}`;
}

async function requestJson<T>(
  path: string,
  method: HttpMethod = "GET",
  body?: unknown
): Promise<T> {
  const response = await fetch(buildUrl(path), {
    method,
    headers: {
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const text = await response.text();

  let data: any = null;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!response.ok) {
    const message =
      data?.message ||
      data?.error ||
      data?.reason ||
      `${method} ${path} failed with status ${response.status}`;

    throw new Error(String(message));
  }

  return data as T;
}

export async function createGame(
  level: number,
  playerNames: string[] = ["Fox", "Owl", "Turtle", "Rabbit"],
  numOfAiPlayers = 0
): Promise<GameSnapshot> {
  return requestJson<GameSnapshot>("/api/games", "POST", {
    level,
    playerNames,
    numOfAiPlayers,
  });
}

export async function getGame(gameId: string): Promise<GameSnapshot> {
  return requestJson<GameSnapshot>(`/api/games/${gameId}`);
}

export async function rollDice(gameId: string): Promise<GameSnapshot> {
  return requestJson<GameSnapshot>(`/api/games/${gameId}/roll`, "POST");
}

export async function movePiece(
  gameId: string,
  payload: {
    currentPlayerTurn: string;
    diceValue: number;
    pieceId: number;
    playerName?: string;
  }
): Promise<MoveResponse> {
  return requestJson<MoveResponse>(`/api/games/${gameId}/move`, "POST", {
    currentPlayerTurn: payload.currentPlayerTurn,
    diceValue: payload.diceValue,
    pieceId: payload.pieceId,
  });
}

export async function skipMove(gameId: string): Promise<GameSnapshot> {
  return requestJson<GameSnapshot>(`/api/games/${gameId}/skip`, "POST");
}
