import { Figure }        from "./Figure";
import { PlayerColor,
         TileType }      from "./types";
import { IBoardReader }  from "../ports/IBoardReader";

// -----------------------------------------------------------------------
// RuleConfig — flat booleans, no RuleId or RuleSet
// -----------------------------------------------------------------------
export interface RuleConfig {
  noSafeSpace:         boolean;
  friendlyFire:        boolean;
  restrictedMovements: boolean;
  randomEvents:        boolean;
}

// -----------------------------------------------------------------------
// RuleContext — passed from GameEngine, Board is read-only
// -----------------------------------------------------------------------
export interface RuleContext {
  readonly board:                  IBoardReader;
  readonly movedPieceIdsThisCycle: ReadonlySet<number>;
  readonly activeFigureIds:        ReadonlySet<number>;
  readonly intermediatePath:       string[];
  readonly lastMovedFigureId?:     number | null;
}

// -----------------------------------------------------------------------
// ValidationResult — returned to GameEngine
// -----------------------------------------------------------------------
export interface ValidationResult {
  valid:            boolean;
  reason?:          RejectionReason;
  grantsExtraRoll?: boolean;
  capturedFigure?:  Figure | null;
  restrictedReset?: boolean;
  formsBarricade?:  boolean;
}

export enum RejectionReason {
  RESTRICTED_PIECE_ALREADY_MOVED = "RESTRICTED_PIECE_ALREADY_MOVED",
  MUST_ROLL_SIX_TO_EXIT_HOME     = "MUST_ROLL_SIX_TO_EXIT_HOME",
  BARRICADE_ALONG_PATH           = "BARRICADE_ALONG_PATH",
  BARRICADE_ON_DESTINATION       = "BARRICADE_ON_DESTINATION",
  TILE_FULLY_OCCUPIED            = "TILE_FULLY_OCCUPIED",
  CAPTURE_ON_SAFE_SPOT_BLOCKED   = "CAPTURE_ON_SAFE_SPOT_BLOCKED",
  TARGET_SHIELDED                = "TARGET_SHIELDED",
  EXCEEDS_HOME_COLUMN            = "EXCEEDS_HOME_COLUMN",
  PIECE_ALREADY_FINISHED         = "PIECE_ALREADY_FINISHED",
}

// -----------------------------------------------------------------------
// RuleEngine
// -----------------------------------------------------------------------
export class RuleEngine {

  private readonly noSafeSpace:         boolean;
  private readonly friendlyFire:        boolean;
  private readonly restrictedMovements: boolean;
  private readonly randomEvents:        boolean;

  constructor(config: RuleConfig) {
    this.noSafeSpace         = config.noSafeSpace;
    this.friendlyFire        = config.friendlyFire;
    this.restrictedMovements = config.restrictedMovements;
    this.randomEvents        = config.randomEvents;
  }

  // =========================================================================
  // PUBLIC — Two entry points matching GameEngine categorization
  // =========================================================================

  public validateTraversal(
    figure:    Figure,
    toCellId:  string,
    diceValue: number,
    context:   RuleContext,
  ): ValidationResult {

    // Position resolved via Board — never from Figure directly
    const fromCellId = figure.currentTileId;
    const fromTile = context.board.getTile(figure.currentTileId);

    if (fromTile?.type === TileType.Finish) {
      return this.reject(RejectionReason.PIECE_ALREADY_FINISHED);
    }

    // getFigurePosition returns null if figure is not found on any tile
    if (fromCellId === null) {
      return this.reject(RejectionReason.RESTRICTED_PIECE_ALREADY_MOVED);
    }

    const restrictedCheck = this.checkRestrictedMovement(figure, context);
    if (!restrictedCheck.valid) return restrictedCheck;

    const homeExitCheck = this.checkHomeExit(fromCellId, diceValue, context);
    if (!homeExitCheck.valid) return homeExitCheck;

    // figure.color is safe here — it is an immutable property set at construction
    const finishCheck = this.checkFinishEntry(
      fromCellId,
      toCellId,
      diceValue,
      figure.color,
      context,
    );
    if (!finishCheck.valid) return finishCheck;

    const pathBarrierCheck = this.checkBarriersAlongPath(
      figure.color,
      context,
      this.barrierOnSafeSpotOnly(),
    );
    if (!pathBarrierCheck.valid) return pathBarrierCheck;

    return {
      valid:           true,
      grantsExtraRoll: diceValue === 6,
      restrictedReset: this.shouldResetRestrictedCycle(fromCellId, toCellId, context),
    };
  }

  public validateCapture(
    figure:    Figure,
    toCellId:  string,
    occupants: Figure[],
    diceValue: number,
    context:   RuleContext,
  ): ValidationResult {

    const fromCellId = figure.currentTileId;
    const fromTile = context.board.getTile(figure.currentTileId);

    if (fromTile?.type === TileType.Finish) {
      return this.reject(RejectionReason.PIECE_ALREADY_FINISHED);
    }

    if (fromCellId === null) {
      return this.reject(RejectionReason.RESTRICTED_PIECE_ALREADY_MOVED);
    }

    const barrierSafeOnly = this.barrierOnSafeSpotOnly();

    const restrictedCheck = this.checkRestrictedMovement(figure, context);
    if (!restrictedCheck.valid) return restrictedCheck;

    const homeExitCheck = this.checkHomeExit(fromCellId, diceValue, context);
    if (!homeExitCheck.valid) return homeExitCheck;

    const finishCheck = this.checkFinishEntry(fromCellId, toCellId, diceValue, figure.color, context);
    if (!finishCheck.valid) return finishCheck;

    const pathBarrierCheck = this.checkBarriersAlongPath(
      figure.color,
      context,
      barrierSafeOnly,
    );
    if (!pathBarrierCheck.valid) return pathBarrierCheck;

    const destBarrierCheck = this.checkBarrierOnDestination(
      figure.color,
      toCellId,
      occupants,
      context,
      barrierSafeOnly,
    );
    if (!destBarrierCheck.valid) return destBarrierCheck;

    const isOwnPiece = occupants.some(o => o.color === figure.color);

    return isOwnPiece
      ? this.validateOwnPieceDestination(
          fromCellId, toCellId, figure, occupants, diceValue, context
        )
      : this.validateEnemyPieceDestination(
          fromCellId, toCellId, figure, occupants, diceValue, context
        );
  }

  // =========================================================================
  // PRIVATE — Destination branches
  // =========================================================================

  private validateOwnPieceDestination(
    fromCellId: string,
    toCellId:   string,
    figure:     Figure,
    occupants:  Figure[],
    diceValue:  number,
    context:    RuleContext,
  ): ValidationResult {

    if (occupants.length >= 2) {
      return this.reject(RejectionReason.TILE_FULLY_OCCUPIED);
    }

    const isSafe      = context.board.getTile(toCellId)?.type === TileType.Safe;
    const bothEnabled = this.friendlyFire && this.noSafeSpace;
    const onlyFF      = this.friendlyFire && !this.noSafeSpace;

    // Both Friendly Fire + No Safe Spaces — capture own piece anywhere
    if (bothEnabled) {
      const target = occupants[0];
      if (target.isShielded) return this.reject(RejectionReason.TARGET_SHIELDED);
      return {
        valid:           true,
        grantsExtraRoll: true,
        capturedFigure:  target,
        restrictedReset: this.shouldResetRestrictedCycle(fromCellId, toCellId, context),
      };
    }

    // Only Friendly Fire — capture own piece only on safe spots
    if (onlyFF && isSafe) {
      const target = occupants[0];
      if (target.isShielded) return this.reject(RejectionReason.TARGET_SHIELDED);
      return {
        valid:           true,
        grantsExtraRoll: true,
        capturedFigure:  target,
        restrictedReset: this.shouldResetRestrictedCycle(fromCellId, toCellId, context),
      };
    }

    // Default — form a barricade
    return {
      valid:           true,
      grantsExtraRoll: diceValue === 6,
      formsBarricade:  true,
      restrictedReset: this.shouldResetRestrictedCycle(fromCellId, toCellId, context),
    };
  }

  private validateEnemyPieceDestination(
    fromCellId: string,
    toCellId:   string,
    figure:     Figure,
    occupants:  Figure[],
    diceValue:  number,
    context:    RuleContext,
  ): ValidationResult {

    // Special case — piece exiting BASE landing on own entry tile
    const fromTile = context.board.getTile(fromCellId);
    const toTile   = context.board.getTile(toCellId);

    if (fromTile?.type === TileType.Home && toTile?.type === TileType.Safe && this.noSafeSpace) {
      const target = occupants.find(o => o.color !== figure.color);
      if (target) {
        if (target.isShielded) return this.reject(RejectionReason.TARGET_SHIELDED);
        return {
          valid:           true,
          grantsExtraRoll: true,
          capturedFigure:  target,
          restrictedReset: this.shouldResetRestrictedCycle(fromCellId, toCellId, context),
        };
      }
    }

    // A player may always enter their own start tile on a six unless a real
    // enemy barricade blocks it. Mixed enemy occupants are not a barricade, so
    // capture one of them instead of treating the start tile as simply full.
    if (fromTile?.type === TileType.Home && toTile?.type === TileType.Safe) {
      const target = occupants.find(o => o.color !== figure.color);
      if (target) {
        if (target.isShielded) return this.reject(RejectionReason.TARGET_SHIELDED);
        return {
          valid:           true,
          grantsExtraRoll: true,
          capturedFigure:  target,
          restrictedReset: this.shouldResetRestrictedCycle(fromCellId, toCellId, context),
        };
      }
    }

    // Central Logic
    const isSafe      = context.board.getTile(toCellId)?.type === TileType.Safe;
    const bothEnabled = this.friendlyFire && this.noSafeSpace;
    const onlyNSS     = this.noSafeSpace  && !this.friendlyFire;

    // Safe spot — shared spot unless No Safe Spaces overrides
    if (isSafe && !bothEnabled && !onlyNSS) {
      if (occupants.length >= 2) {
        return this.reject(RejectionReason.TILE_FULLY_OCCUPIED);
      }
      return {
        valid:           true,
        grantsExtraRoll: diceValue === 6,
        restrictedReset: this.shouldResetRestrictedCycle(fromCellId, toCellId, context),
      };
    }

    // Capture
    const target = occupants[0];
    if (target.isShielded) return this.reject(RejectionReason.TARGET_SHIELDED);
    return {
      valid:           true,
      grantsExtraRoll: true,
      capturedFigure:  target,
      restrictedReset: this.shouldResetRestrictedCycle(fromCellId, toCellId, context),
    };
  }

  // =========================================================================
  // PRIVATE — Individual checks
  // =========================================================================

  private checkRestrictedMovement(
    figure:  Figure,
    context: RuleContext,
  ): ValidationResult {
    if (!this.restrictedMovements) return { valid: true };

    const alreadyMovedThisRound = context.movedPieceIdsThisCycle.has(figure.id);
    const activeCount = context.activeFigureIds.size;
    const movedCount = context.movedPieceIdsThisCycle.size;

    if (alreadyMovedThisRound && (activeCount === 0 || movedCount < activeCount)) {
      return this.reject(RejectionReason.RESTRICTED_PIECE_ALREADY_MOVED);
    }

    return { valid: true };
  }

  private checkHomeExit(
    fromCellId: string,
    diceValue:  number,
    context:    RuleContext,
  ): ValidationResult {
    const tile = context.board.getTile(fromCellId);
    if (tile?.type === TileType.Home && diceValue !== 6) {
      return this.reject(RejectionReason.MUST_ROLL_SIX_TO_EXIT_HOME);
    }
    return { valid: true };
  }

  private checkFinishEntry(
    fromCellId:   string,
    toCellId:     string,
    diceValue:    number,
    figureColor:  PlayerColor,  // passed explicitly — safe, immutable, no coupling
    context:      RuleContext,
  ): ValidationResult {
    const tile = context.board.getTile(toCellId);
    if (tile?.type === TileType.Finish) {
      const stepsNeeded = context.board.stepsToFinish(fromCellId, figureColor);
      if (diceValue !== stepsNeeded) {
        return this.reject(RejectionReason.EXCEEDS_HOME_COLUMN);
      }
    }
    return { valid: true };
  }

  private checkBarriersAlongPath(
    movingColor:  PlayerColor,
    context:      RuleContext,
    safeSpotOnly: boolean,
  ): ValidationResult {
    for (const tileId of context.intermediatePath) {
      const tile = context.board.getTile(tileId);
      if (!tile) continue;
      if (safeSpotOnly && tile.type !== TileType.Safe) continue;

      const occupants = context.board.getOccupants(tileId);
      if (this.isEnemyBarricade(occupants, movingColor)) {
        return this.reject(RejectionReason.BARRICADE_ALONG_PATH);
      }
    }
    return { valid: true };
  }

  private checkBarrierOnDestination(
    movingColor:  PlayerColor,
    toCellId:     string,
    occupants:    Figure[],
    context:      RuleContext,
    safeSpotOnly: boolean,
  ): ValidationResult {
    const tile = context.board.getTile(toCellId);
    if (!tile) return { valid: true };
    if (safeSpotOnly && tile.type !== TileType.Safe) return { valid: true };

    if (this.isEnemyBarricade(occupants, movingColor)) {
      return this.reject(RejectionReason.BARRICADE_ON_DESTINATION);
    }
    return { valid: true };
  }

  // =========================================================================
  // PRIVATE — Helpers
  // =========================================================================

  private isEnemyBarricade(occupants: Figure[], movingColor: PlayerColor): boolean {
    if (occupants.length < 2) return false;
    const allSameColor     = occupants.every(o => o.color === occupants[0].color);
    const isEnemyBarricade = occupants[0].color !== movingColor;

    return allSameColor && isEnemyBarricade;
  }

  // Barriers only matter on safe spots when only Friendly Fire is enabled
  private barrierOnSafeSpotOnly(): boolean {
    return this.friendlyFire && !this.noSafeSpace;
  }

  // Restricted cycle resets when a piece enters or leaves the board
  private shouldResetRestrictedCycle(
    fromCellId: string,
    toCellId:   string,
    context:    RuleContext,
  ): boolean {
    if (!this.restrictedMovements) return false;
    const fromTile = context.board.getTile(fromCellId);
    const toTile   = context.board.getTile(toCellId);
    return fromTile?.type === TileType.Home || toTile?.type === TileType.Finish;
  }

  private reject(reason: RejectionReason): ValidationResult {
    return { valid: false, reason };
  }
}
