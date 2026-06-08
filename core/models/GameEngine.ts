// core/models/GameEngine.ts

import { Board }             from "./Board";
import { Player }            from "./Player";
import { RuleEngine }        from "./RuleEngine";
import { PlayerColor }       from "./types";
import { IDiceService }      from "../ports/IDiceService";
import { IGameRepository }   from "../ports/IGameRepository";
import { MoveRequest,  MoveResponse }      from "./Move";

// -----------------------------------------------------------------------
// Config received from Game class
// -----------------------------------------------------------------------
export interface GameEngineConfig {
  noSafeSpace:         boolean;
  friendlyFire:        boolean;
  restrictedMovements: boolean;
  randomEvents:        boolean;
  playerNames:         string[];
  numOfAiPlayers:      number;
}

// -----------------------------------------------------------------------
// Snapshot — current game state, sent to Frontend and saved to DB
// -----------------------------------------------------------------------
export interface GameSnapshot {
  gameId:            string;
  currentPlayerName: string;
  lastDiceValue:     number | null;
  consecutiveSixes:  number;
  isGameOver:        boolean;
  winnerId:          string | null;
  players: {
    name:    string;
    color:   string;
    isAI:    boolean;
    figures: {
      id:            number;
      currentTileId: string;
      state:         string;
      isShielded:    boolean;
    }[];
  }[];
}

export class GameEngine {

  private readonly board:       Board;
  private readonly players:     Player[];
  private readonly ruleEngine:  RuleEngine;
  private readonly config:      GameEngineConfig;
  private readonly diceService: IDiceService;
  private readonly gameRepo:    IGameRepository;
  private readonly gameId:      string;

  // Turn state
  private currentPlayerIndex:     number       = 0;
  private lastDiceValue:          number | null = null;
  private consecutiveSixes:       number       = 0;
  private lastMovedFigureId:      number | null = null;
  private movedPieceIdsThisCycle: Set<number>  = new Set();

  private static readonly COLOR_POOL: PlayerColor[] = [
    PlayerColor.Red,
    PlayerColor.Blue,
    PlayerColor.Green,
    PlayerColor.Yellow,
  ];

  constructor(
    gameId:         string,
    config:         GameEngineConfig,
    diceService:    IDiceService,
    gameRepository: IGameRepository,
  ) {
    this.config      = config;
    this.diceService = diceService;
    this.gameRepo    = gameRepository;
    this.gameId      = gameId;

    // --- Validate total player count ---
    const totalPlayers = config.playerNames.length + config.numOfAiPlayers;
    if (totalPlayers < 2 || totalPlayers > 4) {
      throw new Error(`Ludo requires 2–4 players. Got ${totalPlayers}.`);
    }

    // --- Assign colors randomly ---
    // TODO: replace with Frontend color preferences once decided
    const shuffledColors = GameEngine.shuffleColors([...GameEngine.COLOR_POOL]);

    // --- Initialize Players — humans first, then AI ---
    this.players = [];
    config.playerNames.forEach((name, index) => {
      this.players.push(new Player(false, name, shuffledColors[index]));
    });
    for (let i = 0; i < config.numOfAiPlayers; i++) {
      const colorIndex = config.playerNames.length + i;
      this.players.push(
        new Player(true, `AI_${i + 1}`, shuffledColors[colorIndex])
      );
    }

    // --- Initialize Board ---
    this.board = new Board();

    // --- Place all figures on their starting Home tiles ---
    this.players.forEach(player => {
      player.figures.forEach((figure, index) => {
        const homeTileId = `${player.color}_BASE_${index}`;
        this.board.placeFigure(figure, homeTileId);
      });
    });

    // --- Initialize RuleEngine with flat config — no RuleId or RuleSet ---
    this.ruleEngine = new RuleEngine({
      noSafeSpace:         config.noSafeSpace,
      friendlyFire:        config.friendlyFire,
      restrictedMovements: config.restrictedMovements,
      randomEvents:        config.randomEvents,
    });

    // --- Write initial game state to DB ---
    // TODO: uncomment once saveInitialState is implemented
    // await this.gameRepo.saveInitialState(this.buildSnapshot());
  }

  // =========================================================================
  // PUBLIC API — Frontend communicates exclusively through these
  // =========================================================================

  // -----------------------------------------------------------------------
  // Step 1 — Player rolls dice
  // GameEngine calls IDiceService (HTTP adapter behind the port)
  // Returns dice value to forward to Frontend
  // -----------------------------------------------------------------------
  public async rollDice(playerName: string): Promise<number> {
    this.assertCurrentPlayer(playerName);

    // IDiceService.roll() internally calls the dice microservice over HTTP
    // GameEngine has no knowledge of how the HTTP call is made
    const diceValue        = await this.diceService.roll();
    this.lastDiceValue     = diceValue;

    // Track consecutive sixes
    if (diceValue === 6) {
      this.consecutiveSixes++;
    } else {
      this.consecutiveSixes = 0;
    }

    // Three 6s in a row — send last moved piece back to Home, end turn
    if (this.consecutiveSixes === 3) {
      this.handleThreeSixes();
      // TODO: await this.gameRepo.saveStateAfterRoll(this.buildSnapshot());
      return diceValue;
    }

    // TODO: await this.gameRepo.saveStateAfterRoll(this.buildSnapshot());
    return diceValue;
  }

  // -----------------------------------------------------------------------
  // Step 2 — Player selects a piece (Move Request)
  // Format: { currentPlayerTurn: playerName, diceValue, pieceId }
  // -----------------------------------------------------------------------
  public handleMoveRequest(request: MoveRequest): MoveResponse {
    this.assertCurrentPlayer(request.currentPlayerTurn);
    this.assertDiceRolled(request.diceValue);

    const player = this.currentPlayer();
    const figure = player.figures.find(f => f.id === request.pieceId);

    // Guard — piece must belong to current player
    if (!figure) {
      return { valid: false, reason: "WRONG_PIECE_SELECTED" };
    }

    // Compute destination — returns null if move overshoots home column
    const toCellId = this.board.computeDestination(
      figure.currentTileId,
      request.diceValue,
      player.color,
    );

    if (toCellId === null) {
      return { valid: false, reason: "EXCEEDS_HOME_COLUMN" };
    }

    // Categorize — potential capture or traversal
    const occupants   = this.board.getOccupants(toCellId);
    const isTraversal = occupants.length === 0;

    // Build read-only context for RuleEngine
    const context = this.buildRuleContext();

    // Delegate validation to RuleEngine
    const result = isTraversal
      ? this.ruleEngine.validateTraversal(figure, toCellId, request.diceValue, context)
      : this.ruleEngine.validateCapture(figure, toCellId, occupants, request.diceValue, context);

    if (!result.valid) {
      // Send rejection back — Frontend lets player pick a different piece
      return { valid: false, reason: result.reason };
    }

    // --- Apply move ---
    this.board.moveFigure(figure, figure.currentTileId, toCellId);
    this.lastMovedFigureId = figure.id;

    // Track moved piece for restricted movement
    if (this.config.restrictedMovements) {
      this.movedPieceIdsThisCycle.add(figure.id);
    }

    // Reset restricted movement cycle if piece entered or left board
    if (result.restrictedReset) {
      this.movedPieceIdsThisCycle.clear();
    }

    // Handle capture — send captured piece back to its Home
    if (result.capturedFigure) {
      const captured   = result.capturedFigure;
      const homeSlot   = `${captured.color}_BASE_${captured.id}`;
      this.board.moveFigure(captured, captured.currentTileId, homeSlot);
    }

    // Advance turn unless extra roll was granted
    if (!result.grantsExtraRoll) {
      this.advanceTurn();
    } else {
      this.lastDiceValue = null; // same player rolls again
    }

    // TODO: await this.gameRepo.saveStateAfterMove(this.buildSnapshot());
    return { valid: true };
  }

  // -----------------------------------------------------------------------
  // Called on reconnect / refresh — returns full current state
  // -----------------------------------------------------------------------
  public getSnapshot(): GameSnapshot {
    return this.buildSnapshot();
  }

  // =========================================================================
  // PRIVATE — Turn management
  // =========================================================================

  private advanceTurn(): void {
    this.currentPlayerIndex     = (this.currentPlayerIndex + 1) % this.players.length;
    this.lastDiceValue          = null;
    this.consecutiveSixes       = 0;
    this.lastMovedFigureId      = null;
    this.movedPieceIdsThisCycle.clear();
  }

  private handleThreeSixes(): void {
    if (this.lastMovedFigureId !== null) {
      const player = this.currentPlayer();
      const figure = player.figures.find(f => f.id === this.lastMovedFigureId);
      if (figure) {
        const homeSlot = `${player.color}_BASE_${figure.id}`;
        this.board.moveFigure(figure, figure.currentTileId, homeSlot);
      }
    }
    this.advanceTurn();
  }

  // =========================================================================
  // PRIVATE — Context builder for RuleEngine
  // Board is passed as IBoardReader — RuleEngine gets read-only access
  // =========================================================================

  private buildRuleContext() {
    return {
      board:                  this.board,  // Board implements IBoardReader
      movedPieceIdsThisCycle: this.movedPieceIdsThisCycle as ReadonlySet<number>,
      intermediatePath:       [] as string[], // TODO: compute via Board path logic
    };
  }

  // =========================================================================
  // PRIVATE — Snapshot builder
  // =========================================================================

  private buildSnapshot(): GameSnapshot {
    return {
      gameId:            this.gameId,
      currentPlayerName: this.currentPlayer().name,
      lastDiceValue:     this.lastDiceValue,
      consecutiveSixes:  this.consecutiveSixes,
      isGameOver:        false,   // TODO: add win condition check
      winnerId:          null,
      players: this.players.map(p => ({
        name:    p.name,
        color:   p.color,
        isAI:    p.isAI,
        figures: p.figures.map(f => ({
          id:            f.id,
          currentTileId: f.currentTileId,
          state:         f.getState(),
          isShielded:    f.isShielded,
        })),
      })),
    };
  }

  // =========================================================================
  // PRIVATE — Guards
  // =========================================================================

  private assertCurrentPlayer(playerName: string): void {
    if (this.currentPlayer().name !== playerName) {
      throw new Error(
        `Not ${playerName}'s turn. Current: ${this.currentPlayer().name}.`
      );
    }
  }

  private assertDiceRolled(diceValue: number): void {
    if (this.lastDiceValue === null) {
      throw new Error("Dice must be rolled before a move request.");
    }
    if (this.lastDiceValue !== diceValue) {
      throw new Error(
        `Dice mismatch. Expected ${this.lastDiceValue}, got ${diceValue}.`
      );
    }
  }

  private currentPlayer(): Player {
    return this.players[this.currentPlayerIndex];
  }

  // =========================================================================
  // PRIVATE — Static utilities
  // =========================================================================

  private static shuffleColors(colors: PlayerColor[]): PlayerColor[] {
    for (let i = colors.length - 1; i > 0; i--) {
      const j          = Math.floor(Math.random() * (i + 1));
      [colors[i], colors[j]] = [colors[j], colors[i]];
    }
    return colors;
  }
}