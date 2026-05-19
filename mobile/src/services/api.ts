import { Game } from '../types/game.types';
import { authService } from './auth';

/**
 * REST API Client
 * @remarks Ruft Backend-Endpunkte auf
 * !!!: Backend muss GET /api/games und POST /api/games bereitstellen
 */
const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';

async function fetchWithAuth<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = authService.getAccessToken();
  if (!token) throw new Error('[API] No access token');

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
      ...options.headers,
    },
  });

  if (!response.ok) {
    if (response.status === 401 && await authService.refreshAccessToken()) {
      return fetchWithAuth(endpoint, options);
    }
    throw new Error(`[API] ${response.status}`);
  }

  return response.json();
}

export async function getGames(): Promise<Game[]> {
  return fetchWithAuth<Game[]>('/api/games');
}

export async function createGame(): Promise<Game> {
  return fetchWithAuth<Game>('/api/games', { method: 'POST' });
}

export async function getGameById(gameId: string): Promise<Game | null> {
  try {
    return await fetchWithAuth<Game>(`/api/games/${gameId}`);
  } catch {
    return null;
  }
}