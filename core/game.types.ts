export interface GameState {
  id: string;
  status: 'LOBBY' | 'ACTIVE' | 'FINISHED';
  players: string[];
  pawnPositions: Record<string, number>;
  currentTurn: string;
  level: 0 | 1 | 2 | 3 | 4;
  piecesOnBoard?: string[]; // Array of "playerName-pieceId" for pieces that have left base
}