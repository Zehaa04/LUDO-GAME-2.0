// core/ports/IGameRepository.ts

import { GameSnapshot } from "../models/GameEngine";

export interface IGameRepository {
  saveInitialState(
    snapshot:   GameSnapshot,
    gameFormat: string,
    level:      number,
    mode:       string,
  ):                                                Promise<void>;
  saveStateAfterRoll(snapshot: GameSnapshot):       Promise<void>;
  saveStateAfterMove(snapshot: GameSnapshot):       Promise<void>;
  markGameEnded(gameId: string, durationMs: bigint): Promise<void>;
  loadLatestState(gameId: string):                  Promise<GameSnapshot | null>;
}