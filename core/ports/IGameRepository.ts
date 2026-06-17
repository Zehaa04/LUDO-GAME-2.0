import { GameSnapshot } from "../models/GameEngine";
import { PlayerScore }  from "../models/ScoreCalculator";

export interface IGameRepository {

  // -----------------------------------------------------------------------
  // Called once after GameEngine initializes
  // Writes to ludo_main game table
  // -----------------------------------------------------------------------
  saveInitialState(
    snapshot:   GameSnapshot,
    gameFormat: string,
    level:      number,
    mode:       string,
  ): Promise<void>;

  // -----------------------------------------------------------------------
  // Called after every dice roll
  // Appends new row to ludo_game game_state table
  // -----------------------------------------------------------------------
  saveStateAfterRoll(snapshot: GameSnapshot): Promise<void>;

  // -----------------------------------------------------------------------
  // Called after every move
  // Appends new row to ludo_game game_state table
  // -----------------------------------------------------------------------
  saveStateAfterMove(snapshot: GameSnapshot): Promise<void>;

  // -----------------------------------------------------------------------
  // Called by Game.endGame()
  // Updates ludo_main game table — sets status, duration
  // Saves final scores to ludo_main PlayerGame and StatsPlayer tables
  // -----------------------------------------------------------------------
  markGameEnded(
    gameId:       string,
    durationMs:   bigint,
    finalScores:  PlayerScore[],
  ): Promise<void>;

  // -----------------------------------------------------------------------
  // Called on reconnect / refresh
  // Fetches latest row from ludo_game by highest serial_no
  // -----------------------------------------------------------------------
  loadLatestState(gameId: string): Promise<GameSnapshot | null>;
}