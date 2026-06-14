// @ts-ignore: no declaration file for module 'uuid'
import { v4 as uuidv4 }          from "uuid";
import { GameEngine,
         GameEngineConfig,
         GameSnapshot }           from "./GameEngine";
import { IDiceService }           from "../ports/IDiceService";
import { IGameRepository }        from "../ports/IGameRepository";
import { PlayerScore }            from "./ScoreCalculator";
import { Mode, GameFormat }       from "./types";
import { MoveResponse } from "./Move";

// -----------------------------------------------------------------------
// Full config received from Frontend via SocketAdapter/Controller
// -----------------------------------------------------------------------
export interface GameConfig {
  // Rule flags
  noSafeSpace:         boolean;
  friendlyFire:        boolean;
  restrictedMovements: boolean;
  randomEvents:        boolean;

  // Players
  playerNames:         string[];
  numOfAiPlayers:      number;

  // Session metadata — Game level concern, not passed to GameEngine
  gameFormat:          GameFormat;
  mode:                Mode;
  level:               0 | 1 | 2 | 3 | 4;
}

export class Game {

  // -----------------------------------------------------------------------
  // Game-level identity — generated here, never comes from Frontend
  // -----------------------------------------------------------------------
  readonly gameId:    string;
  readonly startedAt: Date;
  duration:           bigint = 0n;  // ms, set on endGame()

  // Session metadata — stays on Game, never forwarded to GameEngine
  readonly gameFormat: GameFormat;
  readonly mode:       Mode;
  readonly level:      0 | 1 | 2 | 3 | 4;

  // -----------------------------------------------------------------------
  // Core — GameEngine owns all gameplay
  // -----------------------------------------------------------------------
  private readonly gameEngine:    GameEngine;
  private readonly gameRepository: IGameRepository;
  private          ended:         boolean = false;

  constructor(
    config:         GameConfig,
    diceService:    IDiceService,
    gameRepository: IGameRepository,
  ) {
    // --- Generate session identity ---
    this.gameId      = uuidv4();
    this.startedAt   = new Date();
    this.gameFormat  = config.gameFormat;
    this.mode        = config.mode;
    this.level       = config.level;
    this.gameRepository = gameRepository;

    // --- Validate config ---
    Game.validate(config);

    // --- Build GameEngine config — strips gameFormat, mode, level ---
    const engineConfig: GameEngineConfig = {
      noSafeSpace:         config.noSafeSpace,
      friendlyFire:        config.friendlyFire,
      restrictedMovements: config.restrictedMovements,
      randomEvents:        config.randomEvents,
      playerNames:         config.playerNames,
      numOfAiPlayers:      config.numOfAiPlayers,
    };

    // --- Initialize GameEngine ---
    this.gameEngine = new GameEngine(
      this.gameId,
      engineConfig,
      diceService,
      gameRepository,
      () => this.endGame(),
    );

    // --- Write initial state to DB ---
    // TODO: uncomment once async constructor pattern is decided
    // await this.gameRepository.saveInitialState(
    //   this.gameEngine.getSnapshot(),
    //   config.gameFormat,
    //   config.level,
    //   config.mode,
    // );
  }

  // =========================================================================
  // PUBLIC API — GameService calls these
  // =========================================================================

  // Expose GameEngine's public methods through Game
  // so GameService only holds a Game reference, not GameEngine directly

  public skipMove(playerName: string): GameSnapshot {
  this.assertNotEnded();
  return this.gameEngine.skipMove(playerName);
  }

  public async rollDice(playerName: string): Promise<number> {
    this.assertNotEnded();
    return this.gameEngine.rollDice(playerName);
  }

  // Game.ts
  public async handleMoveRequest(request: {
    currentPlayerTurn: string;
    diceValue:         number;
    pieceId:           number;
  }): Promise<MoveResponse> {
    this.assertNotEnded();
    return this.gameEngine.handleMoveRequest(request);
  }


  public getSnapshot(): GameSnapshot {
    return this.gameEngine.getSnapshot();
  }

  public getFinalScores(): PlayerScore[] {
    return this.gameEngine.getFinalScores();
  }

  // -----------------------------------------------------------------------
  // Called when game is over — stops clock, writes final state to DB
  // -----------------------------------------------------------------------
  public async endGame(): Promise<void> {
    if (this.ended) {
      console.warn(`[Game ${this.gameId}] endGame() called more than once. Ignoring.`);
      return;
    }

    const endedAt   = new Date();
    this.duration   = BigInt(endedAt.getTime() - this.startedAt.getTime());
    this.ended      = true;

    const finalScores = this.getFinalScores();

    await this.gameRepository.markGameEnded(
      this.gameId,
      this.duration,
      finalScores,
    );
  }

  public isEnded(): boolean {
    return this.ended;
  }

  // Convenience — duration in seconds for display/logging
  public getDurationSeconds(): number {
    return Number(this.duration) / 1000;
  }

  // =========================================================================
  // PRIVATE — Validation
  // =========================================================================

  private assertNotEnded(): void {
    if (this.ended) {
      throw new Error(`Game ${this.gameId} has already ended.`);
    }
  }

  private static validate(config: GameConfig): void {
    const totalPlayers = config.playerNames.length + config.numOfAiPlayers;

    if (totalPlayers < 2 || totalPlayers > 4) {
      throw new Error(
        `Ludo requires 2–4 players total. Got ${totalPlayers}.`
      );
    }

    if (config.numOfAiPlayers < 0) {
      throw new Error("numOfAiPlayers cannot be negative.");
    }

    if (config.mode === Mode.Offline && config.numOfAiPlayers > 0) {
      throw new Error("AI players are not supported in Offline mode.");
    }

    Game.validateFormatPlayerCount(config);
    Game.validateLevelMatchesRules(config);
  }

  // Ensures player/AI counts match the chosen game format
  private static validateFormatPlayerCount(config: GameConfig): void {
    const humans = config.playerNames.length;
    const bots   = config.numOfAiPlayers;

    const check = (condition: boolean, msg: string) => {
      if (!condition) throw new Error(`GameFormat mismatch: ${msg}`);
    };

    switch (config.gameFormat) {
      case GameFormat.Individual:
        check(bots === 0,  "INDIVIDUAL does not allow AI players.");
        check(humans >= 2, "INDIVIDUAL requires at least 2 human players.");
        break;

      case GameFormat.OneVOne:
        check(humans === 2 && bots === 0, "1V1 requires exactly 2 human players.");
        break;

      case GameFormat.OneVAI:
        check(humans === 1 && bots === 1, "1VAI requires exactly 1 human and 1 AI.");
        break;

      case GameFormat.OneVAITeam:
        check(humans === 1 && bots >= 1,  "1VAI_TEAM requires 1 human and at least 1 AI.");
        break;

      case GameFormat.OneVTeam:
        check(humans >= 2 && bots === 0,  "1VTEAM requires at least 2 human players.");
        break;

      case GameFormat.TeamVTeam:
        check(
          humans >= 2 && humans % 2 === 0 && bots === 0,
          "TEAMVTEAM requires an even number of human players.",
        );
        break;

      case GameFormat.TeamVAITeam:
        check(humans >= 1 && bots >= 1,   "TEAMVAI_TEAM requires at least 1 human and 1 AI.");
        break;
    }
  }

  // Ensures enabled rules match the declared level
  // Warns but does not throw — level is a convenience preset, not a hard lock
  private static validateLevelMatchesRules(config: GameConfig): void {
    const levelRuleMap: Record<number, Partial<GameConfig>> = {
      0: { randomEvents: false, noSafeSpace: false, friendlyFire: false, restrictedMovements: false },
      1: { randomEvents: true,  noSafeSpace: false, friendlyFire: false, restrictedMovements: false },
      2: { randomEvents: true,  noSafeSpace: true,  friendlyFire: false, restrictedMovements: false },
      3: { randomEvents: true,  noSafeSpace: true,  friendlyFire: true,  restrictedMovements: false },
      4: { randomEvents: true,  noSafeSpace: true,  friendlyFire: true,  restrictedMovements: true  },
    };

    const expected = levelRuleMap[config.level];
    if (!expected) return;

    const mismatch = Object.entries(expected).some(
      ([key, value]) => config[key as keyof GameConfig] !== value
    );

    if (mismatch) {
      console.warn(
        `[Game] Rule config does not match Level ${config.level} preset. ` +
        `Custom rule combinations are allowed but verify this is intentional.`
      );
    }
  }
}