/**
 * GameState - Hauptinterface
 * @remarks MUSS mit Backend/Prisma übereinstimmen
 * !!!: Backend muss Prisma-Queries für game_state-Tabelle bereitstellen
 */
export interface GameState {
  id: string;
  status: 'LOBBY' | 'ACTIVE' | 'FINISHED';
  currentTurn: string;
  diceRolled: boolean;
  winner?: string;
  players: GamePlayer[];
  pawnPositions?: Record<string, number>;
  level?: number;
}

export interface GamePlayer {
  color: string;
  name: string;
  character: string;
  score: number;
  xp: number;
}

/**
 * WebSocket-Nachrichtentypen
 * !!!: Backend muss WebSocket-Server auf /ws mit JWT-Auth implementieren
 */
export type WSMessageType = 
  | 'AUTH' | 'AUTH_OK' | 'JOIN_GAME' | 'GAME_STATE'
  | 'ROLL_DICE' | 'DICE_ROLLED' | 'MOVE_PAWN' | 'PAWN_MOVED'
  | 'GET_GAME_STATE' | 'GAME_OVER' | 'ERROR';

export interface WSMessage {
  type: WSMessageType;
  gameId?: string;
  token?: string;
  value?: number;
  pawnId?: string;
  gameState?: GameState;
  message?: string;
  user?: { id: string };
}

/**
 * REST API Responses
 * !!!: Backend muss GET /api/games und POST /api/games bereitstellen
 */
export interface Game {
  id: string;
  gameStatus: string;
  gameFormat: string;
  level: number;
  mode: string;
}