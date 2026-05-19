import { create } from 'zustand';
import { GameState } from '../types/game.types';

interface User {
  id: string;
  name: string;
  email?: string;
  level: number;
  wins: number;
  xp: number;
  gamesPlayed: number;
  character: string;
}

interface Store {
  // User
  user: User | null;
  token: string | null;
  setAuth: (user: User, token: string) => void;
  logout: () => void;
  
  // Game
  gameState: GameState | null;
  gameId: string | null;
  playerColor: string | null;
  setGameState: (state: GameState) => void;
  setGame: (id: string, color: string) => void;
  clearGame: () => void;
  
  // UI Helpers
  movablePawns: string[];
  lastDice: number | null;
  events: any[];
  setMovable: (pawns: string[]) => void;
  setLastDice: (value: number | null) => void;
  addEvent: (event: any) => void;
  
  language: string;
  setLanguage: (lang: string) => void;
}

export const useStore = create<Store>((set) => ({
  user: null,
  token: null,
  setAuth: (user, token) => set({ user, token }),
  logout: () => set({ user: null, token: null, gameState: null, gameId: null }),
  
  gameState: null,
  gameId: null,
  playerColor: null,
  setGameState: (state) => set({ gameState: state }),
  setGame: (id, color) => set({ gameId: id, playerColor: color }),
  clearGame: () => set({ gameState: null, gameId: null, movablePawns: [], lastDice: null, events: [] }),
  
  movablePawns: [],
  lastDice: null,
  events: [],
  setMovable: (pawns) => set({ movablePawns: pawns }),
  setLastDice: (value) => set({ lastDice: value }),
  addEvent: (event) => set((state) => ({ events: [...state.events.slice(-15), event] })),
  
  language: 'de',
  setLanguage: (lang) => set({ language: lang }),
}));