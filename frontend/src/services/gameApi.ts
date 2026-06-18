const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3000";

export async function createGame(level: number) {
  const response = await fetch(`${API_URL}/api/games`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ level }),
  });

  if (!response.ok) {
    throw new Error("Game could not be created");
  }

  return response.json();
}

export async function getGame(gameId: string) {
  const response = await fetch(`${API_URL}/api/games/${gameId}`);

  if (!response.ok) {
    throw new Error("Game could not be loaded");
  }

  return response.json();
}

export async function rollDice(gameId: string) {
  const response = await fetch(`${API_URL}/api/games/${gameId}/roll`, {
    method: "POST",
  });

  if (!response.ok) {
    throw new Error("Dice roll endpoint is not available yet");
  }

  return response.json();
}

export async function movePiece(gameId: string, pieceId: number) {
  const response = await fetch(`${API_URL}/api/games/${gameId}/move`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ pieceId }),
  });

  if (!response.ok) {
    throw new Error("Move endpoint is not available yet");
  }

  return response.json();
}
