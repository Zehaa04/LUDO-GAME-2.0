import type {
  BackendFigure,
  BackendPlayer,
  Color,
  GameSnapshot,
  MoveResponse,
} from "../types/gameSnapshot";
import { API_BASE_URL } from "../config";

const DEFAULT_PLAYER_NAMES = ["Fox", "Owl", "Turtle", "Rabbit"];
const DEFAULT_PLAYER_COLORS: Color[] = ["red", "blue", "green", "yellow"];

type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

function buildUrl(path: string) {
  const base = String(API_BASE_URL).replace(/\/$/, "");
  const cleanPath = path.startsWith("/") ? path : `/${path}`;

  return `${base}${cleanPath}`;
}

function unwrapPayload(data: any) {
  return data?.gameState ?? data?.snapshot ?? data?.game ?? data?.data ?? data;
}

function normalizeColor(value: unknown, fallback: Color = "red"): Color {
  const normalized = String(value ?? "").toLowerCase();

  if (normalized.includes("red") || normalized.includes("fox")) return "red";
  if (normalized.includes("blue") || normalized.includes("owl")) return "blue";
  if (normalized.includes("green") || normalized.includes("turtle")) return "green";
  if (normalized.includes("yellow") || normalized.includes("rabbit")) return "yellow";

  return fallback;
}

function normalizeFigure(rawFigure: any, index: number): BackendFigure {
  return {
    id: Number(rawFigure?.id ?? rawFigure?.figureId ?? rawFigure?.pieceId ?? index),
    currentTileId: String(
      rawFigure?.currentTileId ??
        rawFigure?.tileId ??
        rawFigure?.position ??
        rawFigure?.currentPosition ??
        rawFigure?.cell ??
        ""
    ),
    state: String(rawFigure?.state ?? rawFigure?.status ?? ""),
    isShielded: Boolean(rawFigure?.isShielded ?? rawFigure?.shielded ?? false),
  };
}

function normalizePlayer(rawPlayer: any, index: number): BackendPlayer {
  const fallbackName = DEFAULT_PLAYER_NAMES[index] ?? `Player ${index + 1}`;
  const fallbackColor = DEFAULT_PLAYER_COLORS[index] ?? "red";

  if (typeof rawPlayer === "string") {
    return {
      name: rawPlayer || fallbackName,
      color: normalizeColor(rawPlayer, fallbackColor),
      isAI: false,
      figures: [],
    };
  }

  const name = String(
    rawPlayer?.name ?? rawPlayer?.playerName ?? rawPlayer?.username ?? fallbackName
  );

  const color = normalizeColor(rawPlayer?.color ?? rawPlayer?.playerColor ?? name, fallbackColor);
  const rawFigures =
    rawPlayer?.figures ?? rawPlayer?.pieces ?? rawPlayer?.tokens ?? rawPlayer?.figureStates ?? [];

  return {
    name,
    color,
    isAI: Boolean(rawPlayer?.isAI ?? rawPlayer?.ai ?? false),
    figures: Array.isArray(rawFigures)
      ? rawFigures.map((figure, figureIndex) => normalizeFigure(figure, figureIndex))
      : [],
  };
}

export function normalizeGameSnapshot(data: any): GameSnapshot {
  const container = unwrapPayload(data) ?? {};
  const raw = container?.snapshot ?? container;
  const rawPlayers = raw?.players ?? raw?.playerStates ?? raw?.participants ?? [];

  const players: BackendPlayer[] = Array.isArray(rawPlayers)
    ? rawPlayers.map((player, index) => normalizePlayer(player, index))
    : DEFAULT_PLAYER_NAMES.map((name, index) => normalizePlayer(name, index));

  const currentPlayerName = String(
    raw?.currentPlayerName ??
      raw?.currentPlayer?.name ??
      raw?.currentPlayer ??
      raw?.activePlayerName ??
      raw?.turnPlayerName ??
      players[0]?.name ??
      "Fox"
  );

  const lastDiceValue =
    raw?.lastDiceValue ??
    raw?.diceValue ??
    container?.lastDiceValue ??
    container?.diceValue ??
    data?.lastDiceValue ??
    data?.diceValue ??
    null;

  return {
    gameId: String(raw?.gameId ?? raw?.id ?? raw?.gameID ?? data?.gameId ?? data?.id ?? ""),
    currentPlayerName,
    lastDiceValue:
      lastDiceValue === null || lastDiceValue === undefined ? null : Number(lastDiceValue),
    consecutiveSixes: Number(raw?.consecutiveSixes ?? 0),
    isGameOver: Boolean(raw?.isGameOver ?? raw?.gameOver ?? false),
    winnerId: raw?.winnerId ?? raw?.winnerName ?? null,
    players,
    lastRandomEvent: raw?.lastRandomEvent,
    figuresOnFire: Array.isArray(raw?.figuresOnFire) ? raw.figuresOnFire : undefined,
    scores: Array.isArray(raw?.scores) ? raw.scores : undefined,
  };
}

function normalizeMoveResponse(data: any): MoveResponse {
  const snapshotSource = data?.snapshot ?? data?.gameState ?? data?.game ?? data?.data;
  const snapshot = snapshotSource ? normalizeGameSnapshot(snapshotSource) : undefined;

  return {
    valid: Boolean(data?.valid ?? data?.success ?? snapshot),
    reason: data?.reason ?? data?.error ?? data?.message,
    delta: data?.delta,
    snapshot,
  };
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
    credentials: "include",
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
  playerNames: string[] = DEFAULT_PLAYER_NAMES,
  _numOfAiPlayers = 0
): Promise<GameSnapshot> {
  const data = await requestJson<any>("/api/games", "POST", {
    level,
    playerNames,
  });

  return normalizeGameSnapshot(data);
}

export async function getGame(gameId: string): Promise<GameSnapshot> {
  const data = await requestJson<any>(`/api/games/${gameId}`);
  return normalizeGameSnapshot(data);
}

export async function rollDice(gameId: string, playerName: string): Promise<GameSnapshot> {
  const data = await requestJson<any>(`/api/games/${gameId}/roll`, "POST", {
    playerName,
  });
  return normalizeGameSnapshot(data);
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
  const data = await requestJson<any>(`/api/games/${gameId}/move`, "POST", {
    playerName: payload.playerName ?? payload.currentPlayerTurn,
    diceValue: payload.diceValue,
    pieceId: payload.pieceId,
  });

  return normalizeMoveResponse(data);
}

export async function skipMove(gameId: string, playerName: string): Promise<GameSnapshot> {
  const data = await requestJson<any>(`/api/games/${gameId}/skip`, "POST", {
    playerName,
  });
  return normalizeGameSnapshot(data);
}
