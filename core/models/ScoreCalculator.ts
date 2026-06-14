// core/models/ScoreCalculator.ts

import { RuleConfig } from "./RuleEngine";

// -----------------------------------------------------------------------
// Score events — what happened in a move
// GameEngine passes these after each validated move
// -----------------------------------------------------------------------
export interface ScoreEvent {
  capturedEnemy:    boolean;
  broughtPieceHome: boolean;
  wonGame:          boolean;
}

// Score accumulated per player during the game
export interface PlayerScore {
  playerName: string;
  score:      number;
  xp:         number;
}

export class ScoreCalculator {

  // Base scores from PDF
  private static readonly BASE_BRING_HOME = 30;
  private static readonly BASE_CAPTURE    = 50;
  private static readonly BASE_WIN        = 100;

  // Increments per enabled rule from PDF
  private static readonly INC_BRING_HOME  = 20;
  private static readonly INC_CAPTURE     = 30;
  private static readonly INC_WIN         = 50;

  private readonly multiplier: number;
  private readonly scores:     Map<string, PlayerScore> = new Map();

  constructor(config: RuleConfig, playerNames: string[]) {
    // Count enabled rules — each adds one increment level
    this.multiplier = [
      config.noSafeSpace,
      config.friendlyFire,
      config.restrictedMovements,
      config.randomEvents,
    ].filter(Boolean).length;

    // Initialize score tracking for all players
    playerNames.forEach(name => {
      this.scores.set(name, { playerName: name, score: 0, xp: 0 });
    });
  }

  // -----------------------------------------------------------------------
  // Called by GameEngine after every valid move
  // -----------------------------------------------------------------------
  public recordMoveScore(playerName: string, event: ScoreEvent): void {
    const playerScore = this.scores.get(playerName);
    if (!playerScore) return;

    if (event.capturedEnemy) {
      playerScore.score += ScoreCalculator.BASE_CAPTURE +
        (ScoreCalculator.INC_CAPTURE * this.multiplier);
    }

    if (event.broughtPieceHome) {
      playerScore.score += ScoreCalculator.BASE_BRING_HOME +
        (ScoreCalculator.INC_BRING_HOME * this.multiplier);
    }

    if (event.wonGame) {
      playerScore.score += ScoreCalculator.BASE_WIN +
        (ScoreCalculator.INC_WIN * this.multiplier);
    }
  }

  // -----------------------------------------------------------------------
  // Called by ChallengeTracker when a challenge is completed
  // -----------------------------------------------------------------------
  public addXp(playerName: string, xp: number): void {
    const playerScore = this.scores.get(playerName);
    if (!playerScore) return;
    playerScore.xp += xp;
  }

  // -----------------------------------------------------------------------
  // Called by GameEngine at game end
  // -----------------------------------------------------------------------
  public getFinalScores(): PlayerScore[] {
    return [...this.scores.values()];
  }

  public getScore(playerName: string): PlayerScore | null {
    return this.scores.get(playerName) ?? null;
  }
}