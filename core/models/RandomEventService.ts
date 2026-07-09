import { Board }       from "./Board";
import { Player }      from "./Player";
import { Figure }      from "./Figure";
import { TileType }    from "./types";

// -----------------------------------------------------------------------
// Event Types
// -----------------------------------------------------------------------
export enum RandomEventType {
  EARTHQUAKE = "EARTHQUAKE",
  FIRE       = "FIRE",
  SHIELD     = "SHIELD",
  LIGHTNING  = "LIGHTNING",
}

// What happened during a random event — sent to Frontend
export interface RandomEventResult {
  type:            RandomEventType;
  affected:        AffectedFigure[];  // which figures were affected and how
  grantsExtraRoll: boolean;           // Lightning only
}

export interface AffectedFigure {
  playerName:  string;
  figureId:    number;
  fromTileId:  string;
  toTileId:    string;
  onFire?:     boolean;   // Fire event
  isShielded?: boolean;   // Shield event
}

// -----------------------------------------------------------------------
// RandomEventService
// Stateless except for guaranteed minimum trigger tracking
// -----------------------------------------------------------------------
export class RandomEventService {

  // Tracks how many events have fired this game
  private eventsFiredCount:  number = 0;
  private turnCount:         number = 0;

  // Keep random events rare enough that they feel like interruptions instead of a full game mechanic.
  private static readonly MAX_EVENTS_PER_GAME = 20;
  private static readonly BASE_PROBABILITY  = 0.03; // 3% base chance
  private static readonly MAX_PROBABILITY   = 0.10; // 10% max chance late game

  // Figures currently on fire. Figure IDs are only unique per player, so the
  // key must include the owner to avoid overwriting another player's figure 0.
  private figuresOnFire: Map<string, { playerName: string; figureId: number; saveRoll: number }> = new Map();

  // -----------------------------------------------------------------------
  // Called by GameEngine after every turn ends
  // Returns null if no event triggered
  // -----------------------------------------------------------------------
  public checkAndTrigger(
    players:      Player[],
    board:        Board,
    totalTurns:   number,  // total turns in game so far — drives probability
  ): RandomEventResult | null {

    this.turnCount = totalTurns;

    if (!this.shouldTrigger(totalTurns)) return null;

    this.eventsFiredCount++;

    const event = this.selectRandomEvent();
    return this.applyEvent(event, players, board);
  }

  // -----------------------------------------------------------------------
  // Called by GameEngine when a player rolls during a fire rescue turn
  // Returns true if piece was saved, false if sent back to BASE
  // -----------------------------------------------------------------------
  public resolveFireRescue(
    figureId:  number,
    playerName: string,
    diceRoll:  number,
    players:   Player[],
    board:     Board,
  ): { saved: boolean; figure: Figure; homeSlot: string } | null {

    const fireKey = this.buildFireKey(playerName, figureId);
    const fireData = this.figuresOnFire.get(fireKey);
    if (!fireData) return null;

    const figure = this.findFigure(playerName, figureId, players);
    if (!figure) return null;

    if (diceRoll === fireData.saveRoll) {
      // Saved — remove fire flag
      this.figuresOnFire.delete(fireKey);
      figure.isShielded = false; // clear any related state
      return { saved: true, figure, homeSlot: "" };
    } else {
      // Not saved — send back to BASE
      this.figuresOnFire.delete(fireKey);
      const owner    = players.find(p => p.name === fireData.playerName)!;
      const homeSlot = `${owner.color}_BASE_${figure.id}`;
      return { saved: false, figure, homeSlot };
    }
  }

  public hasFiguresOnFire(): boolean {
    return this.figuresOnFire.size > 0;
  }

  public getFiguresOnFire(): Map<string, { playerName: string; figureId: number; saveRoll: number }> {
    return new Map(this.figuresOnFire); // return copy — no direct mutation
  }

  // Restore figures on fire from snapshot (for game restore functionality)
  public restoreFiguresOnFire(figuresData: Array<{ figureId: number; saveRoll: number; playerName: string }>): void {
    this.figuresOnFire.clear();
    figuresData.forEach(({ figureId, saveRoll, playerName }) => {
      this.figuresOnFire.set(this.buildFireKey(playerName, figureId), { playerName, figureId, saveRoll });
    });
  }

  // =========================================================================
  // PRIVATE — Trigger logic
  // =========================================================================

  private shouldTrigger(totalTurns: number): boolean {
    if (this.eventsFiredCount >= RandomEventService.MAX_EVENTS_PER_GAME) {
      return false;
    }

    // Heuristic: assume average game is ~80 turns.
    const estimatedGameLength = 80;
    const progress = Math.min(totalTurns / estimatedGameLength, 1.0);
    const probability = RandomEventService.BASE_PROBABILITY +
      (RandomEventService.MAX_PROBABILITY - RandomEventService.BASE_PROBABILITY) * progress;

    return Math.random() < probability;
  }

  private selectRandomEvent(): RandomEventType {
    const events = [
      RandomEventType.EARTHQUAKE,
      RandomEventType.FIRE,
      RandomEventType.SHIELD,
      RandomEventType.LIGHTNING,
    ];
    return events[Math.floor(Math.random() * events.length)];
  }

  // =========================================================================
  // PRIVATE — Event application
  // =========================================================================

  private applyEvent(
    type:    RandomEventType,
    players: Player[],
    board:   Board,
  ): RandomEventResult {
    switch (type) {
      case RandomEventType.EARTHQUAKE: return this.applyEarthquake(players, board);
      case RandomEventType.FIRE:       return this.applyFire(players, board);
      case RandomEventType.SHIELD:     return this.applyShield(players);
      case RandomEventType.LIGHTNING:  return this.applyLightning(players);
      default:
        throw new Error(`Unknown event type: ${type}`);
    }
  }

  // -----------------------------------------------------------------------
  // Earthquake — only affects pieces on TRACK tiles
  // All affected pieces move forward OR backward 1-3 steps
  // One direction per earthquake event — not per piece
  // -----------------------------------------------------------------------
  private applyEarthquake(players: Player[], board: Board): RandomEventResult {
    const steps     = Math.floor(Math.random() * 3) + 1; // 1, 2, or 3
    const forward   = Math.random() < 0.5;
    const affected: AffectedFigure[] = [];

    players.forEach(player => {
      player.figures.forEach(figure => {
        const tile = board.getTile(figure.currentTileId);

        // Only affects pieces on main TRACK
        if (tile?.type !== TileType.Track && tile?.type !== TileType.Safe) return;

        const entryTileId = board.getEntryTileId(figure.color);
        const entryIndex = board.getTrackIndex(entryTileId);
        const currentIndex = board.getTrackIndex(figure.currentTileId);
        if (entryIndex === null || currentIndex === null) return;

        const distanceFromEntry = Math.min(
          (currentIndex - entryIndex + 52) % 52,
          (entryIndex - currentIndex + 52) % 52,
        );

        if (distanceFromEntry < 4) return;

        const fromTileId = figure.currentTileId;

        // Compute new position using board path
        const destination = forward
          ? board.computeDestinationOnTrackOnly(figure.currentTileId, steps)
          : board.computeDestinationOnTrackOnly(figure.currentTileId, -steps);

        if (destination === null) return; // safety — skip if can't compute

        board.moveFigure(figure, fromTileId, destination);

        affected.push({
          playerName: player.name,
          figureId:   figure.id,
          fromTileId,
          toTileId:   destination,
        });
      });
    });

    return { type: RandomEventType.EARTHQUAKE, affected, grantsExtraRoll: false };
  }

  // -----------------------------------------------------------------------
  // Fire — one random piece per player is set on fire
  // Player must roll a specific number next turn to save it
  // -----------------------------------------------------------------------
  private applyFire(players: Player[], board: Board): RandomEventResult {
    const affected: AffectedFigure[] = [];

    players.forEach(player => {
      // Only pick from pieces currently on the board — not in BASE or FINISH
      const eligible = player.figures.filter(f => {
        const tile = board.getTile(f.currentTileId);
        return tile?.type !== TileType.Home && tile?.type !== TileType.Finish;
      });

      if (eligible.length === 0) return;

      const target   = eligible[Math.floor(Math.random() * eligible.length)];
      const saveRoll = Math.floor(Math.random() * 6) + 1; // 1-6

      this.figuresOnFire.set(this.buildFireKey(player.name, target.id), {
        playerName: player.name,
        figureId: target.id,
        saveRoll,
      });

      affected.push({
        playerName: player.name,
        figureId:   target.id,
        fromTileId: target.currentTileId,
        toTileId:   target.currentTileId, // stays in place until rescue roll
        onFire:     true,
      });
    });

    return { type: RandomEventType.FIRE, affected, grantsExtraRoll: false };
  }

  // -----------------------------------------------------------------------
  // Shield — one random piece per player is shielded for 1 turn
  // -----------------------------------------------------------------------
  private applyShield(players: Player[]): RandomEventResult {
    const affected: AffectedFigure[] = [];

    players.forEach(player => {
      const eligible = player.figures.filter(f => !f.isShielded);
      if (eligible.length === 0) return;

      const target     = eligible[Math.floor(Math.random() * eligible.length)];
      target.isShielded = true;

      affected.push({
        playerName: player.name,
        figureId:   target.id,
        fromTileId: target.currentTileId,
        toTileId:   target.currentTileId,
        isShielded: true,
      });
    });

    return { type: RandomEventType.SHIELD, affected, grantsExtraRoll: false };
  }

  // -----------------------------------------------------------------------
  // Lightning — current player rolls again
  // GameEngine handles the extra roll — we just flag it
  // -----------------------------------------------------------------------
  private applyLightning(players: Player[]): RandomEventResult {
    return {
      type:            RandomEventType.LIGHTNING,
      affected:        [],
      grantsExtraRoll: true,
    };
  }

  // =========================================================================
  // PRIVATE — Helpers
  // =========================================================================

  private buildFireKey(playerName: string, figureId: number): string {
    return `${playerName}:${figureId}`;
  }

  private findFigure(playerName: string, figureId: number, players: Player[]): Figure | null {
    const player = players.find(p => p.name === playerName);
    return player?.figures.find(f => f.id === figureId) ?? null;
  }
}
