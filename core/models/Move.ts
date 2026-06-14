// core/models/Move.ts

import { GameSnapshot } from "./GameEngine";

export interface MoveRequest {
  currentPlayerTurn: string;  // playerName
  diceValue:         number;
  pieceId:           number;
}

export interface MoveDelta {
  movedFigure: {
    playerName:     string;
    figureId:     number;
    fromTileId:   string;
    toTileId:     string;
  };
  capturedFigure?: {
    playerName:     string;
    figureId:     number;
    sentToTileId: string;
  };
  nextPlayerName:  string;
  grantsExtraRoll: boolean;
  formsBarricade:  boolean;
}

export interface MoveResponse {
  valid:     boolean;
  reason?:   string;
  delta?:    MoveDelta;    // frontend uses for animations
  snapshot?: GameSnapshot; // full state
}