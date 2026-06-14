// core/models/ChallengeTracker.ts

import { ScoreCalculator } from "./ScoreCalculator";

// -----------------------------------------------------------------------
// XP values from PDF
// -----------------------------------------------------------------------
const XP = {
  PAYBACK:          30,
  FASTEST_RUNNER:   100,
  RISK_TAKER:       100,
  PACIFIST:         100,
  AGGRESSIVE:       100,
};

// Increments from PDF
const XP_INC = {
  PAYBACK:          20,
  FASTEST_RUNNER:   "x2",  // multiplier not flat increment
  RISK_TAKER:       100,
  PACIFIST:         "x2",
  AGGRESSIVE:       50,
};

// -----------------------------------------------------------------------
// Context passed from GameEngine after each move
// -----------------------------------------------------------------------
export interface MoveContext {
  movingPlayerName:   string;
  capturedPlayerName: string | null;  // null if no capture
  capturedFigureId:   number | null;
  figureReachedHome:  boolean;
  allFiguresHome:     boolean;        // moving player finished all pieces
  enemyOneTileBehind: boolean;        // enemy landed 1 tile behind moving player
}

export class ChallengeTracker {

  private readonly scoreCalculator: ScoreCalculator;
  private readonly multiplier:      number;

  // --- State needed across turns ---

  // Tracks who captured whose figure last
  // Key: figureId, Value: playerName who captured it
  private lastCapturedBy: Map<number, string> = new Map();

  // Tracks if any player has reached home yet
  private firstPieceHomeReached: boolean = false;

  // Tracks captures per player — for Aggressive challenge
  // Key: playerName, Value: Set of enemy playerNames they captured from
  private capturedFromPlayers: Map<string, Set<string>> = new Map();

  // Tracks total captures per player — for Pacifist challenge
  private totalCaptures: Map<string, number> = new Map();

  // Tracks completed challenges per player — prevent double awarding
  private completedChallenges: Map<string, Set<string>> = new Map();

  constructor(
    scoreCalculator: ScoreCalculator,
    playerNames:     string[],
    multiplier:      number,
  ) {
    this.scoreCalculator = scoreCalculator;
    this.multiplier      = multiplier;

    playerNames.forEach(name => {
      this.capturedFromPlayers.set(name, new Set());
      this.totalCaptures.set(name, 0);
      this.completedChallenges.set(name, new Set());
    });
  }

  // -----------------------------------------------------------------------
  // Called by GameEngine after every valid move
  // -----------------------------------------------------------------------
  public evaluate(context: MoveContext, allPlayerNames: string[]): void {

    // --- Evaluate Payback against previous capture state first ---
    this.checkPayback(context);

    // --- Update internal state for later challenges and end-game checks ---
    this.updateCaptureTracking(context);

    // --- Evaluate each challenge ---
    this.checkFastestRunner(context, allPlayerNames);
    this.checkRiskTaker(context);
    this.checkPacifist(context, allPlayerNames);
    this.checkAggressive(context, allPlayerNames);
  }

  // -----------------------------------------------------------------------
  // Called at game end to check Pacifist (needs final state)
  // -----------------------------------------------------------------------
  public evaluateEndGame(allPlayerNames: string[]): void {
    allPlayerNames.forEach(playerName => {
      const captures = this.totalCaptures.get(playerName) ?? 0;
      if (captures === 0) {
        this.awardXp(playerName, "PACIFIST", XP.PACIFIST);
      }
    });
  }

  // =========================================================================
  // PRIVATE — Challenge checks
  // =========================================================================

  // Payback: capture the piece that captured yours
  private checkPayback(context: MoveContext): void {
    if (context.capturedFigureId === null || context.capturedPlayerName === null) return;

    const lastCaptor = this.lastCapturedBy.get(context.capturedFigureId);
    if (lastCaptor === context.capturedPlayerName) {
      this.awardXp(context.movingPlayerName, "PAYBACK", XP.PAYBACK);
    }
  }

  // Fastest Runner: bring all pieces home before anyone else has one home
  private checkFastestRunner(context: MoveContext, allPlayerNames: string[]): void {
    if (!context.figureReachedHome) return;

    if (!this.firstPieceHomeReached) {
      // This is the very first piece to reach home in the whole game
      this.firstPieceHomeReached = true;

      if (context.allFiguresHome) {
        // This player finished ALL pieces before anyone else had even one home
        this.awardXp(context.movingPlayerName, "FASTEST_RUNNER", XP.FASTEST_RUNNER * 2);
      }
    }
  }

  // Risk-Taker: enemy lands 1 tile behind you
  private checkRiskTaker(context: MoveContext): void {
    if (!context.enemyOneTileBehind) return;
    this.awardXp(context.movingPlayerName, "RISK_TAKER", XP.RISK_TAKER);
  }

  // Pacifist: checked at game end in evaluateEndGame()
  private checkPacifist(context: MoveContext, allPlayerNames: string[]): void {
    // Tracked via totalCaptures — awarded at game end only
  }

  // Aggressive: capture at least one piece from every other player
  private checkAggressive(context: MoveContext, allPlayerNames: string[]): void {
    if (!context.capturedPlayerName) return;

    const capturedFrom = this.capturedFromPlayers.get(context.movingPlayerName)!;
    capturedFrom.add(context.capturedPlayerName);

    const otherPlayers = allPlayerNames.filter(n => n !== context.movingPlayerName);
    const capturedAll  = otherPlayers.every(n => capturedFrom.has(n));

    if (capturedAll) {
      this.awardXp(context.movingPlayerName, "AGGRESSIVE", XP.AGGRESSIVE);
    }
  }

  // =========================================================================
  // PRIVATE — State updates
  // =========================================================================

  private updateCaptureTracking(context: MoveContext): void {
    if (context.capturedFigureId === null || context.capturedPlayerName === null) return;

    // Track who captured this figure — for Payback
    this.lastCapturedBy.set(context.capturedFigureId, context.movingPlayerName);

    // Track total captures — for Pacifist
    const current = this.totalCaptures.get(context.movingPlayerName) ?? 0;
    this.totalCaptures.set(context.movingPlayerName, current + 1);
  }

  // =========================================================================
  // PRIVATE — XP award with deduplication
  // =========================================================================

  private awardXp(playerName: string, challengeKey: string, xp: number): void {
    const completed = this.completedChallenges.get(playerName)!;

    // Most challenges can only be awarded once — except Risk-Taker which repeats
    const repeatable = challengeKey === "RISK_TAKER";

    if (!repeatable && completed.has(challengeKey)) return;

    completed.add(challengeKey);

    // Apply multiplier
    const finalXp = this.multiplier > 0
      ? xp + (xp * this.multiplier * 0.1) // 10% bonus per enabled rule
      : xp;

    this.scoreCalculator.addXp(playerName, Math.floor(finalXp));
  }
}