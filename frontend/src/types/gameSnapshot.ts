export type Color = "red" | "green" | "yellow" | "blue";

export type BackendFigure = {
  id: number;
  currentTileId: string;
  state: string;
  isShielded: boolean;
};

export type BackendPlayer = {
  name: string;
  color: Color | string;
  isAI: boolean;
  figures: BackendFigure[];
  // Legacy/alternate backends may use different property names for figures
  pieces?: BackendFigure[];
  pawns?: BackendFigure[];
  tokens?: BackendFigure[];
  figuren?: BackendFigure[];
};

export type PlayerScore = {
  playerName: string;
  score: number;
  xp: number;
};

export type GameSnapshot = {
  gameId: string;
  currentPlayerName: string;
  lastDiceValue: number | null;
  currentPlayerValidMoves?: { playerName?: string; pieceId: number }[];
  consecutiveSixes: number;
  isGameOver: boolean;
  winnerId: string | null;
  players: BackendPlayer[];
  lastRandomEvent?: unknown;
  figuresOnFire?: {
    playerName?: string;
    figureId: number;
    saveRoll: number;
  }[];
  scores?: PlayerScore[];
};

export type MoveRequest = {
  currentPlayerTurn: string;
  diceValue: number;
  pieceId: number;
};

export type MoveResponse = {
  valid: boolean;
  reason?: string;
  delta?: {
    movedFigure?: {
      playerName: string;
      figureId: number;
      fromTileId: string;
      toTileId: string;
    };
    capturedFigure?: {
      playerName: string;
      figureId: number;
      sentToTileId: string;
    };
    nextPlayerName?: string;
    grantsExtraRoll?: boolean;
    formsBarricade?: boolean;
  };
  snapshot?: GameSnapshot;
};
