import type {
  GameSnapshot,
  MoveRequest,
  MoveResponse,
} from "../types/gameSnapshot";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3000";

async function readResponseBody(response: Response) {
  const text = await response.text();

  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function getErrorMessage(data: unknown, fallback: string) {
  if (!data) return fallback;

  if (typeof data === "string") return data;

  if (typeof data === "object" && data !== null) {
    const objectData = data as {
      error?: string;
      message?: string;
      reason?: string;
    };

    if (objectData.error) return objectData.error;
    if (objectData.message) return objectData.message;
    if (objectData.reason) return objectData.reason;
  }

  return fallback;
}

export async function createGame(level: number): Promise<GameSnapshot> {
  const response = await fetch(`${API_URL}/api/games`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ level }),
  });

  const data = await readResponseBody(response);

  if (!response.ok) {
    throw new Error(
      getErrorMessage(data, `Game could not be created. Status ${response.status}`)
    );
  }

  return data as GameSnapshot;
}

export async function getGame(gameId: string): Promise<GameSnapshot> {
  const response = await fetch(`${API_URL}/api/games/${gameId}`);
  const data = await readResponseBody(response);

  if (!response.ok) {
    throw new Error(
      getErrorMessage(data, `Game could not be loaded. Status ${response.status}`)
    );
  }

  return data as GameSnapshot;
}

export async function rollDice(gameId: string): Promise<GameSnapshot> {
  const currentGame = await getGame(gameId);

  const response = await fetch(`${API_URL}/api/games/${gameId}/roll`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      playerName: currentGame.currentPlayerName,
      currentPlayerName: currentGame.currentPlayerName,
      currentPlayerTurn: currentGame.currentPlayerName,
    }),
  });

  const data = await readResponseBody(response);

  if (!response.ok) {
    throw new Error(
      getErrorMessage(data, `Dice roll failed. Status ${response.status}`)
    );
  }

  if (
    data &&
    typeof data === "object" &&
    "snapshot" in data &&
    (data as any).snapshot
  ) {
    return (data as any).snapshot as GameSnapshot;
  }

  return getGame(gameId);
}

export async function movePiece(
  gameId: string,
  body: MoveRequest
): Promise<MoveResponse> {
  const response = await fetch(`${API_URL}/api/games/${gameId}/move`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const data = await readResponseBody(response);

  if (!response.ok) {
    throw new Error(
      getErrorMessage(data, `Move failed. Status ${response.status}`)
    );
  }

  return data as MoveResponse;
}

export async function skipMove(gameId: string): Promise<GameSnapshot> {
  const currentGame = await getGame(gameId);

  const response = await fetch(`${API_URL}/api/games/${gameId}/skip`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      playerName: currentGame.currentPlayerName,
      currentPlayerName: currentGame.currentPlayerName,
      currentPlayerTurn: currentGame.currentPlayerName,
    }),
  });

  const data = await readResponseBody(response);

  if (!response.ok) {
    throw new Error(
      getErrorMessage(data, `Skip move failed. Status ${response.status}`)
    );
  }

  if (
    data &&
    typeof data === "object" &&
    "snapshot" in data &&
    (data as any).snapshot
  ) {
    return (data as any).snapshot as GameSnapshot;
  }

  return data as GameSnapshot;
}