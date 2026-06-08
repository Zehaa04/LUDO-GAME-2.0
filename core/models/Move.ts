// core/models/Move.ts

export interface MoveRequest {
  currentPlayerTurn: string;  // playerName
  diceValue:         number;
  pieceId:           number;
}

export interface MoveResponse {
  valid:   boolean;
  reason?: string;  // populated only when valid = false
}