import { Board }             from "./Board";
import { Player }            from "./Player";
import { RuleContext, RuleEngine }        from "./RuleEngine";
import { PlayerColor }       from "./types";
import { IDiceService }      from "../ports/IDiceService";
import { IGameRepository }   from "../ports/IGameRepository";
import { MoveRequest,  MoveResponse, MoveDelta }      from "./Move";
import { PlayerScore, ScoreCalculator, ScoreEvent } from "./ScoreCalculator";
import { ChallengeTracker, MoveContext } from "./ChallengeTracker";
import { RandomEventResult, RandomEventService, RandomEventType } from "./RandomEventService";
import { Figure } from "./Figure";

// Config received from Game class
export interface GameEngineConfig {
  noSafeSpace:         boolean;
  friendlyFire:        boolean;
  restrictedMovements: boolean;
  randomEvents:        boolean;
  playerNames:         string[];
  numOfAiPlayers:      number;
  aiPlayerNames?:      string[]; // Optional: explicit AI names (e.g., "AI_RED", "AI_BLUE")
  playerColors?:       PlayerColor[]; // optional, overrides random shuffle for TEST Purposes
}

// Snapshot â€” current game state, sent to Frontend and saved to DB
export interface GameSnapshot {
  gameId:            string;
  currentPlayerName: string;
  lastDiceValue:     number | null;
  currentPlayerValidMoves?: { playerName: string; pieceId: number }[];
  consecutiveSixes:  number;
  isGameOver:        boolean;
  winnerId:          string | null;
  lastRandomEvent?:  RandomEventResult | null;
  figuresOnFire?:    { playerName: string; figureId: number; saveRoll: number }[];
  scores?:           PlayerScore[];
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
  private movedPieceIdsThisRound: Map<string, Set<number>> = new Map();

  private static readonly COLOR_POOL: PlayerColor[] = [
    PlayerColor.Red,
    PlayerColor.Blue,
    PlayerColor.Green,
    PlayerColor.Yellow,
  ];

  private static readonly COLOR_TO_ANIMAL: Record<string, string> = {
    Red: 'Fox',
    Blue: 'Owl',
    Green: 'Turtle',
    Yellow: 'Rabbit',
  };


  private readonly scoreCalculator:  ScoreCalculator;
  private readonly challengeTracker: ChallengeTracker;
  private readonly randomEventService: RandomEventService;
  private          totalTurns:       number = 0;
  private lastRandomEvent: RandomEventResult | null = null;
  private shieldExpirationTurns: Map<string, number> = new Map();

  private isGameOver: boolean  = false;
  private winnerId:   string | null = null;
  private readonly onGameEnd: () => void;


  constructor(
    gameId:         string,
    config:         GameEngineConfig,
    diceService:    IDiceService,
    gameRepository: IGameRepository,
    onGameEnd:   () => void,
  ) {
    this.config      = config;
    this.diceService = diceService;
    this.gameRepo    = gameRepository;
    this.gameId      = gameId;
    this.onGameEnd = onGameEnd;

    // --- Validate total player count ---
    const totalPlayers = config.playerNames.length + config.numOfAiPlayers;
    if (totalPlayers < 2 || totalPlayers > 4) {
      throw new Error(`Ludo requires 2-4 players. Got ${totalPlayers}.`);
    }

    // --- Assign colors ---
    let shuffledColors: PlayerColor[];

    if (config.playerColors && config.playerColors.length > 0) {
      // Use provided colors (for tests or explicit overrides)
      shuffledColors = config.playerColors;
    } else {
      const totalPlayers = config.playerNames.length + config.numOfAiPlayers;
      
      if (totalPlayers === 2) {
        // Fair play: always assign diagonal corners (Red + Yellow)
        shuffledColors = [PlayerColor.Red, PlayerColor.Yellow];
      } else {
        // 3-4 players: random shuffle as before
        shuffledColors = GameEngine.shuffleColors([...GameEngine.COLOR_POOL]);
      }
    }

    // --- Initialize Players â€” humans first, then AI ---
    this.players = [];
    config.playerNames.forEach((name, index) => {
      this.players.push(new Player(false, name, shuffledColors[index]));
    });

    for (let i = 0; i < config.numOfAiPlayers; i++) {
      const colorIndex = config.playerNames.length + i;
      const assignedColor = shuffledColors[colorIndex];
      
      // Name AI based on animal matching their assigned color
      const finalAiName = GameEngine.COLOR_TO_ANIMAL[assignedColor] || `AI_${assignedColor}`;

      this.players.push(
        new Player(true, finalAiName, assignedColor)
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

    // --- Initialize RuleEngine with flat config â€” no RuleId or RuleSet ---
    this.ruleEngine = new RuleEngine({
      noSafeSpace:         config.noSafeSpace,
      friendlyFire:        config.friendlyFire,
      restrictedMovements: config.restrictedMovements,
      randomEvents:        config.randomEvents,
    });

    const multiplier = [
      config.noSafeSpace,
      config.friendlyFire,
      config.restrictedMovements,
      config.randomEvents,
    ].filter(Boolean).length;


    const playerNamesList = this.players.map(p => p.name);

    this.scoreCalculator    = new ScoreCalculator(config, playerNamesList);
    this.challengeTracker   = new ChallengeTracker(
      this.scoreCalculator,
      playerNamesList,
      multiplier,
    );
    this.randomEventService = new RandomEventService();
    // --- Write initial game state to DB ---
    // await this.gameRepo.saveInitialState(this.buildSnapshot());
  }

  // PUBLIC API â€” Frontend communicates exclusively through these

  // Step 1 â€” Player rolls dice
  // GameEngine calls IDiceService (HTTP adapter behind the port)
  // Returns dice value to forward to Frontend
public async rollDice(playerName: string): Promise<number> {
  this.assertCurrentPlayer(playerName);
  if (this.lastDiceValue !== null) {
    throw new Error("Move or skip before rolling again.");
  }

  const diceValue = await this.diceService.roll();


  this.lastDiceValue = diceValue;

  // Fire rescue check
  if (this.config.randomEvents && this.randomEventService.hasFiguresOnFire()) {
    const fireData = this.randomEventService.getFiguresOnFire();

    for (const data of fireData.values()) {
      if (data.playerName !== playerName) continue;

      const rescue = this.randomEventService.resolveFireRescue(
        data.figureId,
        playerName,
        diceValue,
        this.players,
        this.board,
      );

      if (rescue) {
        const fromTileId = rescue.figure.currentTileId;
        if (!rescue.saved) {
          this.board.moveFigure(rescue.figure, fromTileId, rescue.homeSlot);
        }

        this.lastRandomEvent = {
          type: RandomEventType.FIRE,
          affected: [{
            playerName,
            figureId: data.figureId,
            fromTileId,
            toTileId: rescue.saved ? fromTileId : rescue.homeSlot,
            onFire: false,
          }],
          grantsExtraRoll: false,
        };
      }
    }
  }

  // Consecutive sixes
  if (diceValue === 6) {
    this.consecutiveSixes++;
  } else {
    this.consecutiveSixes = 0;
  }

  if (this.consecutiveSixes === 3) {
    this.handleThreeSixes();
    this.lastDiceValue = null;
    await this.gameRepo.saveStateAfterRoll(this.buildSnapshot());
    return 0;
  }

  await this.gameRepo.saveStateAfterRoll(this.buildSnapshot());
  return diceValue;
}

  // Step 2 â€” Player selects a piece (Move Request)
  // Format: { currentPlayerTurn: playerName, diceValue, pieceId }
public async handleMoveRequest(request: MoveRequest): Promise<MoveResponse> {
  this.assertCurrentPlayer(request.currentPlayerTurn);
  this.assertDiceRolled(request.diceValue);

  const player = this.currentPlayer();
  const figure = player.figures.find(f => f.id === request.pieceId);

  if (!figure) {
    return { valid: false, reason: "WRONG_PIECE_SELECTED" };
  }

  // Capture fromTileId BEFORE move is applied
  const fromTileId = figure.currentTileId;

  const toCellId = this.board.computeDestination(
    figure.currentTileId,
    request.diceValue,
    player.color,
  );

  if (toCellId === null) {
    return { valid: false, reason: "EXCEEDS_HOME_COLUMN" };
  }

  const occupants   = this.board.getOccupants(toCellId);
  const isTraversal = occupants.length === 0;
  const context = this.buildRuleContext(figure, toCellId, request.diceValue);

  const result = isTraversal
    ? this.ruleEngine.validateTraversal(figure, toCellId, request.diceValue, context)
    : this.ruleEngine.validateCapture(figure, toCellId, occupants, request.diceValue, context)

  if (!result.valid) {
    return { valid: false, reason: result.reason };
  }

  // --- Apply move ---
  this.board.moveFigure(figure, fromTileId, toCellId);
  this.lastMovedFigureId = figure.id;

  if (this.config.restrictedMovements) {
    const playerKey = player.name;
    if (!this.movedPieceIdsThisRound.has(playerKey)) {
      this.movedPieceIdsThisRound.set(playerKey, new Set());
    }
    this.movedPieceIdsThisRound.get(playerKey)!.add(figure.id);

    const activePieces = player.figures.filter((candidate) =>
      candidate.currentTileId && !candidate.currentTileId.includes("BASE") && !candidate.currentTileId.includes("FINISH")
    );
    if (this.movedPieceIdsThisRound.get(playerKey)!.size >= activePieces.length) {
      this.movedPieceIdsThisRound.get(playerKey)!.clear();
    }
  }

  if (result.restrictedReset) {
    const playerKey = player.name;
    this.movedPieceIdsThisRound.set(playerKey, new Set());
  }

   // --- Build delta AFTER move is applied ---
  const delta: MoveDelta = {
    movedFigure: {
      playerName: player.name,
      figureId:   figure.id,
      fromTileId,              // captured before move
      toTileId:   toCellId,    // destination
    },
    nextPlayerName:  "",       // filled after turn logic below
    grantsExtraRoll: result.grantsExtraRoll ?? false,
    formsBarricade:  result.formsBarricade  ?? false,
  };

    // --- Handle capture ---
  if (result.capturedFigure) {
    const captured  = result.capturedFigure;
    const homeSlot  = `${captured.color}_BASE_${captured.id}`;

    this.board.moveFigure(captured, captured.currentTileId, homeSlot);

    if (this.config.restrictedMovements) {
      const capturedPlayer = this.getPlayerByColor(captured.color);
      if (capturedPlayer) {
        this.movedPieceIdsThisRound.set(capturedPlayer.name, new Set());
      }
    }

    delta.capturedFigure = {
      playerName:  this.getPlayerByColor(captured.color)?.name ?? "",
      figureId:    captured.id,
      sentToTileId: homeSlot,
    };
  }

    // --- Score ---
  const scoreEvent: ScoreEvent = {
    capturedEnemy:    !!result.capturedFigure &&
                      result.capturedFigure.color !== player.color,
    broughtPieceHome: toCellId.includes("FINISH"),
    wonGame:          this.hasPlayerWon(player),
  };
  this.scoreCalculator.recordMoveScore(player.name, scoreEvent);


  if (this.hasPlayerWon(player)) {
    this.isGameOver = true;
    this.winnerId   = player.name;
    this.challengeTracker.evaluateEndGame(this.players.map(p => p.name));
    this.onGameEnd(); // triggers Game.endGame()
    return {
      valid:    true,
      delta,
      snapshot: this.buildSnapshot(),
    };
  }

  // --- Challenges ---
  const moveContext: MoveContext = {
    movingPlayerName:   player.name,
    capturedPlayerName: result.capturedFigure
      ? this.getPlayerByColor(result.capturedFigure.color)?.name ?? null
      : null,
    capturedFigureId:   result.capturedFigure?.id ?? null,
    figureReachedHome:  toCellId.includes("FINISH"),
    allFiguresHome:     this.hasPlayerWon(player),
    enemyOneTileBehind: this.isEnemyOneTileBehind(player, toCellId),
  };
  this.challengeTracker.evaluate(moveContext, this.players.map(p => p.name));

  // --- Advance turn or grant extra roll ---
  if (!result.grantsExtraRoll) {
    this.advanceTurn();
  } else {
    this.lastDiceValue = null;
  }

  // Fill nextPlayerName AFTER turn has advanced
  delta.nextPlayerName = this.currentPlayer().name;

  await this.gameRepo.saveStateAfterMove(this.buildSnapshot());

  return {
    valid:    true,
    delta,
    snapshot: this.buildSnapshot(),
  };
}

  public getFinalScores(): PlayerScore[] {
  return this.scoreCalculator.getFinalScores();
  }
  // Called on reconnect / refresh â€” returns full current state
  public getSnapshot(): GameSnapshot {
    return this.buildSnapshot();
  }

  // Restore game state from snapshot (for game resume/restore functionality)
  public restoreFromSnapshot(snapshot: GameSnapshot): void {
    // Restore turn state
    this.lastDiceValue = snapshot.lastDiceValue;
    this.consecutiveSixes = snapshot.consecutiveSixes;
    this.isGameOver = snapshot.isGameOver;
    this.winnerId = snapshot.winnerId;
    this.lastRandomEvent = snapshot.lastRandomEvent ?? null;

    // Find and set current player index
    const currentPlayerIndex = this.players.findIndex(p => p.name === snapshot.currentPlayerName);
    if (currentPlayerIndex !== -1) {
      this.currentPlayerIndex = currentPlayerIndex;
    }

    // Restore player figures positions and states
    for (const playerSnapshot of snapshot.players) {
      const player = this.players.find(p => p.name === playerSnapshot.name);
      if (!player) continue;

      playerSnapshot.figures.forEach((figureSnapshot, figureIndex) => {
        if (figureIndex >= player.figures.length) return;

        const figure = player.figures[figureIndex];

        // Move figure to correct position
        const oldTileId = figure.currentTileId;
        if (oldTileId !== figureSnapshot.currentTileId) {
          this.board.moveFigure(figure, oldTileId, figureSnapshot.currentTileId);
        }

        // Restore shield state
        figure.isShielded = figureSnapshot.isShielded;
        if (!figureSnapshot.isShielded) {
          this.shieldExpirationTurns.delete(this.getFigureKey(player.name, figure.id));
        }
      });
    }

    // Restore figures on fire from random events
    if (snapshot.figuresOnFire) {
      // Find player names for each figure
      const figuresWithPlayers = snapshot.figuresOnFire.map(({ playerName, figureId, saveRoll }) => {
        const fallbackPlayer = this.players.find(p => p.figures.some(f => f.id === figureId));
        return { figureId, saveRoll, playerName: playerName || fallbackPlayer?.name || '' };
      });

      // Clear and restore
      this.randomEventService.restoreFiguresOnFire(figuresWithPlayers);
    }
  }

  // GameEngine.ts â€” new public method
public skipMove(playerName: string): GameSnapshot {
  this.assertCurrentPlayer(playerName);

  // Can only skip after dice has been rolled
  if (this.lastDiceValue === null) {
    throw new Error("Cannot skip before rolling dice.");
  }

  // Verify no valid moves exist â€” cannot skip if a move is available
  const hasValidMove = this.getCurrentPlayerValidMoves().length > 0;

  if (hasValidMove) {
    throw new Error("Cannot skip - a valid move exists. You must move a piece.");
  }

  this.advanceTurn();
  return this.buildSnapshot();
}

  public getCurrentPlayerValidMoves(): { playerName: string; pieceId: number }[] {
    if (this.lastDiceValue === null || this.isGameOver) {
      return [];
    }

    const player = this.currentPlayer();

    return player.figures
      .filter(figure => this.isLegalMove(player, figure, this.lastDiceValue!))
      .map(figure => ({ playerName: player.name, pieceId: figure.id }));
  }

  // PRIVATE â€” Turn management

  // In advanceTurn â€” check random events and Shield Expiration
  private advanceTurn(): void {
  this.expireShields();

  const previousPlayerIndex = this.currentPlayerIndex;
  this.currentPlayerIndex     = (this.currentPlayerIndex + 1) % this.players.length;
  this.lastDiceValue          = null;
  this.consecutiveSixes       = 0;
  this.lastMovedFigureId      = null;
  this.totalTurns++;
  this.lastRandomEvent        = null;

  if (this.currentPlayerIndex === 0) {
    this.movedPieceIdsThisRound.clear();
  }

  if (this.config.randomEvents) {
    const eventResult = this.randomEventService.checkAndTrigger(
      this.players,
      this.board,
      this.totalTurns,
    );
    if (eventResult) {
      this.lastRandomEvent = eventResult;

      if (eventResult.grantsExtraRoll) {
        this.currentPlayerIndex = previousPlayerIndex;
      }

      // Track newly shielded figures for one full turn rotation
      eventResult.affected
        .filter(a => a.isShielded)
        .forEach(a => this.markShieldedFigure(a.playerName, a.figureId));
    }
  }
}

  private handleThreeSixes(): void {
    const player = this.currentPlayer();

    // Try to reset the last-moved piece first
    let figure: Figure | undefined;
    if (this.lastMovedFigureId !== null) {
      figure = player.figures.find(f => f.id === this.lastMovedFigureId);
    }

    // If no last-moved piece, find any piece on the board (not in base/finish)
    if (!figure) {
      figure = player.figures.find(f =>
        !f.currentTileId.includes("BASE") && !f.currentTileId.includes("FINISH")
      );
    }

    // Reset the piece to base
    if (figure) {
      const homeSlot = `${player.color}_BASE_${figure.id}`;
      this.board.moveFigure(figure, figure.currentTileId, homeSlot);
    }
    this.advanceTurn();
  }

  // PRIVATE â€” Context builder for RuleEngine
  // Board is passed as IBoardReader â€” RuleEngine gets read-only access

  private buildRuleContext(
  figure:    Figure,
  toCellId:  string,
  diceValue: number,
    ): RuleContext {
      return {
        board: this.board,
        movedPieceIdsThisCycle: this.movedPieceIdsThisRound.get(this.currentPlayer().name) ?? new Set<number>(),
        activeFigureIds: this.currentPlayer().figures
          .filter((candidate) => candidate.currentTileId && !candidate.currentTileId.includes("BASE") && !candidate.currentTileId.includes("FINISH"))
          .map((candidate) => candidate.id)
          .reduce((ids, id) => {
            ids.add(id);
            return ids;
          }, new Set<number>()),
        intermediatePath: this.board.getIntermediatePath(
          figure.currentTileId,
          diceValue,
          figure.color as PlayerColor,
        ),
        lastMovedFigureId: this.lastMovedFigureId,
      };
    }

  private isLegalMove(player: Player, figure: Figure, diceValue: number): boolean {
    const toCellId = this.board.computeDestination(
      figure.currentTileId,
      diceValue,
      player.color,
    );
    if (toCellId === null) return false;

    const occupants = this.board.getOccupants(toCellId);
    const isTraversal = occupants.length === 0;
    const context = this.buildRuleContext(figure, toCellId, diceValue);

    const result = isTraversal
      ? this.ruleEngine.validateTraversal(figure, toCellId, diceValue, context)
      : this.ruleEngine.validateCapture(figure, toCellId, occupants, diceValue, context);

    return result.valid;
  }

  // PRIVATE â€” Snapshot builder

  private buildSnapshot(): GameSnapshot {
    return {
      gameId:            this.gameId,
      currentPlayerName: this.currentPlayer().name,
      lastDiceValue:     this.lastDiceValue,
      currentPlayerValidMoves: this.getCurrentPlayerValidMoves(),
      consecutiveSixes:  this.consecutiveSixes,
      isGameOver:        this.isGameOver,
      winnerId:          this.winnerId,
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
      lastRandomEvent: this.lastRandomEvent,
      figuresOnFire:   [...this.randomEventService.getFiguresOnFire().values()].map(
        data => ({ playerName: data.playerName, figureId: data.figureId, saveRoll: data.saveRoll })
      ),
      scores: this.scoreCalculator.getFinalScores(),
      };
  }

  // PRIVATE â€” Guards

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

  // PRIVATE â€” Static utilities

  private static shuffleColors(colors: PlayerColor[]): PlayerColor[] {
    for (let i = colors.length - 1; i > 0; i--) {
      const j          = Math.floor(Math.random() * (i + 1));
      [colors[i], colors[j]] = [colors[j], colors[i]];
    }
    return colors;
  }

  private getPlayerByColor(color: PlayerColor): Player | undefined {
  return this.players.find(p => p.color === color);
 }

 // New helper methods

private hasPlayerWon(player: Player): boolean {
  return player.figures.every(f => f.currentTileId === `${player.color}_FINISH`);
}

private expireShields(): void {
  const expiredKeys: string[] = [];

  this.shieldExpirationTurns.forEach((expiresAtTurn, key) => {
    if (this.totalTurns >= expiresAtTurn) {
      expiredKeys.push(key);
      this.shieldExpirationTurns.delete(key);
    }
  });

  expiredKeys.forEach(key => {
    const [playerName, figureId] = key.split(":");
    const figure = this.players
      .find(p => p.name === playerName)
      ?.figures.find(f => f.id === Number(figureId));

    if (figure) {
      figure.isShielded = false;
    }
  });
 }

private markShieldedFigure(playerName: string, figureId: number): void {
  const figure = this.players
    .find(p => p.name === playerName)
    ?.figures.find(f => f.id === figureId);

  if (!figure) {
    return;
  }

  figure.isShielded = true;
  this.shieldExpirationTurns.set(this.getFigureKey(playerName, figureId), this.totalTurns + 1);
}

private getFigureKey(playerName: string, figureId: number): string {
  return `${playerName}:${figureId}`;
}

private isEnemyOneTileBehind(player: Player, currentTileId: string): boolean {
  // Check if any enemy piece is exactly 1 tile behind current player's piece
  const currentIndex = this.board.getTrackIndex(currentTileId);
  if (currentIndex === null) return false;

  const oneBehind = (currentIndex - 1 + 52) % 52;
  const tileId    = `TRACK_${oneBehind}`;

  return this.players
    .filter(p => p.name !== player.name)
    .some(p => p.figures.some(f => f.currentTileId === tileId));
  }

  /**
   * Expose the board for testing purposes.
   * Allows reading board state without exposing write access.
   */
  public getBoard(): Board {
    return this.board;
  }
}
