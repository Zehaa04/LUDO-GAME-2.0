export interface GameState {
  id: string;
  status: 'LOBBY' | 'ACTIVE' | 'FINISHED';
  players: string[];
  pawnPositions: Record<string, number>;
  currentTurn: string;
}